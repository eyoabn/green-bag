"use client";

import { useEffect, useRef, useState } from "react";
import { uploadFileSafely } from "@/utils/fileUpload";
import { etb, settlementSummary, type Settlement } from "@/utils/settlement";
import { FieldFeedback, fieldProps, focusField, type FieldErrors } from "@/components/FieldFeedback";
import { CheckCircle2, Clock, AlertTriangle, ShieldCheck, Copy, Check, Eye } from "lucide-react";
export type { Settlement } from "@/utils/settlement";

interface Account { id: string; bank_name: string; account_number: string; account_name: string }
interface Receipt { status: string; amount: number; ref: string; path: string; reason?: string }
type Props = {
  id: string;
  settlement: Settlement;
  receipt?: Receipt;
  banks: Account[];
  admin?: boolean;
  atDelivery?: boolean;
  requestedAt?: string;
  preferredBank?: string;
  refresh: () => Promise<void>;
};

export default function DesignSettlement({
  id,
  settlement,
  receipt,
  banks,
  admin = false,
  atDelivery = false,
  requestedAt,
  preferredBank,
  refresh,
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [reference, setReference] = useState("");
  const [selection, setSelection] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<FieldErrors>({});
  const [proof, setProof] = useState("");
  const [proofLoading, setProofLoading] = useState(false);
  const [adminConfirmed, setAdminConfirmed] = useState(false);
  const [copiedAcc, setCopiedAcc] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const anchor = useRef<HTMLElement>(null);
  const followed = useRef(false);
  const ledger = settlementSummary(settlement, receipt?.status);
  const prefix = `settlement-${id}`;
  const bank =
    banks.find((b) => b.id === (selection ?? preferredBank)) ||
    (selection === null && banks.length === 1 ? banks[0] : undefined);
  const formOpen = atDelivery || expanded;

  const totalPrice = Number(settlement.total_price) || 0;
  const paidPct = totalPrice > 0 ? Math.min(100, Math.round((ledger.received / totalPrice) * 100)) : 0;

  useEffect(() => {
    if (!followed.current && window.location.hash === `#${prefix}`) {
      followed.current = true;
      anchor.current?.focus({ preventScroll: true });
      anchor.current?.scrollIntoView({ block: "start" });
    }
  }, [prefix]);

  async function act(action: "submit_balance" | "verify_balance" | "reject_balance") {
    if (busy) return;
    setError("");
    const issues: FieldErrors = {};
    if (action === "submit_balance") {
      if (!bank) issues.bank = "Select an active company account.";
      if (!reference.trim()) issues.reference = "Enter the transaction reference from the transfer.";
      if (!file) issues.file = "Attach your transfer screenshot or PDF.";
    }
    if (action === "reject_balance" && !reason.trim()) {
      issues.reason = "Tell the customer what to correct.";
    }
    if (action === "verify_balance" && !adminConfirmed) {
      setError("Please confirm that you verified this transfer amount and reference in your bank statement.");
      return;
    }
    setFields(issues);
    if (Object.keys(issues).length) {
      focusField(`${prefix}-${Object.keys(issues)[0]}`);
      return;
    }
    setBusy(true);
    try {
      let payload: Record<string, string> = { action, reason, expectedProofPath: receipt?.path || "" };
      if (action === "submit_balance") {
        const asset = await uploadFileSafely(file!, "payment-proofs");
        payload = {
          action,
          payment_proof_url: asset.filePath,
          payment_ref: reference.trim(),
          bank_account_id: bank!.id,
        };
      }
      const r = await fetch(`/api/designs/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || "Could not update this receipt.");
      setFile(null);
      setReference("");
      setReason("");
      setProof("");
      setAdminConfirmed(false);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reach the factory. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  async function viewProof() {
    setProofLoading(true);
    setError("");
    try {
      const r = await fetch(
        `/api/storage/signed-url?bucket=payment-proofs&path=${encodeURIComponent(receipt?.path || "")}`,
        { cache: "no-store" }
      );
      const d = await r.json();
      if (!r.ok || !d.signedUrl) throw Error("Receipt preview unavailable.");
      setProof(d.signedUrl);
    } catch {
      setError("Could not open this receipt. Please try again.");
    } finally {
      setProofLoading(false);
    }
  }

  const field = (key: string) => fieldProps(`${prefix}-${key}`, fields[key]);
  const feedback = (key: string) => <FieldFeedback id={`${prefix}-${key}`} message={fields[key]} />;
  const isPdfProof = receipt?.path?.toLowerCase().endsWith(".pdf");

  return (
    <section
      ref={anchor}
      tabIndex={-1}
      id={prefix}
      aria-label="Payment record"
      className={`min-w-0 max-w-full scroll-mt-24 space-y-4 rounded-2xl border p-4 sm:p-5 text-sm [overflow-wrap:anywhere] ${
        atDelivery ? "border-[#beb096] bg-[#fbf7eb]" : "border-stone-200 bg-white"
      }`}
    >
      {/* Header + Status Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-serif text-lg sm:text-xl font-bold text-[#1e3b2e]">
          {atDelivery && ledger.state === "due"
            ? `${admin ? "Final balance to collect" : "Final balance due"}: ${etb(ledger.due!)}`
            : "Payment & Balance Settlement"}
        </h3>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold ${
            ledger.state === "paid"
              ? "bg-emerald-100 text-emerald-800"
              : ledger.state === "review"
              ? "bg-amber-100 text-amber-900"
              : "bg-[#8C4B31]/10 text-[#8C4B31]"
          }`}
        >
          {ledger.state === "paid" ? (
            <>
              <CheckCircle2 size={13} />
              <span>Paid in Full</span>
            </>
          ) : ledger.state === "review" ? (
            <>
              <Clock size={13} />
              <span>Pending Verification</span>
            </>
          ) : (
            <>
              <AlertTriangle size={13} />
              <span>{ledger.due ? `Outstanding: ${etb(ledger.due)}` : "Awaiting Deposit"}</span>
            </>
          )}
        </span>
      </div>

      {/* Progress Bar */}
      {totalPrice > 0 && (
        <div className="space-y-1">
          <div className="h-2 w-full rounded-full bg-stone-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#1E3B2E] transition-all duration-300"
              style={{ width: `${paidPct}%` }}
            />
          </div>
          <div className="flex justify-between text-[11px] text-stone-500 font-medium">
            <span>{paidPct}% Paid</span>
            <span>{etb(ledger.received)} / {etb(totalPrice)}</span>
          </div>
        </div>
      )}

      {/* Breakdown Cards */}
      <dl className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-3">
        {[
          ["Order value", etb(totalPrice)],
          ["Verified received", etb(ledger.received)],
          ["Outstanding", ledger.due === null ? "Not yet confirmed" : etb(ledger.due)],
        ].map(([label, value]) => (
          <div key={label} className="min-w-0 rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
            <dt className="text-[11px] text-stone-500 font-medium">{label}</dt>
            <dd className="font-bold text-stone-900 mt-0.5">{value}</dd>
          </div>
        ))}
      </dl>

      {ledger.state === "paid" ? (
        <p className="font-semibold text-emerald-800 flex items-center gap-2 text-xs">
          <CheckCircle2 size={15} />
          <span>Paid in full. No further transfer is required.</span>
        </p>
      ) : ledger.state === "unrecorded" || ledger.state === "reconcile" ? (
        <p className="text-xs text-stone-600">
          {atDelivery
            ? "Check with the factory before transferring: the verified payment record is incomplete."
            : "A final balance is available after the deposit is verified."}
        </p>
      ) : ledger.state === "review" ? (
        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="text-xs font-bold text-amber-950">
              Final receipt under review · Ref: <span className="font-mono">{receipt?.ref}</span> ({etb(Number(receipt?.amount || 0))})
            </p>
            <span className="text-[11px] text-amber-800">No additional transfer is requested.</span>
          </div>

          {admin && (
            <div className="space-y-3 pt-2 border-t border-amber-200/80">
              <div className="flex items-start gap-2 text-xs text-stone-700 bg-white p-3 rounded-xl border border-stone-200">
                <ShieldCheck size={16} className="text-[#1E3B2E] shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-stone-900">Admin Bank Verification Required</strong>
                  <span>
                    Inspect the receipt below and confirm that{" "}
                    <strong>{etb(Number(receipt?.amount || 0))}</strong> with reference{" "}
                    <strong className="font-mono">{receipt?.ref}</strong> arrived in your company bank account.
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={viewProof}
                  disabled={proofLoading}
                  className="btn-secondary text-xs inline-flex items-center gap-1.5"
                >
                  <Eye size={14} />
                  <span>{proofLoading ? "Loading receipt..." : proof ? "Refresh receipt" : "View receipt"}</span>
                </button>
                {proof && (
                  <a
                    href={proof}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-bold text-[#1E3B2E] underline"
                  >
                    Open original receipt
                  </a>
                )}
              </div>

              {proof && !isPdfProof && (
                <div className="rounded-xl overflow-hidden border border-stone-200 bg-white p-2">
                  <img
                    src={proof}
                    alt="Customer balance transfer receipt"
                    className="max-h-72 w-auto mx-auto rounded-lg object-contain"
                  />
                </div>
              )}

              <label className="flex items-start gap-2 text-xs font-semibold text-stone-800 bg-white p-3 rounded-xl border border-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={adminConfirmed}
                  onChange={(e) => {
                    setAdminConfirmed(e.target.checked);
                    setError("");
                  }}
                  className="mt-0.5 w-4 h-4 accent-[#1E3B2E]"
                />
                <span>
                  I verified in our bank statement that {etb(Number(receipt?.amount || 0))} (Ref: {receipt?.ref}) was received.
                </span>
              </label>

              <div>
                <label htmlFor={`${prefix}-reason`} className="block text-xs font-bold text-stone-700 mb-1">
                  Reason if returning the receipt
                </label>
                <input
                  {...field("reason")}
                  className="form-input"
                  placeholder="e.g., Reference not found on bank statement or partial amount"
                  value={reason}
                  onChange={(e) => {
                    setReason(e.target.value);
                    setFields({ ...fields, reason: undefined });
                  }}
                />
                {feedback("reason")}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn-primary text-xs"
                  disabled={busy}
                  onClick={() => act("verify_balance")}
                >
                  {busy ? "Verifying..." : "Verify balance"}
                </button>
                <button
                  type="button"
                  className="btn-secondary text-xs"
                  disabled={busy}
                  onClick={() => act("reject_balance")}
                >
                  Return receipt
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <>
          {atDelivery && (
            <p className="text-xs text-stone-700">
              {admin
                ? requestedAt
                  ? "The customer was notified of the balance when the job became ready."
                  : "The balance is visible to the customer at handoff."
                : `Your order is ready. Transfer only the outstanding amount (${etb(ledger.due!)}). If you have already paid it, submit your transfer receipt below.`}
            </p>
          )}
          {receipt?.reason && (
            <p className="font-semibold text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl p-3">
              Receipt returned by admin: {receipt.reason}
            </p>
          )}
          {!admin && (
            <>
              {!atDelivery && (
                <button
                  type="button"
                  aria-expanded={expanded}
                  className="btn-primary text-xs"
                  onClick={() => setExpanded(!expanded)}
                >
                  {expanded ? "Hide balance payment form" : `Pay outstanding balance (${etb(ledger.due!)})`}
                </button>
              )}
              {formOpen && (
                <form
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act("submit_balance");
                  }}
                  className="grid min-w-0 gap-3 rounded-xl border border-stone-200 bg-white p-4"
                >
                  <div className="text-xs text-stone-600 bg-[#FAF7F2] rounded-lg p-3 border border-stone-200">
                    Transfer <strong>{etb(ledger.due!)}</strong> to the selected company bank account, then enter the bank transaction reference and upload your screenshot/PDF for admin verification.
                  </div>

                  <div>
                    <label htmlFor={`${prefix}-bank`} className="block text-xs font-bold text-stone-700 mb-1">
                      Company bank account
                    </label>
                    <select
                      {...field("bank")}
                      className="form-input"
                      value={bank?.id || ""}
                      onChange={(e) => {
                        setSelection(e.target.value);
                        setFields({ ...fields, bank: undefined });
                      }}
                    >
                      <option value="">Choose an account</option>
                      {banks.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.bank_name}
                        </option>
                      ))}
                    </select>
                    {feedback("bank")}
                    {bank ? (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs bg-stone-50 p-2 rounded-lg border border-stone-200">
                        <span>
                          Beneficiary: <strong>{bank.account_name}</strong> · Account:{" "}
                          <strong className="font-mono">{bank.account_number}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(bank.account_number);
                            setCopiedAcc(true);
                            setTimeout(() => setCopiedAcc(false), 1800);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E3B2E] underline cursor-pointer"
                        >
                          {copiedAcc ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedAcc ? "Copied" : "Copy"}</span>
                        </button>
                      </div>
                    ) : (
                      !banks.length && (
                        <p className="text-xs text-amber-900 mt-1">
                          No active account is available. Contact the factory before paying.
                        </p>
                      )
                    )}
                  </div>

                  <div>
                    <label htmlFor={`${prefix}-reference`} className="block text-xs font-bold text-stone-700 mb-1">
                      Transaction reference
                    </label>
                    <input
                      {...field("reference")}
                      maxLength={120}
                      placeholder="e.g., FT2634901283"
                      className="form-input"
                      value={reference}
                      onChange={(e) => {
                        setReference(e.target.value);
                        setFields({ ...fields, reference: undefined });
                      }}
                    />
                    {feedback("reference")}
                  </div>

                  <div>
                    <label htmlFor={`${prefix}-file`} className="block text-xs font-bold text-stone-700 mb-1">
                      Transfer screenshot or PDF
                    </label>
                    <input
                      {...field("file")}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="form-input"
                      onChange={(e) => {
                        setFile(e.target.files?.[0] || null);
                        setFields({ ...fields, file: undefined });
                      }}
                    />
                    {feedback("file")}
                  </div>

                  <button className="btn-primary text-xs" disabled={busy}>
                    {busy ? "Submitting…" : "Send balance receipt for verification"}
                  </button>
                </form>
              )}
            </>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-xs font-semibold text-red-800">
          {error}
        </p>
      )}
    </section>
  );
}
