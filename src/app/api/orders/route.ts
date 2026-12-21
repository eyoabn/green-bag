import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, requireRole } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { pool } from "@/utils/db";
import { checkRateLimit } from "@/utils/rateLimit";
import { notifyUser } from "@/utils/notifications";
import { logAuditEvent } from "@/utils/audit";
import { updateOrder } from "@/utils/updateOrder";

export async function GET(request: NextRequest) {
  try {
    const user = await requireUser();
    const sb = await createClient();
    const q = request.nextUrl.searchParams;
    const page = Math.max(1, parseInt(q.get("page") || "1") || 1);
    const pageSize = Math.min(200, Math.max(1, parseInt(q.get("pageSize") || q.get("limit") || "100") || 100));
    if (user.role === "teacher") return NextResponse.json({success:true,orders:[],totalCount:0,page,pageSize});
    let query = sb.from("orders").select(`id,order_number,buyer_id,status,total_price,delivery_address,phone,notes,bank_account_id,payment_reference,payment_proof_path,rejection_reason,verified_by,verified_at,created_at,updated_at,
      bank_accounts(id,bank_name,account_name,account_number,instructions),profiles:buyer_id(id,full_name,email,phone),
      order_items(id,product_id,custom_design_id,quantity,unit_price_snapshot,products(id,name,images,category),designs:custom_design_id(id,title,specs_json,file_path))`, {count:"exact"});
    if (user.role !== "admin" || q.get("scope") === "mine") query = query.eq("buyer_id", user.id);
    const status = q.get("status");
    if (status && status !== "all") query = query.eq("status", status === "pending" ? "pending_verification" : status);
    const {data,error,count} = await query.order("created_at",{ascending:false}).range((page-1)*pageSize,page*pageSize-1);
    if (error) throw error;
    return NextResponse.json({success:true,orders:data,totalCount:count,page,pageSize},{headers:{"Cache-Control":"private, no-store","Vary":"Cookie"}});
  } catch (e) { return failure(e,"Could not load orders."); }
}

// Walk-in stock sales are recorded by staff. Customer manufacturing orders originate from reviewed designs.
const stockOrder = z.object({buyerId:z.string().uuid(),items:z.array(z.object({productId:z.string().uuid(),quantity:z.number().int().min(1).max(10000)})).min(1).max(100),bankAccountId:z.string().uuid(),deliveryAddress:z.string().trim().min(5).max(500),phone:z.string().trim().min(6).max(30),notes:z.string().max(1000).optional()});
export async function POST(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const limit = await checkRateLimit(request,{limit:15,windowMs:60000,prefix:"orders:create"});
    if (limit.response) return limit.response;
    const parsed = stockOrder.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({error:parsed.error.issues[0].message},{status:400});
    const b=parsed.data;
    const {rows} = await pool.query(`SELECT public.create_order_atomic($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) AS result`,[b.buyerId,b.bankAccountId,b.deliveryAddress,b.phone,b.notes||"","",JSON.stringify(b.items),admin.id,"Stock order recorded by staff."]);
    const result=rows[0].result;
    await logAuditEvent({actorId:admin.id,action:"ORDER_CREATED_ON_BEHALF",entity:"orders",entityId:result.order_id});
    await notifyUser({userId:b.buyerId,title:`Stock order ${result.order_number}`,body:"The factory recorded a stock order for you.",link:`/dashboard/orders/${result.order_id}`});
    const { notifyAdmins } = await import("@/utils/notifications");
    await notifyAdmins({title:`New Stock Order: ${result.order_number}`,body:`Admin ${admin.full_name||admin.id} created stock order ${result.order_number} for a customer. Total: ${Number(result.total_price).toLocaleString()} ETB.`,link:`/admin/orders?id=${result.order_id}`});
    return NextResponse.json({success:true,orderNumber:result.order_number,totalPrice:Number(result.total_price),order:{id:result.order_id,order_number:result.order_number,total_price:result.total_price,status:result.status}});
  } catch (e) { return failure(e,"Could not create the stock order."); }
}

export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(()=>({}));
  return updateOrder(body?.orderId, body);
}

function failure(err: unknown, fallback: string) {
  const e=err as {status?:number;code?:string;message?:string};
  const status=e.status || (e.code === "P0001" ? 400 : 500);
  return NextResponse.json({error:status<500 ? e.message || fallback : fallback},{status});
}
