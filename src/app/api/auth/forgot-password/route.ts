import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/utils/db";
import { checkRateLimit } from "@/utils/rateLimit";
import { notifyAdmins } from "@/utils/notifications";
import { logAuditEvent } from "@/utils/audit";
import { sendAdminPasswordResetAlert } from "@/utils/emailTemplates";
import { z } from "zod";

export async function POST(request: NextRequest) {
  const rl = await checkRateLimit(request, { limit: 5, windowMs: 60000, prefix: "auth:forgot" });
  if (!rl.allowed && rl.response) {
    return rl.response;
  }

  try {
    const body = await request.json().catch(() => ({}));
    const input = z.object({ email: z.string().trim().max(254).pipe(z.email()) }).safeParse(body);
    if (!input.success) {
      return NextResponse.json(
        { error: "A valid email address is required." },
        { status: 400 }
      );
    }

    const trimmedEmail = input.data.email.toLowerCase();

    const acctRl = await checkRateLimit(request, {
      limit: 3,
      windowMs: 60000,
      prefix: "auth:forgot:acct",
      identifier: trimmedEmail,
      accountOnly: true,
    });
    if (!acctRl.allowed && acctRl.response) {
      return acctRl.response;
    }

    const { rows: [profile] } = await pool.query(
      `WITH target AS (
         SELECT p.id, p.full_name, lower(a.email) AS email FROM auth.users a
         JOIN public.profiles p ON p.id = a.id WHERE lower(a.email) = $1 AND p.is_active
       ), queued AS (
         INSERT INTO public.password_reset_requests (user_id, email)
         SELECT id, email FROM target RETURNING user_id
       ) SELECT target.* FROM target JOIN queued ON queued.user_id = target.id`,
      [trimmedEmail]
    );

    if (profile) {
      // In-app notification for all admins
      await notifyAdmins({
        title: "Password Reset Requested",
        body: `${profile.full_name || trimmedEmail} (${trimmedEmail}) requested a password reset link. Review in Users & Staff to send their recovery link.`,
        link: `/admin/users?focus=password-resets&email=${encodeURIComponent(trimmedEmail)}`,
      });

      // Email the admin(s) with a direct link to the queue
      void sendAdminPasswordResetAlert({
        customerName: profile.full_name || trimmedEmail,
        customerEmail: trimmedEmail,
      });

      await logAuditEvent({
        actorId: null,
        action: "AUTH_PASSWORD_RESET_REQUESTED",
        entity: "profiles",
        entityId: profile.id,
        metadata: { email: trimmedEmail },
      });
    }

    return NextResponse.json({
      success: true,
      message:
        "If this email belongs to an active account, an administrator will review your request. Once approved, a single-use link will be sent to that account’s inbox.",
    });
  } catch (err) {
    console.error("Forgot password API error:", err);
    return NextResponse.json(
      { error: "Password recovery service is temporarily unavailable. Please try again." },
      { status: 500 }
    );
  }
}
