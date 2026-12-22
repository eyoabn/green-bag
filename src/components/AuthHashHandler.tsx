"use client";

/**
 * Detects when Supabase sends a recovery/magic-link token as a hash fragment
 * (implicit-flow fallback). This happens when Supabase ignores the PKCE
 * redirect_to and falls back to: http://localhost:3000/#access_token=...&type=recovery
 *
 * Strategy: use window.location.replace() (hard redirect, no history entry)
 * so the browser fully navigates to /reset-password with the token in the
 * query string. The reset-password page then handles the implicit-flow token.
 */
import { useEffect } from "react";
import { usePathname } from "next/navigation";

export default function AuthHashHandler() {
  const pathname = usePathname();

  useEffect(() => {
    // Must be client-side
    if (typeof window === "undefined") return;

    const hash = window.location.hash;
    if (!hash || hash === "#") return;

    // Parse key=value pairs from the hash fragment
    const raw = hash.startsWith("#") ? hash.slice(1) : hash;
    const params = new URLSearchParams(raw);

    const type = params.get("type");
    const accessToken = params.get("access_token");
    const tokenType = params.get("token_type");
    const code = params.get("code");

    const isRecovery =
      type === "recovery" ||
      (accessToken && (tokenType === "bearer" || params.has("refresh_token")));

    if (isRecovery && pathname !== "/reset-password") {
      // Build the full target URL with all params as query string
      const target = new URL("/reset-password", window.location.origin);
      params.forEach((value, key) => target.searchParams.set(key, value));

      // Hard-replace so the browser fully navigates (not a SPA transition)
      // This clears the hash from history and loads the reset page cleanly.
      window.location.replace(target.toString());
      return;
    }

    // Also handle a bare PKCE ?code= arriving as a hash on the wrong page
    if (code && !accessToken && pathname !== "/reset-password") {
      const target = new URL("/reset-password", window.location.origin);
      target.searchParams.set("code", code);
      const flow = params.get("flow");
      if (flow) target.searchParams.set("flow", flow);
      window.location.replace(target.toString());
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Run once on mount — hash is available immediately

  return null;
}
