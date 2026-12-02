import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/utils/roles";
import { pool } from "@/utils/db";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { logAuditEvent } from "@/utils/audit";
import { isValidUUID } from "@/utils/validation";

function getTrustedSiteOrigin(request: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {}
  }
  return request.nextUrl.origin;
}

// GET /api/admin/password-resets - List pending password reset requests
export async function GET() {
  try {
    await requireRole(["admin"]);

    try {
      const { rows } = await pool.query(`
        SELECT r.id, r.user_id, r.email, r.status, r.created_at, r.handled_at,
               p.full_name, p.role, p.is_active
        FROM public.password_reset_requests r
        LEFT JOIN public.profiles p ON p.id = r.user_id
        WHERE r.status = 'pending'
        ORDER BY r.created_at DESC
        LIMIT 50
      `);

      return NextResponse.json({
        success: true,
        requests: rows || [],
      });
    } catch (tableErr: any) {
      // If migration hasn't been applied yet, return empty list cleanly
      if (tableErr?.code === "42P01") {
        return NextResponse.json({ success: true, requests: [], tableMissing: true });
      }
      throw tableErr;
    }
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to load password reset requests" },
      { status }
    );
  }
}

// POST /api/admin/password-resets - Admin approves & dispatches recovery link to customer email
export async function POST(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));
    const { requestId, userId, email } = body;

    let targetEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    let targetUserId = typeof userId === "string" && isValidUUID(userId) ? userId : null;

    if (!targetEmail && targetUserId) {
      const { rows } = await pool.query(
        "SELECT id, email FROM public.profiles WHERE id = $1 LIMIT 1",
        [targetUserId]
      );
      if (rows[0]?.email) {
        targetEmail = rows[0].email.trim().toLowerCase();
      }
    }

    if (!targetEmail || !targetEmail.includes("@")) {
      return NextResponse.json({ error: "A valid user email is required." }, { status: 400 });
    }

    if (!targetUserId) {
      const { rows } = await pool.query(
        "SELECT id FROM public.profiles WHERE LOWER(email) = $1 LIMIT 1",
        [targetEmail]
      );
      targetUserId = rows[0]?.id || null;
    }

    const origin = getTrustedSiteOrigin(request);
    const redirectTo = `${origin}/reset-password`;

    let actionLink: string | null = null;
    let linkWarning: string | null = null;

    // 1. Try generating a direct copyable recovery link if SUPABASE_SERVICE_ROLE_KEY is valid
    try {
      const adminClient = createAdminClient();
      const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
        type: "recovery",
        email: targetEmail,
        options: { redirectTo },
      });

      if (!linkErr && linkData?.properties?.action_link) {
        actionLink = linkData.properties.action_link;
      } else {
        linkWarning = linkErr?.message || "Direct link generation unavailable.";
        console.warn("Admin generateLink unavailable, falling back to resetPasswordForEmail:", linkWarning);
      }
    } catch (linkEx: any) {
      linkWarning = linkEx?.message || "Service role key unavailable.";
      console.warn("Admin generateLink exception, falling back to resetPasswordForEmail:", linkWarning);
    }

    // 2. If direct link generation failed (e.g. invalid/missing SUPABASE_SERVICE_ROLE_KEY),
    // dispatch the official Supabase Auth recovery email using the anon server client
    // so we don't abort with 500 or overwrite an active generateLink recovery token.
    let emailSent = false;
    let emailWarning: string | null = null;
    if (!actionLink) {
      try {
        const supabase = await createClient();
        const { error: mailErr } = await supabase.auth.resetPasswordForEmail(targetEmail, {
          redirectTo,
        });
        if (!mailErr) {
          emailSent = true;
        } else {
          emailWarning = mailErr.message;
        }
      } catch (mailEx: any) {
        emailWarning = mailEx?.message || "Email dispatch failed";
      }
    }

    if (!actionLink && !emailSent) {
      const combinedErr = [linkWarning, emailWarning].filter(Boolean).join(" | ");
      return NextResponse.json(
        {
          error:
            combinedErr ||
            "Unable to send password recovery link. Check SUPABASE_SERVICE_ROLE_KEY and Supabase email settings.",
        },
        { status: 500 }
      );
    }

    // Mark matching pending request(s) as sent
    try {
      if (requestId && isValidUUID(requestId)) {
        await pool.query(
          `UPDATE public.password_reset_requests
           SET status = 'sent', handled_by = $2, handled_at = NOW()
           WHERE id = $1 OR (LOWER(email) = $3 AND status = 'pending')`,
          [requestId, admin.id, targetEmail]
        );
      } else {
        await pool.query(
          `UPDATE public.password_reset_requests
           SET status = 'sent', handled_by = $2, handled_at = NOW()
           WHERE LOWER(email) = $1 AND status = 'pending'`,
          [targetEmail, admin.id]
        );
      }
    } catch {}

    await logAuditEvent({
      actorId: admin.id,
      action: "ADMIN_SEND_PASSWORD_RESET",
      entity: "profiles",
      entityId: targetUserId || targetEmail,
      metadata: { email: targetEmail, emailSent, emailWarning, hasActionLink: Boolean(actionLink), linkWarning },
    });

    return NextResponse.json({
      success: true,
      email: targetEmail,
      actionLink,
      emailSent,
      emailWarning,
      linkWarning,
    });
  } catch (err: any) {
    console.error("Admin password reset error:", err);
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to dispatch password reset link" },
      { status }
    );
  }
}

// PATCH /api/admin/password-resets - Dismiss a pending password reset request
export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireRole(["admin"]);
    const body = await request.json().catch(() => ({}));
    const { requestId } = body;

    if (!requestId || !isValidUUID(requestId)) {
      return NextResponse.json({ error: "Valid requestId is required." }, { status: 400 });
    }

    await pool.query(
      `UPDATE public.password_reset_requests
       SET status = 'dismissed', handled_by = $2, handled_at = NOW()
       WHERE id = $1`,
      [requestId, admin.id]
    );

    return NextResponse.json({ success: true });
  } catch (err: any) {
    const status = err.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to update request" },
      { status }
    );
  }
}
