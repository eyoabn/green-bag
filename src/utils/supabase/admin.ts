import { createClient } from "@supabase/supabase-js";

/**
 * Server-only Supabase Admin client using the service role key.
 * NEVER expose this to the browser. Only import in API routes / server actions.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. " +
        "Ensure SUPABASE_SERVICE_ROLE_KEY is set as a server-only env var."
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
