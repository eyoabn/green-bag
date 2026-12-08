import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { pool } from "@/utils/db";
import { logAuditEvent } from "@/utils/audit";
import { notifyAdmins, notifyUser } from "@/utils/notifications";
import { isValidUUID } from "@/utils/validation";
import { executeOrderTransition, WorkflowError } from "@/utils/orderWorkflow";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id: orderId } = await params;

    if (!isValidUUID(orderId)) {
      return NextResponse.json({ error: "Invalid order ID format." }, { status: 400 });
    }

    if (user.role === "teacher") {
      return NextResponse.json(
        { error: "Forbidden: Teachers do not manage customer orders." },
        { status: 403 }
      );
    }

    const orderOwnerRes = await pool.query(
      "SELECT id, buyer_id FROM public.orders WHERE id = $1 LIMIT 1",
      [orderId]
    );
    if (orderOwnerRes.rows.length === 0) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (user.role === "customer" && orderOwnerRes.rows[0].buyer_id !== user.id) {
      return NextResponse.json({ error: "Forbidden: You do not own this order." }, { status: 403 });
    }

    const supabase = await createClient();
    const { data: order, error } = await supabase
      .from("orders")
      .select(`
        id, order_number, buyer_id, status, total_price, delivery_address, phone, notes,
        bank_account_id, payment_proof_path, rejection_reason, verified_by, verified_at,
        created_at, updated_at,
        bank_accounts(id, bank_name, account_name, account_number, instructions),
        profiles:buyer_id(id, full_name, email, phone),
        order_items(id, product_id, custom_design_id, quantity, unit_price_snapshot, products(id, name, images, category), designs:custom_design_id(id, title, file_path)),
        order_status_history(id, from_status, to_status, changed_by, note, created_at)
      `)
      .eq("id", orderId)
      .maybeSingle();

    if (error || !order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const history = (order.order_status_history || []).sort(
      (a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    return NextResponse.json({
      success: true,
      order: {
        ...order,
        order_status_history: history,
      },
    });
  } catch (err: any) {
    console.error("Retrieve order error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to retrieve order" },
      { status }
    );
  }
}

// PATCH /api/orders/[id] - Update order status (Approve, Reject, Advance, Cancel, Upload Proof)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUser();
    const { id: orderId } = await params;

    if (!isValidUUID(orderId)) {
      return NextResponse.json({ error: "Invalid order ID format." }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const { action, status, rejectionReason, paymentProofPath, note } = body;

    const result = await executeOrderTransition({
      orderId,
      actorId: user.id,
      actorRole: user.role,
      actorName: user.full_name,
      action,
      status,
      rejectionReason,
      paymentProofPath,
      note,
    });

    for (const notif of result.notifications) {
      if (notif.target === "admins") {
        await notifyAdmins({ title: notif.title, body: notif.body, link: notif.link });
      } else if (notif.userId) {
        await notifyUser({ userId: notif.userId, title: notif.title, body: notif.body, link: notif.link });
      }
    }

    await logAuditEvent({
      actorId: user.id,
      action: `ORDER_${result.toStatus.toUpperCase()}`,
      entity: "orders",
      entityId: orderId,
      metadata: {
        from: result.fromStatus,
        to: result.toStatus,
        rejectionReason: result.rejectionReason,
        syncedDesignId: result.syncedDesignId,
      },
    });

    return NextResponse.json({ success: true, order: result.order });
  } catch (err: any) {
    console.error("Update order detail error:", err);
    const status = err instanceof WorkflowError ? err.status : err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to update order" },
      { status }
    );
  }
}
