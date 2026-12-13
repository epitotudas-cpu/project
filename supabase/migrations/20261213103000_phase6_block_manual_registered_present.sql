-- PHASE-6 (2. fazis biztonsagi javitas):
-- Regisztralt dolgozo (user_id IS NOT NULL) jelenleti allapota kozvetlen INSERT/UPDATE utjan
-- (partneradmin altal vagy barmely kozvetlen klienshivasbol) nem allithato 'present' allapotra.
-- A regisztralt dolgozok jelenlete kizarolag hitelesitett QR-bevaltassal ('qr_checkin') igazolhato.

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
  v_has_qr_op boolean := false;
  v_has_token_issue_op boolean := false;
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

  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id
      AND op_type = 'qr_checkin'
  ) INTO v_has_qr_op;

  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id
      AND op_type = 'token_issue'
  ) INTO v_has_token_issue_op;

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

    IF v_has_qr_op IS TRUE THEN
      IF TG_OP <> 'UPDATE'
         OR v_event_status <> 'in_progress'
         OR OLD.attendance_status <> 'invited'
         OR NEW.attendance_status <> 'present'
         OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'Érvénytelen QR-jelenlétigazolási állapotátmenet.'
          USING ERRCODE = '42501';
      END IF;
      NEW.user_id := OLD.user_id;
      NEW.verification_method := 'qr_token';
      NEW.checkin_token_used_at := clock_timestamp();
      -- QR-beváltáskor csak a beváltási mezők módosulhatnak; a token metaadatai változatlanok maradnak
      NEW.checkin_token_hash := OLD.checkin_token_hash;
      NEW.checkin_token_issued_by := OLD.checkin_token_issued_by;
      NEW.checkin_token_issued_at := OLD.checkin_token_issued_at;
      NEW.checkin_token_expires_at := OLD.checkin_token_expires_at;
      -- Regisztrált dolgozónál recorded_by kötelezően OLD.user_id; külső dolgozónál szigorúan NULL
      IF OLD.user_id IS NOT NULL THEN
        IF NEW.recorded_by IS DISTINCT FROM OLD.user_id THEN
          RAISE EXCEPTION 'Regisztrált dolgozó jelenléte kizárólag saját felhasználói azonosítójával igazolható.'
            USING ERRCODE = '42501';
        END IF;
      ELSE
        NEW.recorded_by := NULL;
      END IF;
      NEW.recorded_at := clock_timestamp();
    ELSIF v_has_token_issue_op IS TRUE THEN
      IF TG_OP <> 'UPDATE'
         OR v_event_status <> 'in_progress'
         OR OLD.attendance_status <> 'invited'
         OR NEW.attendance_status <> 'invited' THEN
        RAISE EXCEPTION 'QR-token kizárólag folyamatban lévő esemény meghívott résztvevőjének adható ki.'
          USING ERRCODE = '42501';
      END IF;
      NEW.checkin_token_used_at := NULL;
      NEW.recorded_by := OLD.recorded_by;
      NEW.recorded_at := OLD.recorded_at;
      NEW.verification_method := OLD.verification_method;
    ELSE
      IF TG_OP = 'INSERT' THEN
        IF v_has_op IS NOT TRUE
           AND NEW.user_id IS NOT NULL
           AND NEW.attendance_status = 'present' THEN
          RAISE EXCEPTION 'Regisztrált dolgozó jelenléte kizárólag hitelesített QR-beváltással igazolható.'
            USING ERRCODE = '42501';
        END IF;
        IF v_has_op IS NOT TRUE THEN
          NEW.recorded_by := auth.uid();
          NEW.recorded_at := clock_timestamp();
        END IF;
        NEW.verification_method := CASE
          WHEN NEW.attendance_status = 'present' THEN 'manual'
          ELSE NULL
        END;
        NEW.checkin_token_hash := NULL;
        NEW.checkin_token_issued_by := NULL;
        NEW.checkin_token_issued_at := NULL;
        NEW.checkin_token_expires_at := NULL;
        NEW.checkin_token_used_at := NULL;
      ELSIF NEW.attendance_status IS DISTINCT FROM OLD.attendance_status THEN
        IF v_has_op IS NOT TRUE
           AND NEW.user_id IS NOT NULL
           AND NEW.attendance_status = 'present' THEN
          RAISE EXCEPTION 'Regisztrált dolgozó jelenléte kizárólag hitelesített QR-beváltással igazolható.'
            USING ERRCODE = '42501';
        END IF;
        IF v_has_op IS NOT TRUE THEN
          NEW.recorded_by := auth.uid();
          NEW.recorded_at := clock_timestamp();
        END IF;
        NEW.verification_method := CASE
          WHEN NEW.attendance_status = 'present' THEN 'manual'
          ELSE NULL
        END;
        -- Kézi státuszváltáskor a korábbi QR-token mezők teljes érvénytelenítése
        NEW.checkin_token_hash := NULL;
        NEW.checkin_token_issued_by := NULL;
        NEW.checkin_token_issued_at := NULL;
        NEW.checkin_token_expires_at := NULL;
        NEW.checkin_token_used_at := NULL;
      ELSE
        IF v_has_op IS NOT TRUE
           AND NEW.user_id IS DISTINCT FROM OLD.user_id
           AND NEW.user_id IS NOT NULL
           AND NEW.attendance_status = 'present' THEN
          RAISE EXCEPTION 'Regisztrált dolgozó jelenléte kizárólag hitelesített QR-beváltással igazolható.'
            USING ERRCODE = '42501';
        END IF;
        -- Közvetlen UPDATE esetén (státuszváltozás nélkül) a tokenmezők és verification_method védettek
        NEW.recorded_by := OLD.recorded_by;
        NEW.recorded_at := OLD.recorded_at;
        NEW.verification_method := OLD.verification_method;
        NEW.checkin_token_hash := OLD.checkin_token_hash;
        NEW.checkin_token_issued_by := OLD.checkin_token_issued_by;
        NEW.checkin_token_issued_at := OLD.checkin_token_issued_at;
        NEW.checkin_token_expires_at := OLD.checkin_token_expires_at;
        NEW.checkin_token_used_at := OLD.checkin_token_used_at;
      END IF;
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

REVOKE ALL ON FUNCTION public.guard_safety_training_child_write() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
