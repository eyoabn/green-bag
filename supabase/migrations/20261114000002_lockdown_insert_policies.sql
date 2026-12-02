-- ==============================================================================
-- RLS LOCKDOWN: Restrict direct inserts to audit log, notifications, and
-- order status history. All writes must go through SECURITY DEFINER functions
-- or server-side PostgreSQL pool / service_role.
-- ==============================================================================

-- 1. AUDIT LOG — Block direct inserts; only SECURITY DEFINER functions / service role may write
DROP POLICY IF EXISTS "Authenticated users can append to audit log" ON public.audit_log;
DROP POLICY IF EXISTS "audit_log_insert_admin" ON public.audit_log;
CREATE POLICY "Audit log insert blocked (use server functions only)" ON public.audit_log
  FOR INSERT WITH CHECK (false);

-- 2. NOTIFICATIONS — Block direct inserts; only SECURITY DEFINER functions / service role may write
DROP POLICY IF EXISTS "Authenticated users can create notifications" ON public.notifications;
DROP POLICY IF EXISTS "notifications_insert_admin" ON public.notifications;
CREATE POLICY "Notifications insert blocked (use server functions only)" ON public.notifications
  FOR INSERT WITH CHECK (false);

-- 3. ORDER STATUS HISTORY — Block direct inserts from arbitrary users
DROP POLICY IF EXISTS "Status history inserted by authenticated users" ON public.order_status_history;
DROP POLICY IF EXISTS "osh_insert_admin" ON public.order_status_history;
CREATE POLICY "Order status history insert blocked (use server functions only)" ON public.order_status_history
  FOR INSERT WITH CHECK (false);
