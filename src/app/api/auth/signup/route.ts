import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { checkRateLimit } from "@/utils/rateLimit";
import { SignupSchema } from "@/utils/validation";

export async function POST(request: NextRequest) {
  const rl = await checkRateLimit(request, { limit: 10, windowMs: 60000, prefix: "auth:signup" });
  if (!rl.allowed && rl.response) {
    return rl.response;
  }

  try {
    const rawBody = await request.json().catch(() => ({}));
    const parseRes = SignupSchema.safeParse(rawBody);
    if (!parseRes.success) {
      return NextResponse.json(
        { error: parseRes.error.issues[0]?.message || "Invalid registration details." },
        { status: 400 }
      );
    }
    const { email, password, fullName, phone } = parseRes.data;

    const trimmedEmail = email.trim().toLowerCase();
    const displayName = (fullName && fullName.trim()) || trimmedEmail.split("@")[0];
    const phoneNum = (phone && phone.trim()) || "";

    let userId: string | null = null;
    let adminFallbackNeeded = false;

    if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      const admin = createAdminClient();
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: trimmedEmail,
        password: String(password),
        email_confirm: true,
        user_metadata: {
          full_name: displayName,
          phone: phoneNum,
          role: "customer",
        },
      });

      if (createError || !created?.user) {
        const msg = (createError?.message || "").toLowerCase();
        if (msg.includes("already registered") || msg.includes("already exists") || msg.includes("duplicate")) {
          return NextResponse.json(
            { error: "An account with this email address already exists. Please sign in." },
            { status: 400 }
          );
        }
        console.warn("Signup admin.createUser failed, falling back to standard signUp:", createError?.message);
        adminFallbackNeeded = true;
      } else {
        userId = created.user.id;
      }
    } else {
      adminFallbackNeeded = true;
    }

    const supabase = await createClient();

    if (adminFallbackNeeded) {
      const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password: String(password),
        options: {
          data: {
            full_name: displayName,
            phone: phoneNum,
          },
        },
      });

      if (signUpError || !signUpData?.user) {
        const msg = (signUpError?.message || "").toLowerCase();
        if (msg.includes("already registered") || msg.includes("already exists") || msg.includes("duplicate")) {
          return NextResponse.json(
            { error: "An account with this email address already exists. Please sign in." },
            { status: 400 }
          );
        }
        console.error("Signup supabase.auth.signUp error:", signUpError?.message);
        return NextResponse.json(
          { error: signUpError?.message || "Unable to complete registration. Please try again." },
          { status: signUpError?.status && signUpError.status < 500 ? signUpError.status : 500 }
        );
      }

      if (!signUpData.session) {
        return NextResponse.json({
          success: true,
          requiresEmailConfirmation: true,
          message: "Account created! Please check your email to confirm your account before signing in.",
        });
      }

      return NextResponse.json({
        success: true,
        user: {
          id: signUpData.user.id,
          email: trimmedEmail,
          full_name: displayName,
          phone: phoneNum,
          role: "customer",
        },
      });
    }

    await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password: String(password),
    });

    return NextResponse.json({
      success: true,
      user: {
        id: userId,
        email: trimmedEmail,
        full_name: displayName,
        phone: phoneNum,
        role: "customer",
      },
    });
  } catch (err: any) {
    console.error("Signup API error:", err);
    return NextResponse.json(
      { error: "Unable to complete registration. Please try again." },
      { status: 500 }
    );
  }
}
