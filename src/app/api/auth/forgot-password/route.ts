import { NextRequest, NextResponse } from "next/server";
import { pool } from "@/utils/db";
import { checkRateLimit } from "@/utils/rateLimit";
import { notifyAdmins } from "@/utils/notifications";
import { logAuditEvent } from "@/utils/audit";

export async function POST(request: NextRequest) {
  const rl = await checkRateLimit(request, { limit: 5, windowMs: 60000, prefix: "auth:forgot" });
  if (!rl.allowed && rl.response) {
    return rl.response;
  }

  try {
    const body = await request.json().catch(() => ({}));
    const { email } = body;

    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json(
        { error: "A valid email address is required." },
        { status: 400 }
      );
    }

    const trimmedEmail = email.trim().toLowerCase();

    const acctRl = await checkRateLimit(request, {
      limit: 3,
      windowMs: 60000,
      prefix: "auth:forgot:acct",
      identifier: trimmedEmail,
    });
    if (!acctRl.allowed && acctRl.response) {
      return acctRl.response;
    }

    // Look up matching active profile (never leak existence to caller)
    const { rows: profRows } = await pool.query(
      `SELECT id, full_name, email, is_active
       FROM public.profiles
       WHERE LOWER(email) = $1
       LIMIT 1`,
      [trimmedEmail]
    );

    const profile = profRows[0];
    if (profile && profile.is_active !== false) {
      try {
        await pool.query(
          `INSERT INTO public.password_reset_requests (user_id, email, status)
           VALUES ($1, $2, 'pending')`,
          [profile.id, trimmedEmail]
        );
      } catch (tableErr) {
        // Fallback if migration hasn't been applied yet: admin still receives notification
        console.warn("password_reset_requests insert skipped:", tableErr);
      }

      await notifyAdmins({
        title: "Password Reset Requested",
        body: `${profile.full_name || trimmedEmail} (${trimmedEmail}) requested a password reset link. Review in Users & Staff to send their recovery link.`,
        link: `/admin/users?focus=password-resets&email=${encodeURIComponent(trimmedEmail)}`,
      });

      await logAuditEvent({
        actorId: profile.id,
        action: "AUTH_PASSWORD_RESET_REQUESTED",
        entity: "profiles",
        entityId: profile.id,
        metadata: { email: trimmedEmail },
      });
    }

    return NextResponse.json({
      success: true,
      message:
        "If an account exists for this email, your password reset request has been forwarded to an administrator. Once approved, the reset link will be sent to your email.",
    });
  } catch (err: any) {
    console.error("Forgot password API error:", err);
    return NextResponse.json(
      { error: "Password recovery service is temporarily unavailable. Please try again." },
      { status: 500 }
    );
  }
}
