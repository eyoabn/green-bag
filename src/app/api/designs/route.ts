import { NextRequest, NextResponse } from "next/server";
import { requireUser, requireRole } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { checkRateLimit } from "@/utils/rateLimit";
import { submitDesign, WorkflowError } from "@/utils/orderWorkflow";
import { isValidUUID } from "@/utils/uuid";

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    const sb = await createClient();
    const q = request.nextUrl.searchParams;
    const page=Math.max(1,parseInt(q.get("page") || "1") || 1);
    const pageSize=Math.min(200,Math.max(1,parseInt(q.get("pageSize") || q.get("limit") || "100") || 100));
    const fields="*,profiles:submitted_by(id,full_name,email,phone),settlement:linked_order_id(id,total_price,product_payments(kind,amount,verified_at))";
    let query=sb.from("designs").select(fields,{count:"exact"});
    const own = user.role !== "admin" || q.get("scope") === "mine";
    if (own) query=query.eq("submitted_by",user.id);
    if(q.get("balance")==="pending") query=query.eq("specs_json->balance_receipt->>status","pending");
    if(q.get("status") && q.get("status")!=="all") query=query.eq("status",q.get("status"));
    const {data,count,error}=await query.order("updated_at",{ascending:false}).range((page-1)*pageSize,page*pageSize-1);
    if(error) throw error;
    const focus=q.get("focus");
    if(page===1 && isValidUUID(focus || "") && !data?.some(d=>d.id===focus)) {
      let focused=sb.from("designs").select(fields).eq("id",focus);
      if(own) focused=focused.eq("submitted_by",user.id);
      const result=await focused.maybeSingle(); if(result.data) data?.unshift(result.data);
    }
    return NextResponse.json({success:true,designs:data,totalCount:count,page,pageSize},{headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}});
  } catch(err){return failure(err);}
}

export async function POST(request:NextRequest){
  try {
    const actor=await requireRole(["customer","admin"]);
    const rl=await checkRateLimit(request,{limit:15,windowMs:60000,prefix:"designs:create"});
    if(rl.response) return rl.response;
    const design=await submitDesign(actor.id,await request.json().catch(()=>({})));
    return NextResponse.json({success:true,design},{status:201});
  } catch(err){return failure(err);}
}

function failure(err:unknown){
  const e=err as {status?:number;message?:string};
  const status=err instanceof WorkflowError ? err.status : e.status || 500;
  return NextResponse.json({error:status<500 ? e.message : "Could not access the factory design records. Please retry."},{status});
}
