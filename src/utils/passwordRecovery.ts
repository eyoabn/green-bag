import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "@/utils/db";
import { trustedSiteOrigin } from '@/utils/siteOrigin';

export class RecoveryError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

const invalidLink = () => new RecoveryError("This reset link is invalid, expired, or already used. Please request a new one.", 401);
const digest = (value: string) => createHash("sha256").update(value).digest("base64url");

function resetUrl(id: string) {
  const origin=trustedSiteOrigin();
  if (!origin) throw new RecoveryError("Set NEXT_PUBLIC_SITE_URL to the storefront origin before sending reset emails.", 503);
  const url = new URL("/reset-password", origin);
  url.searchParams.set("flow", id);
  return url.toString();
}

// Call Supabase Auth with explicit credentials only. In particular, never load
// an SSR/client session, set a browser cookie, or use the admin's access token.
async function authRequest(path: string, body: Record<string, string>, accessToken?: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Missing Supabase Auth configuration");
  return fetch(`${url.replace(/\/$/, "")}/auth/v1/${path}`, {
    method: accessToken ? "PUT" : "POST",
    headers: { apikey: key, Authorization: `Bearer ${accessToken || key}`, "Content-Type": "application/json", "X-Supabase-Api-Version": "2024-01-01" },
    body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
  });
}

