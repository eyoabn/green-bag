"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CheckCircle2, ChevronLeft, ChevronRight, FileText, RefreshCw, X, ZoomIn } from "lucide-react";
import { BottomSheet } from "@/components/BottomSheet";
import type { QueueReceipt, ReceiptFilter, ReceiptPage } from "@/utils/operationsRead";

const money = (amount: number | null) => amount === null ? "Amount needs review" : `${amount.toLocaleString()} ETB`;
const keyOf = (r: QueueReceipt) => `${r.kind}:${r.id}`;

function useProof(path: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; url?: string; error?: string } | null>(null);
  const retry = useCallback(() => { setResult(null); setAttempt(n => n + 1); }, []);
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    async function sign() {
      try {
        const res = await fetch(`/api/storage/signed-url?bucket=payment-proofs&path=${encodeURIComponent(path!)}`, { signal: abort.signal, cache: "no-store" });
        const data = await res.json();
        if (!res.ok || !data.signedUrl) throw new Error("The attached receipt could not be opened.");
        if (!abort.signal.aborted) setResult({ path: path!, url: data.signedUrl });
      } catch { if (!abort.signal.aborted) setResult({ path: path!, error: "The attached receipt could not be opened." }); }
    }
    void sign();
    const timer = window.setInterval(sign, 13 * 60_000);
    return () => { abort.abort(); clearInterval(timer); };
  }, [attempt, path]);
  return { url: result?.path === path ? result?.url : undefined, error: result?.path === path ? result?.error : undefined,
    failed: () => path && setResult({ path, error: "The image could not be displayed." }), retry };
}

