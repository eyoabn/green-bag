import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { checkRateLimit } from "@/utils/rateLimit";
import { fieldMessages, SignupSchema, sanitizeRelativeRedirect } from "@/utils/validation";
import { activeProfile } from "@/utils/activeProfile";
import { trustedSiteOrigin } from '@/utils/siteOrigin';
import { sendWelcomeEmail } from "@/utils/emailTemplates";

export async function POST(request: NextRequest) {
  const rl = await checkRateLimit(request, {limit:10,windowMs:60000,prefix:"auth:signup"});
  if (rl.response) return rl.response;
  const body = await request.json().catch(() => null);
  const input = SignupSchema.safeParse(body);
  if (!input.success) return NextResponse.json({error:"Check the highlighted fields.",fields:fieldMessages(input.error.issues)},{status:400});
  const {email,password,fullName,phone} = input.data;
  try {
    const client = await createClient();
    // Public registration must respect the project's email policy. Staff provisioning is separate.
    const site = trustedSiteOrigin();
    const redirect = site ? new URL("/auth/confirmed", site) : null;
    if (redirect) redirect.searchParams.set("returnTo",sanitizeRelativeRedirect(body.returnTo,"/dashboard"));
    const {data,error} = await client.auth.signUp({email,password,options:{data:{full_name:fullName,phone:phone || ""},
      ...(redirect ? { emailRedirectTo:redirect.href } : {})}});
    if (error) {
      if (error.code === "user_already_exists" || error.code === "email_exists") return NextResponse.json({error:"Use the sign-in link for an existing account.",fields:{email:"This email is already registered. Sign in or reset your password."}},{status:409});
      if (error.code === "weak_password") return NextResponse.json({error:"Choose a stronger password.",fields:{password:error.message}},{status:422});
      if (error.status === 429) return NextResponse.json({error:"Please wait before requesting another confirmation email."},{status:429});
      return NextResponse.json({error:"Registration is temporarily unavailable. Please try again."},{status:503});
    }
    if (!data.user) return NextResponse.json({error:"Registration could not be confirmed. Please try again."},{status:503});
    if (!data.session) return NextResponse.json({success:true,requiresEmailConfirmation:true,message:"Check your inbox. If this address is new, confirm it using the email link, then sign in. If you already have an account, sign in directly."});
    const profile = await activeProfile(client,data.user);
    if (profile.ok) {
      void sendWelcomeEmail(data.user.id, fullName);
    }
    return profile.ok ? NextResponse.json({success:true,user:profile.user},{headers:{"Cache-Control":"private, no-store"}}) : NextResponse.json({error:profile.error},{status:profile.status});
  } catch { return NextResponse.json({error:"Could not reach the registration service. Please try again."},{status:503}); }
}