async function transaction<T>(work: (db: PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally { db.release(); }
}

export type ResetTarget = { requestId: string } | { userId: string };

export function sendRecoveryEmail(target: ResetTarget, adminId: string) {
  return transaction(async (db) => {
    const queued = "requestId" in target;
    const { rows: [account] } = await db.query<{ id: string; email: string }>(`
      SELECT p.id, lower(a.email) AS email FROM public.profiles p JOIN auth.users a ON a.id = p.id
      ${queued ? "JOIN public.password_reset_requests r ON r.user_id = p.id" : ""}
      WHERE p.is_active AND ${queued ? "r.id = $1 AND r.status = 'pending' AND lower(r.email) = lower(a.email) FOR UPDATE OF r" : "p.id = $1 AND lower(a.email) = lower(p.email)"}`,
      [queued ? target.requestId : target.userId]);
    if (!account) throw new RecoveryError("The account or pending request is no longer eligible for this email. Refresh the list.", 409);

    const flow = randomUUID();
    const verifier = randomBytes(32).toString("base64url");
    const redirectTo = resetUrl(flow);
    // Lock the queue before the exchange row for both entry points. This only
    // becomes visible if the provider accepts the email and the transaction commits.
    await db.query(`UPDATE public.password_reset_requests SET status = 'sent', handled_at = now(), handled_by = $1
      WHERE user_id = $2 AND lower(email) = $3 AND status = 'pending'${queued ? " AND id = $4" : ""}`,
      queued ? [adminId, account.id, account.email, target.requestId] : [adminId, account.id, account.email]);
    await db.query("DELETE FROM private.password_recovery_flows WHERE expires_at <= now()");
    await db.query(`INSERT INTO private.password_recovery_flows (id, user_id, email, verifier, expires_at)
      VALUES ($1, $2, $3, $4, now() + interval '1 hour') ON CONFLICT (user_id) DO UPDATE SET
      id = excluded.id, email = excluded.email, verifier = excluded.verifier, expires_at = excluded.expires_at,
      code_digest = NULL, retry_token = NULL`, [flow, account.id, account.email, verifier]);

    const sent = await authRequest(`recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
      email: account.email, code_challenge: digest(verifier), code_challenge_method: "s256",
    });
    if (!sent.ok) throw new RecoveryError(sent.status === 429 ? "The mail provider is rate limiting requests. Please wait and retry." : "The mail provider could not send the reset email. Please retry.", sent.status === 429 ? 429 : 502);

    return account;
  });
}

export async function completeRecovery(flow: string | null, code: string, password: string) {
  // Fast path: if the caller passes a JWT access_token directly (Supabase implicit-flow
  // recovery token forwarded from the hash fragment), use it directly as a bearer token
  // to call /auth/v1/user and update the password.
  // A JWT has three base64url segments separated by dots; a PKCE code does not.
  const isJwt = !flow && /^[A-Za-z0-9\-_]{20,}\.[A-Za-z0-9\-_]{20,}\.[A-Za-z0-9\-_]{20,}$/.test(code);
  if (isJwt) {
    // Verify this is a Supabase-issued token for our project before using it
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
    if (!url) throw new RecoveryError("Supabase is not configured.", 503);

    // Use the access token to update the password via the user endpoint
    const updated = await authRequest("user", { password }, code).catch(() => null);
    if (!updated) throw new RecoveryError("Could not reach the recovery service. Please try again.", 503);
    if (updated.status >= 500) throw new RecoveryError("Could not confirm the password update. Try again shortly.", 503);
    if (updated.status === 401 || updated.status === 403) {
      throw new RecoveryError("This reset link has expired or already been used. Please request a new one.", 401);
    }
    if (!updated.ok) {
      const reason = await updated.json().catch(() => ({}));
      if (reason.code === "same_password") throw new RecoveryError("Choose a password different from your current one.", 422);
      throw new RecoveryError("That password was not accepted. Try a stronger password.", 422);
    }
    // Extract user id from JWT payload for the audit log
    try {
      const payload = JSON.parse(Buffer.from(code.split(".")[1], "base64url").toString("utf8"));
      return payload.sub as string;
    } catch {
      return "unknown";
    }
  }

  const result = await transaction(async (db) => {
    const codeDigest = digest(code);
    let row: any = null;
    let token: string | null = null;

    if (flow) {
      const { rows: [found] } = await db.query(`SELECT f.* FROM private.password_recovery_flows f
        JOIN public.profiles p ON p.id = f.user_id JOIN auth.users a ON a.id = p.id
        WHERE f.id = $1 AND f.expires_at > now() AND p.is_active AND lower(a.email) = f.email
        FOR UPDATE OF f`, [flow]);
      row = found;
      if (!row) throw invalidLink();

      if (row.verifier) {
        const exchange = await authRequest("token?grant_type=pkce", { auth_code: code, code_verifier: row.verifier });
        if (exchange.status >= 500) throw new RecoveryError("The recovery service is unavailable. Please try again.", 503);
        if (!exchange.ok) throw invalidLink();
        const session = await exchange.json();
        if (!session.access_token || session.user?.id !== row.user_id || session.user.email?.toLowerCase() !== row.email) throw invalidLink();
        token = session.access_token;
        await db.query(`UPDATE private.password_recovery_flows SET verifier = NULL, code_digest = $2, retry_token = $3,
          expires_at = least(expires_at, now() + interval '5 minutes') WHERE id = $1`, [row.id, codeDigest, token]);
      } else {
        if (row.code_digest !== codeDigest) throw invalidLink();
        token = row.retry_token;
      }
    } else {
      // Fallback when Supabase strips redirect_to and lands on /?code=... without flow param
      const { rows: candidates } = await db.query(`SELECT f.* FROM private.password_recovery_flows f
        JOIN public.profiles p ON p.id = f.user_id JOIN auth.users a ON a.id = p.id
        WHERE f.expires_at > now() AND p.is_active AND lower(a.email) = f.email
        ORDER BY f.expires_at DESC LIMIT 10 FOR UPDATE OF f`);

      for (const cand of candidates) {
        if (!cand.verifier && cand.code_digest === codeDigest) {
          row = cand;
          token = cand.retry_token;
          break;
        }
        if (cand.verifier) {
          const exchange = await authRequest("token?grant_type=pkce", { auth_code: code, code_verifier: cand.verifier });
          if (exchange.status >= 500) throw new RecoveryError("The recovery service is unavailable. Please try again.", 503);
          if (exchange.ok) {
            const session = await exchange.json();
            if (session.access_token && session.user?.id === cand.user_id && session.user.email?.toLowerCase() === cand.email) {
              row = cand;
              token = session.access_token;
              await db.query(`UPDATE private.password_recovery_flows SET verifier = NULL, code_digest = $2, retry_token = $3,
                expires_at = least(expires_at, now() + interval '5 minutes') WHERE id = $1`, [cand.id, codeDigest, token]);
              break;
            }
          }
        }
      }
      if (!row || !token) throw invalidLink();
    }

    const updated = await authRequest("user", { password }, token!).catch(() => null);
    if (!updated || updated.status >= 500) return new RecoveryError("Could not confirm the password update. Try again shortly.", 503);
    if (updated.status === 401 || updated.status === 403) return invalidLink();
    if (!updated.ok) {
      const reason = await updated.json().catch(() => ({}));
      return new RecoveryError(reason.code === "same_password" ? "Choose a password different from your current one." : "That password was not accepted. Try a stronger password.", 422);
    }
    await db.query("DELETE FROM private.password_recovery_flows WHERE id = $1", [row.id]);
    return row.user_id as string;
  });
  if (result instanceof RecoveryError) throw result;
  return result;
}
