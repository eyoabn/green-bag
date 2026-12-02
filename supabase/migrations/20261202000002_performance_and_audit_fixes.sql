-- =============================================================================
-- Arenguade Performance, Teacher Proof Access & Schema Hygiene Migration
-- =============================================================================

-- 1. Allow assigned teachers to read payment proofs of students enrolled in their own classes
DROP POLICY IF EXISTS "Private payment proofs read" ON storage.objects;
CREATE POLICY "Private payment proofs read" ON storage.objects
  FOR SELECT USING (
    bucket_id = 'payment-proofs' AND (
      public.is_admin()
      OR (auth.uid() IS NOT NULL AND (storage.foldername(name))[1] = auth.uid()::text)
      OR (
        public.is_teacher() AND public.is_active_user() AND EXISTS (
          SELECT 1
          FROM public.enrollments e
          JOIN public.class_sessions cs ON cs.id = e.session_id
          WHERE e.payment_proof_path = storage.objects.name
            AND cs.teacher_id = auth.uid()
        )
      )
    )
  );

-- 2. Hot-path & proof-deduplication indexes
CREATE INDEX IF NOT EXISTS idx_profiles_email_lower
  ON public.profiles (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_products_catalog
  ON public.products (is_available, is_deleted, is_featured DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bank_accounts_active
  ON public.bank_accounts (is_active, bank_name);

CREATE INDEX IF NOT EXISTS idx_cs_livekit_room
  ON public.class_sessions (livekit_room_name)
  WHERE livekit_room_name IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_orders_payment_proof
  ON public.orders (payment_proof_path)
  WHERE payment_proof_path IS NOT NULL AND payment_proof_path <> '';

CREATE INDEX IF NOT EXISTS idx_enrollments_payment_proof
  ON public.enrollments (payment_proof_path)
  WHERE payment_proof_path IS NOT NULL AND payment_proof_path <> '';

CREATE INDEX IF NOT EXISTS idx_designs_created_at
  ON public.designs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_designs_payment_proof
  ON public.designs ((specs_json->>'payment_proof_url'))
  WHERE specs_json ? 'payment_proof_url';

CREATE INDEX IF NOT EXISTS idx_order_items_custom_design
  ON public.order_items (custom_design_id)
  WHERE custom_design_id IS NOT NULL;

-- 3. Drop unused empty legacy table & lock down legacy unused buckets
-- (Supabase prevents direct SQL DELETE on storage.buckets; drop them via Dashboard/Storage API if desired)
DROP TABLE IF EXISTS public.session_registrations;

UPDATE storage.buckets
SET public = false,
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
WHERE id IN ('dielines', 'payment-screenshots', 'submitted-designs');
