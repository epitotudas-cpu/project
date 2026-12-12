-- PHASE-6: Regisztralt dolgozok fiokhoz kotott QR-kodos jelenletigazolasa
-- 1. guard_safety_training_child_write(): regisztralt dolgozo QR-bevaltasakor recorded_by = OLD.user_id,
--    kulso dolgozonal (user_id IS NULL) recorded_by = NULL.
-- 2. preview_training_attendee_checkin_token(p_token): requires_auth visszaadasa (full_name tovabbra is rejtett).
-- 3. verify_training_attendee_checkin_token(p_token, p_caller_user_id):
--    FOR UPDATE zarolas alatt ellenorzi, hogy user_id IS NOT NULL eseten p_caller_user_id = v_attendee.user_id,
--    es sikeres igazolaskor visszaadja az attendee_full_name, partner_name, event_title, verified_at adatokat.

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Trigger frissites: guard_safety_training_child_write()
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 2. RPC: preview_training_attendee_checkin_token(p_token text) [service_role]
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.preview_training_attendee_checkin_token(text);

CREATE OR REPLACE FUNCTION public.preview_training_attendee_checkin_token(p_token text)
RETURNS TABLE (
  valid boolean,
  requires_auth boolean,
  event_id uuid,
  event_title text,
  partner_name text,
  reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean_token text := NULLIF(pg_catalog.btrim(p_token), '');
  v_token_hash text;
  v_attendee public.safety_training_attendees%ROWTYPE;
  v_event public.safety_training_events%ROWTYPE;
  v_partner_name text;
  v_requires_auth boolean := false;
BEGIN
  IF v_clean_token IS NULL THEN
    RETURN QUERY SELECT false, false, NULL::uuid, NULL::text, NULL::text, 'Érvénytelen vagy hiányzó jelenléti kód.'::text;
    RETURN;
  END IF;

  v_token_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_clean_token, 'UTF8')),
    'hex'
  );

  SELECT *
    INTO v_attendee
  FROM public.safety_training_attendees a
  WHERE a.checkin_token_hash = v_token_hash;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, NULL::uuid, NULL::text, NULL::text, 'A jelenléti kód érvénytelen vagy már lecserélték.'::text;
    RETURN;
  END IF;

  v_requires_auth := (v_attendee.user_id IS NOT NULL);

  SELECT *
    INTO v_event
  FROM public.safety_training_events e
  WHERE e.id = v_attendee.event_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, v_requires_auth, NULL::uuid, NULL::text, NULL::text, 'A kapcsolódó oktatási esemény nem található.'::text;
    RETURN;
  END IF;

  SELECT p.name
    INTO v_partner_name
  FROM public.partners p
  WHERE p.id = v_event.partner_id;

  IF v_attendee.checkin_token_used_at IS NOT NULL THEN
    RETURN QUERY SELECT false, v_requires_auth, v_event.id, v_event.title, v_partner_name, 'Ez a jelenléti kód már felhasználásra került.'::text;
    RETURN;
  END IF;

  IF v_attendee.checkin_token_expires_at IS NULL OR v_attendee.checkin_token_expires_at <= clock_timestamp() THEN
    RETURN QUERY SELECT false, v_requires_auth, v_event.id, v_event.title, v_partner_name, 'A jelenléti kód lejárt.'::text;
    RETURN;
  END IF;

  IF v_event.status <> 'in_progress' THEN
    RETURN QUERY SELECT false, v_requires_auth, v_event.id, v_event.title, v_partner_name, 'Az oktatási esemény jelenleg nem aktív.'::text;
    RETURN;
  END IF;

  IF v_attendee.attendance_status <> 'invited' THEN
    RETURN QUERY SELECT false, v_requires_auth, v_event.id, v_event.title, v_partner_name, 'A jelenléti státusz már rögzítésre került.'::text;
    RETURN;
  END IF;

  -- Soha nem ad vissza résztvevő teljes nevet (adatvédelem) és nem használja fel a tokent
  RETURN QUERY SELECT true, v_requires_auth, v_event.id, v_event.title, v_partner_name, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.preview_training_attendee_checkin_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_training_attendee_checkin_token(text) TO service_role;

-- ----------------------------------------------------------------------------
-- 3. RPC: verify_training_attendee_checkin_token(p_token, p_caller_user_id) [service_role]
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.verify_training_attendee_checkin_token(text);

