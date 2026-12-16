-- Secure server-authoritative assessment attempts for the existing JSON-backed LMS.
-- Additive migration: the legacy evaluator remains available until the frontend is deployed.
BEGIN;

CREATE TABLE IF NOT EXISTS public.learning_quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id text NOT NULL,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'submitted', 'expired', 'abandoned')),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(answers) = 'object'),
  score integer,
  max_score integer,
  percentage integer,
  passed boolean,
  result_visibility text NOT NULL DEFAULT 'score_only'
    CHECK (result_visibility IN ('score_only', 'detailed_review')),
  results jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(results) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT learning_quiz_attempts_result_consistency CHECK (
    (status <> 'submitted')
    OR (
      submitted_at IS NOT NULL
      AND score IS NOT NULL
      AND max_score IS NOT NULL
      AND percentage IS NOT NULL
      AND passed IS NOT NULL
    )
  )
);

CREATE TABLE IF NOT EXISTS public.learning_quiz_attempt_private (
  attempt_id uuid PRIMARY KEY
    REFERENCES public.learning_quiz_attempts(id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL
    CHECK (jsonb_typeof(snapshot) = 'object'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS learning_quiz_attempts_user_quiz_created_idx
  ON public.learning_quiz_attempts (user_id, quiz_id, created_at DESC);

CREATE INDEX IF NOT EXISTS learning_quiz_attempts_status_expiry_idx
  ON public.learning_quiz_attempts (status, expires_at);

CREATE UNIQUE INDEX IF NOT EXISTS learning_quiz_attempts_one_active_idx
  ON public.learning_quiz_attempts (user_id, quiz_id)
  WHERE status = 'in_progress';

ALTER TABLE public.learning_quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_quiz_attempt_private ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS learning_quiz_attempts_select_own
  ON public.learning_quiz_attempts;

CREATE POLICY learning_quiz_attempts_select_own
  ON public.learning_quiz_attempts
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.learning_quiz_attempts
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.learning_quiz_attempts TO authenticated;
GRANT ALL ON TABLE public.learning_quiz_attempts TO service_role;

REVOKE ALL ON TABLE public.learning_quiz_attempt_private
  FROM PUBLIC, anon, authenticated, service_role;
GRANT ALL ON TABLE public.learning_quiz_attempt_private TO service_role;

-- Validate every submitted answer against the immutable question snapshot.
CREATE OR REPLACE FUNCTION public.learning_quiz_validate_answers(
  p_snapshot jsonb,
  p_answers jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_question jsonb;
  v_question_id text;
  v_selected jsonb;
  v_item jsonb;
  v_options_count integer;
  v_option_index integer;
  v_key text;
BEGIN
  IF p_snapshot IS NULL
     OR pg_catalog.jsonb_typeof(p_snapshot->'questions') <> 'array' THEN
    RAISE EXCEPTION 'A vizsgakérdések pillanatképe hiányzik.';
  END IF;

  IF p_answers IS NULL OR pg_catalog.jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'Érvénytelen válaszformátum.';
  END IF;

  FOR v_key IN
    SELECT key FROM pg_catalog.jsonb_each(p_answers)
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_catalog.jsonb_array_elements(p_snapshot->'questions') AS q(value)
      WHERE q.value->>'id' = v_key
    ) THEN
      RAISE EXCEPTION 'Ismeretlen kérdésazonosító.';
    END IF;
  END LOOP;

  FOR v_question IN
    SELECT value
    FROM pg_catalog.jsonb_array_elements(p_snapshot->'questions') AS q(value)
  LOOP
    v_question_id := v_question->>'id';
    IF v_question_id IS NULL OR v_question_id = '' THEN
      RAISE EXCEPTION 'Érvénytelen kérdésazonosító a vizsga pillanatképében.';
    END IF;

    v_selected := p_answers->v_question_id;
    IF v_selected IS NULL THEN
      CONTINUE;
    END IF;

    IF pg_catalog.jsonb_typeof(v_selected) <> 'array' THEN
      RAISE EXCEPTION 'A kiválasztott válaszok formátuma érvénytelen.';
    END IF;

    v_options_count := CASE
      WHEN pg_catalog.jsonb_typeof(v_question->'options') = 'array'
        THEN pg_catalog.jsonb_array_length(v_question->'options')
      WHEN pg_catalog.jsonb_typeof(v_question->'options_json') = 'array'
        THEN pg_catalog.jsonb_array_length(v_question->'options_json')
      ELSE 0
    END;

    FOR v_item IN
      SELECT value
      FROM pg_catalog.jsonb_array_elements(v_selected) AS a(value)
    LOOP
      IF pg_catalog.jsonb_typeof(v_item) <> 'number'
         OR v_item::text !~ '^[0-9]+$' THEN
        RAISE EXCEPTION 'Érvénytelen válaszlehetőség-index.';
      END IF;

      v_option_index := (v_item::text)::integer;
      IF v_option_index < 0 OR v_option_index >= v_options_count THEN
        RAISE EXCEPTION 'A kiválasztott válasz nem tartozik a kérdéshez.';
      END IF;
    END LOOP;
  END LOOP;
END;
$$;

-- Start is idempotent while an unexpired attempt already exists. The advisory
-- transaction lock plus partial unique index prevents concurrent duplicate starts.
CREATE OR REPLACE FUNCTION public.learning_quiz_exam_start(
  p_user_id uuid,
  p_quiz_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw jsonb;
  v_quiz jsonb;
  v_attempt_id uuid;
  v_expires_at timestamptz;
  v_answers jsonb;
  v_snapshot jsonb;
  v_public_questions jsonb;
  v_max_attempts integer;
  v_attempt_count integer;
  v_time_limit integer;
  v_result_visibility text;
  v_resolved_quiz_id text;
BEGIN
  IF p_user_id IS NULL OR p_quiz_id IS NULL OR pg_catalog.btrim(p_quiz_id) = '' THEN
    RAISE EXCEPTION 'Hitelesített felhasználó és tesztazonosító szükséges.';
  END IF;

  SELECT value INTO v_raw
  FROM public.app_configs
  WHERE key = '__SYSTEM_CONFIG_LEARNING_QUIZZES__';

  IF v_raw IS NULL OR pg_catalog.jsonb_typeof(v_raw) <> 'array' THEN
    RAISE EXCEPTION 'A vizsga nem található vagy nem publikált.';
  END IF;

  SELECT q.value INTO v_quiz
  FROM pg_catalog.jsonb_array_elements(v_raw) AS q(value)
  WHERE (q.value->>'id') = p_quiz_id
     OR (q.value->>'slug') = p_quiz_id
  LIMIT 1;

  IF v_quiz IS NULL THEN
    RAISE EXCEPTION 'A vizsga nem található.';
  END IF;

  v_resolved_quiz_id := COALESCE(v_quiz->>'id', p_quiz_id);

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':' || v_resolved_quiz_id, 0)
  );

  v_time_limit := CASE
    WHEN COALESCE(v_quiz->>'time_limit_minutes', '') ~ '^[0-9]+$'
      THEN LEAST(GREATEST((v_quiz->>'time_limit_minutes')::integer, 1), 240)
    ELSE 15
  END;
  v_max_attempts := CASE
    WHEN COALESCE(v_quiz->>'max_attempts', '') ~ '^[0-9]+$'
      THEN LEAST(GREATEST((v_quiz->>'max_attempts')::integer, 1), 20)
    ELSE 1
  END;
  v_result_visibility := CASE
    WHEN v_quiz->>'result_visibility' = 'detailed_review' THEN 'detailed_review'
    ELSE 'score_only'
  END;

  SELECT a.id, a.expires_at, a.answers, p.snapshot
    INTO v_attempt_id, v_expires_at, v_answers, v_snapshot
  FROM public.learning_quiz_attempts AS a
  JOIN public.learning_quiz_attempt_private AS p ON p.attempt_id = a.id
  WHERE a.user_id = p_user_id
    AND a.quiz_id = v_resolved_quiz_id
    AND a.status = 'in_progress'
  FOR UPDATE OF a;

  IF v_attempt_id IS NOT NULL AND v_expires_at > pg_catalog.now() THEN
    SELECT COALESCE(
      pg_catalog.jsonb_agg(q.value - 'correct_options' - 'explanation' - 'correct_option_index'),
      '[]'::jsonb
    )
    INTO v_public_questions
    FROM pg_catalog.jsonb_array_elements(v_snapshot->'questions') AS q(value);

    RETURN pg_catalog.jsonb_build_object(
      'attempt_id', v_attempt_id,
      'quiz_id', v_resolved_quiz_id,
      'title', v_snapshot->'title',
      'passing_score_percent', CASE
        WHEN COALESCE(v_snapshot->>'passing_score_percent', '') ~ '^[0-9]+$'
          THEN LEAST(GREATEST((v_snapshot->>'passing_score_percent')::integer, 0), 100)
        ELSE 75
      END,
      'time_limit_minutes', v_snapshot->'time_limit_minutes',
      'expires_at', v_expires_at,
      'answers', COALESCE(v_answers, '{}'::jsonb),
      'questions', COALESCE(v_public_questions, '[]'::jsonb),
      'resumed', true
    );
  END IF;

  IF v_attempt_id IS NOT NULL THEN
    UPDATE public.learning_quiz_attempts
    SET status = 'expired', updated_at = pg_catalog.now()
    WHERE id = v_attempt_id AND status = 'in_progress';
  END IF;

  -- A running attempt uses its immutable snapshot even if an editor changes
  -- the live quiz after the attempt began. New attempts still require a
  -- currently published quiz explicitly configured for exam mode.
  IF v_quiz->>'status' <> 'published' THEN
    RAISE EXCEPTION 'A vizsga nem található vagy nem publikált.';
  END IF;

  IF pg_catalog.lower(pg_catalog.btrim(COALESCE(v_quiz->>'assessment_mode', 'practice'))) <> 'exam' THEN
    RAISE EXCEPTION 'Ez a teszt gyakorló módú, nem indítható vizsgaként.';
  END IF;

  SELECT pg_catalog.count(*)::integer INTO v_attempt_count
  FROM public.learning_quiz_attempts
  WHERE user_id = p_user_id
    AND quiz_id = v_resolved_quiz_id
    AND status IN ('submitted', 'expired');

  IF v_attempt_count >= v_max_attempts THEN
    RAISE EXCEPTION 'Elérted a vizsga maximális próbálkozásszámát.';
  END IF;

  IF pg_catalog.jsonb_typeof(v_quiz->'questions') <> 'array'
     OR pg_catalog.jsonb_array_length(v_quiz->'questions') = 0 THEN
    RAISE EXCEPTION 'A vizsgához nincsenek kérdések rendelve.';
  END IF;

  INSERT INTO public.learning_quiz_attempts (
    user_id, quiz_id, expires_at, result_visibility
  )
  VALUES (
    p_user_id,
    v_resolved_quiz_id,
    pg_catalog.now() + (v_time_limit * interval '1 minute'),
    v_result_visibility
  )
  RETURNING id, expires_at INTO v_attempt_id, v_expires_at;

  INSERT INTO public.learning_quiz_attempt_private (attempt_id, snapshot)
  VALUES (v_attempt_id, v_quiz);

  SELECT COALESCE(
    pg_catalog.jsonb_agg(q.value - 'correct_options' - 'explanation' - 'correct_option_index'),
    '[]'::jsonb
  )
  INTO v_public_questions
  FROM pg_catalog.jsonb_array_elements(v_quiz->'questions') AS q(value);

  RETURN pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt_id,
    'quiz_id', v_resolved_quiz_id,
    'title', v_quiz->'title',
    'passing_score_percent', CASE
      WHEN COALESCE(v_quiz->>'passing_score_percent', '') ~ '^[0-9]+$'
        THEN LEAST(GREATEST((v_quiz->>'passing_score_percent')::integer, 0), 100)
      ELSE 75
    END,
    'time_limit_minutes', v_quiz->'time_limit_minutes',
    'expires_at', v_expires_at,
    'answers', '{}'::jsonb,
    'questions', COALESCE(v_public_questions, '[]'::jsonb),
    'resumed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.learning_quiz_exam_save(
  p_user_id uuid,
  p_attempt_id uuid,
  p_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.learning_quiz_attempts%ROWTYPE;
  v_snapshot jsonb;
BEGIN
  IF p_user_id IS NULL OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesítés és vizsgakísérlet-azonosító szükséges.';
  END IF;

  SELECT * INTO v_attempt
  FROM public.learning_quiz_attempts
  WHERE id = p_attempt_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A vizsgakísérlet nem található.';
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'A vizsgakísérlet már nem módosítható.';
  END IF;

  IF pg_catalog.now() >= v_attempt.expires_at THEN
    UPDATE public.learning_quiz_attempts
    SET status = 'expired', updated_at = pg_catalog.now()
    WHERE id = p_attempt_id;
    RETURN pg_catalog.jsonb_build_object('expired', true);
  END IF;

  SELECT snapshot INTO v_snapshot
  FROM public.learning_quiz_attempt_private
  WHERE attempt_id = p_attempt_id;

  PERFORM public.learning_quiz_validate_answers(v_snapshot, p_answers);

  UPDATE public.learning_quiz_attempts
  SET answers = p_answers, updated_at = pg_catalog.now()
  WHERE id = p_attempt_id;

  RETURN pg_catalog.jsonb_build_object(
    'saved', true,
    'saved_at', pg_catalog.now(),
    'expires_at', v_attempt.expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.learning_quiz_exam_resume(
  p_user_id uuid,
  p_attempt_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.learning_quiz_attempts%ROWTYPE;
  v_snapshot jsonb;
  v_public_questions jsonb;
BEGIN
  SELECT * INTO v_attempt
  FROM public.learning_quiz_attempts
  WHERE id = p_attempt_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A vizsgakísérlet nem található.';
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'A vizsgakísérlet már nem folytatható.';
  END IF;

  IF pg_catalog.now() >= v_attempt.expires_at THEN
    UPDATE public.learning_quiz_attempts
    SET status = 'expired', updated_at = pg_catalog.now()
    WHERE id = p_attempt_id;
    RETURN pg_catalog.jsonb_build_object('expired', true);
  END IF;

  SELECT snapshot INTO v_snapshot
  FROM public.learning_quiz_attempt_private
  WHERE attempt_id = p_attempt_id;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(q.value - 'correct_options' - 'explanation' - 'correct_option_index'),
    '[]'::jsonb
  )
  INTO v_public_questions
  FROM pg_catalog.jsonb_array_elements(v_snapshot->'questions') AS q(value);

  RETURN pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt.id,
    'quiz_id', v_attempt.quiz_id,
    'title', v_snapshot->'title',
    'passing_score_percent', CASE
      WHEN COALESCE(v_snapshot->>'passing_score_percent', '') ~ '^[0-9]+$'
        THEN LEAST(GREATEST((v_snapshot->>'passing_score_percent')::integer, 0), 100)
      ELSE 75
    END,
    'time_limit_minutes', v_snapshot->'time_limit_minutes',
    'expires_at', v_attempt.expires_at,
    'answers', v_attempt.answers,
    'questions', COALESCE(v_public_questions, '[]'::jsonb),
    'resumed', true
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.learning_quiz_exam_submit(
  p_user_id uuid,
  p_attempt_id uuid,
  p_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.learning_quiz_attempts%ROWTYPE;
  v_snapshot jsonb;
  v_question jsonb;
  v_question_id text;
  v_selected jsonb;
  v_correct jsonb;
  v_user_arr integer[];
  v_correct_arr integer[];
  v_points integer;
  v_is_correct boolean;
  v_score integer := 0;
  v_max_score integer := 0;
  v_percentage integer := 0;
  v_pass_percent integer := 75;
  v_results jsonb := '[]'::jsonb;
  v_visible_results jsonb := '[]'::jsonb;
BEGIN
  IF p_user_id IS NULL OR p_attempt_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesítés és vizsgakísérlet-azonosító szükséges.';
  END IF;

  SELECT * INTO v_attempt
  FROM public.learning_quiz_attempts
  WHERE id = p_attempt_id AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A vizsgakísérlet nem található.';
  END IF;

  IF v_attempt.status = 'submitted' THEN
    RETURN pg_catalog.jsonb_build_object(
      'attempt_id', v_attempt.id,
      'quiz_id', v_attempt.quiz_id,
      'score', v_attempt.score,
      'max_score', v_attempt.max_score,
      'percentage', v_attempt.percentage,
      'passed', v_attempt.passed,
      'user_answers', v_attempt.answers,
      'completed_at', v_attempt.submitted_at,
      'results', v_attempt.results,
      'result_visibility', v_attempt.result_visibility,
      'idempotent', true
    );
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RAISE EXCEPTION 'A vizsgakísérlet nem adható be.';
  END IF;

  IF pg_catalog.now() >= v_attempt.expires_at THEN
    UPDATE public.learning_quiz_attempts
    SET status = 'expired', updated_at = pg_catalog.now()
    WHERE id = p_attempt_id;
    RETURN pg_catalog.jsonb_build_object('expired', true);
  END IF;

  SELECT snapshot INTO v_snapshot
  FROM public.learning_quiz_attempt_private
  WHERE attempt_id = p_attempt_id;

  PERFORM public.learning_quiz_validate_answers(v_snapshot, p_answers);

  IF COALESCE(v_snapshot->>'passing_score_percent', '') ~ '^[0-9]+$' THEN
    v_pass_percent := LEAST(GREATEST((v_snapshot->>'passing_score_percent')::integer, 0), 100);
  END IF;

  FOR v_question IN
    SELECT value
    FROM pg_catalog.jsonb_array_elements(v_snapshot->'questions') AS q(value)
  LOOP
    v_question_id := v_question->>'id';
    v_selected := p_answers->v_question_id;
    v_correct := v_question->'correct_options';

    v_user_arr := ARRAY[]::integer[];
    IF pg_catalog.jsonb_typeof(v_selected) = 'array' THEN
      SELECT COALESCE(
        pg_catalog.array_agg(value::integer ORDER BY value::integer),
        ARRAY[]::integer[]
      )
      INTO v_user_arr
      FROM pg_catalog.jsonb_array_elements_text(v_selected) AS a(value);
    END IF;

    v_correct_arr := ARRAY[]::integer[];
    IF pg_catalog.jsonb_typeof(v_correct) = 'array' THEN
      SELECT COALESCE(
        pg_catalog.array_agg(value::integer ORDER BY value::integer),
        ARRAY[]::integer[]
      )
      INTO v_correct_arr
      FROM pg_catalog.jsonb_array_elements_text(v_correct) AS a(value)
      WHERE value ~ '^[0-9]+$';
    END IF;

    v_points := CASE
      WHEN COALESCE(v_question->>'points', '') ~ '^[0-9]+$'
        THEN GREATEST((v_question->>'points')::integer, 0)
      ELSE 10
    END;

    v_is_correct := pg_catalog.cardinality(v_correct_arr) > 0
      AND v_user_arr = v_correct_arr;

    v_max_score := v_max_score + v_points;
    IF v_is_correct THEN
      v_score := v_score + v_points;
    END IF;

    v_results := v_results || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'question_id', v_question_id,
        'is_correct', v_is_correct,
        'correct_options', COALESCE(v_correct, '[]'::jsonb),
        'explanation', v_question->'explanation',
        'points_earned', CASE WHEN v_is_correct THEN v_points ELSE 0 END
      )
    );
  END LOOP;

  IF v_max_score > 0 THEN
    v_percentage := pg_catalog.round((v_score::numeric / v_max_score::numeric) * 100)::integer;
  END IF;

  IF v_attempt.result_visibility = 'detailed_review' THEN
    v_visible_results := v_results;
  END IF;

  UPDATE public.learning_quiz_attempts
  SET status = 'submitted',
      answers = p_answers,
      submitted_at = pg_catalog.now(),
      score = v_score,
      max_score = v_max_score,
      percentage = v_percentage,
      passed = v_percentage >= v_pass_percent,
      results = v_visible_results,
      updated_at = pg_catalog.now()
  WHERE id = p_attempt_id
  RETURNING * INTO v_attempt;

  RETURN pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt.id,
    'quiz_id', v_attempt.quiz_id,
    'score', v_attempt.score,
    'max_score', v_attempt.max_score,
    'percentage', v_attempt.percentage,
    'passed', v_attempt.passed,
    'passing_score_percent', v_pass_percent,
    'user_answers', v_attempt.answers,
    'completed_at', v_attempt.submitted_at,
    'results', v_attempt.results,
    'result_visibility', v_attempt.result_visibility,
    'idempotent', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.learning_quiz_exam_result(
  p_user_id uuid,
  p_attempt_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempt public.learning_quiz_attempts%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt
  FROM public.learning_quiz_attempts
  WHERE id = p_attempt_id AND user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A vizsgaeredmény nem található.';
  END IF;

  IF v_attempt.status <> 'submitted' THEN
    RAISE EXCEPTION 'A vizsga még nem rendelkezik végleges eredménnyel.';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt.id,
    'quiz_id', v_attempt.quiz_id,
    'score', v_attempt.score,
    'max_score', v_attempt.max_score,
    'percentage', v_attempt.percentage,
    'passed', v_attempt.passed,
    'user_answers', v_attempt.answers,
    'completed_at', v_attempt.submitted_at,
    'results', v_attempt.results,
    'result_visibility', v_attempt.result_visibility
  );
END;
$$;

-- All server-side routines are callable only by the Edge Function's service role.
REVOKE ALL ON FUNCTION public.learning_quiz_validate_answers(jsonb, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.learning_quiz_exam_start(uuid, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.learning_quiz_exam_save(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.learning_quiz_exam_resume(uuid, uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.learning_quiz_exam_submit(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.learning_quiz_exam_result(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.learning_quiz_exam_start(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.learning_quiz_exam_save(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.learning_quiz_exam_resume(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.learning_quiz_exam_submit(uuid, uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.learning_quiz_exam_result(uuid, uuid) TO service_role;

-- The practice evaluator is invoked only from the Edge Function after server-side
-- Turnstile validation for guests. Its public grants are removed in a later,
-- post-frontend-deploy migration, not in this additive migration.
GRANT EXECUTE ON FUNCTION public.evaluate_learning_quiz_attempt(text, jsonb) TO service_role;


-- Preserve the legacy practice evaluator while preventing it from exposing
-- answers for a quiz configured as a server-authoritative exam.
ALTER FUNCTION public.evaluate_learning_quiz_attempt(text, jsonb)
  RENAME TO evaluate_learning_quiz_attempt_legacy;

REVOKE ALL ON FUNCTION public.evaluate_learning_quiz_attempt_legacy(text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION public.evaluate_learning_quiz_attempt_legacy(text, jsonb)
  SET search_path = '';

CREATE FUNCTION public.evaluate_learning_quiz_attempt(
  p_quiz_id text,
  p_user_answers jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $practice_guard$
DECLARE
  v_raw jsonb;
  v_quiz jsonb;
BEGIN
  SELECT value INTO v_raw
  FROM public.app_configs
  WHERE key = '__SYSTEM_CONFIG_LEARNING_QUIZZES__';

  IF v_raw IS NOT NULL AND pg_catalog.jsonb_typeof(v_raw) = 'array' THEN
    SELECT q.value INTO v_quiz
    FROM pg_catalog.jsonb_array_elements(v_raw) AS q(value)
    WHERE q.value->>'id' = p_quiz_id
       OR q.value->>'slug' = p_quiz_id
    LIMIT 1;
  END IF;

  IF pg_catalog.lower(pg_catalog.btrim(COALESCE(v_quiz->>'assessment_mode', 'practice'))) = 'exam' THEN
    RAISE EXCEPTION 'Ez időkorlátos vizsga; a kiértékelés kizárólag a szerveroldali vizsgafolyamatban történhet.';
  END IF;

  RETURN public.evaluate_learning_quiz_attempt_legacy(p_quiz_id, p_user_answers);
END;
$practice_guard$;

REVOKE ALL ON FUNCTION public.evaluate_learning_quiz_attempt(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.evaluate_learning_quiz_attempt(text, jsonb)
  TO anon, authenticated, service_role;

-- Keep every supported answer-key shape out of the public quiz payload.
-- The client-side strip helper already removes correct_option_index, but public
-- callers must never receive it from the database response in the first place.
CREATE OR REPLACE FUNCTION public.get_published_learning_quizzes()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $quiz_public$
DECLARE
  v_raw jsonb;
  v_res jsonb;
BEGIN
  SELECT value INTO v_raw
  FROM public.app_configs
  WHERE key = '__SYSTEM_CONFIG_LEARNING_QUIZZES__';

  IF v_raw IS NULL OR pg_catalog.jsonb_typeof(v_raw) <> 'array' THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_set(
        elem - 'rejection_note',
        '{questions}',
        COALESCE(
          (
            SELECT pg_catalog.jsonb_agg(
              q.value - 'correct_options' - 'explanation' - 'correct_option_index'
            )
            FROM pg_catalog.jsonb_array_elements(
              CASE
                WHEN pg_catalog.jsonb_typeof(elem->'questions') = 'array'
                  THEN elem->'questions'
                ELSE '[]'::jsonb
              END
            ) AS q(value)
          ),
          '[]'::jsonb
        ),
        true
      )
    ),
    '[]'::jsonb
  )
  INTO v_res
  FROM pg_catalog.jsonb_array_elements(v_raw) AS quiz(elem)
  WHERE elem->>'status' = 'published';

  RETURN v_res;
END;
$quiz_public$;

REVOKE ALL ON FUNCTION public.get_published_learning_quizzes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_published_learning_quizzes() TO anon, authenticated;

COMMIT;
