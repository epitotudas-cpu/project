-- PHASE-6: Partneradmin prezentacioinditas es resztvevoi QR-check-in
-- 1. safety_training_attendees bovitese verification_method + egyszer hasznalatos QR token mezokkel
-- 2. safety_training_internal_ops_op_type_check bovitese ('event_start', 'qr_checkin')
-- 3. guard_safety_training_child_write() es audit_safety_training_attendee_write() frissitese
-- 4. RPC-k:
--    - get_partner_training_event_presentation(p_event_id uuid)
--    - start_partner_training_event(p_event_id uuid)
--    - issue_training_attendee_checkin_token(p_attendee_id uuid)
--    - preview_training_attendee_checkin_token(p_token text)        [service_role only]
--    - verify_training_attendee_checkin_token(p_token text)         [service_role only]

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Sema-bovites: safety_training_attendees
-- ----------------------------------------------------------------------------
ALTER TABLE public.safety_training_attendees
  ADD COLUMN IF NOT EXISTS verification_method text NULL,
  ADD COLUMN IF NOT EXISTS checkin_token_hash text NULL,
  ADD COLUMN IF NOT EXISTS checkin_token_issued_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS checkin_token_issued_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS checkin_token_expires_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS checkin_token_used_at timestamptz NULL;

ALTER TABLE public.safety_training_attendees
  DROP CONSTRAINT IF EXISTS safety_training_attendees_verification_method_check;

ALTER TABLE public.safety_training_attendees
  ADD CONSTRAINT safety_training_attendees_verification_method_check
  CHECK (verification_method IS NULL OR verification_method IN ('manual', 'qr_token'));

CREATE INDEX IF NOT EXISTS idx_safety_training_attendees_checkin_token_hash
  ON public.safety_training_attendees (checkin_token_hash)
  WHERE checkin_token_hash IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 2. Belso muveleti tipusok bovitese (meglévő 5 tipus megorzesevel)
-- ----------------------------------------------------------------------------
ALTER TABLE public.safety_training_internal_ops
  DROP CONSTRAINT IF EXISTS safety_training_internal_ops_op_type_check;

