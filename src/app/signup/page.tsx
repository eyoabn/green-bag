"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowRight, BookOpen, ShoppingBag } from "lucide-react";
import { BrandSignature } from "@/components/BrandMark";
import { BRAND_CONFIG } from "@/config/brand";
import { setLocalUser } from "@/utils/auth";
import { SignupSchema, fieldMessages, sanitizeRelativeRedirect } from "@/utils/validation";
import { FieldFeedback, fieldProps, focusField, type FieldErrors } from "@/components/FieldFeedback";

const fields = [
  {key:"fullName",label:"Full name / business name",type:"text",complete:"name",max:100},
  {key:"email",label:"Email address",type:"email",complete:"email",max:254},
  {key:"phone",label:"Phone number (optional)",type:"tel",complete:"tel",max:30},
  {key:"password",label:"Password (8–128 characters)",type:"password",complete:"new-password",max:128},
] as const;

function SignupForm() {
  const params = useSearchParams();
  const [student,setStudent] = useState(false);
  const [values,setValues] = useState({fullName:"",email:"",phone:"",password:""});
  const [errors,setErrors] = useState<FieldErrors>({});
  const [message,setMessage] = useState("");
  const [confirmation,setConfirmation] = useState("");
  const [busy,setBusy] = useState(false);
  const target = sanitizeRelativeRedirect(params.get("returnTo"),student ? "/dashboard/classes" : "/dashboard");
  const signIn = `/login?returnTo=${encodeURIComponent(target)}`;
  function report(next:FieldErrors) { setErrors(next);const first=fields.find(f=>next[f.key]);if(first) focusField(`signup-${first.key}`); }
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setMessage("");
    const parsed=SignupSchema.safeParse(values);
    if (!parsed.success) {report(fieldMessages(parsed.error.issues));return;}
    setErrors({});setBusy(true);
    try {
      const res=await fetch("/api/auth/signup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...parsed.data,returnTo:target})});
      const data=await res.json();
      if (!res.ok) { if (data.fields) report(data.fields); else setMessage(data.error || "Could not create the account. Please retry.");return; }
      setValues(v=>({...v,password:""}));
      if (data.requiresEmailConfirmation) { setConfirmation(data.message);return; }
      if (data.success && data.user) { setLocalUser(data.user);window.location.assign(target);return; }
      setMessage("Could not confirm the new session. Please sign in.");
    } catch { setMessage("Could not reach the registration service. Your details are still here."); }
    finally { setBusy(false); }
  }
  return <div className="grid min-h-svh place-items-center px-4 py-10"><section className="w-full min-w-0 max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-lg sm:p-9">
    <div className="mb-6 text-center"><Link href="/"><BrandSignature /></Link><h1 className="mt-5 font-serif text-3xl font-bold text-[#1e3b2e]">{confirmation ? "Check your email" : `Join ${BRAND_CONFIG.shortName}`}</h1></div>
    {confirmation ? <><p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-900">{confirmation}</p><Link href={signIn} className="btn-primary mt-5 w-full">Continue to sign in</Link></> : <>
      <form onSubmit={submit} noValidate className="space-y-4"><fieldset><legend className="mb-2 text-sm font-semibold">Where would you like to start?</legend><div className="grid grid-cols-2 gap-2">{([false,true] as const).map(s=><button key={String(s)} type="button" aria-pressed={student===s} onClick={()=>setStudent(s)} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border p-2 text-xs font-semibold ${student===s ? 'bg-[#1e3b2e] text-white' : 'border-stone-300'}`}>{s ? <BookOpen size={16}/> : <ShoppingBag size={16}/>}{s ? "Academy student" : "Packaging buyer"}</button>)}</div><p className="mt-1 text-xs text-stone-600">One account gives you access to both.</p></fieldset>
      {fields.map(f=><div key={f.key}><label htmlFor={`signup-${f.key}`} className="mb-1 block text-sm font-semibold">{f.label}</label><input {...fieldProps(`signup-${f.key}`,errors[f.key])} name={f.key} type={f.type} autoComplete={f.complete} maxLength={f.max} required={f.key!=="phone"} className="form-input" value={values[f.key]} onChange={e=>{setValues({...values,[f.key]:e.target.value});setErrors({...errors,[f.key]:undefined});}}/><FieldFeedback id={`signup-${f.key}`} message={errors[f.key]}/></div>)}
      {message && <p role="alert" className="text-sm text-red-800">{message}</p>}
      <button disabled={busy} type="submit" className="btn-primary w-full">{busy ? "Creating account…" : "Complete registration"}<ArrowRight size={16}/></button></form>
      <p className="mt-5 text-center text-sm">Already registered? <Link href={signIn} className="font-semibold text-[#83462f] underline">Sign in</Link></p></>}
  </section></div>;
}

export default function SignupPage() { return <Suspense fallback={<p role="status">Loading registration…</p>}><SignupForm/></Suspense>; }
