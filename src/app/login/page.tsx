"use client";

import { useState, Suspense } from "react";
import Link from "next/link";
import { BrandSignature } from "@/components/BrandMark";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Sparkles, AlertCircle } from "lucide-react";
import { setLocalUser, AppUser } from "@/utils/auth";
import { LoginSchema, fieldMessages, sanitizeRelativeRedirect } from "@/utils/validation";
import { FieldFeedback, fieldProps, focusField, type FieldErrors } from "@/components/FieldFeedback";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = searchParams?.get("returnTo") || null;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [fields,setFields] = useState<FieldErrors>({});
  const signupHref = returnTo ? `/signup?returnTo=${encodeURIComponent(sanitizeRelativeRedirect(returnTo,"/dashboard"))}` : "/signup";

  const completeLogin = (user: AppUser) => {
    setLocalUser(user);
    const role = user.role;
    const roleTarget =
      role === "admin" ? "/admin" : role === "teacher" ? "/teacher" : "/dashboard";
    const target = returnTo ? sanitizeRelativeRedirect(returnTo, roleTarget) : roleTarget;

    if (typeof window !== "undefined") {
      const anchor=/^#settlement-[0-9a-f-]{36}$/i.test(window.location.hash) && !target.includes('#') && target.startsWith('/dashboard/designs?') ? window.location.hash : '';
      window.location.href = target + anchor;
    } else {
      router.push(target);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setErrorMessage("");
    const input = LoginSchema.safeParse({email,password});
    if (!input.success) { const errors=fieldMessages(input.error.issues);setFields(errors);focusField(`login-${Object.keys(errors)[0]}`);return; }
    setFields({});setIsLoading(true);

    const trimmedEmail = email.trim().toLowerCase();

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });

      const resJson = await res.json().catch(() => null);

      if (res.ok && resJson?.success && resJson?.user) {
        completeLogin(resJson.user);
        return;
      }

      if (resJson?.error) {
        if (resJson.fields) {setFields(resJson.fields);focusField(`login-${Object.keys(resJson.fields)[0]}`);} else setErrorMessage(String(resJson.error));
        setIsLoading(false);
        return;
      }

      throw new Error("Unable to authenticate with remote service.");
    } catch (networkErr: any) {
      setErrorMessage(networkErr?.message || "Connection error. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };


  return (
    <div className="flex flex-col min-h-screen pt-24 pb-16 bg-[#F9F6F0] items-center justify-center px-4">
      <div className="w-full max-w-md bg-white p-8 md:p-10 rounded-3xl border border-stone-200 shadow-xl relative overflow-hidden">
        
        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-0 w-36 h-36 bg-[#1E3B2E]/5 rounded-br-full pointer-events-none" />

        <div className="text-center mb-8 flex flex-col items-center">
          <Link href="/" className="mb-4 inline-block hover:opacity-90 transition-opacity">
            <BrandSignature />
          </Link>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#8C4B31]/10 text-[#8C4B31] text-xs font-bold uppercase tracking-wider mb-2">
            <Sparkles size={13} />
            <span>Ethiopian Packaging Guild</span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-stone-900 mb-2">Welcome Back</h1>
          <p className="text-xs text-stone-500">
            Sign in to access your role-specific dashboard and tools.
          </p>
        </div>

        {searchParams.get("confirmation") && <p role="status" className="mb-4 rounded-xl bg-stone-100 p-3 text-sm">{searchParams.get("confirmation")==="expired" ? "Your confirmation link could not be verified. Open the latest email." : "Sign in with your confirmed email to continue."}</p>}
        
        <form noValidate onSubmit={handleLogin} className="flex flex-col gap-4 text-xs">
          <div>
            <label htmlFor="login-email" className="block font-bold text-stone-700 uppercase tracking-wider mb-1">
              Email Address
            </label>
            <input 
              type="email" 
              {...fieldProps("login-email",fields.email)} autoComplete="email" maxLength={254}
              required
              value={email}
              onChange={(e) => {setEmail(e.target.value);setFields({...fields,email:undefined});}}
              className="w-full border border-stone-300 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 bg-[#FAF7F2] text-stone-900"
              placeholder="you@domain.et"
            />
            <FieldFeedback id="login-email" message={fields.email}/>
          </div>
          
          <div>
            <div className="flex justify-between items-center mb-1">
              <label htmlFor="login-password" className="block font-bold text-stone-700 uppercase tracking-wider">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-[11px] text-[#8C4B31] font-semibold hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <input 
              type="password" 
              {...fieldProps("login-password",fields.password)} autoComplete="current-password"
              required
              value={password}
              onChange={(e) => {setPassword(e.target.value);setFields({...fields,password:undefined});}}
              className="w-full border border-stone-300 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-[#8C4B31]/30 bg-[#FAF7F2] text-stone-900"
              placeholder="••••••••"
            />
            <FieldFeedback id="login-password" message={fields.password}/>
          </div>
          {errorMessage && <p role="alert" className="flex gap-2 rounded-xl bg-red-50 p-3 text-red-800"><AlertCircle size={16}/>{errorMessage}</p>}
          
          <button 
            type="submit"
            disabled={isLoading}
            className="w-full bg-[#1E3B2E] hover:bg-[#8C4B31] text-white py-3.5 mt-2 rounded-full font-bold tracking-wider uppercase transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? (
              <span>Verifying Credentials...</span>
            ) : (
              <>
                <span>Sign In to Portal</span>
                <ArrowRight size={15} />
              </>
            )}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-stone-200 text-center">
          <p className="text-xs text-stone-500">
            Don&apos;t have an account?{" "}
            <Link href={signupHref} className="text-[#8C4B31] font-bold hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F9F6F0] flex items-center justify-center text-stone-500 text-xs">Loading portal...</div>}>
      <LoginFormContent />
    </Suspense>
  );
}
