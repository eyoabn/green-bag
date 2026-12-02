-- =============================================================================
-- Arenguade Security Hardening Migration (v2)
-- Fail-closed JWT role checks, active-user RLS enforcement, design specs_json
-- & file_path integrity, payment_proof_path prefix guards, class session insert
-- status guard, and strict MIME allowlist on designs bucket.
-- =============================================================================

-- 1. Active user helper (fail-closed)
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO authenticated, service_role;

-- 2. Harden create_order_atomic (fail-closed JWT check + proof prefix guard)
CREATE OR REPLACE FUNCTION public.create_order_atomic(
  p_buyer_id UUID,
  p_bank_account_id UUID,
  p_delivery_address TEXT,
  p_phone TEXT,
  p_notes TEXT,
  p_payment_proof_path TEXT,
  p_items JSONB,
  p_created_by UUID,
  p_audit_note TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $fn$
DECLARE
  v_jwt_role text;
  v_buyer RECORD;
  v_bank RECORD;
  v_order_number TEXT;
  v_order_id UUID;
  v_initial_status order_status;
  v_calculated_total NUMERIC(10,2) := 0.00;
  v_item JSONB;
  v_prod_id UUID;
  v_qty INT;
  v_prod RECORD;
BEGIN
  v_jwt_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '');
  IF v_jwt_role <> 'service_role'
     AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Authentication required.';
    END IF;
    IF p_buyer_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Access denied: cannot place orders on behalf of another user.';
    END IF;
    IF p_created_by IS NOT NULL AND p_created_by IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Access denied: invalid actor ID.';
    END IF;
    IF NOT public.is_admin()
       AND p_payment_proof_path IS NOT NULL
       AND btrim(p_payment_proof_path) <> ''
       AND NOT (
         p_payment_proof_path LIKE p_buyer_id::text || '/%'
         OR p_payment_proof_path LIKE 'qr-ref://%'
       ) THEN
      RAISE EXCEPTION 'Invalid payment proof storage path.';
    END IF;
  END IF;

  -- 1. Validate Buyer
  SELECT id, is_active INTO v_buyer FROM public.profiles WHERE id = p_buyer_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer account does not exist.';
  END IF;
  IF NOT v_buyer.is_active THEN
    RAISE EXCEPTION 'Customer account is deactivated.';
  END IF;

  -- 2. Validate Bank Account
  SELECT id, is_active, bank_name INTO v_bank FROM public.bank_accounts WHERE id = p_bank_account_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected settlement bank account is invalid.';
  END IF;
  IF NOT v_bank.is_active THEN
    RAISE EXCEPTION 'Selected settlement bank account is currently not active.';
  END IF;

  -- 3. Validate items array
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order must contain at least one item.';
  END IF;

  -- 4. Generate order number
  v_order_number := 'ARN-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('order_number_seq')::text, 4, '0');
  v_initial_status := CASE WHEN p_payment_proof_path IS NOT NULL AND btrim(p_payment_proof_path) <> ''
                           THEN 'pending_verification'::order_status
                           ELSE 'pending_payment'::order_status END;

  -- 5. Lock and validate each product, check stock, and calculate total
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_prod_id := (v_item->>'productId')::uuid;
    v_qty := (v_item->>'quantity')::int;

    IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 10000 THEN
      RAISE EXCEPTION 'Item quantity must be between 1 and 10,000.';
    END IF;

    SELECT id, name, price, is_available, is_client_work, stock_quantity
    INTO v_prod
    FROM public.products
    WHERE id = v_prod_id AND (is_deleted IS NOT TRUE)
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product with ID % does not exist.', v_prod_id;
    END IF;

    IF v_prod.is_client_work THEN
      RAISE EXCEPTION 'Product "%" is an exclusive showcase and cannot be ordered directly.', v_prod.name;
    END IF;

    IF NOT v_prod.is_available THEN
      RAISE EXCEPTION 'Product "%" is currently unavailable.', v_prod.name;
    END IF;

    IF v_prod.stock_quantity IS NOT NULL AND v_prod.stock_quantity < v_qty THEN
      RAISE EXCEPTION 'Insufficient stock for product "%" (Available: %, Requested: %).',
        v_prod.name, v_prod.stock_quantity, v_qty;
    END IF;

    IF v_prod.stock_quantity IS NOT NULL THEN
      UPDATE public.products
      SET stock_quantity = stock_quantity - v_qty,
          updated_at = timezone('utc'::text, now())
      WHERE id = v_prod_id;
    END IF;

    v_calculated_total := v_calculated_total + (v_prod.price * v_qty);
  END LOOP;

  -- 6. Insert Order
  INSERT INTO public.orders (
    order_number,
    buyer_id,
    status,
    total_price,
    delivery_address,
    phone,
    notes,
    bank_account_id,
    payment_proof_path
  ) VALUES (
    v_order_number,
    p_buyer_id,
    v_initial_status,
    v_calculated_total,
    COALESCE(p_delivery_address, ''),
    COALESCE(p_phone, ''),
    COALESCE(p_notes, ''),
    p_bank_account_id,
    COALESCE(p_payment_proof_path, '')
  )
  RETURNING id INTO v_order_id;

  -- 7. Insert Order Items with price snapshot
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_prod_id := (v_item->>'productId')::uuid;
    v_qty := (v_item->>'quantity')::int;

    SELECT price INTO v_prod FROM public.products WHERE id = v_prod_id;

    INSERT INTO public.order_items (
      order_id,
      product_id,
      quantity,
      unit_price_snapshot
    ) VALUES (
      v_order_id,
      v_prod_id,
      v_qty,
      v_prod.price
    );
  END LOOP;

  -- 8. Insert Order Status History
  INSERT INTO public.order_status_history (
    order_id,
    from_status,
    to_status,
    changed_by,
    note
  ) VALUES (
    v_order_id,
    null,
    v_initial_status::text,
    p_created_by,
    COALESCE(p_audit_note, 'Order created via atomic transaction.')
  );

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'total_price', v_calculated_total,
    'status', v_initial_status
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.create_order_atomic(uuid, uuid, text, text, text, text, jsonb, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_order_atomic(uuid, uuid, text, text, text, text, jsonb, uuid, text) TO authenticated, service_role;

-- 3. Harden create_enrollment (fail-closed JWT check + active student + proof prefix)
CREATE OR REPLACE FUNCTION public.create_enrollment(
  p_session_id         UUID,
  p_student_id         UUID,
  p_payment_proof_path TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $fn$
DECLARE
  v_jwt_role     text;
  v_student      RECORD;
  v_session      RECORD;
  v_active_count INTEGER;
  v_existing     RECORD;
  v_enroll_id    UUID;
BEGIN
  v_jwt_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '');
  IF v_jwt_role <> 'service_role'
     AND session_user NOT IN ('postgres', 'supabase_admin') THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Authentication required.';
    END IF;
    IF p_student_id IS DISTINCT FROM auth.uid() AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Access denied: cannot enroll another user.';
    END IF;
    IF NOT public.is_admin()
       AND p_payment_proof_path IS NOT NULL
       AND btrim(p_payment_proof_path) <> ''
       AND NOT (
         p_payment_proof_path LIKE p_student_id::text || '/%'
         OR p_payment_proof_path LIKE 'qr-ref://%'
       ) THEN
      RAISE EXCEPTION 'Invalid payment proof storage path.';
    END IF;
  END IF;

  -- Validate active student account
  SELECT id, is_active INTO v_student FROM public.profiles WHERE id = p_student_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student account does not exist.';
  END IF;
  IF NOT v_student.is_active THEN
    RAISE EXCEPTION 'Student account is deactivated.';
  END IF;

  -- Lock the session row to prevent concurrent over-capacity inserts
  SELECT id, capacity, status, starts_at
  INTO   v_session
  FROM   public.class_sessions
  WHERE  id = p_session_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'session_not_found: session % not found', p_session_id;
  END IF;

  IF v_session.status <> 'scheduled' THEN
    RAISE EXCEPTION 'session_not_open: status is %, not scheduled', v_session.status;
  END IF;

  IF v_session.starts_at IS NOT NULL AND v_session.starts_at <= timezone('utc', now()) THEN
    RAISE EXCEPTION 'session_in_past: this session has already started or ended';
  END IF;

  -- Duplicate check
  SELECT id, status INTO v_existing
  FROM   public.enrollments
  WHERE  session_id = p_session_id AND student_id = p_student_id;

  IF v_existing.id IS NOT NULL AND v_existing.status IN ('approved','confirmed','pending_verification') THEN
    RAISE EXCEPTION 'already_enrolled: active enrollment already exists';
  END IF;

  -- Count active seats BEFORE inserting or reactivating a cancelled/rejected row
  SELECT COUNT(*) INTO v_active_count
  FROM   public.enrollments
  WHERE  session_id = p_session_id
    AND  status IN ('approved','confirmed','pending_verification');

  IF v_active_count >= v_session.capacity THEN
    RAISE EXCEPTION 'session_full: capacity=%, filled=%', v_session.capacity, v_active_count;
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.enrollments
       SET status             = 'pending_verification',
           payment_proof_path = p_payment_proof_path,
           rejection_reason   = '',
           updated_at         = timezone('utc', now())
     WHERE id = v_existing.id
    RETURNING id INTO v_enroll_id;
    RETURN jsonb_build_object(
      'success', true,
      'enrollment_id', v_enroll_id,
      'seats_remaining', (v_session.capacity - v_active_count - 1),
      'message', 'Re-submitted'
    );
  END IF;

  INSERT INTO public.enrollments (session_id, student_id, status, payment_proof_path)
  VALUES (p_session_id, p_student_id, 'pending_verification', p_payment_proof_path)
  RETURNING id INTO v_enroll_id;

  RETURN jsonb_build_object(
    'success',         true,
    'enrollment_id',   v_enroll_id,
    'seats_remaining', (v_session.capacity - v_active_count - 1),
    'message',         'Registration submitted successfully'
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.create_enrollment(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_enrollment(uuid, uuid, text) TO authenticated, service_role;

-- 4. Harden integrity triggers (fail-closed JWT check, payment_proof_path prefix, specs_json & file_path protection)
CREATE OR REPLACE FUNCTION public.protect_orders_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $fn$
DECLARE
  jwt_role text;
BEGIN
  jwt_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '');
  IF jwt_role = 'service_role' OR session_user IN ('postgres', 'supabase_admin') OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.order_number IS DISTINCT FROM OLD.order_number
     OR NEW.buyer_id IS DISTINCT FROM OLD.buyer_id
     OR NEW.total_price IS DISTINCT FROM OLD.total_price
     OR NEW.bank_account_id IS DISTINCT FROM OLD.bank_account_id
     OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Access denied: customers cannot modify immutable order fields.';
  END IF;

  IF NEW.payment_proof_path IS DISTINCT FROM OLD.payment_proof_path
     AND NEW.payment_proof_path IS NOT NULL
     AND btrim(NEW.payment_proof_path) <> ''
     AND NOT (
       NEW.payment_proof_path LIKE OLD.buyer_id::text || '/%'
       OR NEW.payment_proof_path LIKE 'qr-ref://%'
     ) THEN
    RAISE EXCEPTION 'Access denied: invalid payment proof path.';
  END IF;

  IF OLD.status NOT IN ('pending_payment', 'pending_verification', 'rejected') THEN
    RAISE EXCEPTION 'Access denied: order can no longer be modified by customer.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status NOT IN ('pending_verification', 'cancelled') THEN
    RAISE EXCEPTION 'Access denied: invalid customer order status transition.';
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.protect_designs_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $fn$
DECLARE
  jwt_role text;
  v_protected_keys text[] := ARRAY[
    'payment_verified',
    'payment_verified_at',
    'accepted_by_admin',
    'accepted_by_admin_at',
    'designated_bank',
    'designated_bank_account_id',
    'production_stage',
    'workflow_stage',
    'stage_history',
    'finished_at'
  ];
  v_key text;
BEGIN
  jwt_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '');
  IF jwt_role = 'service_role' OR session_user IN ('postgres', 'supabase_admin') OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.submitted_by IS DISTINCT FROM OLD.submitted_by
     OR NEW.file_path IS DISTINCT FROM OLD.file_path
     OR NEW.quoted_price IS DISTINCT FROM OLD.quoted_price
     OR NEW.admin_reply IS DISTINCT FROM OLD.admin_reply
     OR NEW.linked_order_id IS DISTINCT FROM OLD.linked_order_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Access denied: customers cannot modify design quote, file path, or administrative fields.';
  END IF;

  -- Prevent customers from tampering with server-managed workflow/payment keys inside specs_json
  FOREACH v_key IN ARRAY v_protected_keys
  LOOP
    IF (COALESCE(NEW.specs_json, '{}'::jsonb) -> v_key) IS DISTINCT FROM (COALESCE(OLD.specs_json, '{}'::jsonb) -> v_key) THEN
      RAISE EXCEPTION 'Access denied: cannot modify protected design workflow or payment field "%".', v_key;
    END IF;
  END LOOP;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (OLD.status = 'quoted' AND NEW.status IN ('accepted', 'declined')) THEN
      RAISE EXCEPTION 'Access denied: invalid design status transition.';
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.protect_enrollments_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $fn$
DECLARE
  jwt_role text;
  v_is_session_teacher boolean;
BEGIN
  jwt_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '');
  IF jwt_role = 'service_role' OR session_user IN ('postgres', 'supabase_admin') OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.class_sessions cs
    WHERE cs.id = OLD.session_id AND cs.teacher_id = auth.uid()
  ) INTO v_is_session_teacher;

  IF v_is_session_teacher AND public.is_teacher() THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.session_id IS DISTINCT FROM OLD.session_id
       OR NEW.student_id IS DISTINCT FROM OLD.student_id
       OR NEW.payment_proof_path IS DISTINCT FROM OLD.payment_proof_path
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'Access denied: teachers cannot reassign enrollment identity or proof.';
    END IF;
    RETURN NEW;
  END IF;

  -- Student caller
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.session_id IS DISTINCT FROM OLD.session_id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.attended IS DISTINCT FROM OLD.attended
     OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
     OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
     OR NEW.rejection_reason IS DISTINCT FROM OLD.rejection_reason
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Access denied: students cannot modify verification or attendance fields.';
  END IF;

  IF NEW.payment_proof_path IS DISTINCT FROM OLD.payment_proof_path
     AND NEW.payment_proof_path IS NOT NULL
     AND btrim(NEW.payment_proof_path) <> ''
     AND NOT (
       NEW.payment_proof_path LIKE OLD.student_id::text || '/%'
       OR NEW.payment_proof_path LIKE 'qr-ref://%'
     ) THEN
    RAISE EXCEPTION 'Access denied: invalid payment proof path.';
  END IF;

  IF OLD.status NOT IN ('pending_verification', 'rejected') THEN
    RAISE EXCEPTION 'Access denied: enrollment can no longer be modified by student.';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status NOT IN ('pending_verification', 'cancelled') THEN
    RAISE EXCEPTION 'Access denied: students cannot approve enrollments.';
  END IF;

  RETURN NEW;
