-- The fee being reviewed belongs to the booking, not to today's editable class listing.
ALTER TABLE public.enrollments ADD COLUMN IF NOT EXISTS tuition_amount numeric(12,2) CHECK (tuition_amount >= 0);

-- Pending bookings still have a fee to settle. Do not invent amounts for historical receipts.
UPDATE public.enrollments e SET tuition_amount = s.price
FROM public.class_sessions s WHERE s.id = e.session_id AND e.tuition_amount IS NULL
  AND e.status::text IN ('pending_verification', 'rejected');

CREATE OR REPLACE FUNCTION public.set_enrollment_tuition() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP = 'INSERT' OR (OLD.status::text = 'cancelled' AND NEW.status::text = 'pending_verification') THEN
    SELECT price INTO STRICT NEW.tuition_amount FROM public.class_sessions WHERE id = NEW.session_id;
  ELSIF NEW.tuition_amount IS DISTINCT FROM OLD.tuition_amount THEN
    RAISE EXCEPTION 'The booked tuition cannot be changed.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_enrollment_tuition ON public.enrollments;
CREATE TRIGGER trg_enrollment_tuition BEFORE INSERT OR UPDATE ON public.enrollments
FOR EACH ROW EXECUTE FUNCTION public.set_enrollment_tuition();
NOTIFY pgrst, 'reload schema';
