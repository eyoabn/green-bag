import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { pool } from "@/utils/db";
import { logAuditEvent } from "@/utils/audit";
import { notifyAdmins, notifyUser } from "@/utils/notifications";
import { isValidUUID } from "@/utils/validation";
import { executeDesignTransition, WorkflowError } from "@/utils/orderWorkflow";

// GET /api/designs/[id] - Fetch single design with full specifications & manufacturing telemetry
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!isValidUUID(id)) {
      return NextResponse.json({ error: "Invalid design ID format." }, { status: 400 });
    }

    const user = await requireUser();

    const { rows: designRows } = await pool.query(
      "SELECT id, submitted_by FROM public.designs WHERE id = $1",
      [id]
    );
    if (designRows.length === 0) {
      return NextResponse.json({ error: "Design request not found." }, { status: 404 });
    }

    if (user.role !== "admin" && designRows[0].submitted_by !== user.id) {
      return NextResponse.json(
        { error: "Access denied: You cannot view another customer's design." },
        { status: 403 }
      );
    }

    const supabase = await createClient();

    const { data: design, error } = await supabase
      .from("designs")
      .select(`
        id, submitted_by, title, file_path, description, quantity, dimensions, gsm, handle_type, print_finish, urgency, specs_json, admin_reply, quoted_price, status, linked_order_id, created_at, updated_at,
        profiles:submitted_by(id, full_name, email, phone)
      `)
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    if (!design) {
      return NextResponse.json({ error: "Design request not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, design });
  } catch (err: any) {
    console.error("GET /api/designs/[id] error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to load design" },
      { status }
    );
  }
}

// PATCH /api/designs/[id] - Update status, quote price, accept quote, submit payment, resubmit, or advance manufacturing
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    if (!isValidUUID(id)) {
      return NextResponse.json({ error: "Invalid design ID format." }, { status: 400 });
    }

    const user = await requireUser();
    const body = await request.json().catch(() => ({}));

    // Determine normalized workflow action
    let action = typeof body.action === "string" ? body.action.trim() : "";
    if (!action) {
      if (user.role === "customer") {
        if (body.status === "accepted") action = "accept";
        else if (body.status === "declined") action = "decline";
      } else if (user.role === "admin") {
        action = "admin_note_update";
      }
    }

    if (user.role !== "admin" && (body.quoted_price !== undefined || body.status === "quoted")) {
      return NextResponse.json(
        { error: "Customers cannot set or modify quoted prices. Only administrators can quote prices." },
        { status: 403 }
      );
    }

    const result = await executeDesignTransition({
      designId: id,
      actorId: user.id,
      actorRole: user.role,
      actorName: user.full_name,
      actorPhone: user.phone,
      actorEmail: user.email,
      action,
      payload: body,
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
      action: "UPDATE_DESIGN",
      entity: "designs",
      entityId: id,
      metadata: result.auditMetadata,
    });

    return NextResponse.json({
      success: true,
      design: result.design,
      ...(result.order ? { order: result.order } : {}),
    });
  } catch (err: any) {
    console.error("PATCH /api/designs/[id] error:", err);
    const status = err instanceof WorkflowError ? err.status : err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to update design" },
      { status }
    );
  }
}
