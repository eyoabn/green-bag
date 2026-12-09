-- Product workflow writes go through authenticated server handlers. Preserve all existing orders.
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS client text NOT NULL DEFAULT '';
ALTER TABLE public.designs ADD COLUMN IF NOT EXISTS gsm integer;
ALTER TABLE public.designs ALTER COLUMN gsm DROP NOT NULL;
CREATE TABLE IF NOT EXISTS public.product_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('deposit','balance','full')),
  amount numeric(12,2) NOT NULL CHECK (amount > 0),
  bank_account_id uuid REFERENCES public.bank_accounts(id),
  payment_reference text,
  proof_path text NOT NULL,
  verified_by uuid REFERENCES public.profiles(id),
  verified_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(order_id,kind)
);
CREATE UNIQUE INDEX IF NOT EXISTS product_payments_bank_ref ON public.product_payments(bank_account_id, lower(btrim(payment_reference))) WHERE payment_reference IS NOT NULL;
CREATE INDEX IF NOT EXISTS product_payments_date ON public.product_payments(verified_at);
ALTER TABLE public.product_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.product_payments TO authenticated;
DROP POLICY IF EXISTS "read own product receipts" ON public.product_payments;
CREATE POLICY "read own product receipts" ON public.product_payments FOR SELECT TO authenticated
USING (public.is_active_user() AND (public.is_admin() OR EXISTS (SELECT 1 FROM public.orders o WHERE o.id=order_id AND o.buyer_id=auth.uid())));

-- Import only documented verifications. Unverifiable legacy balances require bank reconciliation.
INSERT INTO public.product_payments(order_id,kind,amount,bank_account_id,payment_reference,proof_path,verified_by,verified_at)
SELECT o.id, CASE WHEN d.id IS NULL THEN 'full' ELSE 'deposit' END,
  CASE WHEN d.id IS NULL THEN o.total_price ELSE (d.specs_json->>'deposit_amount')::numeric END,
  o.bank_account_id, NULLIF(btrim(o.payment_reference),''), o.payment_proof_path, o.verified_by, o.verified_at
FROM public.orders o LEFT JOIN public.designs d ON d.linked_order_id=o.id
WHERE o.verified_by IS NOT NULL AND o.verified_at IS NOT NULL AND NULLIF(btrim(o.payment_proof_path),'') IS NOT NULL
  AND o.status IN ('approved','in_production','ready','completed','delivered') AND o.total_price>0
  AND (d.id IS NULL OR CASE WHEN (d.specs_json->>'deposit_amount') ~ '^[0-9]+(\.[0-9]{1,2})?$'
       THEN (d.specs_json->>'deposit_amount')::numeric BETWEEN .01 AND o.total_price ELSE false END)
ON CONFLICT (order_id,kind) DO NOTHING;

-- Repair the former Payments screen's split state where there is evidence of verification.
UPDATE public.designs d SET specs_json=COALESCE(d.specs_json,'{}'::jsonb) || jsonb_build_object(
  'payment_verified',true,'payment_submitted',true,'payment_rejected',false,'payment_rejection_reason',NULL,
  'production_stage',CASE WHEN o.status IN ('completed','delivered') THEN 'delivered' WHEN o.status='ready' THEN 'ready_for_delivery' WHEN o.status='in_production' THEN 'printing_and_cutting' ELSE 'plate_engraving' END,
  'workflow_stage',CASE WHEN o.status IN ('completed','delivered') THEN 'delivered' WHEN o.status='ready' THEN 'finished' ELSE 'in_production' END),updated_at=now()
FROM public.orders o JOIN public.product_payments p ON p.order_id=o.id AND p.kind='deposit'
WHERE d.linked_order_id=o.id AND d.status='accepted' AND d.specs_json->>'payment_verified' IS DISTINCT FROM 'true';
UPDATE public.orders o SET status='in_production',updated_at=now()
WHERE o.status='approved' AND EXISTS(SELECT 1 FROM public.designs d WHERE d.linked_order_id=o.id AND d.specs_json->>'payment_verified'='true');

-- These writes now take place under the server pool, together with history and notifications.
REVOKE INSERT, UPDATE, DELETE ON public.designs, public.orders FROM anon, authenticated;
REVOKE ALL ON FUNCTION public.create_order_atomic(uuid,uuid,text,text,text,text,jsonb,uuid,text) FROM PUBLIC, anon, authenticated;
NOTIFY pgrst, 'reload schema';
