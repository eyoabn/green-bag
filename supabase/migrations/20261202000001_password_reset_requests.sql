-- ==============================================================================
-- PASSWORD RESET REQUESTS QUEUE
-- Stores customer forgot-password requests for admin review & link dispatch.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.password_reset_requests (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'dismissed')),
  handled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  handled_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_pwd_reset_status_created
  ON public.password_reset_requests (status, created_at DESC);

ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins manage password reset requests" ON public.password_reset_requests;
CREATE POLICY "Admins manage password reset requests" ON public.password_reset_requests
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
