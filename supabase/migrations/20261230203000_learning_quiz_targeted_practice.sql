-- 6D-2B-4: Safe server-side subset evaluation and persistent outcome recording
-- for targeted practice of previously missed questions.
-- Additive migration: preserves all existing 2-arg and 3-arg RPC signatures.
BEGIN;

CREATE OR REPLACE FUNCTION public.evaluate_learning_quiz_attempt(
  p_quiz_id text,
  p_user_answers jsonb,
  p_question_ids text[]
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raw jsonb;
  v_quiz jsonb;
  v_q jsonb;
  v_q_id text;
  v_options_len integer;
  v_points integer;
  v_user_json jsonb;
  v_user_arr integer[];
  v_correct_arr integer[];
  v_is_correct boolean;
  v_score integer := 0;
  v_max_score integer := 0;
  v_percentage integer := 0;
  v_pass_percent integer := 75;
  v_results jsonb := '[]'::jsonb;
  v_clean_ids text[] := ARRAY[]::text[];
  v_distinct_count integer := 0;
  v_matched_count integer := 0;
  v_id text;
  v_trimmed text;
BEGIN
  IF p_question_ids IS NULL THEN
    RETURN public.evaluate_learning_quiz_attempt(p_quiz_id, p_user_answers);
  END IF;

  IF p_quiz_id IS NULL OR pg_catalog.btrim(p_quiz_id) = '' THEN
    RAISE EXCEPTION 'A kvíz azonosítója kötelező.';
  END IF;

  IF p_user_answers IS NULL OR pg_catalog.jsonb_typeof(p_user_answers) <> 'object' THEN
    RAISE EXCEPTION 'Érvénytelen válaszformátum.';
  END IF;

  IF pg_catalog.cardinality(p_question_ids) = 0 OR pg_catalog.cardinality(p_question_ids) > 200 THEN
    RAISE EXCEPTION 'Érvénytelen célzott kérdéslista.';
  END IF;

  FOREACH v_id IN ARRAY p_question_ids
  LOOP
    v_trimmed := NULLIF(pg_catalog.btrim(COALESCE(v_id, '')), '');
    IF v_trimmed IS NULL OR pg_catalog.length(v_trimmed) > 200 THEN
      RAISE EXCEPTION 'Érvénytelen kérdésazonosító a célzott gyakorlásban.';
    END IF;
    v_clean_ids := v_clean_ids || v_trimmed;
  END LOOP;

  SELECT pg_catalog.count(DISTINCT x)
  INTO v_distinct_count
  FROM pg_catalog.unnest(v_clean_ids) AS t(x);

  IF v_distinct_count <> pg_catalog.cardinality(v_clean_ids) THEN
    RAISE EXCEPTION 'Duplikált kérdésazonosító a célzott gyakorlásban.';
  END IF;

  SELECT value INTO v_raw
  FROM public.app_configs
  WHERE key = '__SYSTEM_CONFIG_LEARNING_QUIZZES__';

  IF v_raw IS NULL OR pg_catalog.jsonb_typeof(v_raw) <> 'array' THEN
    RAISE EXCEPTION 'A kvíz nem található vagy nem publikált.';
  END IF;

  SELECT elem INTO v_quiz
  FROM pg_catalog.jsonb_array_elements(v_raw) AS elem
  WHERE ((elem->>'id') = p_quiz_id OR (elem->>'slug') = p_quiz_id)
    AND (elem->>'status') = 'published'
  LIMIT 1;

  IF v_quiz IS NULL THEN
    RAISE EXCEPTION 'A kvíz nem található vagy nem publikált.';
  END IF;

  IF pg_catalog.lower(pg_catalog.btrim(COALESCE(v_quiz->>'assessment_mode', 'practice'))) = 'exam' THEN
    RAISE EXCEPTION 'Ez időkorlátos vizsga; a célzott gyakorlás kizárólag gyakorló módban érhető el.';
  END IF;

  IF pg_catalog.jsonb_typeof(v_quiz->'questions') <> 'array' THEN
    RAISE EXCEPTION 'A kvíz nem tartalmaz kérdéseket.';
  END IF;

  SELECT pg_catalog.count(DISTINCT q.value->>'id')
  INTO v_matched_count
  FROM pg_catalog.jsonb_array_elements(v_quiz->'questions') AS q(value)
  WHERE (q.value->>'id') = ANY(v_clean_ids);

  IF v_matched_count <> pg_catalog.cardinality(v_clean_ids) THEN
    RAISE EXCEPTION 'Érvénytelen vagy nem ehhez a kvízhez tartozó kérdésazonosító.';
  END IF;

  FOR v_q IN
    SELECT value FROM pg_catalog.jsonb_array_elements(v_quiz->'questions')
  LOOP
    v_q_id := v_q->>'id';
    CONTINUE WHEN NOT (v_q_id = ANY(v_clean_ids));

    v_options_len := CASE
      WHEN pg_catalog.jsonb_typeof(v_q->'options') = 'array'
        THEN pg_catalog.jsonb_array_length(v_q->'options')
      ELSE 0
    END;

    v_points := CASE
      WHEN (v_q->>'points') ~ '^\d+$' THEN (v_q->>'points')::integer
      ELSE 10
    END;
    IF v_points < 0 THEN
      v_points := 0;
    END IF;

    v_user_json := p_user_answers -> v_q_id;
    IF v_user_json IS NOT NULL AND pg_catalog.jsonb_typeof(v_user_json) = 'array' THEN
      SELECT COALESCE(
        pg_catalog.array_agg(DISTINCT (ans::text)::integer ORDER BY (ans::text)::integer),
        ARRAY[]::integer[]
      )
      INTO v_user_arr
      FROM pg_catalog.jsonb_array_elements(v_user_json) AS ans
      WHERE pg_catalog.jsonb_typeof(ans) = 'number'
        AND ans::text ~ '^\d+$'
        AND (ans::text)::integer >= 0
        AND (ans::text)::integer < v_options_len;
    ELSE
      v_user_arr := ARRAY[]::integer[];
    END IF;

    IF pg_catalog.jsonb_typeof(v_q->'correct_options') = 'array' THEN
      SELECT COALESCE(
        pg_catalog.array_agg(DISTINCT (ans::text)::integer ORDER BY (ans::text)::integer),
        ARRAY[]::integer[]
      )
      INTO v_correct_arr
      FROM pg_catalog.jsonb_array_elements(v_q->'correct_options') AS ans
      WHERE pg_catalog.jsonb_typeof(ans) = 'number'
        AND ans::text ~ '^\d+$'
        AND (ans::text)::integer >= 0
        AND (ans::text)::integer < v_options_len;
    ELSE
      v_correct_arr := ARRAY[]::integer[];
    END IF;

    v_is_correct := (pg_catalog.cardinality(v_correct_arr) > 0 AND v_user_arr = v_correct_arr);
    v_max_score := v_max_score + v_points;
    IF v_is_correct THEN
      v_score := v_score + v_points;
    END IF;

    v_results := v_results || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'question_id', v_q_id,
        'is_correct', v_is_correct,
        'correct_options', COALESCE(pg_catalog.to_jsonb(v_correct_arr), '[]'::jsonb),
        'explanation', v_q->'explanation',
        'points_earned', CASE WHEN v_is_correct THEN v_points ELSE 0 END
      )
    );
  END LOOP;

  IF v_max_score > 0 THEN
    v_percentage := pg_catalog.round((v_score::numeric / v_max_score::numeric) * 100)::integer;
  ELSE
    v_percentage := 0;
  END IF;

  v_pass_percent := CASE
    WHEN (v_quiz->>'passing_score_percent') ~ '^\d+$'
      THEN (v_quiz->>'passing_score_percent')::integer
    ELSE 75
  END;

  RETURN pg_catalog.jsonb_build_object(
    'quiz_id', v_quiz->>'id',
    'score', v_score,
    'max_score', v_max_score,
    'percentage', v_percentage,
    'passed', v_percentage >= v_pass_percent,
    'passing_score_percent', v_pass_percent,
    'results', v_results
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_learning_quiz_attempt(text, jsonb, text[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_learning_quiz_attempt(text, jsonb, text[])
  TO service_role;

CREATE OR REPLACE FUNCTION public.evaluate_and_record_learning_quiz_practice(
  p_user_id uuid,
  p_quiz_id text,
  p_user_answers jsonb,
  p_question_ids text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_eval jsonb;
  v_raw jsonb;
  v_quiz jsonb;
  v_item jsonb;
  v_q jsonb;
  v_q_id text;
  v_resolved_quiz_id text;
  v_attempt_ref text;
  v_now timestamptz := pg_catalog.now();
  v_points_earned integer;
  v_max_points integer;
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített felhasználó szükséges a kérdésszintű eredmény mentéséhez.';
  END IF;

  IF p_question_ids IS NULL THEN
    RETURN public.evaluate_and_record_learning_quiz_practice(p_user_id, p_quiz_id, p_user_answers);
  END IF;

  v_eval := public.evaluate_learning_quiz_attempt(p_quiz_id, p_user_answers, p_question_ids);
  v_resolved_quiz_id := NULLIF(pg_catalog.btrim(COALESCE(v_eval->>'quiz_id', '')), '');
  IF v_resolved_quiz_id IS NULL THEN
    RAISE EXCEPTION 'Érvénytelen kvízazonosító a kiértékelés eredményében.';
  END IF;

  SELECT value INTO v_raw
  FROM public.app_configs
  WHERE key = '__SYSTEM_CONFIG_LEARNING_QUIZZES__';

  IF v_raw IS NOT NULL AND pg_catalog.jsonb_typeof(v_raw) = 'array' THEN
    SELECT elem INTO v_quiz
    FROM pg_catalog.jsonb_array_elements(v_raw) AS elem
    WHERE elem->>'id' = v_resolved_quiz_id
    LIMIT 1;
  END IF;

  v_attempt_ref := pg_catalog.gen_random_uuid()::text;

  IF pg_catalog.jsonb_typeof(v_eval->'results') = 'array' THEN
    FOR v_item IN
      SELECT value FROM pg_catalog.jsonb_array_elements(v_eval->'results')
    LOOP
      v_q_id := NULLIF(pg_catalog.btrim(COALESCE(v_item->>'question_id', '')), '');
      CONTINUE WHEN v_q_id IS NULL;

      v_points_earned := CASE
        WHEN COALESCE(v_item->>'points_earned', '') ~ '^[0-9]+$'
          THEN GREATEST((v_item->>'points_earned')::integer, 0)
        ELSE 0
      END;

      v_max_points := 10;
      IF v_quiz IS NOT NULL AND pg_catalog.jsonb_typeof(v_quiz->'questions') = 'array' THEN
        SELECT q.value INTO v_q
        FROM pg_catalog.jsonb_array_elements(v_quiz->'questions') AS q(value)
        WHERE q.value->>'id' = v_q_id
        LIMIT 1;

        IF v_q IS NOT NULL THEN
          v_max_points := CASE
            WHEN COALESCE(v_q->>'points', '') ~ '^[0-9]+$'
              THEN GREATEST((v_q->>'points')::integer, 0)
            ELSE 10
          END;
        END IF;
      END IF;

      INSERT INTO public.learning_quiz_question_outcomes (
        user_id,
        quiz_id,
        question_id,
        attempt_ref,
        is_correct,
        points_earned,
        max_points,
        completed_at
      )
      VALUES (
        p_user_id,
        v_resolved_quiz_id,
        v_q_id,
        v_attempt_ref,
        COALESCE((v_item->>'is_correct')::boolean, false),
        v_points_earned,
        v_max_points,
        v_now
      )
      ON CONFLICT (attempt_ref, question_id) DO NOTHING;
    END LOOP;
  END IF;

  RETURN v_eval || pg_catalog.jsonb_build_object(
    'attempt_id', v_attempt_ref,
    'completed_at', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_and_record_learning_quiz_practice(uuid, text, jsonb, text[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_and_record_learning_quiz_practice(uuid, text, jsonb, text[])
  TO service_role;

COMMIT;
