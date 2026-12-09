-- ==============================================================================
-- PHASE 3 ADDITIVE MIGRATION: Payment Reference Column & Per-Bank Uniqueness
-- Migration: 20261208000001_phase3_payment_reference_unique.sql
--
-- Additive only: adds payment_reference to public.orders, backfills from
-- linked designs where present, and adds partial unique indexes per bank.
-- ==============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_reference TEXT;

-- Backfill from linked designs if a non-empty payment_ref or qr_code_ref exists
UPDATE public.orders o
SET payment_reference = NULLIF(
  btrim(COALESCE(NULLIF(d.specs_json->>'payment_ref', ''), NULLIF(d.specs_json->>'qr_code_ref', ''))),
  ''
)
FROM public.designs d
WHERE d.linked_order_id = o.id
  AND (o.payment_reference IS NULL OR btrim(o.payment_reference) = '')
  AND COALESCE(NULLIF(btrim(d.specs_json->>'payment_ref'), ''), NULLIF(btrim(d.specs_json->>'qr_code_ref'), '')) IS NOT NULL;

-- Prevent the same transaction reference from being used twice for the same bank on active orders
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_bank_payment_ref_unique
  ON public.orders (bank_account_id, lower(btrim(payment_reference)))
  WHERE bank_account_id IS NOT NULL
    AND payment_reference IS NOT NULL
    AND btrim(payment_reference) <> ''
    AND status <> 'cancelled'::public.order_status;

-- Prevent the same transaction reference from being used twice for the same bank on designs
CREATE UNIQUE INDEX IF NOT EXISTS idx_designs_bank_payment_ref_unique
  ON public.designs (
    (specs_json->>'bank_account_id'),
    lower(btrim(COALESCE(NULLIF(specs_json->>'payment_ref', ''), NULLIF(specs_json->>'qr_code_ref', ''))))
  )
  WHERE (specs_json->>'bank_account_id') IS NOT NULL
    AND btrim(specs_json->>'bank_account_id') <> ''
    AND COALESCE(NULLIF(btrim(specs_json->>'payment_ref'), ''), NULLIF(btrim(specs_json->>'qr_code_ref'), '')) IS NOT NULL;
