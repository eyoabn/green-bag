import { NextRequest, NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { sanitizeRelativeRedirect } from "@/utils/validation";
import { trustedSiteOrigin } from "@/utils/siteOrigin";

// Confirm email via PKCE code or token_hash when provided by Supabase so the user lands directly inside the site.
export async function GET(request: NextRequest) {
  const origin = trustedSiteOrigin() || request.url;
  const search = request.nextUrl.searchParams;
  const returnTo = sanitizeRelativeRedirect(search.get("returnTo"), "/dashboard");
  const code = search.get("code");
  const tokenHash = search.get("token_hash");
  const type = search.get("type") as EmailOtpType | null;

  if (!search.has("error") && (code || (tokenHash && type))) {
    try {
      const supabase = await createClient();
      const authResult = code
        ? await supabase.auth.exchangeCodeForSession(code)
        : await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: type! });

      if (!authResult.error && authResult.data?.session) {
        const direct = new URL(returnTo, origin);
        const res = NextResponse.redirect(direct, 303);
        res.headers.set("Cache-Control", "private, no-store");
        res.headers.set("Referrer-Policy", "no-referrer");
        return res;
      }
    } catch {
      // Fall back to explicit sign-in screen below
    }
  }

  const url = new URL("/login", origin);
  url.searchParams.set("returnTo", returnTo);
  url.searchParams.set("confirmation", search.has("error") ? "expired" : "complete");
  const response = NextResponse.redirect(url, 303);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
