-- PHASE-6-1: oktatási események, résztvevők, dokumentum-metaadatok és R2-életciklus
-- Target: olmavxcmkvvcebgqxohe
-- Built from PHASE-6-1K/M/N, with live schema dependencies checked against production.
-- This migration creates database objects only. R2 Edge Functions and CORS are separate phases.
-- Do not run until the migration is reviewed against the current local branch.
BEGIN;

-- ----------------------------------------------------------------------------
-- 1. TÁBLÁK ÉS INDEXEK
-- ----------------------------------------------------------------------------
CREATE TABLE public.safety_expert_partner_assignments (
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  expert_user_id uuid NOT NULL REFERENCES public.safety_experts(user_id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  assigned_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (partner_id, expert_user_id)
);

CREATE TABLE public.safety_training_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE RESTRICT,
  owner_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  trainer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  presentation_id uuid NULL REFERENCES public.safety_presentations(id) ON DELETE SET NULL,
  presentation_version_id uuid NOT NULL REFERENCES public.safety_presentation_versions(id) ON DELETE RESTRICT,
  presentation_version integer NOT NULL CHECK (presentation_version >= 1),
  presentation_snapshot jsonb NOT NULL CHECK (jsonb_typeof(presentation_snapshot) = 'object'),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 200),
  training_type text NOT NULL DEFAULT 'general' CHECK (char_length(btrim(training_type)) >= 2),
  location text NULL,
  scheduled_at timestamptz NULL,
  held_at timestamptz NULL,
  notes text NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'scheduled', 'in_progress', 'completed', 'closed', 'cancelled')),
  closed_at timestamptz NULL,
  closed_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  last_correction_reason text NULL,
  last_corrected_at timestamptz NULL,
  last_corrected_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.safety_training_attendees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.safety_training_events(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE RESTRICT,
  user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL CHECK (char_length(btrim(full_name)) BETWEEN 2 AND 150),
  job_title text NULL CHECK (job_title IS NULL OR char_length(btrim(job_title)) <= 120),
  attendance_status text NOT NULL DEFAULT 'invited'
    CHECK (attendance_status IN ('invited', 'present', 'absent', 'excused')),
  recorded_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  recorded_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.safety_training_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.safety_training_events(id) ON DELETE RESTRICT,
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE RESTRICT,
  document_type text NOT NULL
    CHECK (document_type IN ('attendance_sheet_pdf', 'signed_attendance_scan', 'supporting_doc')),
  storage_path text NOT NULL UNIQUE
    CHECK (storage_path ~ '^training-docs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|webp|png|jpe?g)$'),
  original_filename text NOT NULL CHECK (char_length(btrim(original_filename)) BETWEEN 1 AND 255),
  mime_type text NOT NULL CHECK (mime_type IN ('application/pdf', 'image/webp', 'image/png', 'image/jpeg')),
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 1 AND 15728640),
  upload_url_expires_at timestamptz NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  delete_status text NOT NULL DEFAULT 'active' CHECK (delete_status IN ('active', 'deleted')),
  deleted_at timestamptz NULL,
  deleted_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.safety_training_document_upload_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.safety_training_events(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE RESTRICT,
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  document_type text NOT NULL
    CHECK (document_type IN ('attendance_sheet_pdf', 'signed_attendance_scan', 'supporting_doc')),
  storage_path text NOT NULL UNIQUE
    CHECK (storage_path ~ '^training-docs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|webp|png|jpe?g)$'),
  original_filename text NOT NULL CHECK (char_length(btrim(original_filename)) BETWEEN 1 AND 255),
  expected_mime_type text NOT NULL CHECK (expected_mime_type IN ('application/pdf', 'image/webp', 'image/png', 'image/jpeg')),
  verified_mime_type text NULL CHECK (verified_mime_type IS NULL OR verified_mime_type IN ('application/pdf', 'image/webp', 'image/png', 'image/jpeg')),
  max_size_bytes bigint NOT NULL DEFAULT 15728640 CHECK (max_size_bytes BETWEEN 1 AND 15728640),
  verified_size_bytes bigint NULL,
  is_closed_correction boolean NOT NULL DEFAULT false,
  correction_reason text NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'r2_verified', 'completed', 'failed', 'expired')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL
);

CREATE TABLE public.safety_training_r2_purge_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NULL REFERENCES public.safety_training_documents(id) ON DELETE SET NULL,
  event_id uuid NULL REFERENCES public.safety_training_events(id) ON DELETE SET NULL,
  partner_id uuid NULL REFERENCES public.partners(id) ON DELETE SET NULL,
  storage_path text NOT NULL
    CHECK (storage_path ~ '^training-docs/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|webp|png|jpe?g)$'),
  source_type text NOT NULL
    CHECK (source_type IN ('logical_delete', 'expired_upload_intent', 'failed_upload_intent', 'orphan_scan')),
  purge_status text NOT NULL DEFAULT 'pending'
    CHECK (purge_status IN ('pending', 'purging', 'purged', 'failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_http_status integer NULL,
  last_error text NULL,
  eligible_after timestamptz NOT NULL,
  last_attempted_at timestamptz NULL,
  purged_at timestamptz NULL,
  purged_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.safety_training_document_delete_intents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purge_queue_id uuid NOT NULL REFERENCES public.safety_training_r2_purge_queue(id) ON DELETE CASCADE,
  document_id uuid NULL REFERENCES public.safety_training_documents(id) ON DELETE SET NULL,
  event_id uuid NULL REFERENCES public.safety_training_events(id) ON DELETE SET NULL,
  requested_by uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  requested_by_role text NOT NULL DEFAULT 'authenticated' CHECK (requested_by_role IN ('authenticated', 'service_role')),
  CHECK ((requested_by_role = 'authenticated' AND requested_by IS NOT NULL) OR (requested_by_role = 'service_role' AND requested_by IS NULL)),
  storage_path text NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'r2_deleted', 'r2_failed', 'completed', 'expired')),
  r2_http_status integer NULL,
  error_detail text NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NULL
);

