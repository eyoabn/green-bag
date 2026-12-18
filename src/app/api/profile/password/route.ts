import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/utils/roles";
import { createClient } from "@/utils/supabase/server";
import { checkRateLimit } from "@/utils/rateLimit";
import { logAuditEvent } from "@/utils/audit";

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newPassword: z
      .string()
      .min(8, "New password must be at least 8 characters.")
      .max(128, "New password must be 128 characters or fewer."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "New password and confirmation do not match.",
    path: ["confirmPassword"],
  })
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "New password must be different from your current password.",
    path: ["newPassword"],
  });

export async function POST(request: NextRequest) {
  try {
    const user = await requireUser();
    const limit = await checkRateLimit(request, {
      limit: 8,
      windowMs: 60000,
      prefix: "profile:password",
    });
    if (!limit.allowed && limit.response) return limit.response;

    const body = await request.json().catch(() => ({}));
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid password input." },
        { status: 400 }
      );
    }

    const { currentPassword, newPassword } = parsed.data;
    const supabase = await createClient();

    // Verify current password using the active Supabase server client
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInErr) {
      return NextResponse.json(
        {
          error:
            signInErr.status === 400 || signInErr.message?.toLowerCase().includes("invalid login")
              ? "Current password is incorrect."
              : signInErr.message || "Could not verify current password.",
        },
        { status: 400 }
      );
    }

    const { error: updateErr } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (updateErr) {
      return NextResponse.json(
        { error: updateErr.message || "Failed to update password." },
        { status: 500 }
      );
    }

    await logAuditEvent({
      actorId: user.id,
      action: "PROFILE_PASSWORD_CHANGED",
      entity: "profiles",
      entityId: user.id,
    });

    return NextResponse.json(
      { success: true, message: "Password updated successfully." },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: any) {
    const status = err?.status || 500;
    return NextResponse.json(
      { error: status < 500 ? err.message : "Failed to change password." },
      { status }
    );
  }
}
