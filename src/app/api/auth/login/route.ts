import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { checkRateLimit } from "@/utils/rateLimit";
import { LoginSchema, fieldMessages } from "@/utils/validation";
import { activeProfile } from "@/utils/activeProfile";
import { logAuditEvent } from "@/utils/audit";

export async function POST(request: NextRequest) {
  // Per-IP rate limit protection
  const rl = await checkRateLimit(request, { limit: 20, windowMs: 60000, prefix: "auth:login" });
  if (!rl.allowed && rl.response) {
    return rl.response;
  }

  try {
    const rawBody = await request.json().catch(() => ({}));
    const parseRes = LoginSchema.safeParse(rawBody);
    if (!parseRes.success) {
      return NextResponse.json({ error: "Check your email and password.", fields:fieldMessages(parseRes.error.issues) }, { status: 400 });
    }
    const { email, password } = parseRes.data;
    const trimmedEmail = email.trim().toLowerCase();

    // Per-account rate limit to block distributed brute-force attacks
    const acctRl = await checkRateLimit(request, {
      limit: 15,
      windowMs: 60000,
      prefix: "auth:login:acct",
      identifier: trimmedEmail,
      accountOnly: true,
    });
    if (!acctRl.allowed && acctRl.response) {
      return acctRl.response;
    }

    const supabase = await createClient();

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password: String(password),
    });

    if (authError || !authData.user || !authData.session) {
      await logAuditEvent({
        actorId: null,
        action: "AUTH_LOGIN_FAILED",
        entity: "auth",
        metadata: {
          email: trimmedEmail,
          error: authError?.message || "Unknown credentials failure",
        },
      });

      const isFetchFailed = (authError?.status ?? 0) >= 500 || authError?.message?.toLowerCase().includes("fetch failed");
      const errorMessage = isFetchFailed
        ? "Unable to reach authentication service. Please try again shortly."
        : authError?.code === "email_not_confirmed" ? "Confirm your email using the link in your inbox, then sign in." : authError?.status === 429 ? "Too many attempts. Please wait and try again." : "The email or password is incorrect.";

      return NextResponse.json(
        { error: errorMessage },
        { status: isFetchFailed ? 503 : authError?.status === 429 ? 429 : 401 }
      );
    }

    const profile = await activeProfile(supabase,authData.user);
    if (!profile.ok) return NextResponse.json({error:profile.error},{status:profile.status});
    return NextResponse.json({success:true,user:profile.user},{headers:{"Cache-Control":"private, no-store"}});
  } catch (err: any) {
    console.error("Login API error:", err);
    return NextResponse.json({ error: "Authentication service temporarily unavailable." }, { status: 500 });
  }
}