END;
$fn$;

-- 5. Enforce initial status = 'scheduled' on non-admin class_sessions inserts
CREATE OR REPLACE FUNCTION public.protect_class_sessions_insert()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $fn$
DECLARE
  jwt_role text;
BEGIN
  jwt_role := coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), auth.role(), '');
  IF jwt_role = 'service_role' OR session_user IN ('postgres', 'supabase_admin') OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  NEW.status := 'scheduled';
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_protect_class_sessions_insert ON public.class_sessions;
CREATE TRIGGER trg_protect_class_sessions_insert
  BEFORE INSERT ON public.class_sessions
  FOR EACH ROW EXECUTE PROCEDURE public.protect_class_sessions_insert();

-- 6. Enforce is_active_user() across user-facing RLS policies
DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE USING ((auth.uid() = id AND public.is_active_user()) OR public.is_admin())
  WITH CHECK ((auth.uid() = id AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "orders_select" ON public.orders;
CREATE POLICY "orders_select" ON public.orders
  FOR SELECT USING ((buyer_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "orders_update" ON public.orders;
CREATE POLICY "orders_update" ON public.orders
  FOR UPDATE USING (
    public.is_admin() OR
    (buyer_id = auth.uid() AND public.is_active_user() AND status IN ('pending_payment', 'pending_verification', 'rejected'))
  )
  WITH CHECK (
    public.is_admin() OR
    (buyer_id = auth.uid() AND public.is_active_user() AND status IN ('pending_payment', 'pending_verification', 'cancelled'))
  );

DROP POLICY IF EXISTS "order_items_select" ON public.order_items;
CREATE POLICY "order_items_select" ON public.order_items
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND ((o.buyer_id = auth.uid() AND public.is_active_user()) OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "osh_select" ON public.order_status_history;
CREATE POLICY "osh_select" ON public.order_status_history
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_id AND ((o.buyer_id = auth.uid() AND public.is_active_user()) OR public.is_admin())
    )
  );

DROP POLICY IF EXISTS "designs_select" ON public.designs;
CREATE POLICY "designs_select" ON public.designs
  FOR SELECT USING ((submitted_by = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "designs_insert" ON public.designs;
CREATE POLICY "designs_insert" ON public.designs
  FOR INSERT WITH CHECK (
    public.is_admin() OR
    (
      submitted_by = auth.uid()
      AND public.is_active_user()
      AND status = 'new'
      AND quoted_price IS NULL
      AND linked_order_id IS NULL
      AND (
        file_path IS NULL
        OR file_path = ''
        OR file_path = 'spec-draft-pending-artwork'
        OR file_path LIKE auth.uid()::text || '/%'
      )
    )
  );

DROP POLICY IF EXISTS "designs_update" ON public.designs;
CREATE POLICY "designs_update" ON public.designs
  FOR UPDATE USING (
    public.is_admin() OR
    (submitted_by = auth.uid() AND public.is_active_user() AND status IN ('quoted', 'accepted'))
  )
  WITH CHECK (
    public.is_admin() OR
    (submitted_by = auth.uid() AND public.is_active_user() AND status IN ('quoted', 'accepted', 'declined'))
  );

DROP POLICY IF EXISTS "enrollments_select" ON public.enrollments;
CREATE POLICY "enrollments_select" ON public.enrollments
  FOR SELECT USING (
    (student_id = auth.uid() AND public.is_active_user()) OR public.is_admin() OR
    (public.is_active_user() AND EXISTS (
      SELECT 1 FROM public.class_sessions cs
      WHERE cs.id = session_id AND cs.teacher_id = auth.uid()
    ))
  );

DROP POLICY IF EXISTS "enrollments_update" ON public.enrollments;
CREATE POLICY "enrollments_update" ON public.enrollments
  FOR UPDATE
  USING (
    public.is_admin() OR
    (public.is_active_user() AND EXISTS (
      SELECT 1 FROM public.class_sessions cs
      WHERE cs.id = session_id AND cs.teacher_id = auth.uid()
    )) OR
    (student_id = auth.uid() AND public.is_active_user() AND status IN ('pending_verification', 'rejected'))
  )
  WITH CHECK (
    public.is_admin() OR
    (public.is_active_user() AND EXISTS (
      SELECT 1 FROM public.class_sessions cs
      WHERE cs.id = session_id AND cs.teacher_id = auth.uid()
    )) OR
    (student_id = auth.uid() AND public.is_active_user() AND status IN ('pending_verification', 'rejected', 'cancelled'))
  );

DROP POLICY IF EXISTS "notifications_select" ON public.notifications;
CREATE POLICY "notifications_select" ON public.notifications
  FOR SELECT USING ((user_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "notifications_update_own" ON public.notifications;
CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid() AND public.is_active_user())
  WITH CHECK (user_id = auth.uid() AND public.is_active_user());

-- 7. Remove overly permissive application/octet-stream MIME type from designs bucket
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
WHERE id = 'designs';
