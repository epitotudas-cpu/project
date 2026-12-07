-- PHASE-6-9D: Lezárt résztvevők adatkonzisztenciájának védelme
-- A meglévő public.correct_closed_training_attendee(...) RPC kiegészítése:
-- 1) 'invited' státusz tiltása lezárt esemény helyesbítésénél (beleértve a p_attendance_status IS NULL esetet,
--    ha a meglévő rekord még 'invited' státuszú);
-- 2) legalább egy 'present' státuszú résztvevő megőrzése az UPDATE utáni tényleges állapot alapján.
-- A meglévő jogosultságok, FOR UPDATE sorzárolások, internal_ops, provenance mezők és auditnaplózás változatlanok.

BEGIN;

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

  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_ev.status IS DISTINCT FROM 'closed' THEN
    RAISE EXCEPTION 'Csak lezárt esemény résztvevője helyesbíthető.' USING ERRCODE = '42501';
  END IF;
  IF public.is_admin_role() IS NOT TRUE
     AND (v_ev.owner_user_id IS DISTINCT FROM v_uid
          OR public.can_current_expert_access_partner(v_ev.partner_id) IS NOT TRUE) THEN
    RAISE EXCEPTION 'Nincs aktív jogosultság a helyesbítéshez.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_old FROM public.safety_training_attendees
  WHERE id = p_attendee_id AND event_id = p_event_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A résztvevő nem található.' USING ERRCODE = '42501';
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
      'name_changed', v_old.full_name IS DISTINCT FROM v_new.full_name,
      'job_title_changed', v_old.job_title IS DISTINCT FROM v_new.job_title)::text);
  RETURN v_new;
END;
$function$;

REVOKE ALL ON FUNCTION public.correct_closed_training_attendee(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.correct_closed_training_attendee(uuid, uuid, text, text, text, text) TO authenticated;

COMMIT;
