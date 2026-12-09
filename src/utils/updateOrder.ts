import { NextResponse } from "next/server";
import { requireUser } from "@/utils/roles";
import { isValidUUID } from "@/utils/uuid";
import { executeOrderTransition } from "@/utils/orderWorkflow";
import { logAuditEvent } from "@/utils/audit";

export async function updateOrder(id: string, body: Record<string, string>) {
  try {
    const actor = await requireUser();
    if (!isValidUUID(id)) return NextResponse.json({error:"A valid order ID is required."},{status:400});
    const result = await executeOrderTransition({orderId:id,actorId:actor.id,actorName:actor.full_name,actorRole:actor.role,action:body.action,status:body.status,rejectionReason:body.rejectionReason,paymentProofPath:body.paymentProofPath,expectedProofPath:body.expectedProofPath,note:body.note});
    await logAuditEvent({actorId:actor.id,action:`ORDER_${result.toStatus.toUpperCase()}`,entity:"orders",entityId:id,metadata:{from:result.fromStatus,to:result.toStatus,design:result.syncedDesignId}});
    return NextResponse.json({success:true,order:result.order});
  } catch (err) {
    const e=err as {status?:number;message?:string};
    return NextResponse.json({error:e.status && e.status<500 ? e.message : "Could not update order."},{status:e.status||500});
  }
}
