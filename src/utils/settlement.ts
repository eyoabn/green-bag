export interface Settlement { total_price: number | string; product_payments: { amount: number | string; kind: string; verified_at?: string }[] }

/** Derive the amount from verified ledger entries, in hundredths of an ETB. A missing legacy deposit is not a bill. */
export function settlementSummary(record: Settlement, receiptStatus?: string) {
  const cents = (n: number | string) => Math.round(Number(n) * 100);
  const total = cents(record.total_price);
  const entries = record.product_payments || [];
  const paid = entries.reduce((sum,p)=>sum+cents(p.amount),0);
  const known = Number.isSafeInteger(total) && total > 0 && entries.some(p=>p.kind==='deposit' || p.kind==='full') && entries.every(p=>Number.isSafeInteger(cents(p.amount)) && cents(p.amount)>0);
  const due = known ? Math.max(0,total-paid)/100 : null;
  const state = due === null ? 'unrecorded' : due === 0 ? 'paid' : receiptStatus === 'pending' ? 'review' : receiptStatus === 'verified' ? 'reconcile' : 'due';
  return { received:paid/100, due, state } as const;
}

export function etb(amount:number) { return `${amount.toLocaleString('en-US',{maximumFractionDigits:2})} ETB`; }
