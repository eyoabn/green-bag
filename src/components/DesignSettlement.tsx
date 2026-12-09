"use client";

import { useState } from "react";
import { uploadFileSafely } from "@/utils/fileUpload";

export interface Settlement { total_price: number; product_payments: { amount: number; kind: string; verified_at: string }[] }
interface Account { id: string; bank_name: string; account_number: string; account_name: string }
interface BalanceReceipt { status: string; amount: number; ref: string; path: string; reason?: string }

export default function DesignSettlement({ id, settlement, receipt, banks, admin=false, refresh }: {id:string;settlement: Settlement;receipt?:BalanceReceipt;banks:Account[];admin?:boolean;refresh:()=>Promise<void>}) {
  const [file,setFile]=useState<File|null>(null),[ref,setRef]=useState(""),[selected,setSelected]=useState(""),[reason,setReason]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[proof,setProof]=useState("");
  const received = settlement.product_payments.reduce((s,p)=>s+Number(p.amount),0);
  const due=Math.max(0,Math.round((Number(settlement.total_price)-received)*100)/100);
  const bank=banks.find(b=>b.id===selected) || banks[0];
  async function act(action:string){
    setBusy(true);setError("");
    try {
      let payload: Record<string,string> = {action,reason,expectedProofPath:receipt?.path || ""};
      if(action==="submit_balance"){
        if(!file || !ref.trim() || !bank) throw Error("Choose an account, attach a receipt and enter the bank reference.");
        const asset=await uploadFileSafely(file,"payment-proofs");
        payload={action,payment_proof_url:asset.filePath,payment_ref:ref.trim(),bank_account_id:bank.id};
      }
      const r=await fetch(`/api/designs/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      const data=await r.json();if(!r.ok) throw Error(data.error || "Payment update failed.");
      await refresh();setFile(null);setRef("");setReason("");setProof("");
    } catch(e){setError((e as Error).message);} finally{setBusy(false);}
  }
  async function openProof(){try{const r=await fetch(`/api/storage/signed-url?bucket=payment-proofs&path=${encodeURIComponent(receipt?.path || "")}`);const d=await r.json();if(!r.ok||!d.signedUrl)throw Error("Receipt preview unavailable.");setProof(d.signedUrl);}catch(e){setError((e as Error).message);}}
  return <section className="rounded-2xl border border-stone-200 bg-white p-4 text-sm space-y-3"><h3 className="font-serif text-lg font-bold text-[#1E3B2E]">Payment record</h3>
    <dl className="grid grid-cols-3 gap-2 text-xs">{[["Order value",settlement.total_price],["Received",received],["Outstanding",due]].map(([label,n])=><div key={label} className="rounded-lg bg-[#FAF7F2] p-2"><dt>{label}</dt><dd className="font-bold">{Number(n).toLocaleString()} ETB</dd></div>)}</dl>
    {due===0 ? <p>Paid in full.</p> : !received ? <p>No verified payment has been recorded.</p> : receipt?.status === "pending" ? <><p>Balance receipt awaiting review · {receipt.ref}</p>{admin && <div className="space-y-2"><button className="btn-secondary" onClick={openProof}>View receipt</button>{proof && <a href={proof} target="_blank" rel="noreferrer" className="ml-2 underline">Open original receipt</a>}<label className="block">Reason if rejected<input className="form-input" value={reason} onChange={e=>setReason(e.target.value)}/></label><button disabled={busy} className="btn-primary" onClick={()=>act("verify_balance")}>Verify balance</button> <button disabled={busy||!reason.trim()} className="btn-secondary" onClick={()=>act("reject_balance")}>Reject receipt</button></div>}</> : <>
      {receipt?.reason && <p className="text-red-800">Receipt rejected: {receipt.reason}</p>}
      {!admin && <details><summary className="cursor-pointer font-bold text-[#1E3B2E]">Submit remaining balance</summary><div className="mt-3 grid gap-3"><label>Bank account<select className="form-input" value={bank?.id || ""} onChange={e=>setSelected(e.target.value)}>{banks.map(b=><option key={b.id} value={b.id}>{b.bank_name} · {b.account_name} · {b.account_number}</option>)}</select></label><label>Transaction reference<input className="form-input" value={ref} onChange={e=>setRef(e.target.value)} maxLength={120}/></label><label>Transfer screenshot or PDF<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="block" onChange={e=>setFile(e.target.files?.[0] || null)}/></label><button className="btn-primary" disabled={busy||!file||!ref.trim()||!bank} onClick={()=>act("submit_balance")}>{busy?"Submitting…":"Send balance receipt"}</button></div></details>}
    </>}{error && <p role="alert" className="text-red-800">{error}</p>}
  </section>;
}
