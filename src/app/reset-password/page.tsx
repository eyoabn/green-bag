"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, LockKeyhole } from "lucide-react";
import { isValidUUID } from "@/utils/uuid";
import { BrandSignature } from "@/components/BrandMark";

function ResetForm() {
  const params = useSearchParams();
  const flow = params.get("flow") || "";
  const code = params.get("code") || "";
  // Also handle Supabase implicit-flow recovery tokens forwarded from AuthHashHandler
  const accessToken = params.get("access_token") || "";
  const type = params.get("type") || "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [finished, setFinished] = useState(false);
  const [expired, setExpired] = useState(false);
  const [error, setError] = useState("");
  // A valid link either has: (a) PKCE flow+code, or (b) implicit access_token+recovery type
  const hasLink = (
    ((!flow || isValidUUID(flow)) && !!code && code.length <= 2048) ||
    (!!accessToken && type === "recovery")
  ) && !params.has("error") && !expired;

  useEffect(() => {
    // Strip hash fragment in case user navigated here directly with one
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!hasLink || pending || finished) return;
    setError("");
    if (password !== confirm) { setError("The passwords do not match. Enter the same password in both fields."); return; }
    setPending(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST", credentials: "omit", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ flow: flow || null, code: code || accessToken, password }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setPassword(""); setConfirm(""); setFinished(true);
        window.history.replaceState(null, "", "/reset-password");
      } else if (res.status === 401) {
        setPassword(""); setConfirm(""); setExpired(true);
        window.history.replaceState(null, "", "/reset-password");
      } else { setError(data.error || "Could not update the password. Please try again."); }
    } catch { setError("Could not reach the recovery service. Please try again."); }
    finally { setPending(false); }
  }

  return <div className="min-h-svh flex items-center justify-center bg-[#F9F6F0] px-4 py-12">
    <section className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-7 shadow-lg sm:p-10">
      <div className="mb-6 text-center">
        <div className="mb-5"><BrandSignature /></div>
        <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-[#765034]"><LockKeyhole size={14} /> Account recovery</div>
        <h1 className="mt-2 font-serif text-3xl font-bold text-[#1E3B2E]">{finished ? "Password updated" : "Set New Password"}</h1>
      </div>
      {finished ? <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900"><CheckCircle2 size={19} className="shrink-0" />Your password is ready. Sign in with your email and new password.</p>
        : !hasLink ? <div className="space-y-4 text-center">
          <p className="text-sm leading-relaxed text-stone-600">Open the latest link from your reset email. If the link has expired or was already used, request a new one.</p>
          <Link className="btn-primary w-full" href="/forgot-password">Request a new link</Link>
        </div> : <form onSubmit={save} className="space-y-4">
          <p className="text-sm text-stone-600">Choose a new password of 8–128 characters for the account that received the email.</p>
          <label className="block text-sm font-semibold">New password
            <input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} className="mt-1 w-full rounded-xl border border-stone-300 bg-stone-50 p-3" />
          </label>
          <label className="block text-sm font-semibold">Confirm new password
            <input type="password" autoComplete="new-password" required minLength={8} maxLength={128} value={confirm} onChange={e => setConfirm(e.target.value)} className="mt-1 w-full rounded-xl border border-stone-300 bg-stone-50 p-3" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={pending} className="btn-primary w-full disabled:opacity-60">{pending ? "Saving…" : "Save new password"}</button>
        </form>}
      <div className="mt-6 border-t border-stone-200 pt-4 text-center"><Link href="/login?flow=recovery" className="text-sm font-semibold text-[#1E3B2E] underline underline-offset-4">Sign in</Link></div>
    </section>
  </div>;
}

export default function ResetPasswordPage() {
  return <Suspense fallback={<p className="p-8 text-center" role="status">Opening recovery link…</p>}><ResetForm /></Suspense>;
}
