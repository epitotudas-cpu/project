-- PHASE-6 (B fejlesztés): Munkavédelmi jelenléti kimutatások – kizárólag read-only RPC
-- Nem módosít meglévő táblát, oszlopot, indexet, RLS-t vagy RPC-t.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_safety_training_attendance_reports(
  p_partner_id uuid DEFAULT NULL,
  p_scope text DEFAULT 'auto'
)
RETURNS TABLE (
  attendee_id uuid,
  event_id uuid,
  event_title text,
  event_date timestamptz,
  scheduled_at timestamptz,
  held_at timestamptz,
  event_status text,
  partner_id uuid,
  partner_name text,
  full_name text,
  job_title text,
  is_registered boolean,
  attendance_status text,
  verification_method text,
  recorded_at timestamptz,
  documents jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_scope text := COALESCE(NULLIF(btrim(p_scope), ''), 'auto');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet szükséges.' USING ERRCODE = '42501';
  END IF;

  IF v_scope NOT IN ('auto', 'partner', 'expert') THEN
    RAISE EXCEPTION 'Érvénytelen kimutatási hatókör.' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    a.id AS attendee_id,
    e.id AS event_id,
    e.title AS event_title,
    COALESCE(e.held_at, e.scheduled_at, e.created_at) AS event_date,
    e.scheduled_at,
    e.held_at,
    e.status AS event_status,
    p.id AS partner_id,
    p.name AS partner_name,
    a.full_name,
    a.job_title,
    (a.user_id IS NOT NULL) AS is_registered,
    a.attendance_status,
    a.verification_method,
    a.recorded_at,
    COALESCE(
      (
        SELECT pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', d.id,
            'document_type', d.document_type,
            'original_filename', d.original_filename,
            'delete_status', d.delete_status,
            'deleted_at', d.deleted_at,
            'created_at', d.created_at
          )
          ORDER BY d.created_at DESC
        )
        FROM public.safety_training_documents d
        WHERE d.event_id = e.id
          AND d.partner_id = e.partner_id
      ),
      '[]'::jsonb
    ) AS documents
  FROM public.safety_training_attendees a
  JOIN public.safety_training_events e
    ON e.id = a.event_id
   AND e.partner_id = a.partner_id
  JOIN public.partners p
    ON p.id = e.partner_id
  WHERE (p_partner_id IS NULL OR e.partner_id = p_partner_id)
    AND (
      (
        v_scope IN ('auto', 'partner')
        AND public.is_partner_admin(e.partner_id) IS TRUE
        AND e.status <> 'draft'
      )
      OR (
        v_scope IN ('auto', 'expert')
        AND e.owner_user_id = v_uid
        AND public.can_current_expert_access_partner(e.partner_id) IS TRUE
      )
    )
  ORDER BY
    COALESCE(e.held_at, e.scheduled_at, e.created_at) DESC,
    e.title ASC,
    a.full_name ASC,
    a.id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_safety_training_attendance_reports(uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_safety_training_attendance_reports(uuid, text) TO authenticated;

COMMIT;
