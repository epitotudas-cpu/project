import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  RotateCw,
  ArrowRight,
  ArrowLeft,
  Award,
  BookOpen,
  Zap,
  AlertCircle,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import type { Quiz, QuizAttempt } from '../lib/supabase';
import {
  evaluateQuizAttempt,
  getQuizBySlug,
  saveQuizAttempt,
  startLearningQuizExam,
  saveLearningQuizExamAnswers,
  submitLearningQuizExam,
  type LearningQuizExamSession,
  type QuizEvaluationQuestionResult,
} from '../services/learningService';

declare global {
  interface Window {
    turnstile?: {
      render: (
        container: HTMLElement,
        options: { sitekey: string; action: string }
      ) => string;
      getResponse: (widgetId?: string) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}

interface QuizPlayerPageProps {
  quizId: string;
  onNavigate: (page: string, params?: { slug?: string; quizId?: string }) => void;
}

const TARGETED_QUIZ_STORAGE_KEY = 'epitotudas_targeted_quiz_v1';

interface TargetedQuizConsumeResult {
  questionIds: string[] | null;
  courseSlug: string | null;
  error: string | null;
}

function consumeTargetedQuizPayload(quiz: Quiz | null): TargetedQuizConsumeResult {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage || !quiz) {
      return { questionIds: null, courseSlug: null, error: null };
    }
    const raw = window.sessionStorage.getItem(TARGETED_QUIZ_STORAGE_KEY);
    if (!raw) {
      return { questionIds: null, courseSlug: null, error: null };
    }

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      window.sessionStorage.removeItem(TARGETED_QUIZ_STORAGE_KEY);
      return { questionIds: null, courseSlug: null, error: null };
    }

    const payload = parsed as { quizId?: unknown; questionIds?: unknown; courseSlug?: unknown };
    const matchesQuiz =
      typeof payload.quizId === 'string' &&
      (payload.quizId === quiz.id || payload.quizId === quiz.slug);
    if (!matchesQuiz) {
      return { questionIds: null, courseSlug: null, error: null };
    }

    // One-time consume once matched to this quiz
    window.sessionStorage.removeItem(TARGETED_QUIZ_STORAGE_KEY);

    if (quiz.assessment_mode === 'exam' || quiz.result_visibility === 'score_only') {
      return {
        questionIds: null,
        courseSlug: null,
        error: 'A célzott kérdésismétlés vizsgamódban nem engedélyezett.',
      };
    }

    if (!Array.isArray(payload.questionIds) || payload.questionIds.length === 0) {
      return {
        questionIds: null,
        courseSlug: null,
        error: 'A célzott gyakorlás kérdéslistája üres vagy érvénytelen.',
      };
    }

    const validQuizIds = new Set((quiz.questions || []).map((q) => q.id).filter(Boolean));
    const seen = new Set<string>();
    const cleanIds: string[] = [];

    for (const item of payload.questionIds) {
      if (typeof item !== 'string' || !item.trim()) {
        return {
          questionIds: null,
          courseSlug: null,
          error: 'Érvénytelen kérdésazonosító a célzott gyakorlásban.',
        };
      }
      const trimmed = item.trim();
      if (seen.has(trimmed)) {
        return {
          questionIds: null,
          courseSlug: null,
          error: 'Duplikált kérdésazonosító a célzott gyakorlásban.',
        };
      }
      if (!validQuizIds.has(trimmed)) {
        return {
          questionIds: null,
          courseSlug: null,
          error: 'A célzott gyakorlásban szereplő kérdés nem tartozik ehhez a kvízhez.',
        };
      }
      seen.add(trimmed);
      cleanIds.push(trimmed);
    }

    return {
      questionIds: cleanIds,
      courseSlug: typeof payload.courseSlug === 'string' && payload.courseSlug.trim()
        ? payload.courseSlug.trim()
        : null,
      error: null,
    };
  } catch {
    try {
      window.sessionStorage.removeItem(TARGETED_QUIZ_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    return { questionIds: null, courseSlug: null, error: null };
  }
}

export default function QuizPlayerPage({ quizId, onNavigate }: QuizPlayerPageProps) {
  const { user } = useAuth();
  const userId = user?.id || 'anon_guest';

  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(true);

  // ── QUIZ RUNTIME STATE ──
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number[]>>({});
  const [isFinished, setIsFinished] = useState(false);
  const [resultAttempt, setResultAttempt] = useState<QuizAttempt | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pendingAttempt, setPendingAttempt] = useState<QuizAttempt | null>(null);
  const [examSession, setExamSession] = useState<LearningQuizExamSession | null>(null);
  const [examAuthRequired, setExamAuthRequired] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [examExpired, setExamExpired] = useState(false);
  const [isStartingExam, setIsStartingExam] = useState(false);
  const [detailedResults, setDetailedResults] = useState<QuizEvaluationQuestionResult[] | null>(null);
  const [diagnosticFilter, setDiagnosticFilter] = useState<'all' | 'incorrect'>('all');
  const [targetedQuestionIds, setTargetedQuestionIds] = useState<string[] | null>(null);
  const [targetedCourseSlug, setTargetedCourseSlug] = useState<string | null>(null);
  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const turnstileSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();

  const loadQuiz = useCallback(async () => {
    try {
      setLoading(true);
      setSaveError(null);
      setExamSession(null);
      setExamAuthRequired(false);
      setExamExpired(false);
      setIsStartingExam(false);
      setDiagnosticFilter('all');
      setTargetedQuestionIds(null);
      setTargetedCourseSlug(null);

      const data = await getQuizBySlug(quizId);
      const targeted = consumeTargetedQuizPayload(data);
      if (targeted.error) {
        setSaveError(targeted.error);
      } else if (targeted.questionIds) {
        setTargetedQuestionIds(targeted.questionIds);
        setTargetedCourseSlug(targeted.courseSlug);
      }

      if (data?.assessment_mode === 'exam') {
        setQuiz(data);
        if (!user?.id) setExamAuthRequired(true);
      } else {
        setQuiz(data);
      }
    } catch (e) {
      console.warn('Hiba a teszt betöltésekor:', e);
    } finally {
      setLoading(false);
    }
  }, [quizId, user?.id]);

  useEffect(() => {
    loadQuiz();
  }, [loadQuiz]);

  useEffect(() => {
    if (!quiz || quiz.assessment_mode === 'exam' || user?.id || !turnstileSiteKey) return;

    const container = turnstileContainerRef.current;
    if (!container) return;

    const mountWidget = () => {
      if (!window.turnstile || !container || turnstileWidgetIdRef.current) return;
      turnstileWidgetIdRef.current = window.turnstile.render(container, {
        sitekey: turnstileSiteKey,
        action: 'quiz_practice',
      });
    };

    let script = document.getElementById('cloudflare-turnstile-api') as HTMLScriptElement | null;
    if (window.turnstile) {
      mountWidget();
    } else {
      if (!script) {
        script = document.createElement('script');
        script.id = 'cloudflare-turnstile-api';
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener('load', mountWidget);
    }

    return () => {
      script?.removeEventListener('load', mountWidget);
      if (turnstileWidgetIdRef.current && window.turnstile) {
        window.turnstile.remove(turnstileWidgetIdRef.current);
      }
      turnstileWidgetIdRef.current = null;
    };
  }, [quiz, user?.id, turnstileSiteKey]);

  useEffect(() => {
    if (!examSession?.expires_at) {
      setRemainingSeconds(null);
      return;
    }

    if (isFinished || examExpired) return;

    const updateRemaining = () => {
      const remaining = Math.max(
        0,
        Math.ceil((new Date(examSession.expires_at).getTime() - Date.now()) / 1000)
      );
      setRemainingSeconds(remaining);
      if (remaining === 0 && !isSubmitting && !isFinished) {
        setExamExpired(true);
      }
    };

    updateRemaining();
    const intervalId = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(intervalId);
  }, [examSession?.expires_at, isFinished, isSubmitting, examExpired]);

  useEffect(() => {
    if (!examSession || isFinished || isSubmitting || Object.keys(selectedAnswers).length === 0) return;

    const timeoutId = window.setTimeout(() => {
      saveLearningQuizExamAnswers(examSession.attempt_id, selectedAnswers).catch((error) => {
        const message = error instanceof Error ? error.message : 'A vizsgaválaszok mentése sikertelen.';
        setSaveError(message);
      });
    }, 700);

    return () => window.clearTimeout(timeoutId);
  }, [examSession, selectedAnswers, isFinished, isSubmitting]);

  const handleSelectOption = (questionId: string, optionIdx: number, isMultiple: boolean) => {
    setPendingAttempt(null);
    setSaveError(null);
    setSelectedAnswers((prev) => {
      const current = prev[questionId] || [];
      if (isMultiple) {
        const next = current.includes(optionIdx)
          ? current.filter((i) => i !== optionIdx)
          : [...current, optionIdx];
        return { ...prev, [questionId]: next };
      } else {
        return { ...prev, [questionId]: [optionIdx] };
      }
    });
  };

  const handleStartExam = async () => {
    if (!quiz || quiz.assessment_mode !== 'exam' || !user?.id || examSession || isStartingExam) return;

    setIsStartingExam(true);
    setSaveError(null);

    try {
      const session = await startLearningQuizExam(quiz.id);
      setExamSession(session);
      setSelectedAnswers(session.answers || {});
      setCurrentIndex(0);
      setQuiz((prev) =>
        prev
          ? {
              ...prev,
              title: session.title || prev.title,
              passing_score_percent: session.passing_score_percent ?? prev.passing_score_percent,
              time_limit_minutes: session.time_limit_minutes ?? prev.time_limit_minutes,
              questions: session.questions,
            }
          : prev
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'A vizsga nem indítható el.';
      setSaveError(message);
    } finally {
      setIsStartingExam(false);
    }
  };

  const handleFinishQuiz = async () => {
    if (!quiz || submittingRef.current) return;
    if (quiz.assessment_mode === 'exam' && (!examSession || remainingSeconds === 0)) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setSaveError(null);

    try {
      let attempt: QuizAttempt;

      if (quiz.assessment_mode === 'exam') {
        if (!examSession) throw new Error('A szerveroldali vizsgakísérlet nem érhető el.');

        const examResult = await submitLearningQuizExam(examSession.attempt_id, selectedAnswers);
        const results = examResult.results || [];
        setDetailedResults(results);

        const feedbackMap = new Map(results.map((result) => [result.question_id, result]));
        setQuiz((prev) =>
          prev
            ? {
                ...prev,
                questions: prev.questions.map((question) => {
                  const feedback = feedbackMap.get(question.id);
                  return feedback
                    ? {
                        ...question,
                        correct_options: feedback.correct_options,
                        explanation: feedback.explanation ?? question.explanation,
                      }
                    : question;
                }),
              }
            : prev
        );

        attempt = {
          id: examResult.attempt_id,
          user_id: userId,
          quiz_id: examResult.quiz_id || quiz.id,
          score: examResult.score,
          max_score: examResult.max_score,
          percentage: examResult.percentage,
          passed: examResult.passed,
          user_answers: examResult.user_answers || selectedAnswers,
          completed_at: examResult.completed_at || new Date().toISOString(),
        };
      } else {
        let turnstileToken: string | undefined;
        if (!user?.id) {
          const widgetId = turnstileWidgetIdRef.current;
          turnstileToken = widgetId && window.turnstile
            ? window.turnstile.getResponse(widgetId)
            : undefined;
          if (!turnstileToken) {
            throw new Error('A vendégként történő kiértékeléshez végezd el a botvédelmi ellenőrzést.');
          }
        }

        const evalResult = await evaluateQuizAttempt(
          quiz.id,
          selectedAnswers,
          turnstileToken,
          targetedQuestionIds || undefined
        );
        setDetailedResults(evalResult.results || []);

        const feedbackMap = new Map(
          (evalResult.results || []).map((result) => [result.question_id, result])
        );

        setQuiz((prev) =>
          prev
            ? {
                ...prev,
                questions: prev.questions.map((question) => {
                  const feedback = feedbackMap.get(question.id);
                  return feedback
                    ? {
                        ...question,
                        correct_options: feedback.correct_options,
                        explanation: feedback.explanation ?? question.explanation,
                      }
                    : question;
                }),
              }
            : prev
        );

        attempt = pendingAttempt || {
          id: `attempt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          user_id: userId,
          quiz_id: evalResult.quiz_id || quiz.id,
          score: evalResult.score,
          max_score: evalResult.max_score,
          percentage: evalResult.percentage,
          passed: evalResult.passed,
          user_answers: selectedAnswers,
          completed_at: new Date().toISOString(),
        };
        if (!targetedQuestionIds || targetedQuestionIds.length === 0) {
          setPendingAttempt(attempt);
          await saveQuizAttempt(attempt);
        }

        if (turnstileWidgetIdRef.current && window.turnstile) {
          window.turnstile.reset(turnstileWidgetIdRef.current);
        }
      }

      setPendingAttempt(null);
      setResultAttempt(attempt);
      setDiagnosticFilter('all');
      setIsFinished(true);
    } catch (e) {
      const msg = e instanceof Error && e.message ? e.message : 'Ismeretlen hiba történt a mentés során.';
      if (quiz.assessment_mode === 'exam' && /lejárt/i.test(msg)) setExamExpired(true);
      setSaveError(`A teszt kiértékelése vagy mentése sikertelen volt. Kérjük, próbáld meg újra! (${msg})`);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleRetake = () => {
    setCurrentIndex(0);
    setSelectedAnswers({});
    setIsFinished(false);
    setResultAttempt(null);
    setDetailedResults(null);
    setDiagnosticFilter('all');
    setExamExpired(false);
    setSaveError(null);
    setPendingAttempt(null);
  };

  const isTargetedMode = Boolean(
    quiz &&
      quiz.assessment_mode !== 'exam' &&
      targetedQuestionIds &&
      targetedQuestionIds.length > 0
  );

  const questions = useMemo(() => {
    const all = quiz?.questions || [];
    if (!targetedQuestionIds || targetedQuestionIds.length === 0 || quiz?.assessment_mode === 'exam') {
      return all;
    }
    const targetSet = new Set(targetedQuestionIds);
    return all.filter((q) => targetSet.has(q.id));
  }, [quiz?.questions, quiz?.assessment_mode, targetedQuestionIds]);

  const canShowDetailedDiagnostics = Boolean(
    quiz &&
      detailedResults &&
      detailedResults.length > 0 &&
      !(quiz.assessment_mode === 'exam' && quiz.result_visibility === 'score_only')
  );

  const diagnosticEntries = useMemo(() => {
    if (!canShowDetailedDiagnostics || !resultAttempt) return [];
    const resultMap = new Map<string, QuizEvaluationQuestionResult>(
      (detailedResults || []).map((item) => [item.question_id, item])
    );

    return questions.map((q, qIdx) => {
      const serverResult = resultMap.get(q.id);
      const userSelected = resultAttempt.user_answers?.[q.id] || [];
      const correct = serverResult?.correct_options || q.correct_options || [];
      const isCorrect =
        typeof serverResult?.is_correct === 'boolean'
          ? serverResult.is_correct
          : userSelected.length === correct.length &&
            userSelected.every((val) => correct.includes(val));

      const earnedPoints =
        typeof serverResult?.points_earned === 'number' && Number.isFinite(serverResult.points_earned)
          ? serverResult.points_earned
          : null;
      const maxPoints =
        typeof q.points === 'number' && Number.isFinite(q.points) && q.points > 0
          ? q.points
          : null;

      return {
        question: q,
        originalIndex: qIdx,
        serverResult,
        userSelected,
        correct,
        isCorrect,
        earnedPoints,
        maxPoints,
      };
    });
  }, [canShowDetailedDiagnostics, resultAttempt, detailedResults, questions]);

  const totalDiagnosedCount = diagnosticEntries.length;
  const correctDiagnosedCount = useMemo(
    () => diagnosticEntries.filter((entry) => entry.isCorrect).length,
    [diagnosticEntries]
  );
  const incorrectDiagnosedCount = totalDiagnosedCount - correctDiagnosedCount;
  const filteredDiagnosticEntries = useMemo(
    () =>
      diagnosticFilter === 'incorrect'
        ? diagnosticEntries.filter((entry) => !entry.isCorrect)
        : diagnosticEntries,
    [diagnosticEntries, diagnosticFilter]
  );

  if (loading) {
    return (
      <div className="bg-background min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent mb-3" />
          <p className="text-gray-600 text-sm font-medium">Teszt betöltése...</p>
        </div>
      </div>
    );
  }

  if (!quiz) {
    return (
      <div className="bg-background min-h-screen flex items-center justify-center p-4">
        <div className="text-center max-w-md space-y-4">
          <AlertCircle size={48} className="mx-auto text-red-500" />
          <h2 className="text-xl font-bold text-gray-900">A keresett teszt nem található</h2>
          <button
            onClick={() => onNavigate('learning')}
            className="px-5 py-2.5 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary-700"
          >
            Vissza a Tanulási Központba
          </button>
        </div>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  const remainingLabel = remainingSeconds === null
    ? ''
    : `${Math.floor(remainingSeconds / 60).toString().padStart(2, '0')}:${(remainingSeconds % 60).toString().padStart(2, '0')}`;

  return (
    <div className="bg-[#f8fafc] text-[#1e293b] min-h-screen pb-20">
      
      {/* Top Banner Header */}
      <div className="bg-primary text-white border-b border-primary-700 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-3">
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <button onClick={() => onNavigate('learning')} className="hover:text-white transition-colors flex items-center gap-1">
              <ArrowLeft size={13} /> Tanulási Központ
            </button>
            <ChevronRight size={13} />
            <span className="text-gray-200 font-medium">{quiz.title}</span>
          </div>

          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h1 className="text-2xl md:text-3xl font-black text-white">{quiz.title}</h1>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="text-xs bg-white/10 border border-white/20 px-4 py-2 rounded-2xl backdrop-blur-sm">
                Sikerességi küszöb: <strong className="text-accent">{quiz.passing_score_percent}%</strong>
              </div>

            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        
        {quiz.assessment_mode === 'exam' && examSession && !isFinished && !examExpired && remainingSeconds !== null && (
          <div className="sticky top-0 z-30 -mx-4 px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8 py-2 bg-[#f8fafc]/95 backdrop-blur-md">
            <div
              role="status"
              aria-live="polite"
              className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border px-4 py-3 shadow-lg ${
                remainingSeconds <= 60
                  ? 'bg-red-50 border-red-300 text-red-900'
                  : 'bg-white border-primary/20 text-gray-900'
              }`}
            >
              <div className="min-w-0">
                <p className="text-[11px] font-black uppercase tracking-wider">Időkorlátos vizsga</p>
                <p className="text-xs font-medium">
                  {examSession.resumed
                    ? 'Egy korábban megkezdett vizsgát folytatsz. A hátralévő idő nem indult újra.'
                    : `A vizsga ${quiz.time_limit_minutes || examSession.time_limit_minutes || 0} perces. A visszaszámlálás folyamatos, a kérdések közötti váltáskor sem áll meg.`}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Clock size={19} />
                <span className="text-xs font-bold">Hátralévő idő</span>
                <strong className="text-xl sm:text-2xl font-black tabular-nums">{remainingLabel}</strong>
              </div>
            </div>
          </div>
        )}

        {examExpired ? (
          <div className="bg-white rounded-3xl border border-red-200 p-8 sm:p-10 shadow-sm text-center space-y-5">
            <div className="mx-auto w-16 h-16 rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
              <AlertCircle size={34} className="text-red-600" />
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-black text-gray-900">Lejárt a vizsgaidő</h2>
              <p className="text-sm text-gray-600 max-w-xl mx-auto">
                A határidő lejárt, ezért a rendszer már nem fogad el beadást. A vizsgakísérlet lezárult.
              </p>
            </div>
            <button
              onClick={() => onNavigate('learning')}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-primary hover:bg-primary-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all"
            >
              <ArrowLeft size={16} /> Kilépés a vizsgából
            </button>
          </div>
        ) : quiz.assessment_mode === 'exam' && !examSession ? (
          <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-8 shadow-sm space-y-6">
            <div className="text-center space-y-3">
              <div className="mx-auto w-16 h-16 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                <Clock size={32} />
              </div>
              <p className="text-xs font-black uppercase tracking-widest text-primary">Időkorlátos szakmai vizsga</p>
              <h2 className="text-2xl sm:text-3xl font-black text-gray-900">Felkészültél a vizsgára?</h2>
              <p className="text-sm text-gray-600 max-w-2xl mx-auto">
                A vizsgakísérlet és a visszaszámlálás csak a lenti indítógomb megnyomásakor kezdődik.
                A feltételeket indulás előtt érdemes áttekintened.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-[11px] font-bold text-gray-500">Időkeret</p>
                <p className="mt-1 text-xl font-black text-gray-900">{quiz.time_limit_minutes ?? 15} perc</p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-[11px] font-bold text-gray-500">Sikerességi küszöb</p>
                <p className="mt-1 text-xl font-black text-gray-900">{quiz.passing_score_percent ?? 75}%</p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-[11px] font-bold text-gray-500">Kérdések száma</p>
                <p className="mt-1 text-xl font-black text-gray-900">{questions.length}</p>
              </div>
              <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4">
                <p className="text-[11px] font-bold text-gray-500">Próbálkozások</p>
                <p className="mt-1 text-xl font-black text-gray-900">{quiz.max_attempts ?? 1}</p>
              </div>
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-blue-950">Fontos tudnivalók a vizsga előtt</h3>
              <ul className="space-y-2 text-sm text-blue-950">
                <li>• Az időmérés a vizsga elindításakor kezdődik, és folyamatosan fut.</li>
                <li>• Az oldal elhagyása vagy frissítése nem állítja meg és nem indítja újra az időt.</li>
                <li>• Egy már megkezdett, még aktív vizsga újbóli megnyitásakor a rendszer a meglévő próbálkozást folytatja.</li>
                <li>• A határidő lejárta után a rendszer nem fogad el beadást.</li>
              </ul>
            </div>

            {examAuthRequired && (
              <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm font-semibold text-amber-900">
                Az időkorlátos vizsga megkezdéséhez be kell jelentkezned az ÉpítőTudás-fiókodba.
              </div>
            )}

            {saveError && !examAuthRequired && (
              <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-800">
                {saveError}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-gray-100 pt-5">
              <button
                onClick={() => onNavigate('learning')}
                className="px-5 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-sm rounded-xl transition-all"
              >
                Vissza a Tanulási Központba
              </button>
              {examAuthRequired ? (
                <button
                  onClick={() => onNavigate('login')}
                  className="px-6 py-3 bg-primary hover:bg-primary-700 text-white font-extrabold text-sm rounded-xl shadow-md transition-all"
                >
                  Bejelentkezés
                </button>
              ) : (
                <button
                  onClick={handleStartExam}
                  disabled={isStartingExam}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-accent hover:bg-accent-hover text-white font-black text-sm rounded-xl shadow-lg transition-all disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <Zap size={16} />
                  {isStartingExam ? 'Vizsga indítása...' : 'Vizsga megkezdése / folytatása'}
                </button>
              )}
            </div>
          </div>
        ) : !isFinished ? (
          /* ================================================================== */
          /* QUESTION PLAYER RUNTIME */
          /* ================================================================== */
          <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-8 shadow-sm space-y-6">
            
            {/* Progress Bar & Header Counter */}
            <div className="space-y-2 border-b border-gray-100 pb-4">
              <div className="flex items-center justify-between text-xs font-bold text-gray-600">
                <span>Kérdés {currentIndex + 1} / {questions.length}</span>
                <span>Pontérték: {currentQuestion?.points || 10} pont</span>
              </div>
              <div className="w-full bg-gray-100 h-2.5 rounded-full overflow-hidden">
                <div
                  className="bg-accent h-full rounded-full transition-all duration-300"
                  style={{ width: `${((currentIndex + 1) / Math.max(1, questions.length)) * 100}%` }}
                />
              </div>
            </div>

            {quiz.assessment_mode === 'exam' && remainingSeconds === 0 && (
              <div role="alert" className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
                Lejárt a vizsgaidő. A szerver a határidő után érkező beadást nem fogadja el.
              </div>
            )}

            {quiz.assessment_mode !== 'exam' && !user?.id && (
              <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 space-y-2">
                <p className="text-xs font-semibold text-sky-900">
                  Vendégként a kiértékelés előtt botvédelmi ellenőrzés szükséges.
                </p>
                {turnstileSiteKey ? (
                  <div ref={turnstileContainerRef} />
                ) : (
                  <p className="text-xs text-red-700">
                    A botvédelem nyilvános kulcsa nincs beállítva. Vendégként a kiértékelés jelenleg nem használható.
                  </p>
                )}
              </div>
            )}

            {/* Question Text */}
            {isTargetedMode && (
              <div className="rounded-2xl bg-sky-50 border border-sky-200 px-4 py-2.5 text-xs font-extrabold text-primary flex flex-wrap items-center justify-between gap-2">
                <span>Célzott ismétlő mód • {questions.length} kiválasztott hibás kérdés</span>
                {targetedCourseSlug && (
                  <button
                    type="button"
                    onClick={() => onNavigate('course-detail', { slug: targetedCourseSlug })}
                    className="text-teal-800 hover:underline font-bold cursor-pointer"
                  >
                    Vissza a tananyaghoz
                  </button>
                )}
              </div>
            )}

            {currentQuestion && (
              <div className="space-y-6">
                <h2 className="text-xl sm:text-2xl font-black text-gray-900 leading-snug [overflow-wrap:anywhere]">
                  {currentQuestion.question}
                </h2>

                {/* Options List */}
                <div className="space-y-3">
                  {(currentQuestion.options || currentQuestion.options_json || []).map((opt, optIdx) => {
                    const isSelected = (selectedAnswers[currentQuestion.id] || []).includes(optIdx);

                    return (
                      <button
                        key={optIdx}
                        disabled={
                          isSubmitting ||
                          examAuthRequired ||
                          (quiz.assessment_mode === 'exam' && !examSession) ||
                          (remainingSeconds !== null && remainingSeconds <= 0)
                        }
                        onClick={() =>
                          handleSelectOption(
                            currentQuestion.id,
                            optIdx,
                            currentQuestion.question_type === 'multiple'
                          )
                        }
                        className={`w-full p-4 rounded-2xl border text-left text-sm font-extrabold transition-all flex items-center justify-between gap-3 cursor-pointer ${
                          isSelected
                            ? 'bg-primary text-white border-primary shadow-md'
                            : 'bg-gray-50 border-gray-200 text-gray-800 hover:bg-gray-100'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 flex-1">
                          <span
                            className={`w-7 h-7 rounded-xl flex items-center justify-center text-xs font-black shrink-0 border ${
                              isSelected
                                ? 'bg-accent text-white border-accent'
                                : 'bg-white text-gray-600 border-gray-300'
                            }`}
                          >
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span className="min-w-0 [overflow-wrap:anywhere]">{opt}</span>
                        </div>
                        {isSelected && <CheckCircle2 size={18} className="text-accent shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {saveError && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-start gap-2.5"
              >
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-600" />
                <span>{saveError}</span>
              </div>
            )}

            {/* Navigation Action Footer */}
            <div className="pt-6 border-t border-gray-100 flex items-center justify-between gap-4">
              <button
                onClick={() => setCurrentIndex((prev) => Math.max(0, prev - 1))}
                disabled={currentIndex === 0 || isSubmitting || examAuthRequired || (quiz.assessment_mode === 'exam' && !examSession) || (remainingSeconds !== null && remainingSeconds <= 0)}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-xs rounded-xl disabled:opacity-40 transition-all flex items-center gap-1"
              >
                <ArrowLeft size={15} /> Előző Kérdés
              </button>

              {currentIndex < questions.length - 1 ? (
                <button
                  onClick={() => setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1))}
                  disabled={isSubmitting || examAuthRequired || (quiz.assessment_mode === 'exam' && !examSession) || (remainingSeconds !== null && remainingSeconds <= 0)}
                  className="px-6 py-2.5 bg-primary hover:bg-primary-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  Következő Kérdés <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  onClick={handleFinishQuiz}
                  disabled={isSubmitting || examAuthRequired || (quiz.assessment_mode === 'exam' && !examSession) || (remainingSeconds !== null && remainingSeconds <= 0)}
                  className="px-6 py-3 bg-accent hover:bg-accent-hover text-white font-black text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <Zap size={16} /> {isSubmitting ? 'Mentés folyamatban...' : 'Teszt Befejezése & Értékelés'}
                </button>
              )}
            </div>
          </div>
        ) : (
          /* ================================================================== */
          /* TEST RESULT & EDUCATIONAL EXPLANATIONS SCREEN */
          /* ================================================================== */
          resultAttempt && (
            <div className="space-y-6">
              
              {/* Result Summary Banner */}
              <div
                className={`rounded-3xl p-8 border shadow-xl text-center space-y-4 ${
                  resultAttempt.passed
                    ? 'bg-emerald-950 text-white border-emerald-700'
                    : 'bg-red-950 text-white border-red-700'
                }`}
              >
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-white/10 border border-white/20 mb-2">
                  {resultAttempt.passed ? (
                    <Award size={36} className="text-accent" />
                  ) : (
                    <XCircle size={36} className="text-red-400" />
                  )}
                </div>

                <div className="space-y-1">
                  <span className="text-xs font-bold text-gray-300 uppercase tracking-widest">
                    {resultAttempt.passed
                      ? 'GRATULÁLUNK! SIKERES TESZT ✓'
                      : quiz.assessment_mode === 'exam'
                        ? 'A VIZSGA NEM SIKERÜLT'
                        : 'SAJNOS NEM SIKERÜLT (PRÓBÁLD ÚJRA)'}
                  </span>
                  <h2 className="text-3xl md:text-4xl font-black">{resultAttempt.percentage}% ÉRTÉKELÉS</h2>
                  <p className="text-xs text-gray-300 font-semibold">
                    Elért pontszám: {resultAttempt.score} / {resultAttempt.max_score} pont (Küszöb: {quiz.passing_score_percent}%)
                  </p>
                </div>

                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  {quiz.assessment_mode !== 'exam' && (
                    <button
                      onClick={handleRetake}
                      className="px-5 py-2.5 bg-white text-gray-900 font-extrabold text-xs rounded-xl hover:bg-gray-100 shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCw size={15} />{' '}
                      {isTargetedMode ? 'Ismétlés újrakezdése' : 'Teszt Újrakészítése'}
                    </button>
                  )}

                  {isTargetedMode && targetedCourseSlug && (
                    <button
                      type="button"
                      onClick={() => onNavigate('course-detail', { slug: targetedCourseSlug })}
                      className="px-5 py-2.5 bg-teal-600 text-white font-extrabold text-xs rounded-xl hover:bg-teal-700 shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowLeft size={15} /> Vissza a tananyaghoz
                    </button>
                  )}

                  <button
                    onClick={() => onNavigate('learning')}
                    className="px-5 py-2.5 bg-accent text-white font-extrabold text-xs rounded-xl hover:bg-accent-hover shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    {quiz.assessment_mode === 'exam' ? 'Kilépés a vizsgából' : 'Vissza a Tanulás menübe'}
                  </button>
                </div>
              </div>

              {quiz.assessment_mode === 'exam' &&
                (!detailedResults ||
                  detailedResults.length === 0 ||
                  quiz.result_visibility === 'score_only') && (
                  <div className="bg-white rounded-2xl border border-gray-200 p-5 text-sm text-gray-700">
                    A vizsga eredménye rögzítve. A részletes megoldások megtekintését az adminisztrátor nem engedélyezte.
                  </div>
                )}

              {/* DETAILED EDUCATIONAL ANSWERS & EXPLANATIONS */}
              {canShowDetailedDiagnostics && (
                <div className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-8 shadow-sm space-y-6">
                  <div className="border-b border-gray-100 pb-4 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                        <BookOpen size={20} className="text-accent" /> Részletes Kiértékelés &amp; Magyarázatok
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
                        <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-800">
                          Összes: {totalDiagnosedCount}
                        </span>
                        <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800">
                          Helyes: {correctDiagnosedCount}
                        </span>
                        <span className="px-3 py-1 rounded-full bg-red-100 text-red-800">
                          Hibás: {incorrectDiagnosedCount}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDiagnosticFilter('all')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer border ${
                          diagnosticFilter === 'all'
                            ? 'bg-primary text-white border-primary shadow-xs'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        Összes kérdés ({totalDiagnosedCount})
                      </button>
                      <button
                        type="button"
                        disabled={incorrectDiagnosedCount === 0}
                        onClick={() => setDiagnosticFilter('incorrect')}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer border disabled:opacity-50 disabled:cursor-not-allowed ${
                          diagnosticFilter === 'incorrect'
                            ? 'bg-red-600 text-white border-red-600 shadow-xs'
                            : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                        }`}
                      >
                        Csak a hibás kérdések ({incorrectDiagnosedCount})
                      </button>
                    </div>
                  </div>

                  {filteredDiagnosticEntries.length === 0 ? (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-xs font-bold text-emerald-900">
                      Nincs hibás válasz ebben a tesztben.
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {filteredDiagnosticEntries.map((entry) => {
                        const {
                          question: q,
                          originalIndex: qIdx,
                          serverResult,
                          userSelected,
                          correct,
                          isCorrect,
                          earnedPoints,
                          maxPoints,
                        } = entry;
                        const explanationText = serverResult?.explanation ?? q.explanation;
                        const pointsLabel =
                          earnedPoints !== null && maxPoints !== null
                            ? `${earnedPoints} / ${maxPoints} pont`
                            : earnedPoints !== null
                            ? `${earnedPoints} pont`
                            : maxPoints !== null
                            ? `Max: ${maxPoints} pont`
                            : null;

                        return (
                          <div
                            key={q.id}
                            className={`p-6 rounded-3xl border space-y-4 ${
                              isCorrect ? 'bg-emerald-50/50 border-emerald-200' : 'bg-red-50/50 border-red-200'
                            }`}
                          >
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                              <div className="space-y-1 min-w-0">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500">
                                  {qIdx + 1}. Kérdés
                                </span>
                                <h4 className="text-base font-bold text-gray-900 [overflow-wrap:anywhere]">{q.question}</h4>
                              </div>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                {pointsLabel && (
                                  <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-white border border-gray-200 text-gray-800">
                                    {pointsLabel}
                                  </span>
                                )}
                                <span
                                  className={`px-3 py-1 rounded-full text-xs font-black flex items-center gap-1 shrink-0 ${
                                    isCorrect
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-red-600 text-white'
                                  }`}
                                >
                                  {isCorrect ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
                                  {isCorrect ? 'Helyes' : 'Hibás'}
                                </span>
                              </div>
                            </div>

                            {/* Options breakdown */}
                            <div className="space-y-2">
                              {(q.options || q.options_json || []).map((opt, oIdx) => {
                                const wasChosen = userSelected.includes(oIdx);
                                const isRight = correct.includes(oIdx);

                                return (
                                  <div
                                    key={oIdx}
                                    className={`p-3 rounded-xl border text-xs font-bold flex items-start sm:items-center justify-between gap-2 ${
                                      isRight
                                        ? 'bg-emerald-100 border-emerald-300 text-emerald-950 font-black'
                                        : wasChosen
                                        ? 'bg-red-100 border-red-300 text-red-950'
                                        : 'bg-white border-gray-200 text-gray-600'
                                    }`}
                                  >
                                    <span className="min-w-0 [overflow-wrap:anywhere]">
                                      {String.fromCharCode(65 + oIdx)}. {opt}
                                    </span>
                                    {(isRight || wasChosen) && (
                                      <span className="text-[10px] font-semibold shrink-0">
                                        {isRight ? '✓ Helyes Válasz' : '✗ A te válaszod'}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {/* Educational Explanation Box */}
                            {explanationText && (
                              <div className="bg-white p-4 rounded-2xl border border-amber-200 text-xs font-medium text-amber-950 space-y-1 shadow-2xs">
                                <span className="font-extrabold text-amber-800 flex items-center gap-1">
                                  💡 Oktatási Magyarázat:
                                </span>
                                <p className="leading-relaxed [overflow-wrap:anywhere]">{explanationText}</p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

            </div>
          )
        )}

      </div>
    </div>
  );
}