CREATE OR REPLACE FUNCTION public.verify_training_attendee_checkin_token(
  p_token text,
  p_caller_user_id uuid DEFAULT NULL
)
RETURNS TABLE (
  ok boolean,
  requires_auth boolean,
  auth_error boolean,
  event_id uuid,
  event_title text,
  partner_name text,
  attendee_full_name text,
  verified_at timestamptz,
  reason text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_clean_token text := NULLIF(pg_catalog.btrim(p_token), '');
  v_token_hash text;
  v_event public.safety_training_events%ROWTYPE;
  v_attendee public.safety_training_attendees%ROWTYPE;
  v_partner_name text;
  v_verified_at timestamptz;
  v_requires_auth boolean := false;
BEGIN
  IF v_clean_token IS NULL THEN
    RETURN QUERY SELECT false, false, false, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::timestamptz,
      'Érvénytelen vagy hiányzó jelenléti kód.'::text;
    RETURN;
  END IF;

  v_token_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_clean_token, 'UTF8')),
    'hex'
  );

  -- Egységes zárolási sorrend: először résztvevő (safety_training_attendees), utána esemény (safety_training_events)
  SELECT *
    INTO v_attendee
  FROM public.safety_training_attendees a
  WHERE a.checkin_token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, false, false, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::timestamptz,
      'A jelenléti kód érvénytelen vagy már lecserélték.'::text;
    RETURN;
  END IF;

  v_requires_auth := (v_attendee.user_id IS NOT NULL);

  SELECT *
    INTO v_event
  FROM public.safety_training_events e
  WHERE e.id = v_attendee.event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, v_requires_auth, false, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::timestamptz,
      'A kapcsolódó oktatási esemény nem található.'::text;
    RETURN;
  END IF;

  SELECT p.name
    INTO v_partner_name
  FROM public.partners p
  WHERE p.id = v_event.partner_id;

  IF v_attendee.checkin_token_hash IS DISTINCT FROM v_token_hash THEN
    RETURN QUERY SELECT false, v_requires_auth, false, v_event.id, v_event.title, v_partner_name, NULL::text, NULL::timestamptz,
      'A jelenléti kód érvénytelen vagy már lecserélték.'::text;
    RETURN;
  END IF;

  IF v_attendee.checkin_token_used_at IS NOT NULL THEN
    RETURN QUERY SELECT false, v_requires_auth, false, v_event.id, v_event.title, v_partner_name, NULL::text, NULL::timestamptz,
      'Ez a jelenléti kód már felhasználásra került.'::text;
    RETURN;
  END IF;

  IF v_attendee.checkin_token_expires_at IS NULL OR v_attendee.checkin_token_expires_at <= clock_timestamp() THEN
    RETURN QUERY SELECT false, v_requires_auth, false, v_event.id, v_event.title, v_partner_name, NULL::text, NULL::timestamptz,
      'A jelenléti kód lejárt.'::text;
    RETURN;
  END IF;

  IF v_event.status <> 'in_progress' THEN
    RETURN QUERY SELECT false, v_requires_auth, false, v_event.id, v_event.title, v_partner_name, NULL::text, NULL::timestamptz,
      'Az oktatási esemény jelenleg nem aktív.'::text;
    RETURN;
  END IF;

  IF v_attendee.attendance_status <> 'invited' THEN
    RETURN QUERY SELECT false, v_requires_auth, false, v_event.id, v_event.title, v_partner_name, NULL::text, NULL::timestamptz,
      'A jelenléti státusz már rögzítésre került.'::text;
    RETURN;
  END IF;

  -- Regisztrált dolgozó esetén kötelező a hitelesített saját felhasználói azonosító egyezése
  IF v_attendee.user_id IS NOT NULL THEN
    IF p_caller_user_id IS NULL THEN
      RETURN QUERY SELECT false, true, true, v_event.id, v_event.title, v_partner_name, NULL::text, NULL::timestamptz,
        'A jelenlét igazolásához bejelentkezés szükséges a saját ÉpítőTudás-fiókjába.'::text;
      RETURN;
    END IF;
    IF p_caller_user_id IS DISTINCT FROM v_attendee.user_id THEN
      RETURN QUERY SELECT false, true, true, v_event.id, v_event.title, v_partner_name, NULL::text, NULL::timestamptz,
        'Ez a QR-kód másik dolgozóhoz tartozik. Saját fiókjával nem igazolhatja más jelenlétét.'::text;
      RETURN;
    END IF;
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, v_event.id, 'qr_checkin')
  ON CONFLICT DO NOTHING;

  UPDATE public.safety_training_attendees AS sta
  SET attendance_status = 'present',
      verification_method = 'qr_token',
      checkin_token_used_at = clock_timestamp(),
      recorded_by = CASE WHEN v_attendee.user_id IS NOT NULL THEN p_caller_user_id ELSE NULL END,
      recorded_at = clock_timestamp(),
      updated_at = clock_timestamp()
  WHERE sta.id = v_attendee.id
  RETURNING sta.recorded_at INTO v_verified_at;

  DELETE FROM public.safety_training_internal_ops AS ops
  WHERE ops.txid = v_txid AND ops.event_id = v_event.id AND ops.op_type = 'qr_checkin';

  RETURN QUERY SELECT true, v_requires_auth, false, v_event.id, v_event.title, v_partner_name, v_attendee.full_name, v_verified_at, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_training_attendee_checkin_token(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_training_attendee_checkin_token(text, uuid) TO service_role;

COMMIT;
