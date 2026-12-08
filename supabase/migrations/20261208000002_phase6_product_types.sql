-- ==============================================================================
-- PHASE 6 ADDITIVE MIGRATION: Product Types (paper_bag, corrugated_box, safety_box)
-- Migration: 20261208000002_phase6_product_types.sql
--
-- Additive only: adds product_type and specs_json to public.products,
-- and product_type to public.designs. Existing records default to 'paper_bag'.
-- ==============================================================================

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'paper_bag';

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_product_type'
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT chk_products_product_type
      CHECK (product_type IN ('paper_bag', 'corrugated_box', 'safety_box'));
  END IF;
END $$;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS specs_json JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.designs
  ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'paper_bag';

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_designs_product_type'
  ) THEN
    ALTER TABLE public.designs
      ADD CONSTRAINT chk_designs_product_type
      CHECK (product_type IN ('paper_bag', 'corrugated_box', 'safety_box'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_products_product_type ON public.products (product_type);
CREATE INDEX IF NOT EXISTS idx_designs_product_type ON public.designs (product_type);
