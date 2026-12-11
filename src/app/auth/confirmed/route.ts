import { NextRequest, NextResponse } from "next/server";
import { sanitizeRelativeRedirect } from "@/utils/validation";
import { trustedSiteOrigin } from '@/utils/siteOrigin';

// The provider verifies the email. Start a fresh, explicit password sign-in on this device.
export function GET(request: NextRequest) {
  const url = new URL("/login",trustedSiteOrigin() || request.url);
  url.searchParams.set("returnTo",sanitizeRelativeRedirect(request.nextUrl.searchParams.get("returnTo"),"/dashboard"));
  url.searchParams.set("confirmation", request.nextUrl.searchParams.has("error") ? "expired" : "complete");
  const response = NextResponse.redirect(url,303);
  response.headers.set("Cache-Control","private, no-store");
  response.headers.set("Referrer-Policy","no-referrer");
  return response;
}