ALTER TABLE public.safety_training_internal_ops
  ADD CONSTRAINT safety_training_internal_ops_op_type_check
  CHECK (
    op_type = ANY (
      ARRAY[
        'close'::text,
        'correct'::text,
        'upload'::text,
        'doc_delete'::text,
        'assignment_write'::text,
        'event_start'::text,
        'qr_checkin'::text,
        'token_issue'::text
      ]
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Trigger frissites: guard_safety_training_child_write()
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
         OR NEW.attendance_status <> 'present' THEN
        RAISE EXCEPTION 'Érvénytelen QR-jelenlétigazolási állapotátmenet.'
          USING ERRCODE = '42501';
      END IF;
      NEW.verification_method := 'qr_token';
      NEW.checkin_token_used_at := clock_timestamp();
      -- QR-beváltáskor csak a beváltási mezők módosulhatnak; a token metaadatai változatlanok maradnak
      NEW.checkin_token_hash := OLD.checkin_token_hash;
      NEW.checkin_token_issued_by := OLD.checkin_token_issued_by;
      NEW.checkin_token_issued_at := OLD.checkin_token_issued_at;
      NEW.checkin_token_expires_at := OLD.checkin_token_expires_at;
      -- QR-beváltáskor recorded_by szigorúan NULL (nem auth.uid(), nem user_id)
      NEW.recorded_by := NULL;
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
-- 4. Audit trigger frissites: audit_safety_training_attendee_write()
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_safety_training_attendee_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event_id uuid;
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_internal boolean := false;
  v_is_qr boolean := false;
  v_details jsonb;
  v_actor_email text := 'server-enforced';
BEGIN
  v_event_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.event_id ELSE NEW.event_id END;
  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id AND op_type = 'correct'
  ) INTO v_internal;
  IF v_internal IS TRUE THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id AND op_type = 'qr_checkin'
  ) INTO v_is_qr;

  IF v_is_qr IS TRUE THEN
    v_actor_email := 'qr-checkin';
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_details := pg_catalog.jsonb_build_object(
      'event_id', OLD.event_id,
      'attendee_id', OLD.id,
      'operation', TG_OP,
      'actor_id', auth.uid(),
      'old_status', OLD.attendance_status,
      'old_verification_method', OLD.verification_method,
      'old_recorded_by', OLD.recorded_by,
      'old_recorded_at', OLD.recorded_at,
      'old_checkin_token_issued_by', OLD.checkin_token_issued_by,
      'old_checkin_token_used_at', OLD.checkin_token_used_at
    );
  ELSIF TG_OP = 'INSERT' THEN
    v_details := pg_catalog.jsonb_build_object(
      'event_id', NEW.event_id,
      'attendee_id', NEW.id,
      'operation', TG_OP,
      'actor_id', auth.uid(),
      'verification_source', COALESCE(NEW.verification_method, 'manual'),
      'new_status', NEW.attendance_status,
      'new_verification_method', NEW.verification_method,
      'new_recorded_by', NEW.recorded_by,
      'new_recorded_at', NEW.recorded_at
    );
  ELSE
    v_details := pg_catalog.jsonb_build_object(
      'event_id', NEW.event_id,
      'attendee_id', NEW.id,
      'operation', TG_OP,
      'actor_id', auth.uid(),
      'verification_source', CASE
        WHEN v_is_qr IS TRUE THEN 'qr_token'
        ELSE COALESCE(NEW.verification_method, 'manual')
      END,
      'old_status', OLD.attendance_status,
      'new_status', NEW.attendance_status,
      'old_verification_method', OLD.verification_method,
      'new_verification_method', NEW.verification_method,
      'old_recorded_by', OLD.recorded_by,
      'new_recorded_by', NEW.recorded_by,
      'old_recorded_at', OLD.recorded_at,
      'new_recorded_at', NEW.recorded_at,
      'old_checkin_token_issued_by', OLD.checkin_token_issued_by,
      'old_checkin_token_issued_at', OLD.checkin_token_issued_at,
      'old_checkin_token_expires_at', OLD.checkin_token_expires_at,
      'old_checkin_token_used_at', OLD.checkin_token_used_at,
      'name_changed', OLD.full_name IS DISTINCT FROM NEW.full_name
    );
  END IF;

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES (v_actor_email, 'SAFETY_TRAINING_ATTENDEE_' || TG_OP, 'safety_studio', v_details::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_safety_training_attendee_write() FROM PUBLIC, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. RPC: get_partner_training_event_presentation(p_event_id uuid)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_partner_training_event_presentation(p_event_id uuid)
RETURNS TABLE (
  event_id uuid,
  partner_id uuid,
  title text,
  status text,
  held_at timestamptz,
  presentation_id uuid,
  presentation_version_id uuid,
  presentation_version integer,
  presentation_snapshot jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_event public.safety_training_events%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Bejelentkezés szükséges.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_event
  FROM public.safety_training_events e
  WHERE e.id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az oktatási esemény nem található.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_admin_role() IS TRUE
    OR public.is_own_safety_training_event(v_event.id) IS TRUE
    OR public.can_partner_admin_view_training_event(v_event.id, v_event.partner_id) IS TRUE
  ) THEN
    RAISE EXCEPTION 'Nincs jogosultsága az esemény prezentációjának megtekintéséhez.' USING ERRCODE = '42501';
  END IF;

  IF v_event.status IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION 'Piszkozat vagy lemondott esemény prezentációja nem indítható el.' USING ERRCODE = '42501';
  END IF;

  IF v_event.presentation_snapshot IS NULL THEN
    RAISE EXCEPTION 'Az eseményhez nem tartozik érvényes prezentációs pillanatkép.' USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  SELECT
    v_event.id,
    v_event.partner_id,
    v_event.title,
    v_event.status,
    v_event.held_at,
    v_event.presentation_id,
    v_event.presentation_version_id,
    v_event.presentation_version,
    v_event.presentation_snapshot;
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_training_event_presentation(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_partner_training_event_presentation(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. RPC: start_partner_training_event(p_event_id uuid)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.start_partner_training_event(p_event_id uuid)
RETURNS TABLE (
  event_id uuid,
  status text,
  held_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_event public.safety_training_events%ROWTYPE;
  v_new_status text;
  v_new_held_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Bejelentkezés szükséges.' USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_event
  FROM public.safety_training_events e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az oktatási esemény nem található.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_admin_role() IS TRUE
    OR public.is_own_safety_training_event(v_event.id) IS TRUE
    OR public.can_partner_admin_view_training_event(v_event.id, v_event.partner_id) IS TRUE
  ) THEN
    RAISE EXCEPTION 'Nincs jogosultsága az oktatási esemény elindításához.' USING ERRCODE = '42501';
  END IF;

  IF v_event.status = 'in_progress' THEN
    -- Idempotens visszatérés: a held_at nem íródik felül
    RETURN QUERY SELECT v_event.id, v_event.status, v_event.held_at;
    RETURN;
  END IF;

  IF v_event.status <> 'scheduled' THEN
    RAISE EXCEPTION 'Csak ütemezett vagy folyamatban lévő oktatási esemény indítható el.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, v_event.id, 'event_start')
  ON CONFLICT DO NOTHING;

  UPDATE public.safety_training_events AS ste
  SET status = 'in_progress',
      held_at = COALESCE(ste.held_at, clock_timestamp()),
      updated_at = clock_timestamp()
  WHERE ste.id = v_event.id
  RETURNING ste.status, ste.held_at
    INTO v_new_status, v_new_held_at;

  DELETE FROM public.safety_training_internal_ops AS ops
  WHERE ops.txid = v_txid AND ops.event_id = v_event.id AND ops.op_type = 'event_start';

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES (
    'server-enforced',
    'SAFETY_TRAINING_EVENT_START',
    'safety_studio',
    pg_catalog.jsonb_build_object(
      'event_id', v_event.id,
      'partner_id', v_event.partner_id,
      'actor_id', v_uid,
      'old_status', v_event.status,
      'new_status', v_new_status,
      'held_at', v_new_held_at
    )::text
  );

  RETURN QUERY SELECT v_event.id, v_new_status, v_new_held_at;
END;
$$;

REVOKE ALL ON FUNCTION public.start_partner_training_event(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.start_partner_training_event(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 7. RPC: issue_training_attendee_checkin_token(p_attendee_id uuid)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.issue_training_attendee_checkin_token(p_attendee_id uuid)
RETURNS TABLE (
  attendee_id uuid,
  event_id uuid,
  raw_token text,
  expires_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_event public.safety_training_events%ROWTYPE;
  v_attendee public.safety_training_attendees%ROWTYPE;
  v_raw_token text;
  v_token_hash text;
  v_expires_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Bejelentkezés szükséges.' USING ERRCODE = '42501';
  END IF;

  -- Egységes zárolási sorrend a közvetlen UPDATE + guard triggerrel és a verify RPC-vel:
  -- először résztvevő (safety_training_attendees), utána esemény (safety_training_events)
  SELECT *
    INTO v_attendee
  FROM public.safety_training_attendees a
  WHERE a.id = p_attendee_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A résztvevő nem található.' USING ERRCODE = 'P0002';
  END IF;

  SELECT *
    INTO v_event
  FROM public.safety_training_events e
  WHERE e.id = v_attendee.event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az oktatási esemény nem található.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT (
    public.is_admin_role() IS TRUE
    OR public.is_own_safety_training_event(v_event.id) IS TRUE
    OR public.can_partner_admin_view_training_event(v_event.id, v_event.partner_id) IS TRUE
  ) THEN
    RAISE EXCEPTION 'Nincs jogosultsága QR-jelenléti kód kiadásához.' USING ERRCODE = '42501';
  END IF;

  IF v_attendee.partner_id IS DISTINCT FROM v_event.partner_id THEN
    RAISE EXCEPTION 'A résztvevő partnerazonosítója nem egyezik az eseménnyel.' USING ERRCODE = '42501';
  END IF;

  IF v_event.status <> 'in_progress' THEN
    RAISE EXCEPTION 'QR-jelenléti kód kizárólag folyamatban lévő (in_progress) eseménynél adható ki.' USING ERRCODE = '42501';
  END IF;

  IF v_attendee.attendance_status <> 'invited' THEN
    RAISE EXCEPTION 'QR-jelenléti kód kizárólag meghívott (invited) státuszú résztvevőnek adható ki.' USING ERRCODE = '42501';
  END IF;

  v_raw_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_raw_token, 'UTF8')),
    'hex'
  );
  v_expires_at := clock_timestamp() + interval '4 hours';

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, v_event.id, 'token_issue')
  ON CONFLICT DO NOTHING;

  UPDATE public.safety_training_attendees AS sta
  SET checkin_token_hash = v_token_hash,
      checkin_token_issued_by = v_uid,
      checkin_token_issued_at = clock_timestamp(),
      checkin_token_expires_at = v_expires_at,
      checkin_token_used_at = NULL,
      updated_at = clock_timestamp()
  WHERE sta.id = v_attendee.id;

  DELETE FROM public.safety_training_internal_ops AS ops
  WHERE ops.txid = v_txid AND ops.event_id = v_event.id AND ops.op_type = 'token_issue';

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES (
    'server-enforced',
    'SAFETY_TRAINING_CHECKIN_TOKEN_ISSUED',
    'safety_studio',
    pg_catalog.jsonb_build_object(
      'event_id', v_event.id,
      'attendee_id', v_attendee.id,
      'issued_by', v_uid,
      'expires_at', v_expires_at
    )::text
  );

  RETURN QUERY SELECT v_attendee.id, v_event.id, v_raw_token, v_expires_at;
END;
$$;

REVOKE ALL ON FUNCTION public.issue_training_attendee_checkin_token(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.issue_training_attendee_checkin_token(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 8. RPC: preview_training_attendee_checkin_token(p_token text) [service_role]
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.preview_training_attendee_checkin_token(p_token text)
RETURNS TABLE (
  valid boolean,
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
BEGIN
  IF v_clean_token IS NULL THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, 'Érvénytelen vagy hiányzó jelenléti kód.'::text;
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
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, 'A jelenléti kód érvénytelen vagy már lecserélték.'::text;
    RETURN;
  END IF;

  SELECT *
    INTO v_event
  FROM public.safety_training_events e
  WHERE e.id = v_attendee.event_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, 'A kapcsolódó oktatási esemény nem található.'::text;
    RETURN;
  END IF;

  SELECT p.name
    INTO v_partner_name
  FROM public.partners p
  WHERE p.id = v_event.partner_id;

  IF v_attendee.checkin_token_used_at IS NOT NULL THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, 'Ez a jelenléti kód már felhasználásra került.'::text;
    RETURN;
  END IF;

  IF v_attendee.checkin_token_expires_at IS NULL OR v_attendee.checkin_token_expires_at <= clock_timestamp() THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, 'A jelenléti kód lejárt.'::text;
    RETURN;
  END IF;

  IF v_event.status <> 'in_progress' THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, 'Az oktatási esemény jelenleg nem aktív.'::text;
    RETURN;
  END IF;

  IF v_attendee.attendance_status <> 'invited' THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, 'A jelenléti státusz már rögzítésre került.'::text;
    RETURN;
  END IF;

  -- Soha nem ad vissza résztvevő teljes nevet (adatvédelem) és nem használja fel a tokent
  RETURN QUERY SELECT true, v_event.id, v_event.title, v_partner_name, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.preview_training_attendee_checkin_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_training_attendee_checkin_token(text) TO service_role;

-- ----------------------------------------------------------------------------
-- 9. RPC: verify_training_attendee_checkin_token(p_token text) [service_role]
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_training_attendee_checkin_token(p_token text)
RETURNS TABLE (
  ok boolean,
  event_id uuid,
  event_title text,
  partner_name text,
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
BEGIN
  IF v_clean_token IS NULL THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz, 'Érvénytelen vagy hiányzó jelenléti kód.'::text;
    RETURN;
  END IF;

  v_token_hash := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_clean_token, 'UTF8')),
    'hex'
  );

  -- Egységes zárolási sorrend a közvetlen UPDATE + guard triggerrel és az issue RPC-vel:
  -- először résztvevő (safety_training_attendees), utána esemény (safety_training_events)
  SELECT *
    INTO v_attendee
  FROM public.safety_training_attendees a
  WHERE a.checkin_token_hash = v_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz, 'A jelenléti kód érvénytelen vagy már lecserélték.'::text;
    RETURN;
  END IF;

  SELECT *
    INTO v_event
  FROM public.safety_training_events e
  WHERE e.id = v_attendee.event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, NULL::timestamptz, 'A kapcsolódó oktatási esemény nem található.'::text;
    RETURN;
  END IF;

  SELECT p.name
    INTO v_partner_name
  FROM public.partners p
  WHERE p.id = v_event.partner_id;

  IF v_attendee.checkin_token_hash IS DISTINCT FROM v_token_hash THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, NULL::timestamptz, 'A jelenléti kód érvénytelen vagy már lecserélték.'::text;
    RETURN;
  END IF;

  IF v_attendee.checkin_token_used_at IS NOT NULL THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, NULL::timestamptz, 'Ez a jelenléti kód már felhasználásra került.'::text;
    RETURN;
  END IF;

  IF v_attendee.checkin_token_expires_at IS NULL OR v_attendee.checkin_token_expires_at <= clock_timestamp() THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, NULL::timestamptz, 'A jelenléti kód lejárt.'::text;
    RETURN;
  END IF;

  IF v_event.status <> 'in_progress' THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, NULL::timestamptz, 'Az oktatási esemény jelenleg nem aktív.'::text;
    RETURN;
  END IF;

  IF v_attendee.attendance_status <> 'invited' THEN
    RETURN QUERY SELECT false, v_event.id, v_event.title, v_partner_name, NULL::timestamptz, 'A jelenléti státusz már rögzítésre került.'::text;
    RETURN;
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, v_event.id, 'qr_checkin')
  ON CONFLICT DO NOTHING;

  UPDATE public.safety_training_attendees AS sta
  SET attendance_status = 'present',
      verification_method = 'qr_token',
      checkin_token_used_at = clock_timestamp(),
      recorded_by = NULL,
      recorded_at = clock_timestamp(),
      updated_at = clock_timestamp()
  WHERE sta.id = v_attendee.id
  RETURNING sta.recorded_at INTO v_verified_at;

  DELETE FROM public.safety_training_internal_ops AS ops
  WHERE ops.txid = v_txid AND ops.event_id = v_event.id AND ops.op_type = 'qr_checkin';

  RETURN QUERY SELECT true, v_event.id, v_event.title, v_partner_name, v_verified_at, NULL::text;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_training_attendee_checkin_token(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.verify_training_attendee_checkin_token(text) TO service_role;

-- ----------------------------------------------------------------------------
-- 10. RPC: correct_closed_training_attendee(...) zárolási sorrend egységesítése
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correct_closed_training_attendee(
  p_event_id uuid,
  p_attendee_id uuid,
  p_reason text,
  p_full_name text DEFAULT NULL::text,
  p_job_title text DEFAULT NULL::text,
  p_attendance_status text DEFAULT NULL::text
)
 RETURNS safety_training_attendees
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_ev public.safety_training_events;
  v_old public.safety_training_attendees;
  v_new public.safety_training_attendees;
BEGIN
  IF v_uid IS NULL OR p_event_id IS NULL OR p_attendee_id IS NULL THEN
    RAISE EXCEPTION 'Érvénytelen paraméterek.' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.char_length(v_reason) < 5 THEN
    RAISE EXCEPTION 'Legalább 5 karakteres indoklás kötelező.' USING ERRCODE = '22023';
  END IF;
  IF p_attendance_status = 'invited' THEN
    RAISE EXCEPTION 'Lezárt esemény résztvevőjének státusza nem állítható meghívott (invited) értékre.' USING ERRCODE = '22023';
  END IF;
  IF p_attendance_status IS NOT NULL
     AND p_attendance_status NOT IN ('present', 'absent', 'excused') THEN
    RAISE EXCEPTION 'Érvénytelen jelenléti státusz.' USING ERRCODE = '22023';
  END IF;
  IF p_full_name IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_full_name)) NOT BETWEEN 2 AND 150 THEN
    RAISE EXCEPTION 'A résztvevő neve 2–150 karakter lehet.' USING ERRCODE = '22023';
  END IF;
  IF p_job_title IS NOT NULL AND pg_catalog.char_length(pg_catalog.btrim(p_job_title)) > 120 THEN
    RAISE EXCEPTION 'A munkakör legfeljebb 120 karakter lehet.' USING ERRCODE = '22023';
  END IF;

  -- Egységes zárolási sorrend: először résztvevő (safety_training_attendees), utána esemény (safety_training_events)
  SELECT * INTO v_old FROM public.safety_training_attendees
  WHERE id = p_attendee_id AND event_id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A résztvevő nem található.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_ev.status IS DISTINCT FROM 'closed' THEN
    RAISE EXCEPTION 'Csak lezárt esemény résztvevője helyesbíthető.' USING ERRCODE = '42501';
  END IF;
  IF public.is_admin_role() IS NOT TRUE
     AND (v_ev.owner_user_id IS DISTINCT FROM v_uid
          OR public.can_current_expert_access_partner(v_ev.partner_id) IS NOT TRUE) THEN
    RAISE EXCEPTION 'Nincs aktív jogosultság a helyesbítéshez.' USING ERRCODE = '42501';
  END IF;
  IF p_attendance_status IS NULL AND v_old.attendance_status = 'invited' THEN
    RAISE EXCEPTION 'Meghívott (invited) státuszú résztvevő helyesbítéséhez érvényes végleges státusz (present, absent vagy excused) választása kötelező.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, p_event_id, 'correct');
  UPDATE public.safety_training_attendees
  SET full_name = COALESCE(NULLIF(pg_catalog.btrim(p_full_name), ''), full_name),
      job_title = CASE WHEN p_job_title IS NULL THEN job_title ELSE NULLIF(pg_catalog.btrim(p_job_title), '') END,
      attendance_status = COALESCE(p_attendance_status, attendance_status),
      -- recorded_by/recorded_at preserve the original attendance record provenance.
      updated_at = clock_timestamp()
  WHERE id = p_attendee_id RETURNING * INTO v_new;
  DELETE FROM public.safety_training_internal_ops
  WHERE txid = v_txid AND event_id = p_event_id AND op_type = 'correct';

  IF NOT EXISTS (
    SELECT 1
    FROM public.safety_training_attendees a
    WHERE a.event_id = p_event_id
      AND a.attendance_status = 'present'
  ) THEN
    RAISE EXCEPTION 'Lezárt eseményben legalább egy jelenlévő (present) résztvevőnek maradnia kell.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_ATTENDEE_CORRECT', 'safety_studio',
    pg_catalog.jsonb_build_object('event_id', p_event_id, 'attendee_id', p_attendee_id,
      'actor_id', v_uid, 'reason', v_reason,
      'old_attendance_status', v_old.attendance_status,
      'new_attendance_status', v_new.attendance_status,
      'old_verification_method', v_old.verification_method,
      'new_verification_method', v_new.verification_method,
      'old_recorded_by', v_old.recorded_by,
      'new_recorded_by', v_new.recorded_by,
      'old_recorded_at', v_old.recorded_at,
      'new_recorded_at', v_new.recorded_at,
      'old_checkin_token_issued_by', v_old.checkin_token_issued_by,
      'old_checkin_token_issued_at', v_old.checkin_token_issued_at,
      'old_checkin_token_expires_at', v_old.checkin_token_expires_at,
      'old_checkin_token_used_at', v_old.checkin_token_used_at,
      'name_changed', v_old.full_name IS DISTINCT FROM v_new.full_name,
      'job_title_changed', v_old.job_title IS DISTINCT FROM v_new.job_title)::text);
  RETURN v_new;
END;
$function$;

REVOKE ALL ON FUNCTION public.correct_closed_training_attendee(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.correct_closed_training_attendee(uuid, uuid, text, text, text, text) TO authenticated;

COMMIT;
