import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  BookOpen,
  ChevronRight,
  Clock,
  CheckCircle2,
  Bookmark,
  FileText,
  Zap,
  ArrowLeft,
  BookmarkCheck,
  Check,
  AlertCircle,
  Video,
  Target,
  Award,
  RotateCcw,
  TrendingUp,
  TrendingDown,
  Minus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import { ArticleContentRenderer } from '../components/ArticleContentRenderer';
import { parseAndSanitizeVideoInput } from '../components/EditArticleModal';
import type {
  LearningCourse,
  CourseProgress,
  KeyTermItem,
  Flashcard,
  Quiz,
  QuizAttempt,
} from '../lib/supabase';
import {
  getCourseBySlug,
  getCourseProgress,
  fetchUserCourseProgressSupabase,
  toggleChapterCompletion,
  fetchFlashcardsFromCloud,
  saveFlashcardsLocal,
  listQuizzes,
  fetchQuizAttemptsFromCloud,
  getQuizAttempts,
  fetchQuizQuestionOutcomesFromCloud,
  type LearningQuizQuestionOutcome,
} from '../services/learningService';

interface CourseDetailPageProps {
  slug: string;
  onNavigate: (page: string, params?: { slug?: string; quizId?: string }) => void;
}

function getLastChapterStorageKey(userId: string, courseId: string): string {
  return `course_last_chapter_${userId}_${courseId}`;
}

function readSavedChapterId(userId: string, courseId: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(getLastChapterStorageKey(userId, courseId));
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

function writeSavedChapterId(userId: string, courseId: string, chapterId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (!courseId || !chapterId) return;
    window.localStorage.setItem(getLastChapterStorageKey(userId, courseId), chapterId);
  } catch {
    // ignore storage quota/security errors
  }
}

function getChecklistStorageKey(userId: string, courseId: string, chapterId: string): string {
  return `course_checklist_${userId}_${courseId}_${chapterId}`;
}

function readChecklistMap(storageKey: string): Record<string, string> {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !storageKey) return {};
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof key === 'string' && key && typeof value === 'string' && value.trim()) {
        result[key] = value.trim();
      }
    }
    return result;
  } catch {
    return {};
  }
}

function writeChecklistMap(storageKey: string, map: Record<string, string>): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage || !storageKey) return;
    window.localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    // ignore storage quota/security errors
  }
}

interface QuizPerformanceStats {
  attemptCount: number;
  latestAttempt: QuizAttempt | null;
  latestPercentage: number | null;
  bestPercentage: number | null;
  firstPercentage: number | null;
  deltaFromFirst: number | null;
  latestPassed: boolean;
  everPassed: boolean;
}