export default function AdminPaymentsPage() {
  const [filter, setFilter] = useState<ReceiptFilter>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ReceiptPage | null>(null);
  const [key, setKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const inflight = useRef<AbortController | null>(null);
  const landOnLast = useRef(false);
  const [rejectFor, setRejectFor] = useState<QueueReceipt | null>(null);
  const [reason, setReason] = useState("");
  const [zoom, setZoom] = useState(false);
  const items = data?.items;
  const index = Math.max(0, items?.findIndex(i => keyOf(i) === key) ?? 0);
  const active = !loading && !loadError ? items?.[index] : undefined;
  const proof = useProof(active?.paymentProofPath || null);
  const canApprove = !!active && active.amount !== null && (active.amount > 0 ? !!proof.url : active.kind === "Workshop tuition");

  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "enrollments" || tab === "orders") setFilter(tab === "orders" ? "order" : "enrollment");
  }, []);

  const refresh = useCallback(async (quiet = false) => {
    if (quiet && inflight.current) return;
    inflight.current?.abort();
    const abort = new AbortController(); inflight.current = abort;
    if (!quiet) setLoading(true);
    try {
      const res = await fetch(`/api/admin/payments?type=${filter}&page=${page}`, { signal: abort.signal, cache: "no-store" });
      const next = await res.json();
      if (!res.ok || !Array.isArray(next.items)) throw new Error(next.error || "Could not read the settlement queue.");
      if (!abort.signal.aborted) {
        const batch: QueueReceipt[] = next.items;
        const fallback = batch[landOnLast.current ? batch.length-1 : 0]; landOnLast.current = false;
        setKey(old => batch.some(item=>keyOf(item)===old) ? old : fallback ? keyOf(fallback) : "");
        setData(next); setLoadError("");
        if (next.page !== page) setPage(next.page);
      }
    } catch (e) { if (!abort.signal.aborted) setLoadError(e instanceof Error ? e.message : "Could not reach the queue."); }
    finally { if (inflight.current === abort) inflight.current = null; if (!abort.signal.aborted) setLoading(false); }
  }, [filter, page]);
  useEffect(() => { void refresh(); return () => inflight.current?.abort(); }, [refresh]);
  useEffect(() => {
    const sync = () => { if (!document.hidden && !rejectFor && !zoom && !submitting.current) void refresh(true); };
    const timer = window.setInterval(sync, 30_000);
    window.addEventListener("focus", sync);
    return () => { clearInterval(timer); window.removeEventListener("focus", sync); };
  }, [refresh, rejectFor, zoom]);

  const decide = async (item: QueueReceipt, approve: boolean) => {
    if (submitting.current || (!approve && !reason.trim())) return;
    submitting.current = true; setBusy(true); setSuccess(""); setActionError("");
    const action = approve ? "approve" : "reject";
    const endpoint = item.balance ? `/api/designs/${item.id}` : item.type === "order" ? "/api/orders" : "/api/enrollments";
    const decision = item.balance ? { action: approve ? "verify_balance" : "reject_balance", reason }
      : { action, rejectionReason: reason, [item.type === "order" ? "orderId" : "enrollmentId"]: item.id };
    try {
      const res = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...decision, expectedProofPath: item.paymentProofPath }) });
      const result = await res.json();
      if (!res.ok || !result.success) {
        if (res.status === 409) { setRejectFor(null); await refresh(); }
        throw new Error(result.error || "The decision could not be saved.");
      }
      setRejectFor(null); setReason(""); setSuccess(`${approve ? "Approved" : "Returned for correction"}: ${item.ref}.`);
      await refresh();
    } catch (e) { setActionError(e instanceof Error ? e.message : "Could not save the decision."); }
    finally { submitting.current = false; setBusy(false); }
  };
  const select = (item: QueueReceipt) => { setKey(keyOf(item)); setZoom(false); setActionError(""); };
  const beginReject = (item: QueueReceipt) => { setReason(""); setActionError(""); setRejectFor(item); };
  const changePage = (next: number) => { setKey(""); setLoading(true); setPage(next); };

  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const navigate = (step: number) => {
    if (!items || !data) return;
    if (items[index + step]) select(items[index + step]);
    else if (data.page + step >= 1 && data.page + step <= lastPage) { landOnLast.current = step < 0; changePage(data.page + step); }
  };
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === "Escape") { if (!submitting.current) { setZoom(false); setRejectFor(null); } return; }
      if (!active || busy || rejectFor || zoom || e.repeat || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest("input,textarea,select,button,a,[contenteditable=true]")) return;
      if (["ArrowRight", "j", "ArrowLeft", "k"].includes(e.key)) { e.preventDefault(); navigate(["ArrowRight", "j"].includes(e.key) ? 1 : -1); }
      if (e.key.toLowerCase() === "a" && canApprove) { e.preventDefault(); void decide(active, true); }
      if (e.key.toLowerCase() === "r") { e.preventDefault(); beginReject(active); }
    };
    window.addEventListener("keydown", keyboard); return () => window.removeEventListener("keydown", keyboard);
  });

  return <div className="mx-auto w-full max-w-6xl space-y-5 pb-20">
    <header className="flex flex-wrap items-end justify-between gap-3"><div>
      <p className="text-xs font-bold uppercase tracking-widest text-[#8C4B31]">Financial settlement verification</p>
      <h1 className="mt-1 font-serif text-3xl font-bold text-[#1e3b2e]">Payment Verification Queue</h1>
      <p className="mt-1 text-sm text-stone-600">Review stock orders, design deposits, balances and workshop tuition. Oldest submissions appear first.</p>
    </div><button type="button" disabled={busy || loading} onClick={() => void refresh()} className="btn-secondary"><RefreshCw size={15}/> Refresh</button></header>
    {success && <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900"><Check size={16}/>{success}</p>}
    {actionError && !rejectFor && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{actionError}</p>}
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-stone-200 bg-white p-3">
      {([['all','All inbound',data ? data.orders + data.enrollments : null],['order','Orders & balances',data?.orders],['enrollment','Workshop tuition',data?.enrollments]] as const).map(([id,label,count]) =>
        <button key={id} type="button" aria-pressed={filter === id} disabled={busy} onClick={() => { if (filter !== id) {setLoading(true);setFilter(id);setPage(1);setKey("");setActionError("");} }} className={`min-h-11 rounded-xl px-3 text-xs font-bold ${filter === id ? "bg-[#1e3b2e] text-white" : "bg-stone-100 text-stone-700"}`}>{label}{count != null && !loadError ? ` (${count})` : ""}</button>)}
    </div>
    {loading ? <p role="status" className="app-card text-sm">Loading payment queue…</p> : loadError ? <div role="alert" className="app-card space-y-3 text-sm text-red-800"><p>{loadError}</p><button className="btn-secondary" onClick={() => void refresh()}>Retry loading receipts</button></div> : !active ?
      <section className="app-card py-12 text-center"><CheckCircle2 className="mx-auto text-emerald-700"/><h2 className="mt-3 font-serif text-xl font-bold">Queue is Clear</h2><p className="mt-1 text-sm text-stone-600">No pending decisions in this view.</p></section> : <>
      <div className="flex items-center justify-between gap-3 text-xs text-stone-600"><span>Receipt {(data!.page-1)*data!.pageSize+index+1} of {data!.total}</span><div className="flex gap-1"><button className="btn-secondary" aria-label="Previous receipt" disabled={busy || (index===0 && data!.page===1)} onClick={() => navigate(-1)}><ChevronLeft size={16}/></button><button className="btn-secondary" aria-label="Next receipt" disabled={busy || (index===items!.length-1 && data!.page===lastPage)} onClick={() => navigate(1)}><ChevronRight size={16}/></button></div></div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(210px,1fr)_2fr]">
        <aside className="hidden max-h-[620px] overflow-auto rounded-2xl border border-stone-200 bg-white lg:block" aria-label="Pending receipts">{items!.map(item => <button key={keyOf(item)} disabled={busy} aria-pressed={keyOf(item)===keyOf(active)} onClick={() => select(item)} className={`block w-full border-b border-stone-100 p-4 text-left text-xs ${keyOf(item)===keyOf(active) ? "bg-[#ecf2ea]" : "hover:bg-stone-50"}`}><strong className="block">{item.ref}</strong><span>{item.customerName} · {money(item.amount)}</span></button>)}</aside>
        <article className="app-card space-y-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><span className="text-xs font-bold uppercase tracking-wide text-[#8c4b31]">{active.kind}</span><h2 className="font-serif text-xl font-bold">{active.ref}</h2></div><strong className="font-serif text-xl text-[#1e3b2e]">{money(active.amount)}</strong></div>
          <p className="text-xs text-stone-600">{active.details}</p><dl className="grid grid-cols-2 gap-3 rounded-xl bg-[#f8f5ee] p-3 text-xs sm:grid-cols-3">{[["Payer",active.customerName],["Phone",active.customerPhone || "—"],["Channel",active.bankName]].map(([label,value]) => <div key={label}><dt className="font-semibold text-stone-500">{label}</dt><dd>{value}</dd></div>)}</dl>
          <div className="flex min-h-44 items-center justify-center rounded-xl bg-stone-100 p-3 text-center text-sm text-stone-700">{!active.paymentProofPath ? (active.amount===0 ? "No receipt required for this free class." : "Awaiting an uploaded receipt.") : proof.error ? <div><p>{proof.error}</p><button onClick={proof.retry} className="mt-2 underline">Retry receipt preview</button></div> : !proof.url ? "Opening secure preview…" : active.paymentProofPath.toLowerCase().endsWith(".pdf") ? <a href={proof.url} target="_blank" rel="noreferrer" className="btn-secondary"><FileText size={16}/> Open PDF receipt</a> : <button type="button" onClick={() => setZoom(true)} className="relative" aria-label="Enlarge receipt"><img src={proof.url} onError={proof.failed} alt="Transaction receipt" className="max-h-80 w-full rounded object-contain"/><ZoomIn className="absolute bottom-2 right-2 rounded bg-white"/></button>}</div>
          <div className="flex flex-wrap justify-end gap-2 border-t border-stone-200 pt-3"><button disabled={busy} onClick={() => beginReject(active)} className="btn-destructive">Reject receipt</button><button disabled={busy || !canApprove} onClick={() => void decide(active,true)} className="btn-primary"><CheckCircle2 size={16}/> {busy ? "Saving…" : "Approve settlement"}</button></div>
        </article>
      </div>
    </>}
    <BottomSheet isOpen={!!rejectFor} onClose={() => { if (!busy) setRejectFor(null); }} title="Reason for rejection" description={rejectFor?.ref}>
      <form className="space-y-4 p-5" onSubmit={e => { e.preventDefault(); if (rejectFor) void decide(rejectFor,false); }}><label className="block text-sm font-semibold">Explain what the customer should correct<textarea required maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} className="form-input mt-1" rows={3}/></label>{actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}<button className="btn-destructive" disabled={busy || !reason.trim()}>Confirm rejection</button></form>
    </BottomSheet>
    {zoom && proof.url && <div role="dialog" aria-label="Enlarged receipt" className="fixed inset-0 z-50 grid place-items-center bg-black/90 p-4"><button aria-label="Close enlarged receipt" onClick={()=>setZoom(false)} className="absolute right-4 top-4 rounded-full bg-white p-3"><X size={18}/></button><img src={proof.url} alt="Enlarged transaction receipt" className="max-h-[88vh] max-w-full object-contain"/></div>}
  </div>;
}