CREATE TABLE public.safety_training_internal_ops (
  txid text NOT NULL,
  event_id uuid NOT NULL,
  op_type text NOT NULL CHECK (op_type IN ('close', 'correct', 'upload', 'doc_delete')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (txid, event_id, op_type)
);

-- Indexek
CREATE INDEX idx_sepa_expert ON public.safety_expert_partner_assignments(expert_user_id, status);
CREATE INDEX idx_ste_partner_status ON public.safety_training_events(partner_id, status, scheduled_at DESC);
CREATE INDEX idx_ste_owner ON public.safety_training_events(owner_user_id, created_at DESC);
CREATE INDEX idx_ste_pres_ver ON public.safety_training_events(presentation_version_id);
CREATE INDEX idx_sta_event ON public.safety_training_attendees(event_id, attendance_status);
CREATE INDEX idx_sta_partner_user ON public.safety_training_attendees(partner_id, user_id);
CREATE UNIQUE INDEX uq_sta_event_user ON public.safety_training_attendees(event_id, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_std_event ON public.safety_training_documents(event_id, delete_status, created_at DESC);
CREATE INDEX idx_std_partner ON public.safety_training_documents(partner_id);
CREATE INDEX idx_stdui_pending ON public.safety_training_document_upload_intents(requested_by, status, expires_at);
CREATE UNIQUE INDEX uq_strpq_active_path ON public.safety_training_r2_purge_queue(storage_path)
  WHERE purge_status IN ('pending', 'purging', 'failed');
CREATE UNIQUE INDEX uq_stddi_active_queue ON public.safety_training_document_delete_intents(purge_queue_id)
  WHERE status IN ('pending', 'r2_deleted', 'r2_failed');
CREATE INDEX idx_strpq_eligible ON public.safety_training_r2_purge_queue(purge_status, eligible_after, created_at);
CREATE INDEX idx_stddi_expiry ON public.safety_training_document_delete_intents(purge_queue_id, status, expires_at);

-- ----------------------------------------------------------------------------
-- 2. NULL-BIZTOS SEGÉDFÜGGVÉNYEK (SECURITY DEFINER, SET search_path = '')
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._internal_can_safety_expert_access_partner(
  p_expert_user_id uuid,
  p_partner_id uuid
)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(
    p_expert_user_id IS NOT NULL
    AND p_partner_id IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.safety_experts se WHERE se.user_id = p_expert_user_id AND se.status = 'active')
    AND EXISTS (SELECT 1 FROM public.partners pa WHERE pa.id = p_partner_id AND pa.status = 'published')
    AND EXISTS (
      SELECT 1 FROM public.safety_expert_partner_assignments a
      WHERE a.partner_id = p_partner_id AND a.expert_user_id = p_expert_user_id AND a.status = 'active'
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.can_current_expert_access_partner(p_partner_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(public._internal_can_safety_expert_access_partner(auth.uid(), p_partner_id), false);
$$;

CREATE OR REPLACE FUNCTION public.is_own_safety_training_event(target_event_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(
    target_event_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.safety_training_events e
      WHERE e.id = target_event_id
        AND e.owner_user_id = auth.uid()
        AND (public.can_current_expert_access_partner(e.partner_id) IS TRUE)
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.can_partner_admin_view_training_event(target_event_id uuid, target_partner_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(
    (public.is_partner_admin(target_partner_id) IS TRUE) AND EXISTS (
      SELECT 1 FROM public.safety_training_events e
      WHERE e.id = target_event_id AND e.partner_id = target_partner_id AND e.status <> 'draft'
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.can_partner_member_view_training_event(target_event_id uuid, target_partner_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT COALESCE(
    (public.is_partner_contact(target_partner_id) IS TRUE) AND EXISTS (
      SELECT 1 FROM public.safety_training_events e
      WHERE e.id = target_event_id AND e.partner_id = target_partner_id
        AND e.status IN ('scheduled', 'in_progress', 'completed', 'closed')
    ),
    false
  );
$$;

-- ----------------------------------------------------------------------------
-- 3. ÁLLAPOTGÉP, SNAPSHOT-VÉDELEM ÉS AUDIT TRIGGEREK
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_safety_training_event_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_is_close boolean := false;
  v_is_correct boolean := false;
  v_ver_row public.safety_presentation_versions%ROWTYPE;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status IN ('closed', 'completed') THEN
      RAISE EXCEPTION 'Lezárt vagy befejezett oktatási esemény nem törölhető.' USING ERRCODE = '42501';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF public._internal_can_safety_expert_access_partner(NEW.owner_user_id, NEW.partner_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'A tulajdonos szakértő nem aktív vagy nincs hozzárendelve ehhez a partnerhez.' USING ERRCODE = '42501';
    END IF;
    IF public._internal_can_safety_expert_access_partner(NEW.trainer_user_id, NEW.partner_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Az elsődleges oktatónak aktív, a partnerhez rendelt szakértőnek kell lennie.' USING ERRCODE = '42501';
    END IF;
    SELECT * INTO v_ver_row
    FROM public.safety_presentation_versions
    WHERE id = NEW.presentation_version_id;
    IF NOT FOUND OR v_ver_row.owner_user_id IS DISTINCT FROM NEW.owner_user_id THEN
      RAISE EXCEPTION 'Érvénytelen vagy nem a tulajdonos szakértőhöz tartozó prezentációverzió.' USING ERRCODE = '42501';
    END IF;
    IF NEW.status NOT IN ('draft', 'scheduled', 'in_progress') THEN
      RAISE EXCEPTION 'Új esemény csak draft, scheduled vagy in_progress státusszal hozható létre.' USING ERRCODE = '42501';
    END IF;
    NEW.presentation_id := v_ver_row.presentation_id;
    NEW.presentation_version := v_ver_row.version;
    NEW.presentation_snapshot := v_ver_row.snapshot;
    NEW.closed_at := NULL;
    NEW.closed_by := NULL;
    NEW.last_correction_reason := NULL;
    NEW.last_corrected_at := NULL;
    NEW.last_corrected_by := NULL;
    NEW.created_at := clock_timestamp();
    NEW.updated_at := clock_timestamp();
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = OLD.id AND op_type = 'close'
  ) INTO v_is_close;
  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = OLD.id AND op_type = 'correct'
  ) INTO v_is_correct;

  IF OLD.status = 'closed' AND v_is_correct IS NOT TRUE THEN
    RAISE EXCEPTION 'Lezárt esemény közvetlenül nem módosítható; helyesbítő RPC szükséges.' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'Lemondott esemény nem módosítható.' USING ERRCODE = '42501';
  END IF;

  IF v_is_close IS NOT TRUE AND v_is_correct IS NOT TRUE
     AND (NEW.closed_at IS DISTINCT FROM OLD.closed_at
          OR NEW.closed_by IS DISTINCT FROM OLD.closed_by
          OR NEW.last_correction_reason IS DISTINCT FROM OLD.last_correction_reason
          OR NEW.last_corrected_at IS DISTINCT FROM OLD.last_corrected_at
          OR NEW.last_corrected_by IS DISTINCT FROM OLD.last_corrected_by) THEN
    RAISE EXCEPTION 'Lezárási és helyesbítési metaadat csak a megfelelő RPC-n keresztül módosítható.' USING ERRCODE = '42501';
  END IF;

  IF NEW.partner_id IS DISTINCT FROM OLD.partner_id
     OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    IF OLD.status IN ('completed', 'closed') THEN
      RAISE EXCEPTION 'Befejezett vagy lezárt esemény partnere és tulajdonosa nem módosítható.' USING ERRCODE = '42501';
    END IF;
    IF public._internal_can_safety_expert_access_partner(NEW.owner_user_id, NEW.partner_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Az új tulajdonos szakértő nincs aktívan hozzárendelve ehhez a partnerhez.' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NEW.trainer_user_id IS DISTINCT FROM OLD.trainer_user_id
     AND public._internal_can_safety_expert_access_partner(NEW.trainer_user_id, NEW.partner_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Az új elsődleges oktató nincs aktívan hozzárendelve ehhez a partnerhez.' USING ERRCODE = '42501';
  END IF;

  IF OLD.status = 'completed' THEN
    IF NEW.partner_id IS DISTINCT FROM OLD.partner_id
       OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
       OR NEW.trainer_user_id IS DISTINCT FROM OLD.trainer_user_id
       OR NEW.presentation_id IS DISTINCT FROM OLD.presentation_id
       OR NEW.presentation_version_id IS DISTINCT FROM OLD.presentation_version_id
       OR NEW.presentation_version IS DISTINCT FROM OLD.presentation_version
       OR NEW.presentation_snapshot IS DISTINCT FROM OLD.presentation_snapshot
       OR NEW.title IS DISTINCT FROM OLD.title
       OR NEW.training_type IS DISTINCT FROM OLD.training_type
       OR NEW.scheduled_at IS DISTINCT FROM OLD.scheduled_at
       OR (NEW.closed_at IS DISTINCT FROM OLD.closed_at AND v_is_close IS NOT TRUE)
       OR (NEW.closed_by IS DISTINCT FROM OLD.closed_by AND v_is_close IS NOT TRUE)
       OR NEW.last_correction_reason IS DISTINCT FROM OLD.last_correction_reason
       OR NEW.last_corrected_at IS DISTINCT FROM OLD.last_corrected_at
       OR NEW.last_corrected_by IS DISTINCT FROM OLD.last_corrected_by THEN
      RAISE EXCEPTION 'Befejezett esemény törzsadatai nem módosíthatók; csak helyszín, megtartási idő, megjegyzés vagy lezárás engedélyezett.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status = 'closed' AND OLD.status IS DISTINCT FROM 'closed' AND v_is_close IS NOT TRUE THEN
    RAISE EXCEPTION 'Az esemény csak a lezáró RPC-n keresztül zárható le.' USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status AND v_is_correct IS NOT TRUE THEN
    IF NOT (
      (OLD.status = 'draft' AND NEW.status IN ('scheduled', 'in_progress', 'cancelled')) OR
      (OLD.status = 'scheduled' AND NEW.status IN ('draft', 'in_progress', 'cancelled')) OR
      (OLD.status = 'in_progress' AND NEW.status IN ('completed', 'cancelled')) OR
      (OLD.status = 'completed' AND NEW.status = 'closed' AND v_is_close IS TRUE)
    ) THEN
      RAISE EXCEPTION 'Nem engedélyezett státuszátmenet: % -> %', OLD.status, NEW.status USING ERRCODE = '42501';
    END IF;
  END IF;

  IF OLD.status IN ('completed', 'closed') THEN
    NEW.partner_id := OLD.partner_id;
    NEW.owner_user_id := OLD.owner_user_id;
    NEW.trainer_user_id := OLD.trainer_user_id;
    NEW.presentation_id := OLD.presentation_id;
    NEW.presentation_version_id := OLD.presentation_version_id;
    NEW.presentation_version := OLD.presentation_version;
    NEW.presentation_snapshot := OLD.presentation_snapshot;
  ELSIF NEW.presentation_version_id IS DISTINCT FROM OLD.presentation_version_id
        OR NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    SELECT * INTO v_ver_row
    FROM public.safety_presentation_versions
    WHERE id = NEW.presentation_version_id;
    IF NOT FOUND OR v_ver_row.owner_user_id IS DISTINCT FROM NEW.owner_user_id THEN
      RAISE EXCEPTION 'Érvénytelen prezentációverzió.' USING ERRCODE = '42501';
    END IF;
    NEW.presentation_id := v_ver_row.presentation_id;
    NEW.presentation_version := v_ver_row.version;
    NEW.presentation_snapshot := v_ver_row.snapshot;
  ELSE
    -- The snapshot is server-derived and cannot be edited independently of its version.
    NEW.presentation_id := OLD.presentation_id;
    NEW.presentation_version := OLD.presentation_version;
    NEW.presentation_snapshot := OLD.presentation_snapshot;
  END IF;

  NEW.created_at := OLD.created_at;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_safety_training_event_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.safety_training_events
  FOR EACH ROW EXECUTE FUNCTION public.guard_safety_training_event_write();

CREATE OR REPLACE FUNCTION public.guard_safety_training_child_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_event_id uuid;
  v_event_status text;
  v_event_partner uuid;
  v_has_op boolean := false;
  v_has_correct_op boolean := false;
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
$$;

CREATE TRIGGER trg_guard_safety_training_attendees_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.safety_training_attendees
  FOR EACH ROW EXECUTE FUNCTION public.guard_safety_training_child_write();

CREATE TRIGGER trg_guard_safety_training_documents_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.safety_training_documents
  FOR EACH ROW EXECUTE FUNCTION public.guard_safety_training_child_write();

-- ----------------------------------------------------------------------------
-- 4. NULL-BIZTOS SECURITY DEFINER RPC-K
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.close_safety_training_event(p_event_id uuid)
RETURNS public.safety_training_events
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_ev public.safety_training_events;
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

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type) VALUES (v_txid, p_event_id, 'close');
  UPDATE public.safety_training_events SET status = 'closed', closed_at = clock_timestamp(), closed_by = v_uid
  WHERE id = p_event_id RETURNING * INTO v_ev;
  DELETE FROM public.safety_training_internal_ops WHERE txid = v_txid AND event_id = p_event_id AND op_type = 'close';

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_EVENT_CLOSE', 'safety_studio',
    'event=' || p_event_id::text || ', old_status=completed, new_status=closed, actor=' || v_uid::text);
  RETURN v_ev;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_verified_training_document_upload(p_intent_id uuid)
RETURNS public.safety_training_documents
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_intent public.safety_training_document_upload_intents;
  v_ev public.safety_training_events;
  v_doc public.safety_training_documents;
  v_ext text;
  v_op text;
BEGIN
  IF v_uid IS NULL OR p_intent_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és intent azonosító szükséges.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_intent FROM public.safety_training_document_upload_intents WHERE id = p_intent_id FOR UPDATE;
  IF NOT FOUND OR v_intent.requested_by IS DISTINCT FROM v_uid OR v_intent.status IS DISTINCT FROM 'r2_verified' THEN
    RAISE EXCEPTION 'Érvénytelen vagy nem ellenőrzött feltöltési intent.' USING ERRCODE = '42501';
  END IF;
  -- The signed PUT expiry only limits new uploads. Once the server has verified
  -- the object and marked the intent r2_verified, finalization remains valid.
  IF v_intent.verified_size_bytes IS NULL OR v_intent.verified_size_bytes < 1 OR v_intent.verified_size_bytes > v_intent.max_size_bytes THEN
    RAISE EXCEPTION 'Hiányzó vagy érvénytelen ellenőrzött fájlméret.' USING ERRCODE = '42501';
  END IF;
  IF v_intent.verified_mime_type IS NULL OR v_intent.verified_mime_type IS DISTINCT FROM v_intent.expected_mime_type THEN
    RAISE EXCEPTION 'A tényleges fájltípus nem egyezik az elvárt MIME-típussal.' USING ERRCODE = '42501';
  END IF;

  v_ext := pg_catalog.lower(pg_catalog.substring(v_intent.storage_path, '\.([a-z0-9]+)$'));
  IF NOT (
    (v_intent.expected_mime_type = 'application/pdf' AND v_ext = 'pdf') OR
    (v_intent.expected_mime_type = 'image/webp' AND v_ext = 'webp') OR
    (v_intent.expected_mime_type = 'image/png' AND v_ext = 'png') OR
    (v_intent.expected_mime_type = 'image/jpeg' AND v_ext IN ('jpg', 'jpeg'))
  ) THEN
    RAISE EXCEPTION 'A fájlkiterjesztés és a MIME-típus nem egyezik.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = v_intent.event_id FOR UPDATE;
  IF NOT FOUND OR v_ev.status = 'cancelled' THEN
    RAISE EXCEPTION 'Az esemény nem található vagy lemondott.' USING ERRCODE = '42501';
  END IF;
  IF v_intent.partner_id IS DISTINCT FROM v_ev.partner_id
     OR v_intent.storage_path NOT LIKE ('training-docs/' || v_ev.partner_id::text || '/' || v_ev.id::text || '/%') THEN
    RAISE EXCEPTION 'Partner- vagy objektumkulcs-eltérés.' USING ERRCODE = '42501';
  END IF;

  IF public.is_admin_role() IS NOT TRUE THEN
    IF v_ev.owner_user_id IS DISTINCT FROM v_uid OR (public.can_current_expert_access_partner(v_ev.partner_id) IS NOT TRUE) THEN
      RAISE EXCEPTION 'A szakértői hozzárendelés nem aktív vagy nincs tulajdonjog.' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_ev.status = 'closed' THEN
    IF v_intent.is_closed_correction IS NOT TRUE OR pg_catalog.char_length(pg_catalog.btrim(COALESCE(v_intent.correction_reason, ''))) < 5 THEN
      RAISE EXCEPTION 'Lezárt eseményhez érvényes helyesbítési intent és indoklás kötelező.' USING ERRCODE = '42501';
    END IF;
    v_op := 'correct';
  ELSE
    v_op := 'upload';
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type) VALUES (v_txid, v_ev.id, v_op);

  INSERT INTO public.safety_training_documents (
    event_id, partner_id, document_type, storage_path, original_filename,
    mime_type, size_bytes, upload_url_expires_at, uploaded_by
  )
  VALUES (
    v_ev.id, v_ev.partner_id, v_intent.document_type, v_intent.storage_path, v_intent.original_filename,
    v_intent.verified_mime_type, v_intent.verified_size_bytes, v_intent.expires_at, v_uid
  )
  RETURNING * INTO v_doc;

  UPDATE public.safety_training_document_upload_intents SET status = 'completed', completed_at = clock_timestamp() WHERE id = p_intent_id;
  DELETE FROM public.safety_training_internal_ops WHERE txid = v_txid AND event_id = v_ev.id AND op_type = v_op;

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced',
    CASE WHEN v_ev.status = 'closed' THEN 'SAFETY_TRAINING_CLOSED_DOCUMENT_ADD' ELSE 'SAFETY_TRAINING_DOCUMENT_UPLOAD' END,
    'safety_studio',
    pg_catalog.jsonb_build_object('event_id', v_ev.id, 'document_id', v_doc.id,
      'size_bytes', v_doc.size_bytes, 'storage_path', v_doc.storage_path,
      'actor_id', v_uid,
      'closed_correction_reason', CASE WHEN v_ev.status = 'closed' THEN v_intent.correction_reason ELSE NULL END)::text);

  RETURN v_doc;
END;
$$;

CREATE OR REPLACE FUNCTION public.soft_delete_training_document(p_document_id uuid)
RETURNS public.safety_training_documents
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_doc public.safety_training_documents;
  v_ev public.safety_training_events;
BEGIN
  IF v_uid IS NULL OR p_document_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és dokumentumazonosító szükséges.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_doc FROM public.safety_training_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND OR v_doc.delete_status = 'deleted' THEN
    RAISE EXCEPTION 'A dokumentum nem található vagy már törölve lett.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = v_doc.event_id FOR UPDATE;
  IF NOT FOUND OR v_ev.status IN ('closed', 'cancelled') THEN
    RAISE EXCEPTION 'Lezárt vagy lemondott esemény dokumentuma nem törölhető.' USING ERRCODE = '42501';
  END IF;

  IF public.is_admin_role() IS NOT TRUE THEN
    IF v_ev.owner_user_id IS DISTINCT FROM v_uid OR (public.can_current_expert_access_partner(v_ev.partner_id) IS NOT TRUE) THEN
      RAISE EXCEPTION 'Nincs aktív jogosultság a dokumentum törléséhez.' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type) VALUES (v_txid, v_ev.id, 'doc_delete');
  UPDATE public.safety_training_documents
  SET delete_status = 'deleted', deleted_at = clock_timestamp(), deleted_by = v_uid
  WHERE id = p_document_id RETURNING * INTO v_doc;
  DELETE FROM public.safety_training_internal_ops WHERE txid = v_txid AND event_id = v_ev.id AND op_type = 'doc_delete';

  INSERT INTO public.safety_training_r2_purge_queue (
    document_id, event_id, partner_id, storage_path, source_type, purge_status, eligible_after
  )
  VALUES (v_doc.id, v_ev.id, v_ev.partner_id, v_doc.storage_path, 'logical_delete', 'pending', clock_timestamp())
  ON CONFLICT (storage_path) WHERE purge_status IN ('pending', 'purging', 'failed') DO NOTHING;

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_DOCUMENT_DELETE', 'safety_studio',
    'event=' || v_ev.id::text || ', doc=' || v_doc.id::text || ', path=' || v_doc.storage_path || ', actor=' || v_uid::text || ', mode=logical');

  RETURN v_doc;
END;
$$;

CREATE OR REPLACE FUNCTION public.begin_r2_purge(p_queue_id uuid)
RETURNS TABLE (delete_intent_id uuid, purge_queue_id uuid, storage_path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q public.safety_training_r2_purge_queue;
  v_existing public.safety_training_document_delete_intents;
  v_intent_id uuid;
BEGIN
  IF v_uid IS NULL OR public.is_admin_role() IS NOT TRUE OR p_queue_id IS NULL THEN
    RAISE EXCEPTION 'Fizikai R2 takarítást csak adminisztrátor indíthat.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_q FROM public.safety_training_r2_purge_queue WHERE id = p_queue_id FOR UPDATE;
  IF NOT FOUND OR v_q.purge_status = 'purged' THEN
    RAISE EXCEPTION 'A takarítási sor nem található vagy már lezárult.' USING ERRCODE = '42501';
  END IF;

  -- A már R2 által visszaigazolt eredmény nem járhat le: DB-véglegesítéshez visszaadjuk.
  UPDATE public.safety_training_document_delete_intents
  SET status = 'expired'
  WHERE purge_queue_id = p_queue_id
    AND status = 'pending'
    AND expires_at <= clock_timestamp();

  SELECT * INTO v_existing
  FROM public.safety_training_document_delete_intents
  WHERE purge_queue_id = p_queue_id
    AND (status IN ('r2_deleted', 'r2_failed') OR (status = 'pending' AND expires_at > clock_timestamp()))
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;
  IF FOUND THEN
    RETURN QUERY SELECT v_existing.id, v_q.id, v_q.storage_path;
    RETURN;
  END IF;

  IF v_q.eligible_after > clock_timestamp() THEN
    RAISE EXCEPTION 'A fizikai takarítás még nem esedékes (%).', v_q.eligible_after USING ERRCODE = '42501';
  END IF;

  UPDATE public.safety_training_r2_purge_queue
  SET purge_status = 'purging', last_attempted_at = clock_timestamp(), attempts = attempts + 1
  WHERE id = p_queue_id;

  INSERT INTO public.safety_training_document_delete_intents (
    purge_queue_id, document_id, event_id, requested_by, requested_by_role,
    storage_path, status, expires_at
  ) VALUES (
    v_q.id, v_q.document_id, v_q.event_id, v_uid, 'authenticated',
    v_q.storage_path, 'pending', clock_timestamp() + interval '120 seconds'
  ) RETURNING id INTO v_intent_id;

  RETURN QUERY SELECT v_intent_id, v_q.id, v_q.storage_path;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_r2_purge(p_delete_intent_id uuid)
RETURNS public.safety_training_r2_purge_queue
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q_id uuid;
  v_q public.safety_training_r2_purge_queue;
  v_intent public.safety_training_document_delete_intents;
BEGIN
  IF v_uid IS NULL OR public.is_admin_role() IS NOT TRUE OR p_delete_intent_id IS NULL THEN
    RAISE EXCEPTION 'Adminisztrátori jogosultság és intent azonosító szükséges.' USING ERRCODE = '42501';
  END IF;

  SELECT purge_queue_id INTO v_q_id
  FROM public.safety_training_document_delete_intents
  WHERE id = p_delete_intent_id;
  IF NOT FOUND OR v_q_id IS NULL THEN
    RAISE EXCEPTION 'A törlési intent nem található.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_q FROM public.safety_training_r2_purge_queue WHERE id = v_q_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A hivatkozott purge queue rekord nem található.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_intent FROM public.safety_training_document_delete_intents WHERE id = p_delete_intent_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A törlési intent nem található.' USING ERRCODE = '42501';
  END IF;

  IF v_intent.purge_queue_id IS DISTINCT FROM v_q.id
     OR v_intent.storage_path IS DISTINCT FROM v_q.storage_path
     OR v_intent.status NOT IN ('r2_deleted', 'r2_failed') THEN
    RAISE EXCEPTION 'Érvénytelen vagy nem igazolt R2 törlési intent.' USING ERRCODE = '42501';
  END IF;

  IF v_intent.status = 'r2_deleted' THEN
    UPDATE public.safety_training_r2_purge_queue
    SET purge_status = 'purged', last_http_status = v_intent.r2_http_status,
        last_error = NULL, purged_at = clock_timestamp(), purged_by = v_uid
    WHERE id = v_q.id RETURNING * INTO v_q;
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES ('server-enforced', 'SAFETY_TRAINING_R2_PURGE', 'safety_studio',
      pg_catalog.jsonb_build_object('queue_id', v_q.id, 'source_type', v_q.source_type,
        'storage_path', v_q.storage_path, 'r2_http_status', v_intent.r2_http_status,
        'actor_id', v_uid)::text);
  ELSE
    UPDATE public.safety_training_r2_purge_queue
    SET purge_status = 'failed', last_http_status = v_intent.r2_http_status,
        last_error = COALESCE(v_intent.error_detail, 'R2 törlési hiba'),
        eligible_after = clock_timestamp() + interval '60 seconds'
    WHERE id = v_q.id RETURNING * INTO v_q;
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES ('server-enforced', 'SAFETY_TRAINING_R2_PURGE_FAILED', 'safety_studio',
      pg_catalog.jsonb_build_object('queue_id', v_q.id, 'storage_path', v_q.storage_path,
        'r2_http_status', v_intent.r2_http_status, 'error_detail', v_intent.error_detail,
        'actor_id', v_uid)::text);
  END IF;

  UPDATE public.safety_training_document_delete_intents
  SET status = 'completed', completed_at = clock_timestamp()
  WHERE id = p_delete_intent_id;
  RETURN v_q;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. LEZÁRT ESEMÉNYEK INDOKOLT HELYESBÍTÉSE ÉS PARTNERI ÖSSZESÍTŐ
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.correct_closed_safety_training_event(
  p_event_id uuid,
  p_reason text,
  p_title text DEFAULT NULL,
  p_location text DEFAULT NULL,
  p_held_at timestamptz DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.safety_training_events
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_reason text := pg_catalog.btrim(COALESCE(p_reason, ''));
  v_old public.safety_training_events;
  v_new public.safety_training_events;
BEGIN
  IF v_uid IS NULL OR p_event_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és eseményazonosító szükséges.' USING ERRCODE = '42501';
  END IF;
  IF pg_catalog.char_length(v_reason) < 5 THEN
    RAISE EXCEPTION 'Legalább 5 karakteres indoklás kötelező.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_old FROM public.safety_training_events WHERE id = p_event_id FOR UPDATE;
  IF NOT FOUND OR v_old.status IS DISTINCT FROM 'closed' THEN
    RAISE EXCEPTION 'Csak lezárt esemény helyesbíthető.' USING ERRCODE = '42501';
  END IF;
  IF public.is_admin_role() IS NOT TRUE
     AND (v_old.owner_user_id IS DISTINCT FROM v_uid
          OR public.can_current_expert_access_partner(v_old.partner_id) IS NOT TRUE) THEN
    RAISE EXCEPTION 'Nincs aktív jogosultság a helyesbítéshez.' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, p_event_id, 'correct');
  UPDATE public.safety_training_events
  SET title = COALESCE(NULLIF(pg_catalog.btrim(p_title), ''), title),
      location = COALESCE(p_location, location),
      held_at = COALESCE(p_held_at, held_at),
      notes = COALESCE(p_notes, notes),
      last_correction_reason = v_reason,
      last_corrected_at = clock_timestamp(),
      last_corrected_by = v_uid,
      updated_at = clock_timestamp()
  WHERE id = p_event_id RETURNING * INTO v_new;
  DELETE FROM public.safety_training_internal_ops
  WHERE txid = v_txid AND event_id = p_event_id AND op_type = 'correct';

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_EVENT_CORRECT', 'safety_studio',
    pg_catalog.jsonb_build_object('event_id', p_event_id, 'actor_id', v_uid,
      'reason', v_reason, 'changed_title', v_old.title IS DISTINCT FROM v_new.title,
      'changed_location', v_old.location IS DISTINCT FROM v_new.location,
      'changed_held_at', v_old.held_at IS DISTINCT FROM v_new.held_at,
      'changed_notes', v_old.notes IS DISTINCT FROM v_new.notes)::text);
  RETURN v_new;
END;
$$;

CREATE OR REPLACE FUNCTION public.correct_closed_training_attendee(
  p_event_id uuid,
  p_attendee_id uuid,
  p_reason text,
  p_full_name text DEFAULT NULL,
  p_job_title text DEFAULT NULL,
  p_attendance_status text DEFAULT NULL
)
RETURNS public.safety_training_attendees
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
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
  IF p_attendance_status IS NOT NULL
     AND p_attendance_status NOT IN ('invited', 'present', 'absent', 'excused') THEN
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
$$;

CREATE OR REPLACE FUNCTION public.get_partner_training_event_basic(p_event_id uuid)
RETURNS TABLE (
  event_id uuid,
  partner_id uuid,
  title text,
  training_type text,
  location text,
  scheduled_at timestamptz,
  held_at timestamptz,
  status text,
  trainer_name text,
  created_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ev public.safety_training_events;
  v_allowed boolean;
BEGIN
  IF v_uid IS NULL OR p_event_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és eseményazonosító szükséges.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az esemény nem található.' USING ERRCODE = '42501';
  END IF;

  v_allowed := (
    public.is_admin_role() IS TRUE
    OR (v_ev.owner_user_id IS NOT DISTINCT FROM v_uid
        AND public.can_current_expert_access_partner(v_ev.partner_id) IS TRUE)
    OR (v_ev.status IN ('scheduled', 'in_progress', 'completed', 'closed')
        AND public.is_partner_contact(v_ev.partner_id) IS TRUE)
    OR (v_ev.status = 'cancelled'
        AND public.is_partner_admin(v_ev.partner_id) IS TRUE)
  );
  IF v_allowed IS NOT TRUE THEN
    RAISE EXCEPTION 'Nincs jogosultság az oktatási esemény megtekintéséhez.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT e.id, e.partner_id, e.title, e.training_type, e.location,
         e.scheduled_at, e.held_at, e.status,
         COALESCE(NULLIF(pg_catalog.btrim(p.full_name), ''), 'Oktató') AS trainer_name,
         e.created_at
  FROM public.safety_training_events e
  LEFT JOIN public.profiles p ON p.id = e.trainer_user_id
  WHERE e.id = p_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_partner_training_event_summary(p_event_id uuid)
RETURNS TABLE (
  event_id uuid,
  total_attendees bigint,
  present_count bigint,
  absent_count bigint,
  excused_count bigint,
  invited_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ev public.safety_training_events;
  v_allowed boolean;
BEGIN
  IF v_uid IS NULL OR p_event_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és eseményazonosító szükséges.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = p_event_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az esemény nem található.' USING ERRCODE = '42501';
  END IF;

  v_allowed := (
    public.is_admin_role() IS TRUE
    OR (v_ev.owner_user_id IS NOT DISTINCT FROM v_uid
        AND public.can_current_expert_access_partner(v_ev.partner_id) IS TRUE)
    OR (v_ev.status IN ('scheduled', 'in_progress', 'completed', 'closed')
        AND public.is_partner_contact(v_ev.partner_id) IS TRUE)
    OR (v_ev.status = 'cancelled'
        AND public.is_partner_admin(v_ev.partner_id) IS TRUE)
  );
  IF v_allowed IS NOT TRUE THEN
    RAISE EXCEPTION 'Nincs jogosultság az esemény összesítőjéhez.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT p_event_id,
    COUNT(*)::bigint,
    COUNT(*) FILTER (WHERE a.attendance_status = 'present')::bigint,
    COUNT(*) FILTER (WHERE a.attendance_status = 'absent')::bigint,
    COUNT(*) FILTER (WHERE a.attendance_status = 'excused')::bigint,
    COUNT(*) FILTER (WHERE a.attendance_status = 'invited')::bigint
  FROM public.safety_training_attendees a
  WHERE a.event_id = p_event_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_partner_admin_training_events(p_partner_id uuid DEFAULT NULL)
RETURNS TABLE (
  event_id uuid,
  partner_id uuid,
  title text,
  training_type text,
  location text,
  scheduled_at timestamptz,
  held_at timestamptz,
  status text,
  presentation_id uuid,
  presentation_version integer,
  trainer_name text,
  closed_at timestamptz,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := (public.is_admin_role() IS TRUE);
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet szükséges.' USING ERRCODE = '42501';
  END IF;

  IF p_partner_id IS NOT NULL THEN
    IF v_is_admin IS NOT TRUE AND (public.is_partner_admin(p_partner_id) IS NOT TRUE) THEN
      RAISE EXCEPTION 'Nincs partner-admin jogosultság ehhez a partnerhez.' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    e.id,
    e.partner_id,
    e.title,
    e.training_type,
    e.location,
    e.scheduled_at,
    e.held_at,
    e.status,
    e.presentation_id,
    e.presentation_version,
    COALESCE(NULLIF(pg_catalog.btrim(p.full_name), ''), 'Oktató') AS trainer_name,
    e.closed_at,
    e.created_at,
    e.updated_at
  FROM public.safety_training_events e
  LEFT JOIN public.profiles p ON p.id = e.trainer_user_id
  WHERE e.status <> 'draft'
    AND (
      (p_partner_id IS NOT NULL AND e.partner_id = p_partner_id)
      OR (p_partner_id IS NULL AND (v_is_admin IS TRUE OR (public.is_partner_admin(e.partner_id) IS TRUE)))
    )
  ORDER BY COALESCE(e.scheduled_at, e.created_at) DESC, e.created_at DESC;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. SERVICE_ROLE PURGE RPC-K (CSAK ÜTEMEZETT HÁTTÉRFOLYAMAT)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.service_begin_r2_purge(p_queue_id uuid)
RETURNS TABLE (delete_intent_id uuid, purge_queue_id uuid, storage_path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_q public.safety_training_r2_purge_queue;
  v_existing public.safety_training_document_delete_intents;
  v_intent_id uuid;
BEGIN
  IF (auth.uid() IS NULL AND COALESCE(auth.jwt()->>'role', '') = 'service_role') IS NOT TRUE
     OR p_queue_id IS NULL THEN
    RAISE EXCEPTION 'Csak service_role háttérfolyamat indíthatja.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_q FROM public.safety_training_r2_purge_queue WHERE id = p_queue_id FOR UPDATE;
  IF NOT FOUND OR v_q.purge_status = 'purged' THEN
    RAISE EXCEPTION 'A takarítási sor nem található vagy már lezárult.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.safety_training_document_delete_intents
  SET status = 'expired'
  WHERE purge_queue_id = p_queue_id AND status = 'pending'
    AND expires_at <= clock_timestamp();

  SELECT * INTO v_existing
  FROM public.safety_training_document_delete_intents
  WHERE purge_queue_id = p_queue_id
    AND (status IN ('r2_deleted', 'r2_failed') OR (status = 'pending' AND expires_at > clock_timestamp()))
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND THEN
    RETURN QUERY SELECT v_existing.id, v_q.id, v_q.storage_path;
    RETURN;
  END IF;

  IF v_q.eligible_after > clock_timestamp() THEN
    RAISE EXCEPTION 'A fizikai takarítás még nem esedékes.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.safety_training_r2_purge_queue
  SET purge_status = 'purging', last_attempted_at = clock_timestamp(), attempts = attempts + 1
  WHERE id = p_queue_id;
  INSERT INTO public.safety_training_document_delete_intents (
    purge_queue_id, document_id, event_id, requested_by, requested_by_role,
    storage_path, status, expires_at
  ) VALUES (
    v_q.id, v_q.document_id, v_q.event_id, NULL, 'service_role',
    v_q.storage_path, 'pending', clock_timestamp() + interval '120 seconds'
  ) RETURNING id INTO v_intent_id;

  RETURN QUERY SELECT v_intent_id, v_q.id, v_q.storage_path;
END;
$$;

CREATE OR REPLACE FUNCTION public.service_complete_r2_purge(p_delete_intent_id uuid)
RETURNS public.safety_training_r2_purge_queue
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_q_id uuid;
  v_q public.safety_training_r2_purge_queue;
  v_intent public.safety_training_document_delete_intents;
BEGIN
  IF (auth.uid() IS NULL AND COALESCE(auth.jwt()->>'role', '') = 'service_role') IS NOT TRUE
     OR p_delete_intent_id IS NULL THEN
    RAISE EXCEPTION 'Csak service_role háttérfolyamat véglegesíthet.' USING ERRCODE = '42501';
  END IF;

  SELECT purge_queue_id INTO v_q_id
  FROM public.safety_training_document_delete_intents WHERE id = p_delete_intent_id;
  IF NOT FOUND OR v_q_id IS NULL THEN
    RAISE EXCEPTION 'A törlési intent nem található.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_q FROM public.safety_training_r2_purge_queue WHERE id = v_q_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A purge queue rekord nem található.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_intent FROM public.safety_training_document_delete_intents WHERE id = p_delete_intent_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A törlési intent nem található.' USING ERRCODE = '42501';
  END IF;
  IF v_intent.purge_queue_id IS DISTINCT FROM v_q.id
     OR v_intent.storage_path IS DISTINCT FROM v_q.storage_path
     OR v_intent.status NOT IN ('r2_deleted', 'r2_failed') THEN
    RAISE EXCEPTION 'Érvénytelen vagy nem igazolt R2 törlési intent.' USING ERRCODE = '42501';
  END IF;

  IF v_intent.status = 'r2_deleted' THEN
    UPDATE public.safety_training_r2_purge_queue
    SET purge_status = 'purged', last_http_status = v_intent.r2_http_status,
        last_error = NULL, purged_at = clock_timestamp(), purged_by = NULL
    WHERE id = v_q.id RETURNING * INTO v_q;
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES ('server-enforced', 'SAFETY_TRAINING_R2_PURGE', 'safety_studio',
      pg_catalog.jsonb_build_object('queue_id', v_q.id, 'source_type', v_q.source_type,
        'storage_path', v_q.storage_path, 'r2_http_status', v_intent.r2_http_status,
        'actor_type', 'service_role')::text);
  ELSE
    UPDATE public.safety_training_r2_purge_queue
    SET purge_status = 'failed', last_http_status = v_intent.r2_http_status,
        last_error = COALESCE(v_intent.error_detail, 'R2 törlési hiba'),
        eligible_after = clock_timestamp() + interval '60 seconds'
    WHERE id = v_q.id RETURNING * INTO v_q;
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES ('server-enforced', 'SAFETY_TRAINING_R2_PURGE_FAILED', 'safety_studio',
      pg_catalog.jsonb_build_object('queue_id', v_q.id, 'storage_path', v_q.storage_path,
        'r2_http_status', v_intent.r2_http_status, 'error_detail', v_intent.error_detail,
        'actor_type', 'service_role')::text);
  END IF;

  UPDATE public.safety_training_document_delete_intents
  SET status = 'completed', completed_at = clock_timestamp()
  WHERE id = p_delete_intent_id;
  RETURN v_q;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6/A. AUDIT A KÖZVETLEN ADMIN/OKTATÓI MÓDOSÍTÁSOKHOZ
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_safety_expert_partner_assignment_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.is_admin_role() IS NOT TRUE THEN
    RAISE EXCEPTION 'Szakértő–partner hozzárendelést csak adminisztrátor módosíthat.' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.assigned_by := auth.uid();
    NEW.created_at := clock_timestamp();
  ELSE
    NEW.assigned_by := OLD.assigned_by;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_safety_expert_partner_assignment_write
  BEFORE INSERT OR UPDATE ON public.safety_expert_partner_assignments
  FOR EACH ROW EXECUTE FUNCTION public.guard_safety_expert_partner_assignment_write();

CREATE OR REPLACE FUNCTION public.audit_safety_training_assignment_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_details jsonb;
  v_action text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_details := pg_catalog.jsonb_build_object('partner_id', OLD.partner_id,
      'expert_user_id', OLD.expert_user_id, 'old_status', OLD.status);
  ELSIF TG_OP = 'INSERT' THEN
    v_details := pg_catalog.jsonb_build_object('partner_id', NEW.partner_id,
      'expert_user_id', NEW.expert_user_id, 'new_status', NEW.status);
  ELSE
    v_details := pg_catalog.jsonb_build_object('partner_id', NEW.partner_id,
      'expert_user_id', NEW.expert_user_id, 'old_status', OLD.status,
      'new_status', NEW.status);
  END IF;
  v_action := 'SAFETY_TRAINING_EXPERT_ASSIGNMENT_' || TG_OP;
  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', v_action, 'safety_studio', v_details::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_safety_training_event_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event_id uuid;
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_internal boolean := false;
  v_details jsonb;
BEGIN
  v_event_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END;
  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id AND op_type IN ('close', 'correct')
  ) INTO v_internal;
  IF v_internal IS TRUE THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_details := pg_catalog.jsonb_build_object('event_id', OLD.id, 'operation', TG_OP,
      'old_status', OLD.status, 'partner_id', OLD.partner_id);
  ELSIF TG_OP = 'INSERT' THEN
    v_details := pg_catalog.jsonb_build_object('event_id', NEW.id, 'operation', TG_OP,
      'new_status', NEW.status, 'partner_id', NEW.partner_id,
      'presentation_version_id', NEW.presentation_version_id);
  ELSE
    v_details := pg_catalog.jsonb_build_object('event_id', NEW.id, 'operation', TG_OP,
      'old_status', OLD.status, 'new_status', NEW.status,
      'partner_id', NEW.partner_id,
      'changed_title', OLD.title IS DISTINCT FROM NEW.title,
      'changed_location', OLD.location IS DISTINCT FROM NEW.location,
      'changed_held_at', OLD.held_at IS DISTINCT FROM NEW.held_at);
  END IF;
  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_EVENT_' || TG_OP, 'safety_studio', v_details::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_safety_training_attendee_write()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_event_id uuid;
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_internal boolean := false;
  v_details jsonb;
BEGIN
  v_event_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.event_id ELSE NEW.event_id END;
  SELECT EXISTS (
    SELECT 1 FROM public.safety_training_internal_ops
    WHERE txid = v_txid AND event_id = v_event_id AND op_type = 'correct'
  ) INTO v_internal;
  IF v_internal IS TRUE THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_details := pg_catalog.jsonb_build_object('event_id', OLD.event_id,
      'attendee_id', OLD.id, 'operation', TG_OP, 'old_status', OLD.attendance_status);
  ELSIF TG_OP = 'INSERT' THEN
    v_details := pg_catalog.jsonb_build_object('event_id', NEW.event_id,
      'attendee_id', NEW.id, 'operation', TG_OP, 'new_status', NEW.attendance_status);
  ELSE
    v_details := pg_catalog.jsonb_build_object('event_id', NEW.event_id,
      'attendee_id', NEW.id, 'operation', TG_OP,
      'old_status', OLD.attendance_status, 'new_status', NEW.attendance_status,
      'name_changed', OLD.full_name IS DISTINCT FROM NEW.full_name);
  END IF;
  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_ATTENDEE_' || TG_OP, 'safety_studio', v_details::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_audit_safety_training_assignment_write
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_expert_partner_assignments
  FOR EACH ROW EXECUTE FUNCTION public.audit_safety_training_assignment_write();
CREATE TRIGGER trg_audit_safety_training_event_write
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_training_events
  FOR EACH ROW EXECUTE FUNCTION public.audit_safety_training_event_write();
CREATE TRIGGER trg_audit_safety_training_attendee_write
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_training_attendees
  FOR EACH ROW EXECUTE FUNCTION public.audit_safety_training_attendee_write();

-- ----------------------------------------------------------------------------
-- 7. RLS, TÁBLAPRIVILÉGIUMOK ÉS FÜGGVÉNY-EXECUTE JOGOK
-- ----------------------------------------------------------------------------
ALTER TABLE public.safety_expert_partner_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_training_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_training_attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_training_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_training_document_upload_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_training_r2_purge_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_training_document_delete_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_training_internal_ops ENABLE ROW LEVEL SECURITY;

CREATE POLICY sepa_select ON public.safety_expert_partner_assignments
  FOR SELECT TO authenticated
  USING (public.is_admin_role() IS TRUE OR expert_user_id = auth.uid());
CREATE POLICY sepa_admin_write ON public.safety_expert_partner_assignments
  FOR ALL TO authenticated
  USING (public.is_admin_role() IS TRUE)
  WITH CHECK (public.is_admin_role() IS TRUE);

CREATE POLICY ste_select ON public.safety_training_events
  FOR SELECT TO authenticated
  USING (
    public.is_admin_role() IS TRUE
    OR (owner_user_id = auth.uid() AND public.can_current_expert_access_partner(partner_id) IS TRUE)
  );
CREATE POLICY ste_insert ON public.safety_training_events
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.is_admin_role() IS TRUE OR (public.is_active_safety_expert() IS TRUE AND owner_user_id = auth.uid()))
    AND status IN ('draft', 'scheduled', 'in_progress')
  );
CREATE POLICY ste_update ON public.safety_training_events
  FOR UPDATE TO authenticated
  USING (
    (public.is_admin_role() IS TRUE OR (owner_user_id = auth.uid() AND public.can_current_expert_access_partner(partner_id) IS TRUE))
    AND status NOT IN ('closed', 'cancelled')
  )
  WITH CHECK (
    (public.is_admin_role() IS TRUE OR (owner_user_id = auth.uid() AND public.can_current_expert_access_partner(partner_id) IS TRUE))
    AND status <> 'closed'
  );
CREATE POLICY ste_delete ON public.safety_training_events
  FOR DELETE TO authenticated
  USING (
    (public.is_admin_role() IS TRUE OR (owner_user_id = auth.uid() AND public.can_current_expert_access_partner(partner_id) IS TRUE))
    AND status IN ('draft', 'scheduled')
  );

CREATE POLICY sta_select ON public.safety_training_attendees
  FOR SELECT TO authenticated
  USING (
    public.is_admin_role() IS TRUE
    OR public.is_own_safety_training_event(event_id) IS TRUE
    OR public.can_partner_admin_view_training_event(event_id, partner_id) IS TRUE
    OR (user_id = auth.uid() AND public.can_partner_member_view_training_event(event_id, partner_id) IS TRUE)
  );
CREATE POLICY sta_write ON public.safety_training_attendees
  FOR ALL TO authenticated
  USING (public.is_admin_role() IS TRUE OR public.is_own_safety_training_event(event_id) IS TRUE)
  WITH CHECK (public.is_admin_role() IS TRUE OR public.is_own_safety_training_event(event_id) IS TRUE);

CREATE POLICY std_select ON public.safety_training_documents
  FOR SELECT TO authenticated
  USING (
    delete_status = 'active'
    AND (
      public.is_admin_role() IS TRUE
      OR public.is_own_safety_training_event(event_id) IS TRUE
      OR public.can_partner_admin_view_training_event(event_id, partner_id) IS TRUE
    )
  );

-- Internal tables: no client policies and no direct client privileges.
REVOKE ALL ON TABLE public.safety_expert_partner_assignments FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_training_events FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_training_attendees FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_training_documents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_training_document_upload_intents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_training_r2_purge_queue FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_training_document_delete_intents FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_training_internal_ops FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.safety_expert_partner_assignments FROM service_role;
REVOKE ALL ON TABLE public.safety_training_events FROM service_role;
REVOKE ALL ON TABLE public.safety_training_attendees FROM service_role;
REVOKE ALL ON TABLE public.safety_training_documents FROM service_role;
REVOKE ALL ON TABLE public.safety_training_internal_ops FROM service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_expert_partner_assignments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_training_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_training_attendees TO authenticated;
GRANT SELECT ON TABLE public.safety_training_documents TO authenticated;
-- The trusted orphan reconciler must compare R2 keys with persisted document keys.
GRANT SELECT ON TABLE public.safety_training_documents TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.safety_training_document_upload_intents TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.safety_training_r2_purge_queue TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.safety_training_document_delete_intents TO service_role;

-- RLS is enabled on internal tables; postgres-owned SECURITY DEFINER routines access them.
-- FORCE ROW LEVEL SECURITY is intentionally not enabled.

-- SECURITY DEFINER RPC execute matrix. PUBLIC defaults are explicitly removed.
REVOKE ALL ON FUNCTION public._internal_can_safety_expert_access_partner(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.can_current_expert_access_partner(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.can_current_expert_access_partner(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.is_own_safety_training_event(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.is_own_safety_training_event(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.can_partner_admin_view_training_event(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.can_partner_admin_view_training_event(uuid, uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.can_partner_member_view_training_event(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.can_partner_member_view_training_event(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.close_safety_training_event(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.close_safety_training_event(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.finalize_verified_training_document_upload(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.finalize_verified_training_document_upload(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.soft_delete_training_document(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.soft_delete_training_document(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.begin_r2_purge(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.begin_r2_purge(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.complete_r2_purge(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.complete_r2_purge(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.correct_closed_safety_training_event(uuid, text, text, text, timestamptz, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.correct_closed_safety_training_event(uuid, text, text, text, timestamptz, text) TO authenticated;
REVOKE ALL ON FUNCTION public.correct_closed_training_attendee(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.correct_closed_training_attendee(uuid, uuid, text, text, text, text) TO authenticated;
REVOKE ALL ON FUNCTION public.get_partner_training_event_basic(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_partner_training_event_basic(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.get_partner_training_event_summary(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_partner_training_event_summary(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.list_partner_admin_training_events(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.list_partner_admin_training_events(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.service_begin_r2_purge(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_begin_r2_purge(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.service_complete_r2_purge(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_complete_r2_purge(uuid) TO service_role;

-- Trigger functions are not callable as RPCs by any API role.
REVOKE ALL ON FUNCTION public.guard_safety_training_event_write() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_safety_training_child_write() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.guard_safety_expert_partner_assignment_write() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.audit_safety_training_assignment_write() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.audit_safety_training_event_write() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.audit_safety_training_attendee_write() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
