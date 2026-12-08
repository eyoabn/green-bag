-- ==============================================================================
-- PHASE 1 ADDITIVE MIGRATION: Design Resubmission RLS Policy
-- Migration: 20261208000000_phase1_design_resubmit_rls.sql
--
-- Allows customers to resubmit their own declined custom designs back to 'new'
-- (with quoted_price and linked_order_id remaining NULL).
-- Additive only: no tables or data are dropped or reset.
-- ==============================================================================

DROP POLICY IF EXISTS "designs_update" ON public.designs;
CREATE POLICY "designs_update" ON public.designs
  FOR UPDATE USING (
    public.is_admin() OR
    (submitted_by = auth.uid() AND public.is_active_user() AND status IN ('quoted', 'accepted', 'declined'))
  )
  WITH CHECK (
    public.is_admin() OR
    (
      submitted_by = auth.uid()
      AND public.is_active_user()
      AND (
        status IN ('quoted', 'accepted', 'declined')
        OR (status = 'new' AND quoted_price IS NULL AND linked_order_id IS NULL)
      )
    )
  );
