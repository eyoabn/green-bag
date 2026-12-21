"use client";

/**
 * Detects when Supabase sends a recovery token as a hash fragment to the homepage
 * (which happens when the redirect_to URL is not on the Supabase allowlist).
 * Silently redirects to /reset-password preserving the query string so the
 * reset-password page can handle the PKCE exchange.
 */
import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";

export default function AuthHashHandler() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (typeof window === "undefined") return;

    const hash = window.location.hash;
    if (!hash) return;

    // Parse hash fragment key=value pairs
    const params = new URLSearchParams(hash.replace(/^#/, ""));
    const type = params.get("type");
    const accessToken = params.get("access_token");
    const code = params.get("code");

    // Handle Supabase implicit-flow recovery links landing on the wrong page
    if ((type === "recovery" || (accessToken && params.has("token_type"))) && pathname !== "/reset-password") {
      // Convert hash params to a query string on /reset-password
      // The reset-password page already handles stripping the hash safely
      const target = new URL("/reset-password", window.location.origin);
      // Pass along everything Supabase put in the hash as search params
      params.forEach((value, key) => target.searchParams.set(key, value));
      window.history.replaceState(null, "", window.location.pathname); // clean current page URL
      router.replace(target.pathname + target.search);
      return;
    }

    // Handle PKCE code flow arriving at wrong page (code + no flow param)
    if (code && !accessToken && pathname !== "/reset-password") {
      const target = new URL("/reset-password", window.location.origin);
      target.searchParams.set("code", code);
      if (params.get("flow")) target.searchParams.set("flow", params.get("flow")!);
      window.history.replaceState(null, "", window.location.pathname);
      router.replace(target.pathname + target.search);
    }
  }, [pathname, router]);

  return null;
}
