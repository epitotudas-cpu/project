-- PHASE-6-6B-2: Partnerizolációs triggerjavítás és partneradmin résztvevőkezelési RLS-migráció
-- 1. A meglévő public.guard_safety_training_child_write() kiegészítése a safety_training_attendees
--    user_id partnerizolációs ellenőrzésével (INSERT + user_id változást érintő UPDATE esetén).
-- 2. A meglévő public.safety_training_attendees sta_write RLS policy kiegészítése
--    a can_partner_admin_view_training_event(event_id, partner_id) helperrel.

BEGIN;

CREATE OR REPLACE FUNCTION public.guard_safety_training_child_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_event_id uuid;
  v_event_status text;
  v_event_partner uuid;
  v_has_op boolean := false;
  v_has_correct_op boolean := false;
  v_check_attendee_user boolean := false;
BEGIN
  -- Allow FK-driven attendee cleanup when a draft/scheduled parent event is deleted.
  IF TG_OP = 'DELETE' AND pg_catalog.pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_event_id := OLD.event_id;
  ELSE
    v_event_id := NEW.event_id;
  END IF;

  SELECT status, partner_id
    INTO v_event_status, v_event_partner
  FROM public.safety_training_events
  WHERE id = v_event_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A hivatkozott oktatási esemény nem található.' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id
      AND op_type IN ('correct', 'upload', 'doc_delete')
  ) INTO v_has_op;

  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id
      AND op_type = 'correct'
  ) INTO v_has_correct_op;

  -- Completed attendee records are immutable through direct table writes.
  -- The dedicated correction RPC uses the transaction-scoped 'correct' intent.
  IF TG_TABLE_NAME = 'safety_training_attendees'
     AND v_event_status = 'completed'
     AND v_has_correct_op IS NOT TRUE THEN
    RAISE EXCEPTION 'Befejezett esemény résztvevői közvetlenül nem módosíthatók.' USING ERRCODE = '42501';
  END IF;

  IF v_event_status IN ('closed', 'cancelled') AND v_has_op IS NOT TRUE THEN
    RAISE EXCEPTION 'Lezárt vagy lemondott esemény adatai közvetlenül nem módosíthatók.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.event_id IS DISTINCT FROM OLD.event_id THEN
    RAISE EXCEPTION 'Az eseményazonosító nem módosítható.' USING ERRCODE = '42501';
  END IF;

  IF TG_TABLE_NAME = 'safety_training_attendees' AND TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NEW.user_id IS NOT NULL THEN
      IF TG_OP = 'INSERT' THEN
        v_check_attendee_user := true;
      ELSIF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        v_check_attendee_user := true;
      END IF;

      IF v_check_attendee_user IS TRUE AND NOT EXISTS (
        SELECT 1
        FROM public.partner_users pu
        WHERE pu.partner_id = v_event_partner
          AND pu.user_id = NEW.user_id
      ) THEN
        RAISE EXCEPTION 'A megadott felhasználó nem tagja az esemény partnercégének.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF TG_OP = 'INSERT' OR NEW.attendance_status IS DISTINCT FROM OLD.attendance_status THEN
      IF v_has_op IS NOT TRUE THEN
        NEW.recorded_by := auth.uid();
        NEW.recorded_at := clock_timestamp();
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      NEW.recorded_by := OLD.recorded_by;
      NEW.recorded_at := OLD.recorded_at;
    END IF;
    NEW.updated_at := clock_timestamp();
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    NEW.partner_id := v_event_partner;
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_safety_training_child_write() FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS sta_write ON public.safety_training_attendees;

CREATE POLICY sta_write ON public.safety_training_attendees
  FOR ALL TO authenticated
  USING (
    public.is_admin_role() IS TRUE
    OR public.is_own_safety_training_event(event_id) IS TRUE
    OR public.can_partner_admin_view_training_event(event_id, partner_id) IS TRUE
  )
  WITH CHECK (
    public.is_admin_role() IS TRUE
    OR public.is_own_safety_training_event(event_id) IS TRUE
    OR public.can_partner_admin_view_training_event(event_id, partner_id) IS TRUE
  );

COMMIT;
