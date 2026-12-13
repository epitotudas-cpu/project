-- PHASE-4: Szerveroldali prezentacioinditasi kapu
-- Kozos elofeltetel-ellenorzo segedfuggveny es mindket prezentacios RPC
-- (start_partner_training_event, get_partner_training_event_presentation) vedelme.

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Belso kozos elofeltetel-ellenorzo segedfuggveny
-- Megjegyzes: a hivo RPC-k elotte FOR UPDATE zarolassal veszik fel a szulo
-- safety_training_events sort, ami a guard_safety_training_child_write() triggerrel
-- egyutt kizarja a parhuzamos resztvevo- es dokumentummodositast.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._assert_training_event_presentation_ready(p_event_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event_partner_id uuid;
  v_total_count integer := 0;
  v_reg_count integer := 0;
  v_ext_count integer := 0;
  v_reg_unsettled integer := 0;
  v_reg_present_unverified integer := 0;
  v_reg_present_qr integer := 0;
  v_ext_invalid integer := 0;
  v_group_type text;
  v_has_digital_pdf boolean := false;
  v_has_signed_scan boolean := false;
BEGIN
  SELECT e.partner_id
    INTO v_event_partner_id
  FROM public.safety_training_events e
  WHERE e.id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az oktatási esemény nem található.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT
    COUNT(*)::integer,
    COUNT(*) FILTER (WHERE a.user_id IS NOT NULL)::integer,
    COUNT(*) FILTER (WHERE a.user_id IS NULL)::integer,
    COUNT(*) FILTER (
      WHERE a.user_id IS NOT NULL
        AND (
          a.attendance_status IS NULL
          OR a.attendance_status = 'invited'
          OR a.attendance_status NOT IN ('present', 'absent', 'excused')
        )
    )::integer,
    COUNT(*) FILTER (
      WHERE a.user_id IS NOT NULL
        AND a.attendance_status = 'present'
        AND a.verification_method IS DISTINCT FROM 'qr_token'
    )::integer,
    COUNT(*) FILTER (
      WHERE a.user_id IS NOT NULL
        AND a.attendance_status = 'present'
        AND a.verification_method = 'qr_token'
    )::integer,
    COUNT(*) FILTER (
      WHERE a.user_id IS NULL
        AND (
          a.attendance_status IS NULL
          OR a.attendance_status NOT IN ('invited', 'present', 'absent', 'excused')
        )
    )::integer
  INTO
    v_total_count,
    v_reg_count,
    v_ext_count,
    v_reg_unsettled,
    v_reg_present_unverified,
    v_reg_present_qr,
    v_ext_invalid
  FROM public.safety_training_attendees a
  WHERE a.event_id = p_event_id;

  IF v_total_count = 0 THEN
    RAISE EXCEPTION 'Üres résztvevőlistával a prezentáció nem indítható el.'
      USING ERRCODE = '42501';
  END IF;

  IF v_reg_unsettled > 0 OR v_ext_invalid > 0 THEN
    RAISE EXCEPTION 'Minden regisztrált résztvevő jelenléti állapotát rendezni kell a prezentáció indítása előtt.'
      USING ERRCODE = '42501';
  END IF;

  IF v_reg_present_unverified > 0 THEN
    RAISE EXCEPTION 'Regisztrált dolgozó jelenléte kizárólag hitelesített QR-kóddal (qr_token) fogadható el.'
      USING ERRCODE = '42501';
  END IF;

  IF v_reg_count > 0 AND v_reg_present_qr = 0 THEN
    RAISE EXCEPTION 'Legalább egy regisztrált résztvevőnek QR-kóddal igazolt jelenléttel kell rendelkeznie.'
      USING ERRCODE = '42501';
  END IF;

  IF v_reg_count > 0 AND v_ext_count = 0 THEN
    v_group_type := 'registered_only';
  ELSIF v_reg_count > 0 AND v_ext_count > 0 THEN
    v_group_type := 'mixed';
  ELSE
    v_group_type := 'external_only';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.safety_training_documents d
    WHERE d.event_id = p_event_id
      AND d.partner_id = v_event_partner_id
      AND d.delete_status = 'active'
      AND d.document_type = 'attendance_sheet_pdf'
  ) INTO v_has_digital_pdf;

  SELECT EXISTS (
    SELECT 1
    FROM public.safety_training_documents d
    WHERE d.event_id = p_event_id
      AND d.partner_id = v_event_partner_id
      AND d.delete_status = 'active'
      AND d.document_type = 'signed_attendance_scan'
  ) INTO v_has_signed_scan;

  IF v_group_type IN ('registered_only', 'mixed') AND NOT v_has_digital_pdf THEN
    RAISE EXCEPTION 'A prezentáció indításához az aktív digitális jelenléti PDF archiválása kötelező.'
      USING ERRCODE = '42501';
  END IF;

  IF v_group_type IN ('external_only', 'mixed') AND NOT v_has_signed_scan THEN
    RAISE EXCEPTION 'A prezentáció indításához a külső résztvevők aláírt jelenléti ívének feltöltése kötelező.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public._assert_training_event_presentation_ready(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. RPC: get_partner_training_event_presentation(p_event_id uuid)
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
    RAISE EXCEPTION 'Nincs jogosultsága az esemény prezentációjának megtekintéséhez.' USING ERRCODE = '42501';
  END IF;

  IF v_event.status IN ('draft', 'cancelled') THEN
    RAISE EXCEPTION 'Piszkozat vagy lemondott esemény prezentációja nem indítható el.' USING ERRCODE = '42501';
  END IF;

  IF v_event.presentation_snapshot IS NULL THEN
    RAISE EXCEPTION 'Az eseményhez nem tartozik érvényes prezentációs pillanatkép.' USING ERRCODE = 'P0002';
  END IF;

  PERFORM public._assert_training_event_presentation_ready(v_event.id);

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
-- 3. RPC: start_partner_training_event(p_event_id uuid)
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

  IF v_event.status NOT IN ('scheduled', 'in_progress') THEN
    RAISE EXCEPTION 'Csak ütemezett vagy folyamatban lévő oktatási esemény indítható el.' USING ERRCODE = '42501';
  END IF;

  PERFORM public._assert_training_event_presentation_ready(v_event.id);

  IF v_event.status = 'in_progress' THEN
    -- Idempotens visszatérés: a held_at nem íródik felül
    RETURN QUERY SELECT v_event.id, v_event.status, v_event.held_at;
    RETURN;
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

COMMIT;
