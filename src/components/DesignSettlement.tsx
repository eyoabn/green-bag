"use client";

import { useEffect, useRef, useState } from "react";
import { uploadFileSafely } from "@/utils/fileUpload";
import { etb, settlementSummary, type Settlement } from "@/utils/settlement";
import { FieldFeedback, fieldProps, focusField, type FieldErrors } from "@/components/FieldFeedback";
export type { Settlement } from "@/utils/settlement";

interface Account { id:string;bank_name:string;account_number:string;account_name:string }
interface Receipt {status:string;amount:number;ref:string;path:string;reason?:string}
type Props = {id:string;settlement:Settlement;receipt?:Receipt;banks:Account[];admin?:boolean;atDelivery?:boolean;requestedAt?:string;preferredBank?:string;refresh:()=>Promise<void>};

export default function DesignSettlement({id,settlement,receipt,banks,admin=false,atDelivery=false,requestedAt,preferredBank,refresh}:Props) {
  const [file,setFile]=useState<File|null>(null),[reference,setReference]=useState(""),[selection,setSelection]=useState<string|null>(null),[reason,setReason]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[fields,setFields]=useState<FieldErrors>({}),[proof,setProof]=useState("");
  const [expanded,setExpanded]=useState(false);
  const anchor=useRef<HTMLElement>(null),followed=useRef(false);
  const ledger=settlementSummary(settlement,receipt?.status), prefix=`settlement-${id}`;
  const bank=banks.find(b=>b.id===(selection ?? preferredBank)) || (selection===null && banks.length===1 ? banks[0] : undefined);
  const formOpen=atDelivery || expanded;
  useEffect(()=>{ if (!followed.current && window.location.hash===`#${prefix}`) {followed.current=true;anchor.current?.focus({preventScroll:true});anchor.current?.scrollIntoView({block:"start"});} },[prefix]);
  async function act(action:"submit_balance"|"verify_balance"|"reject_balance") {
    if(busy) return;
    setError("");const issues:FieldErrors={};
    if(action==='submit_balance') {if(!bank)issues.bank='Select an active company account.';if(!reference.trim())issues.reference='Enter the transaction reference from the transfer.';if(!file)issues.file='Attach your transfer screenshot or PDF.';}
    if(action==='reject_balance' && !reason.trim()) issues.reason='Tell the customer what to correct.';
    setFields(issues);
    if(Object.keys(issues).length){focusField(`${prefix}-${Object.keys(issues)[0]}`);return;}
    setBusy(true);
    try {
      let payload:Record<string,string>={action,reason,expectedProofPath:receipt?.path || ""};
      if(action==='submit_balance') {const asset=await uploadFileSafely(file!,"payment-proofs");payload={action,payment_proof_url:asset.filePath,payment_ref:reference.trim(),bank_account_id:bank!.id};}
      const r=await fetch(`/api/designs/${id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
      const data=await r.json();if(!r.ok)throw Error(data.error || "Could not update this receipt.");
      setFile(null);setReference("");setReason("");setProof("");await refresh();
    }catch(e){setError(e instanceof Error ? e.message : "Could not reach the factory. Please retry.");}finally{setBusy(false);}
  }
  async function viewProof(){try{const r=await fetch(`/api/storage/signed-url?bucket=payment-proofs&path=${encodeURIComponent(receipt?.path || "")}`,{cache:"no-store"});const d=await r.json();if(!r.ok||!d.signedUrl)throw Error('Receipt preview unavailable.');setProof(d.signedUrl);}catch{setError('Could not open this receipt. Please try again.');}}
  const field=(key:string)=>fieldProps(`${prefix}-${key}`,fields[key]);
  const feedback=(key:string)=><FieldFeedback id={`${prefix}-${key}`} message={fields[key]}/>;
  return <section ref={anchor} tabIndex={-1} id={prefix} aria-label="Payment record" className={`min-w-0 max-w-full scroll-mt-24 space-y-3 rounded-2xl border p-4 text-sm [overflow-wrap:anywhere] ${atDelivery?'border-[#beb096] bg-[#fbf7eb]':'border-stone-200 bg-white'}`}>
    <h3 className="font-serif text-xl font-bold text-[#1e3b2e]">{atDelivery && ledger.state==='due' ? `${admin ? 'Final balance to collect' : 'Final balance due'}: ${etb(ledger.due!)}` : 'Payment record'}</h3>
    <dl className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">{[['Order value',etb(Number(settlement.total_price))],['Verified received',etb(ledger.received)],['Outstanding',ledger.due===null?'Not yet confirmed':etb(ledger.due)]].map(([label,value])=><div key={label} className="min-w-0 rounded-lg bg-white p-2 ring-1 ring-stone-200"><dt className="text-xs text-stone-600">{label}</dt><dd className="font-semibold">{value}</dd></div>)}</dl>
    {ledger.state==='paid' ? <p className="font-semibold text-emerald-800">Paid in full. No further transfer is required.</p> : ledger.state==='unrecorded' || ledger.state==='reconcile' ? <p>{atDelivery?'Check with the factory before transferring: the verified payment record is incomplete.':'A final balance is available after the deposit is verified.'}</p> : ledger.state==='review' ? <>
      <p role="status">Final receipt under review · {receipt?.ref}. No additional transfer is requested.</p>
      {admin && <div className="space-y-2"><button className="btn-secondary" onClick={viewProof}>View receipt</button>{proof && <a href={proof} target="_blank" rel="noreferrer" className="ml-2 underline">Open original receipt</a>}
        <label htmlFor={`${prefix}-reason`} className="block">Reason if returning the receipt</label><input {...field('reason')} className="form-input" value={reason} onChange={e=>{setReason(e.target.value);setFields({...fields,reason:undefined});}}/>{feedback('reason')}
        <div className="flex flex-wrap gap-2"><button className="btn-primary" disabled={busy} onClick={()=>act('verify_balance')}>Verify balance</button><button className="btn-secondary" disabled={busy} onClick={()=>act('reject_balance')}>Return receipt</button></div></div>}
    </> : <>{atDelivery && <p>{admin ? (requestedAt ? 'The customer was notified of the balance when the job became ready.' : 'The balance is visible to the customer at handoff.') : 'Your order is ready. Transfer only the outstanding amount. If you have already paid it, submit the existing receipt.'}</p>}
      {receipt?.reason && <p className="font-semibold text-red-800">Receipt returned: {receipt.reason}</p>}
      {!admin && <>{!atDelivery && <button type="button" aria-expanded={expanded} className="min-h-11 font-bold text-[#1e3b2e] underline" onClick={()=>setExpanded(!expanded)}>Submit remaining balance</button>}
        {formOpen && <form noValidate onSubmit={e=>{e.preventDefault();void act('submit_balance');}} className="grid min-w-0 gap-3">
          <div><label htmlFor={`${prefix}-bank`}>Company bank account</label><select {...field('bank')} className="form-input" value={bank?.id || ''} onChange={e=>{setSelection(e.target.value);setFields({...fields,bank:undefined});}}><option value="">Choose an account</option>{banks.map(b=><option key={b.id} value={b.id}>{b.bank_name}</option>)}</select>{feedback('bank')}
          {bank ? <p className="mt-1 text-xs">Beneficiary: <strong>{bank.account_name}</strong> · Account: <strong>{bank.account_number}</strong></p> : !banks.length && <p className="text-amber-900">No active account is available. Contact the factory before paying.</p>}</div>
          <div><label htmlFor={`${prefix}-reference`}>Transaction reference</label><input {...field('reference')} maxLength={120} className="form-input" value={reference} onChange={e=>{setReference(e.target.value);setFields({...fields,reference:undefined});}}/>{feedback('reference')}</div>
          <div><label htmlFor={`${prefix}-file`}>Transfer screenshot or PDF</label><input {...field('file')} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="form-input" onChange={e=>{setFile(e.target.files?.[0]||null);setFields({...fields,file:undefined});}}/>{feedback('file')}</div>
          <button className="btn-primary" disabled={busy}>{busy?'Submitting…':'Send balance receipt'}</button></form>}</>}
    </>}{error && <p role="alert" className="text-red-800">{error}</p>}
  </section>;
}
