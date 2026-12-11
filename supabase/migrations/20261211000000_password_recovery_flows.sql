-- Only the application database connection can access a recovery exchange.
-- Reissuing a link replaces the previous exchange for that account.
CREATE SCHEMA IF NOT EXISTS private;
CREATE TABLE IF NOT EXISTS private.password_recovery_flows (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  id uuid NOT NULL UNIQUE,
  email text NOT NULL,
  verifier text,
  code_digest text,
  retry_token text,
  expires_at timestamptz NOT NULL,
  CHECK ((verifier IS NOT NULL AND code_digest IS NULL AND retry_token IS NULL)
      OR (verifier IS NULL AND code_digest IS NOT NULL AND retry_token IS NOT NULL))
);
ALTER TABLE private.password_recovery_flows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.password_recovery_flows FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS password_recovery_expiry ON private.password_recovery_flows(expires_at);
