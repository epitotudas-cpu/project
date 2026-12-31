-- 6D-2B-1: Server-authoritative persistent question-level quiz outcomes.
-- Additive migration: preserves existing evaluation RPC signatures and score_only exam protection.
BEGIN;

CREATE TABLE IF NOT EXISTS public.learning_quiz_question_outcomes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  quiz_id text NOT NULL,
  question_id text NOT NULL,
  attempt_ref text NOT NULL,
  is_correct boolean NOT NULL,
  points_earned integer NOT NULL CHECK (points_earned >= 0),
  max_points integer NOT NULL CHECK (max_points >= 0),
  completed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT learning_quiz_question_outcomes_attempt_question_unique
    UNIQUE (attempt_ref, question_id)
);

CREATE INDEX IF NOT EXISTS learning_quiz_question_outcomes_user_quiz_completed_idx
  ON public.learning_quiz_question_outcomes (user_id, quiz_id, completed_at DESC);

CREATE INDEX IF NOT EXISTS learning_quiz_question_outcomes_user_question_completed_idx
  ON public.learning_quiz_question_outcomes (user_id, question_id, completed_at DESC);

ALTER TABLE public.learning_quiz_question_outcomes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS learning_quiz_question_outcomes_select_own
  ON public.learning_quiz_question_outcomes;

CREATE POLICY learning_quiz_question_outcomes_select_own
  ON public.learning_quiz_question_outcomes
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

REVOKE ALL ON TABLE public.learning_quiz_question_outcomes
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.learning_quiz_question_outcomes TO authenticated;
GRANT ALL ON TABLE public.learning_quiz_question_outcomes TO service_role;

CREATE OR REPLACE FUNCTION public.evaluate_and_record_learning_quiz_practice(
  p_user_id uuid,
  p_quiz_id text,
  p_user_answers jsonb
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

  v_eval := public.evaluate_learning_quiz_attempt(p_quiz_id, p_user_answers);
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

REVOKE ALL ON FUNCTION public.evaluate_and_record_learning_quiz_practice(uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_and_record_learning_quiz_practice(uuid, text, jsonb)
  TO service_role;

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
  v_outcome jsonb;
  v_outcome_q_id text;
  v_outcome_max_points integer;
  v_outcome_q jsonb;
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

  -- Persist question-level outcomes only when detailed_review is enabled.
  -- score_only exams must never leave per-question outcomes recoverable.
  IF v_attempt.result_visibility = 'detailed_review'
     AND pg_catalog.jsonb_typeof(v_results) = 'array' THEN
    FOR v_outcome IN
      SELECT value FROM pg_catalog.jsonb_array_elements(v_results)
    LOOP
      v_outcome_q_id := NULLIF(pg_catalog.btrim(COALESCE(v_outcome->>'question_id', '')), '');
      CONTINUE WHEN v_outcome_q_id IS NULL;

      v_outcome_max_points := 10;
      SELECT q.value INTO v_outcome_q
      FROM pg_catalog.jsonb_array_elements(v_snapshot->'questions') AS q(value)
      WHERE q.value->>'id' = v_outcome_q_id
      LIMIT 1;

      IF v_outcome_q IS NOT NULL THEN
        v_outcome_max_points := CASE
          WHEN COALESCE(v_outcome_q->>'points', '') ~ '^[0-9]+$'
            THEN GREATEST((v_outcome_q->>'points')::integer, 0)
          ELSE 10
        END;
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
        v_attempt.user_id,
        v_attempt.quiz_id,
        v_outcome_q_id,
        v_attempt.id::text,
        COALESCE((v_outcome->>'is_correct')::boolean, false),
        CASE
          WHEN COALESCE(v_outcome->>'points_earned', '') ~ '^[0-9]+$'
            THEN GREATEST((v_outcome->>'points_earned')::integer, 0)
          ELSE 0
        END,
        v_outcome_max_points,
        v_attempt.submitted_at
      )
      ON CONFLICT (attempt_ref, question_id) DO NOTHING;
    END LOOP;
  END IF;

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

REVOKE ALL ON FUNCTION public.learning_quiz_exam_submit(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.learning_quiz_exam_submit(uuid, uuid, jsonb)
  TO service_role;

COMMIT;
