import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole, AuthError } from "@/utils/roles";
import { pool } from "@/utils/db";
import { logAuditEvent } from "@/utils/audit";
import { RecoveryError, sendRecoveryEmail } from "@/utils/passwordRecovery";

const targetSchema = z.union([z.strictObject({ requestId: z.uuid() }), z.strictObject({ userId: z.uuid() })]);

function failure(error: unknown, fallback: string) {
  if (error instanceof AuthError || error instanceof RecoveryError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return NextResponse.json({ error: fallback }, { status: 503 });
}

export async function GET() {
  try {
    await requireRole(["admin"]);
    const { rows } = await pool.query(`SELECT r.id, r.user_id, r.email, r.created_at, p.full_name
      FROM public.password_reset_requests r LEFT JOIN public.profiles p ON p.id = r.user_id
      WHERE r.status = 'pending' ORDER BY r.created_at DESC LIMIT 50`);
    return NextResponse.json({ success: true, requests: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error, "Failed to load password reset requests."); }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const target = targetSchema.safeParse(await request.json().catch(() => null));
    if (!target.success) return NextResponse.json({ error: "Select one pending request or user." }, { status: 400 });
    const account = await sendRecoveryEmail(target.data, admin.id);
    await logAuditEvent({ actorId: admin.id, action: "ADMIN_SEND_PASSWORD_RESET", entity: "profiles", entityId: account.id });
    return NextResponse.json({ success: true, email: account.email }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return failure(error, "Unable to dispatch the reset email. Check recovery configuration and retry."); }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const target = z.object({ requestId: z.uuid() }).safeParse(await request.json().catch(() => null));
    if (!target.success) return NextResponse.json({ error: "Select a pending request." }, { status: 400 });
    const result = await pool.query(`UPDATE public.password_reset_requests SET status = 'dismissed', handled_by = $2, handled_at = now()
      WHERE id = $1 AND status = 'pending'`, [target.data.requestId, admin.id]);
    if (!result.rowCount) return NextResponse.json({ error: "This request is no longer pending." }, { status: 409 });
    return NextResponse.json({ success: true });
  } catch (error) { return failure(error, "Failed to dismiss the reset request."); }
}
