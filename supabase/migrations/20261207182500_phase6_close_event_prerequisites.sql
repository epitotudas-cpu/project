-- PHASE-6-9B: Szerveroldali eseménylezárási védelem
-- A meglévő public.close_safety_training_event(uuid) RPC kiegészítése a kötelező
-- lezárási előfeltételekkel (held_at, résztvevők, státuszok, aktív signed_attendance_scan).
-- A meglévő jogosultságok, FOR UPDATE sorzárolás, internal_ops és auditnaplózás változatlan.

BEGIN;

CREATE OR REPLACE FUNCTION public.close_safety_training_event(p_event_id uuid)
 RETURNS safety_training_events
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_ev public.safety_training_events;
  v_total_attendees bigint := 0;
  v_invited_count bigint := 0;
  v_present_count bigint := 0;
  v_has_signed_scan boolean := false;
BEGIN
  IF v_uid IS NULL OR p_event_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és eseményazonosító szükséges.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az oktatási esemény nem található.';
  END IF;
  IF public.is_admin_role() IS NOT TRUE THEN
    IF v_ev.owner_user_id IS DISTINCT FROM v_uid OR (public.can_current_expert_access_partner(v_ev.partner_id) IS NOT TRUE) THEN
      RAISE EXCEPTION 'Nincs aktív jogosultság az esemény lezárásához.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF v_ev.status IS DISTINCT FROM 'completed' THEN
    RAISE EXCEPTION 'Csak befejezett (completed) státuszú esemény zárható le.';
  END IF;

  IF v_ev.held_at IS NULL THEN
    RAISE EXCEPTION 'Hiányzik a képzés tényleges megtartási időpontja.' USING ERRCODE = '22023';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE a.attendance_status = 'invited'),
    COUNT(*) FILTER (WHERE a.attendance_status = 'present')
  INTO v_total_attendees, v_invited_count, v_present_count
  FROM public.safety_training_attendees a
  WHERE a.event_id = p_event_id;

  IF v_total_attendees = 0 THEN
    RAISE EXCEPTION 'Az esemény lezárásához legalább egy résztvevő szükséges.' USING ERRCODE = '22023';
  END IF;
  IF v_invited_count > 0 THEN
    RAISE EXCEPTION 'Az esemény nem zárható le, amíg van meghívott (invited) státuszú résztvevő.' USING ERRCODE = '22023';
  END IF;
  IF v_present_count = 0 THEN
    RAISE EXCEPTION 'Az esemény lezárásához legalább egy jelenlévő (present) résztvevő szükséges.' USING ERRCODE = '22023';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.safety_training_documents d
    WHERE d.event_id = p_event_id
      AND d.partner_id = v_ev.partner_id
      AND d.document_type = 'signed_attendance_scan'
      AND d.delete_status = 'active'
  ) INTO v_has_signed_scan;

  IF v_has_signed_scan IS NOT TRUE THEN
    RAISE EXCEPTION 'Az esemény lezárásához legalább egy aktív, aláírt jelenléti ív (signed_attendance_scan) dokumentum szükséges.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type) VALUES (v_txid, p_event_id, 'close');
  UPDATE public.safety_training_events SET status = 'closed', closed_at = clock_timestamp(), closed_by = v_uid
  WHERE id = p_event_id RETURNING * INTO v_ev;
  DELETE FROM public.safety_training_internal_ops WHERE txid = v_txid AND event_id = p_event_id AND op_type = 'close';

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_EVENT_CLOSE', 'safety_studio',
    'event=' || p_event_id::text || ', old_status=completed, new_status=closed, actor=' || v_uid::text);
  RETURN v_ev;
END;
$function$;

REVOKE ALL ON FUNCTION public.close_safety_training_event(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.close_safety_training_event(uuid) TO authenticated;

COMMIT;