function toSafePercentage(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function toSafeTimestamp(value: unknown): number {
  if (typeof value !== 'string' || !value.trim()) return 0;
  const ms = new Date(value).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function buildQuizPerformanceStats(
  quiz: Quiz,
  allAttempts: QuizAttempt[],
  currentUserId: string
): QuizPerformanceStats {
  const matched = allAttempts
    .filter((attempt) => {
      if (!attempt || attempt.user_id !== currentUserId) return false;
      const matchesId = attempt.quiz_id === quiz.id;
      const matchesSlug = Boolean(quiz.slug) && attempt.quiz_id === quiz.slug;
      return matchesId || matchesSlug;
    })
    .sort((a, b) => toSafeTimestamp(b.completed_at) - toSafeTimestamp(a.completed_at));

  const attemptCount = matched.length;
  if (attemptCount === 0) {
    return {
      attemptCount: 0,
      latestAttempt: null,
      latestPercentage: null,
      bestPercentage: null,
      firstPercentage: null,
      deltaFromFirst: null,
      latestPassed: false,
      everPassed: false,
    };
  }

  const latestAttempt = matched[0];
  const firstAttempt = matched[attemptCount - 1];
  const latestPercentage = toSafePercentage(latestAttempt.percentage);
  const firstPercentage = toSafePercentage(firstAttempt.percentage);

  const validPercentages = matched
    .map((a) => toSafePercentage(a.percentage))
    .filter((p): p is number => p !== null);

  const bestPercentage = validPercentages.length > 0 ? Math.max(...validPercentages) : null;
  const deltaFromFirst =
    attemptCount >= 2 && latestPercentage !== null && firstPercentage !== null
      ? latestPercentage - firstPercentage
      : null;

  return {
    attemptCount,
    latestAttempt,
    latestPercentage,
    bestPercentage,
    firstPercentage,
    deltaFromFirst,
    latestPassed: latestAttempt.passed === true,
    everPassed: matched.some((a) => a.passed === true),
  };
}

const LOW_SCORE_THRESHOLD_PERCENT = 75;
const REFRESH_AGE_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TARGETED_QUIZ_STORAGE_KEY = 'epitotudas_targeted_quiz_v1';

function writeTargetedQuizPayload(
  quizId: string,
  questionIds: string[],
  courseSlug?: string
): boolean {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    const uniqueIds = [...new Set(questionIds.map((id) => id.trim()).filter(Boolean))];
    if (!quizId || uniqueIds.length === 0) return false;
    window.sessionStorage.setItem(
      TARGETED_QUIZ_STORAGE_KEY,
      JSON.stringify({
        quizId,
        questionIds: uniqueIds,
        courseSlug: courseSlug || null,
        createdAt: Date.now(),
      })
    );
    return true;
  } catch {
    return false;
  }
}

type QuizRecommendationType = 'retry_low_or_failed' | 'performance_drop' | 'knowledge_refresh';

interface QuizRecommendationItem {
  type: QuizRecommendationType;
  message: string;
  detail: string;
}

interface QuizReviewRecommendation {
  needsRetry: boolean;
  failedLatest: boolean;
  lowScoreLatest: boolean;
  hasPerformanceDrop: boolean;
  dropPoints: number | null;
  needsKnowledgeRefresh: boolean;
  daysSinceLastAttempt: number | null;
  items: QuizRecommendationItem[];
}

function buildQuizReviewRecommendation(
  stats: QuizPerformanceStats,
  nowMs: number = Date.now()
): QuizReviewRecommendation {
  if (stats.attemptCount === 0 || !stats.latestAttempt) {
    return {
      needsRetry: false,
      failedLatest: false,
      lowScoreLatest: false,
      hasPerformanceDrop: false,
      dropPoints: null,
      needsKnowledgeRefresh: false,
      daysSinceLastAttempt: null,
      items: [],
    };
  }

  const failedLatest = stats.latestAttempt.passed === false;
  const lowScoreLatest =
    stats.latestPercentage !== null && stats.latestPercentage < LOW_SCORE_THRESHOLD_PERCENT;
  const needsRetry = failedLatest || lowScoreLatest;

  const hasPerformanceDrop =
    stats.attemptCount >= 2 && stats.deltaFromFirst !== null && stats.deltaFromFirst < 0;
  const dropPoints =
    hasPerformanceDrop && stats.deltaFromFirst !== null ? Math.abs(stats.deltaFromFirst) : null;

  const rawCompletedAt = stats.latestAttempt.completed_at;
  const completedAtMs =
    typeof rawCompletedAt === 'string' && rawCompletedAt.trim()
      ? new Date(rawCompletedAt).getTime()
      : Number.NaN;
  const isValidPastDate =
    Number.isFinite(completedAtMs) && completedAtMs > 0 && completedAtMs <= nowMs;
  const daysSinceLastAttempt = isValidPastDate
    ? Math.floor((nowMs - completedAtMs) / MS_PER_DAY)
    : null;
  const needsKnowledgeRefresh =
    daysSinceLastAttempt !== null && daysSinceLastAttempt >= REFRESH_AGE_DAYS;

  const items: QuizRecommendationItem[] = [];

  if (needsRetry) {
    const detail =
      failedLatest && lowScoreLatest && stats.latestPercentage !== null
        ? `Legutóbbi eredmény: ${stats.latestPercentage}% (sikertelen)`
        : failedLatest
        ? 'A legutóbbi próbálkozás sikertelen lett'
        : `Legutóbbi eredmény: ${stats.latestPercentage}% (75% alatti)`;

    items.push({
      type: 'retry_low_or_failed',
      message: 'Ezt a tesztet érdemes újra átismételned.',
      detail,
    });
  }

  if (hasPerformanceDrop && dropPoints !== null) {
    items.push({
      type: 'performance_drop',
      message: 'A legutóbbi eredményed gyengébb lett. Érdemes újra átnézned ezt a témát.',
      detail: `Visszaesés: -${dropPoints} százalékpont (${stats.firstPercentage}% → ${stats.latestPercentage}%)`,
    });
  }

  if (needsKnowledgeRefresh && daysSinceLastAttempt !== null) {
    items.push({
      type: 'knowledge_refresh',
      message: 'Régebben ellenőrizted ezt a tudást. Frissítsd fel egy újabb teszttel.',
      detail: `Utolsó kitöltés: ${daysSinceLastAttempt} napja`,
    });
  }

  return {
    needsRetry,
    failedLatest,
    lowScoreLatest,
    hasPerformanceDrop,
    dropPoints,
    needsKnowledgeRefresh,
    daysSinceLastAttempt,
    items,
  };
}

type QuestionLearningStateKey =
  | 'critical_review'
  | 'needs_improvement'
  | 'performance_drop'
  | 'knowledge_refresh'
  | 'stable_knowledge'
  | 'in_progress';

interface QuestionPerformanceSummary {
  questionId: string;
  quizId: string;
  quizTitle: string | null;
  questionText: string | null;
  isObsolete: boolean;
  attemptsCount: number;
  correctCount: number;
  incorrectCount: number;
  correctRatePercent: number;
  latestIsCorrect: boolean;
  latestPointsEarned: number;
  latestMaxPoints: number;
  latestPercent: number;
  earliestPercent: number;
  previousBestPercent: number | null;
  bestPercent: number;
  deltaPercent: number | null;
  dropFromBestPoints: number | null;
  daysSinceLastAttempt: number | null;
  lastAttemptAt: string;
  learningState: QuestionLearningStateKey;
  learningStateLabel: string;
  reviewReason: string | null;
}

function getOutcomeScorePercent(outcome: LearningQuizQuestionOutcome): number {
  const maxPoints =
    typeof outcome.max_points === 'number' && Number.isFinite(outcome.max_points) && outcome.max_points > 0
      ? outcome.max_points
      : 0;
  const pointsEarned =
    typeof outcome.points_earned === 'number' && Number.isFinite(outcome.points_earned) && outcome.points_earned >= 0
      ? outcome.points_earned
      : 0;

  if (maxPoints > 0) {
    return Math.max(0, Math.min(100, Math.round((pointsEarned / maxPoints) * 100)));
  }
  return outcome.is_correct === true ? 100 : 0;
}

function classifyQuestionLearningState(params: {
  attemptsCount: number;
  correctCount: number;
  incorrectCount: number;
  correctRatePercent: number;
  latestIsCorrect: boolean;
  dropFromBestPoints: number | null;
  daysSinceLastAttempt: number | null;
}): { key: QuestionLearningStateKey; label: string; reason: string | null } {
  const {
    attemptsCount,
    correctCount,
    incorrectCount,
    correctRatePercent,
    latestIsCorrect,
    dropFromBestPoints,
    daysSinceLastAttempt,
  } = params;

  if (incorrectCount >= 2 || (!latestIsCorrect && correctRatePercent < 50)) {
    const reason =
      incorrectCount >= 2
        ? `${incorrectCount} hibás próbálkozás az eddigi ${attemptsCount} megoldásból.`
        : `A legutóbbi próbálkozás hibás, a helyes válaszarány ${correctRatePercent}% (50% alatti).`;
    return { key: 'critical_review', label: 'Kritikus ismétlés', reason };
  }

  if (correctRatePercent < 75) {
    return {
      key: 'needs_improvement',
      label: 'Fejlesztendő',
      reason: `A helyes válaszok aránya ${correctRatePercent}% (75% alatti).`,
    };
  }

  if (dropFromBestPoints !== null && dropFromBestPoints >= 15) {
    return {
      key: 'performance_drop',
      label: 'Teljesítményromlás',
      reason: `A legutóbbi eredmény ${dropFromBestPoints} százalékponttal elmarad a korábbi legjobb eredménytől.`,
    };
  }

  if (daysSinceLastAttempt !== null && daysSinceLastAttempt >= REFRESH_AGE_DAYS && correctCount >= 1) {
    return {
      key: 'knowledge_refresh',
      label: 'Tudásfrissítés',
      reason: `Utolsó próbálkozás ${daysSinceLastAttempt} napja történt; érdemes felfrissíteni.`,
    };
  }

  if (attemptsCount >= 2 && correctRatePercent >= 90) {
    return {
      key: 'stable_knowledge',
      label: 'Stabil tudás',
      reason: null,
    };
  }

  return {
    key: 'in_progress',
    label: 'Folyamatos gyakorlás',
    reason: null,
  };
}

function formatOutcomeDate(isoString: string): string {
  const ms = toSafeTimestamp(isoString);
  if (ms <= 0) return 'Ismeretlen dátum';
  try {
    return new Date(ms).toLocaleDateString('hu-HU', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return 'Ismeretlen dátum';
  }
}

function buildQuestionPerformanceList(
  outcomes: LearningQuizQuestionOutcome[],
  relatedQuizzes: Quiz[],
  nowMs: number = Date.now()
): QuestionPerformanceSummary[] {
  if (!Array.isArray(outcomes) || outcomes.length === 0) return [];

  const quizById = new Map<string, Quiz>();
  const questionLookup = new Map<string, { quizTitle: string; questionText: string }>();
  for (const q of relatedQuizzes) {
    quizById.set(q.id, q);
    for (const question of q.questions || []) {
      if (question?.id && question.question?.trim()) {
        questionLookup.set(`${q.id}::${question.id}`, {
          quizTitle: q.title,
          questionText: question.question.trim(),
        });
        if (!questionLookup.has(`*::${question.id}`)) {
          questionLookup.set(`*::${question.id}`, {
            quizTitle: q.title,
            questionText: question.question.trim(),
          });
        }
      }
    }
  }

  const grouped = new Map<string, LearningQuizQuestionOutcome[]>();
  for (const outcome of outcomes) {
    if (
      !outcome ||
      typeof outcome.question_id !== 'string' ||
      !outcome.question_id.trim() ||
      typeof outcome.is_correct !== 'boolean'
    ) {
      continue;
    }
    const existing = grouped.get(outcome.question_id) || [];
    existing.push(outcome);
    grouped.set(outcome.question_id, existing);
  }

  const summaries: QuestionPerformanceSummary[] = [];
  for (const [questionId, list] of grouped.entries()) {
    const sorted = [...list].sort((a, b) => {
      const tsDiff = toSafeTimestamp(b.completed_at) - toSafeTimestamp(a.completed_at);
      if (tsDiff !== 0) return tsDiff;
      return (b.attempt_ref || '').localeCompare(a.attempt_ref || '');
    });
    const attemptsCount = sorted.length;
    if (attemptsCount === 0) continue;

    const latest = sorted[0];
    const validDated = sorted.filter((o) => toSafeTimestamp(o.completed_at) > 0);
    const correctCount = sorted.filter((o) => o.is_correct === true).length;
    const incorrectCount = attemptsCount - correctCount;
    const correctRatePercent = Math.round((correctCount / attemptsCount) * 100);

    const latestPercent = getOutcomeScorePercent(latest);
    const earliestValid = validDated.length >= 2 ? validDated[validDated.length - 1] : null;
    const latestValid = validDated.length >= 2 ? validDated[0] : null;
    const earliestPercent = earliestValid ? getOutcomeScorePercent(earliestValid) : latestPercent;
    const bestPercent = Math.max(...sorted.map(getOutcomeScorePercent));
    const deltaPercent =
      latestValid && earliestValid
        ? getOutcomeScorePercent(latestValid) - getOutcomeScorePercent(earliestValid)
        : null;

    const previousValid = validDated.length >= 2 ? validDated.slice(1) : [];
    const previousBestPercent =
      previousValid.length > 0 ? Math.max(...previousValid.map(getOutcomeScorePercent)) : null;
    const latestValidPercent = latestValid ? getOutcomeScorePercent(latestValid) : null;
    const dropFromBestPoints =
      previousBestPercent !== null &&
      latestValidPercent !== null &&
      latestValidPercent < previousBestPercent
        ? previousBestPercent - latestValidPercent
        : null;

    const latestAttemptMs = toSafeTimestamp(latest.completed_at);
    const daysSinceLastAttempt =
      latestAttemptMs > 0 && latestAttemptMs <= nowMs
        ? Math.floor((nowMs - latestAttemptMs) / MS_PER_DAY)
        : null;

    const resolved =
      questionLookup.get(`${latest.quiz_id}::${questionId}`) ||
      questionLookup.get(`*::${questionId}`);
    const resolvedQuiz = quizById.get(latest.quiz_id) || null;
    const isObsolete = !resolved?.questionText || !resolvedQuiz;
    const classification = classifyQuestionLearningState({
      attemptsCount,
      correctCount,
      incorrectCount,
      correctRatePercent,
      latestIsCorrect: latest.is_correct === true,
      dropFromBestPoints,
      daysSinceLastAttempt,
    });

    summaries.push({
      questionId,
      quizId: latest.quiz_id,
      quizTitle: resolved?.quizTitle || resolvedQuiz?.title || null,
      questionText: resolved?.questionText || null,
      isObsolete,
      attemptsCount,
      correctCount,
      incorrectCount,
      correctRatePercent,
      latestIsCorrect: latest.is_correct === true,
      latestPointsEarned: latest.points_earned,
      latestMaxPoints: latest.max_points,
      latestPercent,
      earliestPercent,
      previousBestPercent,
      bestPercent,
      deltaPercent,
      dropFromBestPoints,
      daysSinceLastAttempt,
      lastAttemptAt: latest.completed_at,
      learningState: classification.key,
      learningStateLabel: classification.label,
      reviewReason: classification.reason,
    });
  }

  const priorityOrder: Record<QuestionLearningStateKey, number> = {
    critical_review: 0,
    needs_improvement: 1,
    performance_drop: 2,
    knowledge_refresh: 3,
    in_progress: 4,
    stable_knowledge: 5,
  };

  return summaries.sort((a, b) => {
    const pDiff = priorityOrder[a.learningState] - priorityOrder[b.learningState];
    if (pDiff !== 0) return pDiff;
    if (a.correctRatePercent !== b.correctRatePercent) {
      return a.correctRatePercent - b.correctRatePercent;
    }
    const aMs = toSafeTimestamp(a.lastAttemptAt);
    const bMs = toSafeTimestamp(b.lastAttemptAt);
    if (aMs !== bMs) {
      if (aMs <= 0) return 1;
      if (bMs <= 0) return -1;
      return aMs - bMs;
    }
    return a.questionId.localeCompare(b.questionId);
  });
}

export default function CourseDetailPage({ slug, onNavigate }: CourseDetailPageProps) {
  const { user } = useAuth();
  const userId = user?.id || 'anon_guest';

  const [course, setCourse] = useState<LearningCourse | null>(null);
  const [resolvedRelatedQuizzes, setResolvedRelatedQuizzes] = useState<Quiz[]>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttempt[]>([]);
  const [quizAttemptsLoading, setQuizAttemptsLoading] = useState(true);
  const [quizAttemptsError, setQuizAttemptsError] = useState<string | null>(null);
  const [questionOutcomes, setQuestionOutcomes] = useState<LearningQuizQuestionOutcome[]>([]);
  const [questionOutcomesLoading, setQuestionOutcomesLoading] = useState(false);
  const [questionOutcomesError, setQuestionOutcomesError] = useState<string | null>(null);
  const [selectedReviewByQuiz, setSelectedReviewByQuiz] = useState<Record<string, string[]>>({});
  const [progress, setProgress] = useState<CourseProgress | null>(null);
  const [activeChapterId, setActiveChapterId] = useState<string>('');
  const [savedTerms, setSavedTerms] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingChapter, setTogglingChapter] = useState(false);
  const [savingTermId, setSavingTermId] = useState<string | null>(null);
  const [checklistState, setChecklistState] = useState<{
    key: string;
    items: Record<string, string>;
  }>({ key: '', items: {} });
  const togglingRef = useRef(false);
  const savingTermRef = useRef(false);
  const chapterTopRef = useRef<HTMLDivElement | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setActionError(null);
      const data = await getCourseBySlug(slug);
      setCourse(data);
      if (data?.related_quiz_ids && data.related_quiz_ids.length > 0) {
        try {
          const allQuizzes = await listQuizzes({ status: 'published', scope: 'public' });
          const matched = data.related_quiz_ids
            .map((qid) => allQuizzes.find((q) => q.id === qid || q.slug === qid))
            .filter((q): q is Quiz => Boolean(q && q.title?.trim() && q.status === 'published'));
          setResolvedRelatedQuizzes(matched);
        } catch {
          setResolvedRelatedQuizzes([]);
        }
      } else {
        setResolvedRelatedQuizzes([]);
      }
      if (data) {
        let prog = getCourseProgress(userId, data.id);
        if (userId && userId !== 'anon_guest' && !userId.startsWith('guest_')) {
          try {
            const cloudProgs = await fetchUserCourseProgressSupabase(userId, data.id);
            if (cloudProgs.length > 0) {
              prog = cloudProgs[0];
            }
            await fetchFlashcardsFromCloud(userId);
          } catch (cloudErr) {
            const msg = cloudErr instanceof Error && cloudErr.message ? cloudErr.message : 'Ismeretlen hiba';
            setActionError(`A felhőbeli haladás vagy kártyák betöltése részben sikertelen volt: ${msg}`);
          }
        }
        setProgress(prog);
        if (data.chapters && data.chapters.length > 0) {
          const savedChapterId = readSavedChapterId(userId, data.id);
          const hasValidSaved = Boolean(
            savedChapterId && data.chapters.some((c) => c.id === savedChapterId)
          );
          const firstUncompleted = data.chapters.find(
            (c) => !prog.completed_chapter_ids.includes(c.id)
          );
          const initialChapterId = hasValidSaved
            ? (savedChapterId as string)
            : firstUncompleted
            ? firstUncompleted.id
            : data.chapters[0].id;
          setActiveChapterId(initialChapterId);
        }
      }
    } catch (e) {
      console.warn('Hiba a tananyag betöltésekor:', e);
    } finally {
      setLoading(false);
    }
  }, [slug, userId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    let cancelled = false;
    const isGuest =
      !userId || userId === 'guest' || userId === 'anon_guest' || userId.startsWith('guest_');

    setQuizAttempts([]);
    setQuizAttemptsLoading(true);
    setQuizAttemptsError(null);

    if (isGuest) {
      try {
        const localAttempts = getQuizAttempts('anon_guest');
        if (!cancelled) {
          setQuizAttempts(localAttempts);
        }
      } catch {
        if (!cancelled) {
          setQuizAttempts([]);
          setQuizAttemptsError('A helyi kvízeredmények betöltése sikertelen volt.');
        }
      } finally {
        if (!cancelled) {
          setQuizAttemptsLoading(false);
        }
      }
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      try {
        const cloudAttempts = await fetchQuizAttemptsFromCloud(userId);
        if (!cancelled) {
          setQuizAttempts(cloudAttempts);
        }
      } catch (err) {
        if (!cancelled) {
          const fallback = getQuizAttempts(userId);
          setQuizAttempts(fallback);
          setQuizAttemptsError(
            err instanceof Error && err.message
              ? `A kvízeredmények betöltése részben sikertelen volt: ${err.message}`
              : 'A kvízeredmények betöltése sikertelen volt.'
          );
        }
      } finally {
        if (!cancelled) {
          setQuizAttemptsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const relatedQuizIdsKey = useMemo(
    () => resolvedRelatedQuizzes.map((q) => q.id).join('|'),
    [resolvedRelatedQuizzes]
  );

  const isGuestUser =
    !userId || userId === 'guest' || userId === 'anon_guest' || userId.startsWith('guest_');

  useEffect(() => {
    let cancelled = false;
    setQuestionOutcomes([]);
    setQuestionOutcomesError(null);
    setSelectedReviewByQuiz({});

    if (isGuestUser || resolvedRelatedQuizzes.length === 0) {
      setQuestionOutcomesLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const quizIds = resolvedRelatedQuizzes.map((q) => q.id);
    setQuestionOutcomesLoading(true);

    (async () => {
      try {
        const rows = await fetchQuizQuestionOutcomesFromCloud(userId, quizIds);
        if (!cancelled) {
          setQuestionOutcomes(rows);
        }
      } catch (err) {
        if (!cancelled) {
          setQuestionOutcomes([]);
          setQuestionOutcomesError(
            err instanceof Error && err.message
              ? `A kérdésszintű eredmények betöltése sikertelen volt: ${err.message}`
              : 'A kérdésszintű eredmények betöltése sikertelen volt.'
          );
        }
      } finally {
        if (!cancelled) {
          setQuestionOutcomesLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [userId, isGuestUser, relatedQuizIdsKey, resolvedRelatedQuizzes]);

  const questionPerformanceList = useMemo(
    () => buildQuestionPerformanceList(questionOutcomes, resolvedRelatedQuizzes),
    [questionOutcomes, resolvedRelatedQuizzes]
  );

  const questionReviewSummary = useMemo(() => {
    const activeItems: QuestionPerformanceSummary[] = [];
    const stableItems: QuestionPerformanceSummary[] = [];
    let criticalCount = 0;
    let needsImprovementCount = 0;
    let performanceDropCount = 0;
    let knowledgeRefreshCount = 0;
    let stableCount = 0;
    let obsoleteCount = 0;

    for (const item of questionPerformanceList) {
      if (item.isObsolete || !item.questionText || !item.quizTitle) {
        obsoleteCount += 1;
        continue;
      }
      switch (item.learningState) {
        case 'critical_review':
          criticalCount += 1;
          activeItems.push(item);
          break;
        case 'needs_improvement':
          needsImprovementCount += 1;
          activeItems.push(item);
          break;
        case 'performance_drop':
          performanceDropCount += 1;
          activeItems.push(item);
          break;
        case 'knowledge_refresh':
          knowledgeRefreshCount += 1;
          activeItems.push(item);
          break;
        case 'stable_knowledge':
          stableCount += 1;
          stableItems.push(item);
          break;
        default:
          break;
      }
    }

    return {
      activeItems,
      stableItems,
      criticalCount,
      needsImprovementCount,
      performanceDropCount,
      knowledgeRefreshCount,
      stableCount,
      obsoleteCount,
    };
  }, [questionPerformanceList]);

  const toggleReviewQuestionSelection = useCallback((quizId: string, questionId: string) => {
    if (!quizId || !questionId) return;
    setSelectedReviewByQuiz((prev) => {
      const current = prev[quizId] || [];
      const exists = current.includes(questionId);
      const nextList = exists
        ? current.filter((id) => id !== questionId)
        : [...current, questionId];
      if (nextList.length === 0) {
        const rest = { ...prev };
        delete rest[quizId];
        return rest;
      }
      return { ...prev, [quizId]: nextList };
    });
  }, []);

  const startTargetedPractice = useCallback(
    (quizId: string, questionIds: string[]) => {
      if (!quizId || questionIds.length === 0) return;
      const targetQuiz = resolvedRelatedQuizzes.find((q) => q.id === quizId);
      if (!targetQuiz || targetQuiz.status !== 'published' || targetQuiz.assessment_mode === 'exam') {
        return;
      }
      const validQuizQuestionIds = new Set(
        (targetQuiz.questions || []).map((q) => q.id).filter(Boolean)
      );
      const validIds = [...new Set(questionIds.filter((id) => validQuizQuestionIds.has(id)))];
      if (validIds.length === 0) return;
      if (writeTargetedQuizPayload(targetQuiz.id, validIds, course?.slug)) {
        onNavigate('quiz-player', { quizId: targetQuiz.id });
      }
    },
    [resolvedRelatedQuizzes, course?.slug, onNavigate]
  );

  const quizStatsMap = useMemo(() => {
    const map = new Map<string, QuizPerformanceStats>();
    for (const q of resolvedRelatedQuizzes) {
      map.set(q.id, buildQuizPerformanceStats(q, quizAttempts, userId));
    }
    return map;
  }, [resolvedRelatedQuizzes, quizAttempts, userId]);

  const quizReviewMap = useMemo(() => {
    const nowMs = Date.now();
    const map = new Map<string, QuizReviewRecommendation>();
    for (const q of resolvedRelatedQuizzes) {
      const stats = quizStatsMap.get(q.id);
      if (stats) {
        map.set(q.id, buildQuizReviewRecommendation(stats, nowMs));
      }
    }
    return map;
  }, [resolvedRelatedQuizzes, quizStatsMap]);

  const courseQuizSummary = useMemo(() => {
    const totalQuizzes = resolvedRelatedQuizzes.length;
    let completedQuizzes = 0;
    let passedQuizzes = 0;
    let retryRecommendedCount = 0;
    let performanceDropCount = 0;
    let knowledgeRefreshCount = 0;
    const bestScores: number[] = [];

    for (const q of resolvedRelatedQuizzes) {
      const stats = quizStatsMap.get(q.id);
      if (!stats || stats.attemptCount === 0) continue;
      completedQuizzes += 1;
      if (stats.everPassed) passedQuizzes += 1;
      if (stats.bestPercentage !== null) bestScores.push(stats.bestPercentage);

      const review = quizReviewMap.get(q.id);
      if (review) {
        if (review.needsRetry) retryRecommendedCount += 1;
        if (review.hasPerformanceDrop) performanceDropCount += 1;
        if (review.needsKnowledgeRefresh) knowledgeRefreshCount += 1;
      }
    }

    const unattemptedQuizzes = Math.max(0, totalQuizzes - completedQuizzes);
    const averageBestPercentage =
      bestScores.length > 0
        ? Math.round(bestScores.reduce((sum, val) => sum + val, 0) / bestScores.length)
        : null;
    const hasAnyRecommendation =
      retryRecommendedCount > 0 || performanceDropCount > 0 || knowledgeRefreshCount > 0;

    return {
      totalQuizzes,
      completedQuizzes,
      unattemptedQuizzes,
      passedQuizzes,
      averageBestPercentage,
      retryRecommendedCount,
      performanceDropCount,
      knowledgeRefreshCount,
      hasAnyRecommendation,
    };
  }, [resolvedRelatedQuizzes, quizStatsMap, quizReviewMap]);

  useEffect(() => {
    if (course?.id && activeChapterId) {
      writeSavedChapterId(userId, course.id, activeChapterId);
    }
  }, [userId, course?.id, activeChapterId]);

  const currentChecklistKey =
    course?.id && activeChapterId
      ? getChecklistStorageKey(userId, course.id, activeChapterId)
      : '';

  useEffect(() => {
    if (!currentChecklistKey) {
      setChecklistState({ key: '', items: {} });
      return;
    }
    setChecklistState({
      key: currentChecklistKey,
      items: readChecklistMap(currentChecklistKey),
    });
  }, [currentChecklistKey]);

  const handleToggleChecklistItem = useCallback(
    (itemKey: string, itemText: string) => {
      if (!currentChecklistKey || !itemKey || !itemText.trim()) return;
      const trimmed = itemText.trim();
      setChecklistState((prev) => {
        if (prev.key !== currentChecklistKey) return prev;
        const nextItems = { ...prev.items };
        if (nextItems[itemKey] === trimmed) {
          delete nextItems[itemKey];
        } else {
          nextItems[itemKey] = trimmed;
        }
        writeChecklistMap(currentChecklistKey, nextItems);
        return { key: currentChecklistKey, items: nextItems };
      });
    },
    [currentChecklistKey]
  );

  const scrollToChapterTop = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (chapterTopRef.current) {
      chapterTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleSelectChapter = useCallback(
    (chapId: string, shouldScroll = false) => {
      setActiveChapterId(chapId);
      if (shouldScroll) {
        scrollToChapterTop();
      }
    },
    [scrollToChapterTop]
  );

  const handleChapterToggle = async (chapId: string) => {
    if (!course || togglingRef.current) return;
    togglingRef.current = true;
    setTogglingChapter(true);
    setActionError(null);
    try {
      const updated = await toggleChapterCompletion(userId, course.id, chapId, course.chapters.length);
      setProgress(updated);
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Ismeretlen hiba';
      setActionError(`A fejezet teljesítésének mentése sikertelen volt. (${msg})`);
    } finally {
      togglingRef.current = false;
      setTogglingChapter(false);
    }
  };

  const handleSaveKeyTerm = async (termItem: KeyTermItem) => {
    if (savingTermRef.current) return;
    savingTermRef.current = true;
    setSavingTermId(termItem.id);
    setActionError(null);
    try {
      const currentCards = await fetchFlashcardsFromCloud(userId);
      const alreadyExists = currentCards.some(
        (c) => c.term.toLowerCase() === termItem.term.toLowerCase()
      );
      if (!alreadyExists) {
        const newCard: Flashcard = {
          id: `fc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          user_id: userId,
          term: termItem.term,
          definition: termItem.definition,
          explanation: termItem.explanation,
          example: termItem.example,
          category: course?.category_name || 'Tananyag',
          tags: ['mentett fogalom'],
          master_level: 0,
          created_at: new Date().toISOString(),
        };
        await saveFlashcardsLocal(userId, [newCard, ...currentCards]);
      }
      setSavedTerms((prev) => new Set(prev).add(termItem.id));
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'Ismeretlen hiba';
      setActionError(`A fogalom mentése a felhőbe sikertelen volt. (${msg})`);
    } finally {
      savingTermRef.current = false;
      setSavingTermId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-background min-h-screen flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent mb-3" />
          <p className="text-gray-600 text-sm font-medium">Tananyag betöltése...</p>
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="bg-background min-h-screen flex items-center justify-center p-4">
        <div className="text-center max-w-md space-y-4">
          <AlertCircle size={48} className="mx-auto text-red-500" />
          <h2 className="text-xl font-bold text-gray-900">A keresett tananyag nem található</h2>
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

  const chapters = course.chapters || [];
  const activeChapter = chapters.find((c) => c.id === activeChapterId) || chapters[0];
  const activeChapterIndex = activeChapter
    ? chapters.findIndex((c) => c.id === activeChapter.id)
    : -1;
  const prevChapter = activeChapterIndex > 0 ? chapters[activeChapterIndex - 1] : null;
  const nextChapter =
    activeChapterIndex >= 0 && activeChapterIndex < chapters.length - 1
      ? chapters[activeChapterIndex + 1]
      : null;
  const isFirstChapter = activeChapterIndex === 0;
  const isLastChapter = activeChapterIndex >= 0 && activeChapterIndex === chapters.length - 1;
  const isActiveChapterCompleted = Boolean(
    activeChapter && progress?.completed_chapter_ids.includes(activeChapter.id)
  );
  const clampedProgressPercent = Math.min(100, Math.max(0, Number(progress?.progress_percent || 0)));
  const isChecklistReady = Boolean(currentChecklistKey && checklistState.key === currentChecklistKey);

  return (
    <div className="bg-[#f8fafc] text-[#1e293b] min-h-screen pb-20">
      
      {/* Top Banner Header */}
      <div className="bg-primary text-white border-b border-primary-700 py-8 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-4">
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <button onClick={() => onNavigate('learning')} className="hover:text-white transition-colors flex items-center gap-1">
              <ArrowLeft size={13} /> Tanulási Központ
            </button>
            <ChevronRight size={13} />
            <span className="text-gray-200 font-medium">{course.title}</span>
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-4xl">
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight leading-tight">
                {course.title}
              </h1>

              <p className="text-gray-300 text-sm md:text-base leading-relaxed">{course.excerpt}</p>

              <div className="flex items-center gap-6 text-xs text-gray-300 pt-2 flex-wrap font-semibold">
                <span className="flex items-center gap-1.5">
                  <Clock size={15} className="text-accent" /> {course.estimated_time_minutes} perc tanulási idő
                </span>
                <span>•</span>
                <span>Szerző: {course.author}</span>
                {course.partner_name && (
                  <>
                    <span>•</span>
                    <span className="text-accent font-bold">Partner: {course.partner_name}</span>
                  </>
                )}
              </div>
            </div>

            {/* Overall Course Progress Badge */}
            {progress && (
              <div className="bg-white/10 border border-white/20 rounded-3xl p-6 backdrop-blur-sm shrink-0 w-full lg:w-72 space-y-3">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-gray-200">Saját haladásod</span>
                  <span className="text-accent font-black text-lg">{clampedProgressPercent}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={clampedProgressPercent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Tanulási haladás"
                  className="w-full bg-white/20 h-3 rounded-full overflow-hidden"
                >
                  <div
                    className="bg-accent h-full rounded-full transition-all duration-500"
                    style={{ width: `${clampedProgressPercent}%` }}
                  />
                </div>
                <div className="text-[11px] text-gray-300 text-center font-medium">
                  {progress.completed_chapter_ids.length} / {course.chapters?.length || 1} fejezet teljesítve
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MAIN CONTENT CONTAINER */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          
          {/* LEFT SIDEBAR: CHAPTER TABLE OF CONTENTS */}
          <div className="space-y-6 lg:col-span-1">
            <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-4 sticky top-24">
              <h3 className="text-sm font-black text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-3">
                <BookOpen size={16} className="text-accent" /> Tartalomjegyzék
              </h3>

              <div className="space-y-2">
                {course.chapters?.map((chap, idx) => {
                  const isCompleted = progress?.completed_chapter_ids.includes(chap.id);
                  const isActive = chap.id === activeChapterId;

                  return (
                    <button
                      key={chap.id}
                      onClick={() => setActiveChapterId(chap.id)}
                      className={`w-full text-left p-3 rounded-2xl text-xs font-extrabold transition-all flex items-center justify-between gap-2 border ${
                        isActive
                          ? 'bg-primary text-white border-primary shadow-md'
                          : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                            isActive
                              ? 'bg-accent text-white'
                              : isCompleted
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-gray-200 text-gray-700'
                          }`}
                        >
                          {isCompleted ? <Check size={12} /> : idx + 1}
                        </span>
                        <span className="truncate">{chap.title}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Linked Quiz Callout */}
              {resolvedRelatedQuizzes.length > 0 && (
                <div className="pt-3 border-t border-gray-100 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-black text-gray-500 uppercase tracking-wider">
                      Kapcsolódó tudásellenőrzés
                      {resolvedRelatedQuizzes.length > 1 ? ` (${resolvedRelatedQuizzes.length})` : ''}
                    </div>
                  </div>
                  {quizAttemptsError && (
                    <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5">
                      {quizAttemptsError}
                    </div>
                  )}
                  <div className="space-y-2">
                    {resolvedRelatedQuizzes.map((q) => {
                      const stats = quizStatsMap.get(q.id);
                      const hasAttempts = Boolean(stats && stats.attemptCount > 0);
                      const latestScoreText =
                        stats?.latestAttempt &&
                        typeof stats.latestAttempt.score === 'number' &&
                        Number.isFinite(stats.latestAttempt.score) &&
                        typeof stats.latestAttempt.max_score === 'number' &&
                        Number.isFinite(stats.latestAttempt.max_score)
                          ? `${stats.latestAttempt.score}/${stats.latestAttempt.max_score}`
                          : null;

                      return (
                        <div
                          key={q.id}
                          className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-extrabold text-gray-900 leading-snug">
                              {q.title}
                            </div>
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10px] font-black uppercase tracking-wide">
                              {q.assessment_mode === 'exam' ? 'Időkorlátos vizsga' : 'Gyakorló teszt'}
                            </span>
                          </div>
                          {q.description?.trim() && (
                            <p className="text-[11px] text-gray-600 leading-relaxed line-clamp-2">
                              {q.description.trim()}
                            </p>
                          )}

                          {quizAttemptsLoading ? (
                            <div className="text-[11px] font-semibold text-gray-500">
                              Eredmények betöltése...
                            </div>
                          ) : hasAttempts && stats ? (
                            <div className="rounded-xl bg-white/85 border border-amber-200/70 p-2.5 space-y-1.5 text-[11px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-gray-600">
                                  Próbálkozások: {stats.attemptCount}×
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full font-black text-[10px] uppercase ${
                                    stats.latestPassed
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {stats.latestPassed ? 'Sikeres' : 'Sikertelen'}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-gray-800">
                                <span>
                                  Utolsó:{' '}
                                  <strong>
                                    {stats.latestPercentage !== null ? `${stats.latestPercentage}%` : '–'}
                                  </strong>
                                  {latestScoreText ? ` (${latestScoreText})` : ''}
                                </span>
                                <span>
                                  Legjobb:{' '}
                                  <strong>
                                    {stats.bestPercentage !== null ? `${stats.bestPercentage}%` : '–'}
                                  </strong>
                                </span>
                              </div>
                              {stats.attemptCount >= 2 && stats.deltaFromFirst !== null && (
                                <div className="pt-1 border-t border-amber-100 flex items-center justify-between gap-1 text-[10px] font-bold">
                                  <span className="text-gray-500">
                                    Első: {stats.firstPercentage}% → {stats.latestPercentage}%
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-0.5 ${
                                      stats.deltaFromFirst > 0
                                        ? 'text-emerald-700'
                                        : stats.deltaFromFirst < 0
                                        ? 'text-rose-700'
                                        : 'text-gray-600'
                                    }`}
                                  >
                                    {stats.deltaFromFirst > 0 ? (
                                      <>
                                        <TrendingUp size={11} /> +{stats.deltaFromFirst} pp
                                      </>
                                    ) : stats.deltaFromFirst < 0 ? (
                                      <>
                                        <TrendingDown size={11} /> {stats.deltaFromFirst} pp
                                      </>
                                    ) : (
                                      <>
                                        <Minus size={11} /> 0 pp
                                      </>
                                    )}
                                  </span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-[11px] font-semibold text-gray-500">
                              Még nem próbálta (0 próbálkozás)
                            </div>
                          )}

                          {!quizAttemptsLoading &&
                            hasAttempts &&
                            (() => {
                              const review = quizReviewMap.get(q.id);
                              if (!review || review.items.length === 0) return null;
                              const primary = review.items[0];
                              const secondary = review.items.slice(1);
                              return (
                                <div className="rounded-xl bg-sky-50/90 border border-sky-200 p-2.5 space-y-1 text-[11px] text-slate-800">
                                  <div className="font-extrabold text-primary leading-snug">
                                    {primary.message}
                                  </div>
                                  <div className="text-[10px] font-semibold text-slate-600">
                                    {primary.detail}
                                  </div>
                                  {secondary.map((extra) => (
                                    <div
                                      key={extra.type}
                                      className="pt-1 border-t border-sky-200/70 text-[10px] font-semibold text-teal-900"
                                    >
                                      {extra.message} ({extra.detail})
                                    </div>
                                  ))}
                                </div>
                              );
                            })()}

                          <button
                            type="button"
                            onClick={() => onNavigate('quiz-player', { quizId: q.id })}
                            className="w-full py-2 px-3 bg-accent hover:bg-accent-hover text-white font-black text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            {hasAttempts ? (
                              <RotateCcw size={14} className="shrink-0" />
                            ) : (
                              <Zap size={14} className="shrink-0" />
                            )}
                            <span>{hasAttempts ? 'Teszt újrapróbálása' : 'Teszt indítása'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* MAIN COLUMN: CHAPTER READING CONTENT */}
          <div className="lg:col-span-3 space-y-8">
            {course.content?.trim() && (
              <div className="bg-sky-50/70 border border-sky-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-xs font-black text-sky-900 uppercase tracking-wider">
                  <Target size={16} className="text-sky-600" />
                  <span>Tanulási célok • Mit fogsz megtanulni?</span>
                </div>
                <ArticleContentRenderer content={course.content} />
              </div>
            )}

            {(() => {
              const parsedCourseVideo = parseAndSanitizeVideoInput(course.video_url);
              if (!parsedCourseVideo.isValid || !parsedCourseVideo.embedUrl) return null;
              return (
                <div className="bg-white rounded-3xl border border-gray-200 p-5 sm:p-6 shadow-sm space-y-3">
                  <div className="flex items-center gap-2 text-xs font-black text-gray-800 uppercase tracking-wider">
                    <Video size={15} className="text-accent" />
                    <span>Tananyag bemutató videó</span>
                  </div>
                  <div className="aspect-video w-full rounded-2xl overflow-hidden border border-gray-200 bg-black">
                    <iframe
                      src={parsedCourseVideo.embedUrl}
                      title={`${course.title} – bemutató videó`}
                      loading="lazy"
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </div>
              );
            })()}

            {activeChapter ? (
              <div
                ref={chapterTopRef}
                className="bg-white rounded-3xl border border-gray-200 p-6 sm:p-10 shadow-sm space-y-8 scroll-mt-24"
              >
                
                {/* Chapter Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-6">
                  <div>
                    <span className="text-xs font-bold text-accent bg-primary px-3 py-1 rounded-full uppercase tracking-wider">
                      {activeChapter.title}
                    </span>
                    <h2 className="text-2xl md:text-3xl font-black text-gray-900 mt-2">
                      {activeChapter.title}
                    </h2>
                  </div>

                  {/* Mark Chapter Completed Button */}
                  <button
                    onClick={() => handleChapterToggle(activeChapter.id)}
                    disabled={togglingChapter}
                    className={`px-5 py-3 rounded-2xl font-extrabold text-xs transition-all flex items-center gap-2 shadow-sm shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      progress?.completed_chapter_ids.includes(activeChapter.id)
                        ? 'bg-emerald-600 text-white shadow-emerald-200'
                        : 'bg-gray-100 hover:bg-gray-200 text-gray-800 border border-gray-300'
                    }`}
                  >
                    <CheckCircle2 size={16} />
                    <span>
                      {progress?.completed_chapter_ids.includes(activeChapter.id)
                        ? 'Fejezet Teljesítve! ✓'
                        : 'Megjelölés Teljesítettként'}
                    </span>
                  </button>
                </div>

                {actionError && (
                  <div
                    role="alert"
                    className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-start gap-2.5"
                  >
                    <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-600" />
                    <span>{actionError}</span>
                  </div>
                )}

                {/* Chapter Summary */}
                {activeChapter.summary?.trim() && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-1.5">
                    <div className="text-[11px] font-black text-slate-600 uppercase tracking-wider">
                      Fejezet összefoglalója
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed font-medium">
                      {activeChapter.summary}
                    </p>
                  </div>
                )}

                {/* Chapter Image */}
                {(() => {
                  const safeChapterImageUrl = activeChapter.image_url
                    ? sanitizeExternalUrl(activeChapter.image_url, { allowAutoHttps: true, allowRelative: true })
                    : null;
                  if (!safeChapterImageUrl) return null;
                  return (
                    <div key={`${activeChapter.id}-img`} className="rounded-2xl overflow-hidden border border-gray-200 bg-gray-50">
                      <img
                        src={safeChapterImageUrl}
                        alt={activeChapter.title}
                        className="w-full h-auto max-h-80 object-cover"
                        onError={(e) => {
                          e.currentTarget.parentElement?.classList.add('hidden');
                        }}
                      />
                    </div>
                  );
                })()}

                {/* Chapter Content */}
                <ArticleContentRenderer
                  content={activeChapter.content || ''}
                  emptyText="A fejezet tartalma hamarosan elérhető..."
                  interactiveChecklist={isChecklistReady}
                  checklistCheckedMap={isChecklistReady ? checklistState.items : undefined}
                  onToggleChecklistItem={handleToggleChecklistItem}
                />

                {/* KEY TERMS IN CHAPTER */}
                {((course.key_terms && course.key_terms.length > 0) || (activeChapter.key_terms && activeChapter.key_terms.length > 0)) && (
                  <div className="bg-amber-50/60 border-2 border-amber-200 rounded-3xl p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-black text-amber-950 uppercase tracking-wider flex items-center gap-2">
                        <Bookmark size={18} className="text-amber-600" /> Fontos Fogalmak Ebben A Fejezetben
                      </h4>
                      <span className="text-[11px] text-amber-800 font-semibold">1-Kattintásos Mentés Tanulókártyákhoz</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(activeChapter.key_terms || course.key_terms || []).map((term) => {
                        const isSaved = savedTerms.has(term.id);

                        return (
                          <div
                            key={term.id}
                            className="bg-white rounded-2xl p-4 border border-amber-200 space-y-3 shadow-2xs flex flex-col justify-between"
                          >
                            <div className="space-y-1">
                              <h5 className="text-sm font-bold text-gray-900">{term.term}</h5>
                              <p className="text-xs text-gray-600 font-medium leading-relaxed">{term.definition}</p>
                              {term.example && (
                                <p className="text-[11px] text-amber-900 bg-amber-50 p-2 rounded-lg font-medium mt-1">
                                  💡 {term.example}
                                </p>
                              )}
                            </div>

                            <button
                              onClick={() => handleSaveKeyTerm(term)}
                              disabled={savingTermId === term.id}
                              className={`w-full py-2 px-3 rounded-xl font-extrabold text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                isSaved
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  : 'bg-primary text-white hover:bg-primary-700 shadow-xs'
                              }`}
                            >
                              {isSaved ? (
                                <>
                                  <BookmarkCheck size={14} /> Mentve Tanulókártyaként! ✓
                                </>
                              ) : (
                                <>
                                  <Bookmark size={14} /> Mentés Tanulókártyákhoz
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* DOWNLOADABLE DOCUMENTS */}
                {course.documents && course.documents.length > 0 && (
                  <div className="bg-gray-50 border border-gray-200 rounded-3xl p-6 space-y-4">
                    <h4 className="text-sm font-black text-gray-900 uppercase tracking-wider flex items-center gap-2">
                      <FileText size={18} className="text-accent" /> Letölthető Oktatási Dokumentumok &amp; Szabványok
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {course.documents.map((doc) => (
                        <a
                          key={doc.id}
                          href={sanitizeExternalUrl(doc.file_url, { allowRelative: true }) || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bg-white p-4 rounded-2xl border border-gray-200 hover:border-accent transition-all flex items-center justify-between group shadow-2xs"
                        >
                          <div className="flex items-center gap-3">
                            <FileText size={20} className="text-primary group-hover:text-accent transition-colors" />
                            <div>
                              <div className="text-xs font-bold text-gray-900">{doc.title}</div>
                              <div className="text-[10px] text-gray-400 font-semibold">{doc.file_size || 'PDF Dokumentum'}</div>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-primary group-hover:underline">Letöltés</span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Bottom Chapter Navigation Bar */}
                {chapters.length > 0 && (
                  <div className="pt-6 border-t border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="w-full sm:w-auto">
                      {!isFirstChapter && prevChapter && (
                        <button
                          type="button"
                          disabled={togglingChapter}
                          onClick={() => handleSelectChapter(prevChapter.id, true)}
                          className="w-full sm:w-auto px-4 py-3 rounded-2xl border border-gray-300 bg-white hover:bg-gray-50 text-gray-800 font-extrabold text-xs transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <ArrowLeft size={15} /> Előző fejezet
                        </button>
                      )}
                    </div>

                    <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      {isFirstChapter && nextChapter && (
                        <button
                          type="button"
                          disabled={togglingChapter}
                          onClick={() => handleSelectChapter(nextChapter.id, true)}
                          className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-primary hover:bg-primary-700 text-white font-black text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <span>Következő fejezet</span>
                          <ChevronRight size={16} />
                        </button>
                      )}

                      {!isFirstChapter && !isLastChapter && nextChapter && (
                        isActiveChapterCompleted ? (
                          <button
                            type="button"
                            disabled={togglingChapter}
                            onClick={() => handleSelectChapter(nextChapter.id, true)}
                            className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-primary hover:bg-primary-700 text-white font-black text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <span>Következő fejezet</span>
                            <ChevronRight size={16} />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={togglingChapter}
                            onClick={async () => {
                              if (!activeChapter || togglingRef.current) return;
                              await handleChapterToggle(activeChapter.id);
                              handleSelectChapter(nextChapter.id, true);
                            }}
                            className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-accent hover:bg-accent-hover text-white font-black text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 size={15} />
                            <span>{togglingChapter ? 'Mentés...' : 'Teljesítés és tovább'}</span>
                            <ChevronRight size={16} />
                          </button>
                        )
                      )}

                      {isLastChapter && (
                        isActiveChapterCompleted ? (
                          <div className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-emerald-100 border border-emerald-300 text-emerald-900 font-black text-xs flex items-center justify-center gap-2">
                            <CheckCircle2 size={15} className="text-emerald-700" />
                            <span>Fejezet teljesítve ✓</span>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={togglingChapter}
                            onClick={() => activeChapter && handleChapterToggle(activeChapter.id)}
                            className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 size={15} />
                            <span>{togglingChapter ? 'Mentés...' : 'Fejezet teljesítése'}</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}

              </div>
            ) : null}

            {/* END-OF-COURSE STRUCTURED SUMMARY (shown on last chapter) */}
            {activeChapter &&
              course.chapters &&
              course.chapters.length > 0 &&
              course.chapters[course.chapters.length - 1]?.id === activeChapter.id && (
                <div className="bg-emerald-50/60 border border-emerald-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black text-emerald-950 uppercase tracking-wider">
                      <Award size={18} className="text-emerald-600" />
                      <span>Tananyag végi összefoglaló</span>
                    </div>
                    {progress?.status === 'completed' && (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-black shadow-2xs">
                        <CheckCircle2 size={14} /> Tananyag sikeresen elvégezve
                      </span>
                    )}
                  </div>

                  {course.chapters.some((c) => c.summary?.trim()) && (
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-emerald-900">
                        Legfontosabb szakmai tudnivalók fejezetenként:
                      </div>
                      <ul className="space-y-2 text-sm text-emerald-950/90">
                        {course.chapters.map((c, idx) =>
                          c.summary?.trim() ? (
                            <li key={c.id} className="flex items-start gap-2.5">
                              <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                              <span>
                                <strong>{idx + 1}. {c.title}:</strong> {c.summary}
                              </span>
                            </li>
                          ) : null
                        )}
                      </ul>
                    </div>
                  )}

                  <div className="pt-3 border-t border-emerald-200/80 space-y-3">
                    <div className="text-xs text-emerald-900 font-semibold">
                      Elsajátított fejezetek: {progress?.completed_chapter_ids.length ?? 0} / {course.chapters.length}
                      {(course.key_terms?.length || 0) > 0 && ` • Kulcsfogalmak: ${course.key_terms?.length} db`}
                    </div>
                    {resolvedRelatedQuizzes.length > 0 && (
                      <div className="space-y-3">
                        <div className="text-xs font-black text-emerald-950 uppercase tracking-wider">
                          Kapcsolódó tudásellenőrzés
                          {resolvedRelatedQuizzes.length > 1 ? ` (${resolvedRelatedQuizzes.length})` : ''}
                        </div>

                        {quizAttemptsLoading ? (
                          <div className="bg-white/80 border border-emerald-200 rounded-2xl p-3.5 text-xs font-semibold text-emerald-900">
                            Kvízeredmények betöltése...
                          </div>
                        ) : (
                          <div className="bg-white/85 border border-emerald-200 rounded-2xl p-4 space-y-2">
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                              <div className="bg-emerald-50/70 rounded-xl px-3 py-2">
                                <div className="text-[10px] font-bold text-emerald-800 uppercase">
                                  Kapcsolódó kvíz
                                </div>
                                <div className="text-sm font-black text-emerald-950">
                                  {courseQuizSummary.totalQuizzes} db
                                </div>
                              </div>
                              <div className="bg-emerald-50/70 rounded-xl px-3 py-2">
                                <div className="text-[10px] font-bold text-emerald-800 uppercase">
                                  Elvégzett
                                </div>
                                <div className="text-sm font-black text-emerald-950">
                                  {courseQuizSummary.completedQuizzes} db
                                </div>
                              </div>
                              <div className="bg-emerald-50/70 rounded-xl px-3 py-2">
                                <div className="text-[10px] font-bold text-emerald-800 uppercase">
                                  Ki nem próbált
                                </div>
                                <div className="text-sm font-black text-emerald-950">
                                  {courseQuizSummary.unattemptedQuizzes} db
                                </div>
                              </div>
                              <div className="bg-emerald-50/70 rounded-xl px-3 py-2">
                                <div className="text-[10px] font-bold text-emerald-800 uppercase">
                                  Sikeres
                                </div>
                                <div className="text-sm font-black text-emerald-950">
                                  {courseQuizSummary.passedQuizzes} db
                                </div>
                              </div>
                              <div className="bg-emerald-50/70 rounded-xl px-3 py-2 col-span-2 sm:col-span-1">
                                <div className="text-[10px] font-bold text-emerald-800 uppercase">
                                  Legjobbak átlaga
                                </div>
                                <div className="text-sm font-black text-emerald-950">
                                  {courseQuizSummary.averageBestPercentage !== null
                                    ? `${courseQuizSummary.averageBestPercentage}%`
                                    : '–'}
                                </div>
                              </div>
                            </div>
                            {courseQuizSummary.completedQuizzes === 0 ? (
                              <div className="text-xs font-semibold text-emerald-900/80 pt-1">
                                Még egyik kapcsolódó tudásellenőrző kvízt sem végezted el.
                              </div>
                            ) : !courseQuizSummary.hasAnyRecommendation ? (
                              <div className="rounded-xl bg-teal-50/80 border border-teal-200 px-3 py-2 text-xs font-bold text-teal-900">
                                Jelenleg nincs szükség ismétlésre.
                              </div>
                            ) : (
                              <div className="rounded-xl bg-sky-50/80 border border-sky-200 px-3 py-2.5 space-y-1.5 text-xs">
                                <div className="text-[11px] font-black text-primary uppercase tracking-wider">
                                  Ismétlési áttekintés
                                </div>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold text-slate-800">
                                  <span>
                                    Ismétlést igényel:{' '}
                                    <strong className="text-primary">
                                      {courseQuizSummary.retryRecommendedCount} db
                                    </strong>
                                  </span>
                                  <span>
                                    Teljesítményromlás:{' '}
                                    <strong className="text-primary">
                                      {courseQuizSummary.performanceDropCount} db
                                    </strong>
                                  </span>
                                  <span>
                                    Tudásfrissítés javasolt:{' '}
                                    <strong className="text-teal-800">
                                      {courseQuizSummary.knowledgeRefreshCount} db
                                    </strong>
                                  </span>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {resolvedRelatedQuizzes.map((q) => {
                            const stats = quizStatsMap.get(q.id);
                            const review = quizReviewMap.get(q.id);
                            const hasAttempts = Boolean(stats && stats.attemptCount > 0);
                            const latestScoreText =
                              stats?.latestAttempt &&
                              typeof stats.latestAttempt.score === 'number' &&
                              Number.isFinite(stats.latestAttempt.score) &&
                              typeof stats.latestAttempt.max_score === 'number' &&
                              Number.isFinite(stats.latestAttempt.max_score)
                                ? `${stats.latestAttempt.score} / ${stats.latestAttempt.max_score} pont`
                                : null;

                            return (
                              <div
                                key={q.id}
                                className="bg-white/90 border border-emerald-200 rounded-2xl p-4 flex flex-col justify-between gap-3 shadow-2xs"
                              >
                                <div className="space-y-2">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="text-sm font-extrabold text-gray-900 leading-snug">
                                      {q.title}
                                    </div>
                                    <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[10px] font-black uppercase tracking-wide">
                                      {q.assessment_mode === 'exam' ? 'Időkorlátos vizsga' : 'Gyakorló teszt'}
                                    </span>
                                  </div>
                                  {q.description?.trim() && (
                                    <p className="text-xs text-gray-600 leading-relaxed line-clamp-2">
                                      {q.description.trim()}
                                    </p>
                                  )}

                                  {quizAttemptsLoading ? (
                                    <div className="text-xs font-semibold text-gray-500">
                                      Eredmények betöltése...
                                    </div>
                                  ) : hasAttempts && stats ? (
                                    <div className="rounded-xl bg-emerald-50/60 border border-emerald-200/80 p-3 space-y-1.5 text-xs">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-gray-700">
                                          Próbálkozások: {stats.attemptCount}×
                                        </span>
                                        <span
                                          className={`px-2 py-0.5 rounded-full font-black text-[10px] uppercase ${
                                            stats.latestPassed
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-rose-600 text-white'
                                          }`}
                                        >
                                          {stats.latestPassed ? 'Sikeres' : 'Sikertelen'}
                                        </span>
                                      </div>
                                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-gray-800">
                                        <span>
                                          Utolsó eredmény:{' '}
                                          <strong>
                                            {stats.latestPercentage !== null
                                              ? `${stats.latestPercentage}%`
                                              : '–'}
                                          </strong>
                                          {latestScoreText ? ` (${latestScoreText})` : ''}
                                        </span>
                                        <span>
                                          Legjobb:{' '}
                                          <strong>
                                            {stats.bestPercentage !== null
                                              ? `${stats.bestPercentage}%`
                                              : '–'}
                                          </strong>
                                        </span>
                                      </div>
                                      {stats.attemptCount >= 2 && stats.deltaFromFirst !== null && (
                                        <div className="pt-1.5 border-t border-emerald-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                                          <span className="text-gray-600">
                                            Első: {stats.firstPercentage}% • Legutóbbi:{' '}
                                            {stats.latestPercentage}%
                                          </span>
                                          <span
                                            className={`inline-flex items-center gap-1 ${
                                              stats.deltaFromFirst > 0
                                                ? 'text-emerald-700'
                                                : stats.deltaFromFirst < 0
                                                ? 'text-rose-700'
                                                : 'text-gray-600'
                                            }`}
                                          >
                                            {stats.deltaFromFirst > 0 ? (
                                              <>
                                                <TrendingUp size={13} /> Fejlődés: +{stats.deltaFromFirst}{' '}
                                                százalékpont
                                              </>
                                            ) : stats.deltaFromFirst < 0 ? (
                                              <>
                                                <TrendingDown size={13} /> Változás: {stats.deltaFromFirst}{' '}
                                                százalékpont
                                              </>
                                            ) : (
                                              <>
                                                <Minus size={13} /> Változás: 0 százalékpont
                                              </>
                                            )}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  ) : (
                                    <div className="text-xs font-semibold text-gray-500">
                                      Még nem próbálta (0 próbálkozás)
                                    </div>
                                  )}

                                  {!quizAttemptsLoading &&
                                    hasAttempts &&
                                    review &&
                                    review.items.length > 0 && (
                                      <div className="rounded-xl bg-sky-50/85 border border-sky-200 p-3 space-y-1.5 text-xs text-slate-800">
                                        <div className="font-extrabold text-primary leading-snug">
                                          {review.items[0].message}
                                        </div>
                                        <div className="text-[11px] font-semibold text-slate-600">
                                          {review.items[0].detail}
                                        </div>
                                        {review.items.slice(1).map((extra) => (
                                          <div
                                            key={extra.type}
                                            className="pt-1 border-t border-sky-200/70 text-[11px] font-semibold text-teal-900"
                                          >
                                            {extra.message} ({extra.detail})
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onNavigate('quiz-player', { quizId: q.id })}
                                  className="w-full px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
                                >
                                  {hasAttempts ? (
                                    <RotateCcw size={15} className="shrink-0" />
                                  ) : (
                                    <Zap size={15} className="shrink-0" />
                                  )}
                                  <span>
                                    {hasAttempts ? 'Teszt újrapróbálása' : 'Teszt indítása'}
                                  </span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                        <div className="pt-2 space-y-3 border-t border-emerald-200/80">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="text-xs font-black text-emerald-950 uppercase tracking-wider">
                              Ismétlésre váró kérdések
                              {!isGuestUser && !questionOutcomesLoading && !questionOutcomesError
                                ? ` (${questionReviewSummary.activeItems.length})`
                                : ''}
                            </div>
                          </div>

                          {isGuestUser ? (
                            <div className="rounded-2xl bg-white/80 border border-emerald-200 p-3.5 text-xs font-semibold text-slate-700">
                              A kérdésszintű ismétlőlista és korábbi előzmények bejelentkezett felhasználói fiókkal érhetők el.
                            </div>
                          ) : questionOutcomesLoading ? (
                            <div className="rounded-2xl bg-white/80 border border-emerald-200 p-3.5 text-xs font-semibold text-emerald-900">
                              Ismétlőlista betöltése...
                            </div>
                          ) : questionOutcomesError ? (
                            <div
                              role="alert"
                              className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-semibold text-rose-800"
                            >
                              {questionOutcomesError}
                            </div>
                          ) : questionPerformanceList.length === 0 ? (
                            <div className="rounded-2xl bg-white/80 border border-emerald-200 p-3.5 text-xs font-semibold text-slate-700">
                              Még nincs rögzített kérdésszintű eredmény ehhez a tananyaghoz.
                            </div>
                          ) : (
                            <div className="space-y-3">
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                                <div className="rounded-xl bg-white/85 border border-rose-200 px-3 py-2">
                                  <div className="text-[10px] font-bold text-rose-700 uppercase">
                                    Kritikus
                                  </div>
                                  <div className="text-sm font-black text-slate-900">
                                    {questionReviewSummary.criticalCount} db
                                  </div>
                                </div>
                                <div className="rounded-xl bg-white/85 border border-sky-200 px-3 py-2">
                                  <div className="text-[10px] font-bold text-primary uppercase">
                                    Fejlesztendő
                                  </div>
                                  <div className="text-sm font-black text-slate-900">
                                    {questionReviewSummary.needsImprovementCount} db
                                  </div>
                                </div>
                                <div className="rounded-xl bg-white/85 border border-sky-200 px-3 py-2">
                                  <div className="text-[10px] font-bold text-primary uppercase">
                                    Teljesítményromlás
                                  </div>
                                  <div className="text-sm font-black text-slate-900">
                                    {questionReviewSummary.performanceDropCount} db
                                  </div>
                                </div>
                                <div className="rounded-xl bg-white/85 border border-teal-200 px-3 py-2">
                                  <div className="text-[10px] font-bold text-teal-800 uppercase">
                                    Tudásfrissítés
                                  </div>
                                  <div className="text-sm font-black text-slate-900">
                                    {questionReviewSummary.knowledgeRefreshCount} db
                                  </div>
                                </div>
                                <div className="rounded-xl bg-white/85 border border-emerald-200 px-3 py-2 col-span-2 sm:col-span-1">
                                  <div className="text-[10px] font-bold text-emerald-800 uppercase">
                                    Stabil tudás
                                  </div>
                                  <div className="text-sm font-black text-slate-900">
                                    {questionReviewSummary.stableCount} db
                                  </div>
                                </div>
                              </div>

                              {questionReviewSummary.activeItems.length === 0 ? (
                                <div className="rounded-2xl bg-teal-50/80 border border-teal-200 p-3.5 text-xs font-bold text-teal-900">
                                  Jelenleg nincs ismétlésre váró kérdés ebben a tananyagban.
                                </div>
                              ) : (
                                <div className="space-y-2.5">
                                  {Object.entries(selectedReviewByQuiz).map(([selQuizId, selIds]) => {
                                    if (!selIds || selIds.length === 0) return null;
                                    const selQuiz = resolvedRelatedQuizzes.find((q) => q.id === selQuizId);
                                    if (!selQuiz || selQuiz.assessment_mode === 'exam') return null;
                                    return (
                                      <div
                                        key={selQuizId}
                                        className="rounded-2xl bg-sky-50 border border-sky-200 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="font-bold text-slate-800">
                                          Kijelölve: <strong>{selIds.length} db</strong> kérdés ({selQuiz.title})
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <button
                                            type="button"
                                            onClick={() => startTargetedPractice(selQuizId, selIds)}
                                            className="px-3.5 py-1.5 bg-primary hover:bg-primary-700 text-white font-black text-[11px] rounded-xl shadow-2xs transition-all flex items-center gap-1.5 cursor-pointer"
                                          >
                                            <Zap size={12} />
                                            <span>Kijelölt kérdések gyakorlása ({selIds.length})</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSelectedReviewByQuiz((prev) => {
                                                const next = { ...prev };
                                                delete next[selQuizId];
                                                return next;
                                              })
                                            }
                                            className="px-2.5 py-1.5 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 font-bold text-[11px] rounded-xl cursor-pointer"
                                          >
                                            Törlés
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}

                                  {questionReviewSummary.activeItems.map((item) => {
                                    const badgeClass =
                                      item.learningState === 'critical_review'
                                        ? 'bg-rose-100 text-rose-800 border-rose-200'
                                        : item.learningState === 'needs_improvement'
                                        ? 'bg-sky-100 text-primary border-sky-200'
                                        : item.learningState === 'performance_drop'
                                        ? 'bg-sky-100 text-primary border-sky-200'
                                        : 'bg-teal-100 text-teal-900 border-teal-200';
                                    const parentQuiz = resolvedRelatedQuizzes.find((q) => q.id === item.quizId);
                                    const canTargetPractice = Boolean(
                                      parentQuiz &&
                                        parentQuiz.status === 'published' &&
                                        parentQuiz.assessment_mode !== 'exam'
                                    );
                                    const isSelectedForRetry = (
                                      selectedReviewByQuiz[item.quizId] || []
                                    ).includes(item.questionId);

                                    return (
                                      <div
                                        key={item.questionId}
                                        className="rounded-2xl bg-white/95 border border-emerald-200 p-3.5 space-y-2.5 text-xs shadow-2xs"
                                      >
                                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                                          <div className="flex items-start gap-2.5 min-w-0">
                                            {canTargetPractice && (
                                              <input
                                                type="checkbox"
                                                checked={isSelectedForRetry}
                                                onChange={() =>
                                                  toggleReviewQuestionSelection(item.quizId, item.questionId)
                                                }
                                                aria-label={`Kijelölés ismétlésre: ${item.questionText}`}
                                                className="mt-1 h-4 w-4 rounded border-slate-300 text-primary focus:ring-primary cursor-pointer shrink-0"
                                              />
                                            )}
                                            <div className="space-y-0.5 min-w-0">
                                              {item.quizTitle && (
                                                <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider truncate">
                                                  {item.quizTitle}
                                                </div>
                                              )}
                                              <div className="font-extrabold text-slate-900 leading-snug [overflow-wrap:anywhere]">
                                                {item.questionText}
                                              </div>
                                            </div>
                                          </div>

                                          <span
                                            className={`shrink-0 self-start px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-wide ${badgeClass}`}
                                          >
                                            {item.learningStateLabel}
                                          </span>
                                        </div>

                                        {item.reviewReason && (
                                          <div className="rounded-xl bg-sky-50/80 border border-sky-200/80 px-3 py-2 text-[11px] font-semibold text-slate-800">
                                            {item.reviewReason}
                                          </div>
                                        )}

                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-700 pt-1 border-t border-slate-100">
                                          <div>
                                            <span className="text-slate-500">Próbálkozások:</span>{' '}
                                            <strong className="text-slate-900">{item.attemptsCount}×</strong>
                                          </div>
                                          <div>
                                            <span className="text-slate-500">Helyes arány:</span>{' '}
                                            <strong className="text-slate-900">{item.correctRatePercent}%</strong>
                                          </div>
                                          <div>
                                            <span className="text-slate-500">Legutóbbi:</span>{' '}
                                            <strong
                                              className={
                                                item.latestIsCorrect ? 'text-teal-800' : 'text-rose-700'
                                              }
                                            >
                                              {item.latestIsCorrect ? 'Helyes' : 'Hibás'} ({item.latestPercent}%
                                              {item.latestMaxPoints > 0
                                                ? `, ${item.latestPointsEarned}/${item.latestMaxPoints} p`
                                                : ''}
                                              )
                                            </strong>
                                          </div>
                                          <div>
                                            <span className="text-slate-500">Legjobb:</span>{' '}
                                            <strong className="text-slate-900">{item.bestPercent}%</strong>
                                          </div>
                                        </div>

                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px] text-slate-600">
                                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                            <span>
                                              Utolsó próbálkozás:{' '}
                                              <strong className="text-slate-800">
                                                {formatOutcomeDate(item.lastAttemptAt)}
                                              </strong>
                                            </span>
                                            {item.attemptsCount >= 2 && item.deltaPercent !== null && (
                                              <span
                                                className={`font-bold ${
                                                  item.deltaPercent > 0
                                                    ? 'text-teal-800'
                                                    : item.deltaPercent < 0
                                                    ? 'text-rose-700'
                                                    : 'text-slate-600'
                                                }`}
                                              >
                                                {item.earliestPercent}% → {item.latestPercent}% (
                                                {item.deltaPercent > 0
                                                  ? `+${item.deltaPercent} pp`
                                                  : `${item.deltaPercent} pp`}
                                                )
                                              </span>
                                            )}
                                          </div>

                                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                                            {canTargetPractice && (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  startTargetedPractice(item.quizId, [item.questionId])
                                                }
                                                className="w-full sm:w-auto px-3 py-1.5 bg-teal-600 hover:bg-teal-700 text-white font-black text-[11px] rounded-xl shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                                              >
                                                <Zap size={12} />
                                                <span>Csak ezt gyakorlom</span>
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => onNavigate('quiz-player', { quizId: item.quizId })}
                                              className="w-full sm:w-auto px-3 py-1.5 bg-primary hover:bg-primary-700 text-white font-black text-[11px] rounded-xl shadow-2xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                                            >
                                              <RotateCcw size={12} />
                                              <span>Teljes kvíz indítása</span>
                                            </button>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}

                              {questionReviewSummary.stableItems.length > 0 && (
                                <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-3.5 space-y-2">
                                  <div className="text-[11px] font-black text-emerald-950 uppercase tracking-wider">
                                    Stabil tudás ({questionReviewSummary.stableItems.length} kérdés)
                                  </div>
                                  <ul className="space-y-1 text-xs text-emerald-950/90">
                                    {questionReviewSummary.stableItems.map((item) => (
                                      <li
                                        key={item.questionId}
                                        className="flex flex-wrap items-center justify-between gap-2"
                                      >
                                        <span className="font-semibold [overflow-wrap:anywhere] min-w-0">
                                          ✓ {item.questionText}
                                        </span>
                                        <span className="text-[11px] font-bold text-emerald-800 shrink-0">
                                          {item.correctRatePercent}% ({item.attemptsCount}×)
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}

                              {questionReviewSummary.obsoleteCount > 0 && (
                                <div className="text-[11px] font-medium text-slate-500">
                                  Megjegyzés: {questionReviewSummary.obsoleteCount} korábbi, már nem elérhető kérdésrekord nem került az aktív ismétlőlistába.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
          </div>

        </div>
      </div>
    </div>
  );
}
