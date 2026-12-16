import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  writeAppConfigMock,
  readAppConfigMock,
  readAppConfigWithVersionMock,
  writeAppConfigIfUnchangedMock,
  readUserAppStateMock,
  writeUserAppStateMock,
  fromMock,
  getUserMock,
  rpcMock,
  invokeMock,
} = vi.hoisted(() => ({
  writeAppConfigMock: vi.fn().mockResolvedValue(undefined),
  readAppConfigMock: vi.fn().mockResolvedValue(null),
  readAppConfigWithVersionMock: vi.fn().mockResolvedValue({ value: null, updatedAt: null }),
  writeAppConfigIfUnchangedMock: vi.fn().mockResolvedValue({ conflict: false, updatedAt: '2026-11-14T12:00:00Z' }),
  readUserAppStateMock: vi.fn().mockResolvedValue(null),
  writeUserAppStateMock: vi.fn().mockResolvedValue(undefined),
  fromMock: vi.fn(),
  getUserMock: vi.fn().mockResolvedValue({ data: { user: { id: 'admin-1' } } }),
  rpcMock: vi.fn().mockResolvedValue({ data: null, error: null }),
  invokeMock: vi.fn().mockResolvedValue({ data: null, error: null }),
}));

vi.mock('./appConfigService', () => ({
  writeAppConfig: writeAppConfigMock,
  readAppConfig: readAppConfigMock,
  readAppConfigWithVersion: readAppConfigWithVersionMock,
  writeAppConfigIfUnchanged: writeAppConfigIfUnchangedMock,
  readUserAppState: readUserAppStateMock,
  writeUserAppState: writeUserAppStateMock,
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: fromMock,
    auth: { getUser: getUserMock },
    rpc: rpcMock,
    functions: { invoke: invokeMock },
  },
}));

import {
  DEFAULT_QUIZZES,
  saveCourse,
  setCourseStatus,
  deleteCourse,
  getCoursesLocal,
  getCourseBySlug,
  listQuizzes,
  evaluateQuizAttempt,
  startLearningQuizExam,
  saveLearningQuizExamAnswers,
  resumeLearningQuizExam,
  submitLearningQuizExam,
  getLearningQuizExamResult,
  fetchQuizAttemptsFromCloud,
  addTermToFlashcards,
  updateFlashcardMastery,
  getFlashcardsLocal,
  saveQuizAttempt,
  getQuizAttempts,
  toggleChapterCompletion,
  getCourseProgress,
} from './learningService';
import type { QuizAttempt } from '../lib/supabase';

describe('learningService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'admin-1' } } });
    fromMock.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: vi.fn().mockResolvedValue({ data: { role: 'admin' }, error: null }),
            }),
          }),
        };
      }
      return {};
    });
    readAppConfigWithVersionMock.mockResolvedValue({ value: null, updatedAt: null });
    writeAppConfigIfUnchangedMock.mockResolvedValue({ conflict: false, updatedAt: '2026-11-14T12:00:00Z' });
    const store: Record<string, string> = {};
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => { store[k] = v; },
      },
      dispatchEvent: vi.fn(),
    });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => { store[k] = v; },
    });
  });

  it('creates, updates status (pending/rejected), and deletes a course', async () => {
    const created = await saveCourse({
      title: 'Homlokzati hőszigetelés alapok',
      slug: 'homlokzati-hoszigeteles-alapok',
      status: 'draft',
      partner_id: 'p-1',
    });

    expect(created.title).toBe('Homlokzati hőszigetelés alapok');
    expect(getCoursesLocal().some((c) => c.id === created.id)).toBe(true);

    await setCourseStatus(created.id, 'rejected', 'Hiányzó forrásmegjelölés');
    const rejected = getCoursesLocal().find((c) => c.id === created.id);
    expect(rejected?.status).toBe('rejected');
    expect(rejected?.rejection_note).toBe('Hiányzó forrásmegjelölés');

    await deleteCourse(created.id);
    expect(getCoursesLocal().some((c) => c.id === created.id)).toBe(false);
  });

  it('retries with fresh cloud list on CAS conflict so concurrent edits do not lose other courses', async () => {
    const otherCourse = {
      id: 'course-other',
      title: 'Másik Szerkesztő Tananyaga',
      slug: 'masik-tananyag',
      status: 'published',
      updated_at: '2026-11-14T11:55:00Z',
    };

    // Attempt 1 sees empty cloud, gets conflict; Attempt 2 sees otherCourse
    readAppConfigWithVersionMock
      .mockResolvedValueOnce({ value: [], updatedAt: 'v1' })
      .mockResolvedValueOnce({ value: [otherCourse], updatedAt: 'v2' });

    writeAppConfigIfUnchangedMock
      .mockResolvedValueOnce({ conflict: true, updatedAt: null })
      .mockResolvedValueOnce({ conflict: false, updatedAt: 'v3' });

    const created = await saveCourse({
      id: 'course-mine',
      title: 'Saját Új Tananyag',
      slug: 'sajat-uj-tananyag',
      status: 'draft',
    });

    expect(created.id).toBe('course-mine');
    expect(writeAppConfigIfUnchangedMock).toHaveBeenCalledTimes(2);
    const savedList = writeAppConfigIfUnchangedMock.mock.calls[1][1] as Array<{ id: string }>;
    expect(savedList.some((c) => c.id === 'course-other')).toBe(true);
    expect(savedList.some((c) => c.id === 'course-mine')).toBe(true);
  });

  it('rejects stale same-item overwrite when cloud copy has newer updated_at', async () => {
    readAppConfigWithVersionMock.mockResolvedValueOnce({
      value: [
        {
          id: 'course-1',
          title: 'Frissebb Szerver Verzió',
          updated_at: '2026-11-14T12:00:00Z',
        },
      ],
      updatedAt: 'v2',
    });

    await expect(
      saveCourse({
        id: 'course-1',
        title: 'Régi Kliens Verzió',
        updated_at: '2026-11-14T11:00:00Z',
      })
    ).rejects.toThrow('időközben más módosította');
  });

  it('returns null from getCourseBySlug when slug is unknown', async () => {
    const missing = await getCourseBySlug('nem-letezo-tananyag-999');
    expect(missing).toBeNull();
  });

  it('manages user flashcards and mastery state', async () => {
    const card = await addTermToFlashcards('user-1', {
      id: 'kt-1',
      term: 'Párazáró fólia',
      definition: 'A belső oldali páraáteresztést gátló réteg.',
    });
    expect(getFlashcardsLocal('user-1').some((c) => c.id === card.id)).toBe(true);

    await updateFlashcardMastery('user-1', card.id, true);
    const updated = getFlashcardsLocal('user-1').find((c) => c.id === card.id);
    expect(updated?.master_level).toBe(1);
  });

  it('does not include correct_options or explanation in DEFAULT_QUIZZES or public listQuizzes', async () => {
    for (const quiz of DEFAULT_QUIZZES) {
      for (const q of quiz.questions) {
        expect(q.correct_options).toBeUndefined();
        expect(q.explanation).toBeUndefined();
      }
    }

    rpcMock.mockResolvedValueOnce({
      data: [
        {
          id: 'quiz-pub',
          title: 'Publikus Teszt',
          slug: 'publikus-teszt',
          description: 'Leírás',
          category_id: 'cat-1',
          category_name: 'Tech',
          difficulty: 'beginner',
          passing_score_percent: 75,
          status: 'published',
          created_at: '2026-01-01T00:00:00Z',
          updated_at: '2026-01-01T00:00:00Z',
          questions: [
            {
              id: 'q1',
              question: 'Kérdés?',
              options: ['A', 'B'],
              correct_options: [1],
              explanation: 'Magyarázat',
              points: 10,
            },
          ],
        },
      ],
      error: null,
    });

    const publicQuizzes = await listQuizzes({ status: 'published', scope: 'public' });
    expect(publicQuizzes).toHaveLength(1);
    expect(publicQuizzes[0].questions[0].correct_options).toBeUndefined();
    expect(publicQuizzes[0].questions[0].explanation).toBeUndefined();
  });

  it('evaluates practice quiz attempts through the learning-quiz Edge Function', async () => {
    const mockEval = {
      quiz_id: 'quiz-1',
      score: 40,
      max_score: 40,
      percentage: 100,
      passed: true,
      passing_score_percent: 75,
      results: [
        {
          question_id: 'q-1',
          is_correct: true,
          correct_options: [1],
          explanation: 'Magyarázat',
          points_earned: 10,
        },
      ],
    };
    invokeMock.mockResolvedValueOnce({ data: { ok: true, ...mockEval }, error: null });

    const res = await evaluateQuizAttempt('quiz-1', { 'q-1': [1] }, 'turnstile-token');
    expect(invokeMock).toHaveBeenCalledWith('learning-quiz', {
      body: {
        action: 'practice-evaluate',
        quizId: 'quiz-1',
        userAnswers: { 'q-1': [1] },
        turnstileToken: 'turnstile-token',
      },
    });
    expect(res.score).toBe(40);
    expect(res.passed).toBe(true);
    expect(res.results[0].correct_options).toEqual([1]);
  });

  it('starts, saves and submits an exam through the server-side function', async () => {
    const session = {
      attempt_id: '11111111-1111-4111-8111-111111111111',
      quiz_id: 'quiz-1',
      expires_at: '2026-12-15T20:00:00Z',
      questions: [],
      answers: {},
    };
    invokeMock
      .mockResolvedValueOnce({ data: { ok: true, ...session }, error: null })
      .mockResolvedValueOnce({ data: { ok: true, saved: true, saved_at: '2026-12-15T19:00:00Z', expires_at: session.expires_at }, error: null })
      .mockResolvedValueOnce({
        data: {
          ok: true,
          attempt_id: session.attempt_id,
          quiz_id: 'quiz-1',
          score: 10,
          max_score: 10,
          percentage: 100,
          passed: true,
          user_answers: { q1: [1] },
          completed_at: '2026-12-15T19:01:00Z',
          passing_score_percent: 75,
          results: [],
        },
        error: null,
      });

    const started = await startLearningQuizExam('quiz-1');
    const saved = await saveLearningQuizExamAnswers(session.attempt_id, { q1: [1] });
    const submitted = await submitLearningQuizExam(session.attempt_id, { q1: [1] });

    expect(started.attempt_id).toBe(session.attempt_id);
    expect(saved.saved).toBe(true);
    expect(submitted.passed).toBe(true);
    expect(invokeMock.mock.calls.map((call) => call[1].body.action)).toEqual([
      'exam-start',
      'exam-save',
      'exam-submit',
    ]);
    expect(rpcMock).not.toHaveBeenCalledWith(
      'evaluate_learning_quiz_attempt',
      expect.anything()
    );
  });

  it('rejects server-side exam application errors without treating them as successful results', async () => {
    invokeMock.mockResolvedValueOnce({
      data: { ok: false, error: 'Elérted a vizsga maximális próbálkozásszámát.' },
      error: null,
    });

    await expect(startLearningQuizExam('quiz-1')).rejects.toThrow(
      'Elérted a vizsga maximális próbálkozásszámát.'
    );
  });

  it('resumes a saved exam through the server-side function', async () => {
    const session = {
      attempt_id: '11111111-1111-4111-8111-111111111111',
      quiz_id: 'quiz-1',
      expires_at: '2026-12-15T20:00:00Z',
      questions: [],
      answers: { q1: [1] },
      resumed: true,
    };
    invokeMock.mockResolvedValueOnce({ data: { ok: true, ...session }, error: null });

    const resumed = await resumeLearningQuizExam(session.attempt_id);

    expect(resumed.attempt_id).toBe(session.attempt_id);
    expect(resumed.answers).toEqual({ q1: [1] });
    expect(resumed.resumed).toBe(true);
    expect(invokeMock).toHaveBeenCalledWith('learning-quiz', {
      body: {
        action: 'exam-resume',
        attemptId: session.attempt_id,
      },
    });
  });

  it('loads an authoritative exam result through the server-side function', async () => {
    const result = {
      attempt_id: '11111111-1111-4111-8111-111111111111',
      quiz_id: 'quiz-1',
      score: 10,
      max_score: 10,
      percentage: 100,
      passed: true,
      user_answers: { q1: [1] },
      completed_at: '2026-12-15T19:01:00Z',
      results: [],
    };
    invokeMock.mockResolvedValueOnce({ data: { ok: true, ...result }, error: null });

    const loaded = await getLearningQuizExamResult(result.attempt_id);

    expect(loaded.attempt_id).toBe(result.attempt_id);
    expect(loaded.percentage).toBe(100);
    expect(invokeMock).toHaveBeenCalledWith('learning-quiz', {
      body: {
        action: 'exam-result',
        attemptId: result.attempt_id,
      },
    });
  });

  it('rejects expired exam save, resume and submit responses', async () => {
    const attemptId = '11111111-1111-4111-8111-111111111111';
    invokeMock
      .mockResolvedValueOnce({ data: { ok: true, expired: true }, error: null })
      .mockResolvedValueOnce({ data: { ok: true, expired: true }, error: null })
      .mockResolvedValueOnce({ data: { ok: true, expired: true }, error: null });

    await expect(saveLearningQuizExamAnswers(attemptId, { q1: [1] }))
      .rejects.toThrow('A vizsgaidő lejárt; a válaszok már nem módosíthatók.');
    await expect(resumeLearningQuizExam(attemptId))
      .rejects.toThrow('A vizsgaidő lejárt.');
    await expect(submitLearningQuizExam(attemptId, { q1: [1] }))
      .rejects.toThrow('A vizsgaidő lejárt, a beadás már nem fogadható el.');

    expect(invokeMock.mock.calls.map((call) => call[1].body.action)).toEqual([
      'exam-save',
      'exam-resume',
      'exam-submit',
    ]);
  });

  it('rejects authoritative exam-result application errors', async () => {
    invokeMock.mockResolvedValueOnce({
      data: { ok: false, error: 'A vizsgakísérlet nem található.' },
      error: null,
    });

    await expect(getLearningQuizExamResult('missing-attempt'))
      .rejects.toThrow('A vizsgakísérlet nem található.');
  });

  it('loads authoritative exam results together with the existing practice history', async () => {
    const practiceAttempt: QuizAttempt = {
      id: 'practice-1',
      user_id: 'user-1',
      quiz_id: 'quiz-1',
      score: 8,
      max_score: 10,
      percentage: 80,
      passed: true,
      user_answers: { q1: [1] },
      completed_at: '2026-12-14T10:00:00Z',
    };
    readUserAppStateMock.mockResolvedValueOnce([practiceAttempt]);

    fromMock.mockImplementation((table: string) => {
      if (table === 'learning_quiz_attempts') {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                order: vi.fn().mockResolvedValue({
                  data: [{
                    id: 'exam-1',
                    user_id: 'user-1',
                    quiz_id: 'quiz-1',
                    score: 10,
                    max_score: 10,
                    percentage: 100,
                    passed: true,
                    answers: { q1: [1] },
                    submitted_at: '2026-12-15T10:00:00Z',
                  }],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      return {};
    });

    const attempts = await fetchQuizAttemptsFromCloud('user-1');

    expect(attempts.map((attempt) => attempt.id)).toEqual(['exam-1', 'practice-1']);
    expect(attempts[0].percentage).toBe(100);
    expect(localStorage.getItem('epitotudas_learning_attempts_v1_user-1')).toContain('exam-1');
  });

  describe('saveQuizAttempt cross-device & error-safety', () => {
    const makeAttempt = (id: string, score: number, userId = 'user-1'): QuizAttempt => ({
      id,
      user_id: userId,
      quiz_id: 'quiz-1',
      score,
      max_score: 100,
      percentage: score,
      passed: score >= 75,
      user_answers: { q1: [0] },
      completed_at: '2026-12-02T12:00:00Z',
    });

    const mockUserAppStatesRead = (result: { data: { value: unknown } | null; error: { message: string } | null }) => {
      fromMock.mockImplementation((table: string) => {
        if (table === 'user_app_states') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: vi.fn().mockResolvedValue(result),
                }),
              }),
            }),
          };
        }
        return {};
      });
    };

    it('1. preserves existing cloud quiz attempts when localStorage is empty', async () => {
      const cloudOld = makeAttempt('attempt-cloud-1', 80);
      const newAttempt = makeAttempt('attempt-new-2', 95);
      mockUserAppStatesRead({ data: { value: [cloudOld] }, error: null });

      await saveQuizAttempt(newAttempt);

      expect(writeUserAppStateMock).toHaveBeenCalledWith('user-1', 'quiz_attempts', [newAttempt, cloudOld]);
      expect(getQuizAttempts('user-1').map((a) => a.id)).toEqual(['attempt-new-2', 'attempt-cloud-1']);
    });

    it('2. merges old localStorage and newer cloud attempts keeping all distinct IDs', async () => {
      const localOld = makeAttempt('attempt-local-1', 60);
      localStorage.setItem('epitotudas_learning_attempts_v1_user-1', JSON.stringify([localOld]));

      const cloudNewer = makeAttempt('attempt-cloud-2', 85);
      const newAttempt = makeAttempt('attempt-new-3', 100);
      mockUserAppStatesRead({ data: { value: [cloudNewer, localOld] }, error: null });

      await saveQuizAttempt(newAttempt);

      expect(writeUserAppStateMock).toHaveBeenCalledWith('user-1', 'quiz_attempts', [
        newAttempt,
        cloudNewer,
        localOld,
      ]);
      expect(getQuizAttempts('user-1').map((a) => a.id)).toEqual([
        'attempt-new-3',
        'attempt-cloud-2',
        'attempt-local-1',
      ]);
    });

    it('3. deduplicates matching IDs with priority: new attempt > cloud > local', async () => {
      const localCopy = makeAttempt('shared-id', 50);
      const localDup = makeAttempt('cloud-wins-id', 40);
      localStorage.setItem('epitotudas_learning_attempts_v1_user-1', JSON.stringify([localCopy, localDup]));

      const cloudCopy = makeAttempt('shared-id', 70);
      const cloudNewer = makeAttempt('cloud-wins-id', 90);
      mockUserAppStatesRead({ data: { value: [cloudCopy, cloudNewer] }, error: null });

      const newAttempt = makeAttempt('shared-id', 100);
      await saveQuizAttempt(newAttempt);

      const saved = writeUserAppStateMock.mock.calls[0][2] as QuizAttempt[];
      expect(saved).toHaveLength(2);
      expect(saved[0]).toMatchObject({ id: 'shared-id', score: 100 });
      expect(saved[1]).toMatchObject({ id: 'cloud-wins-id', score: 90 });
    });

    it('4. throws on cloud read error without writing to cloud or modifying localStorage', async () => {
      const localOld = makeAttempt('attempt-local-1', 60);
      const key = 'epitotudas_learning_attempts_v1_user-1';
      localStorage.setItem(key, JSON.stringify([localOld]));
      const beforeRaw = localStorage.getItem(key);

      mockUserAppStatesRead({ data: null, error: { message: 'RLS/network error' } });

      await expect(saveQuizAttempt(makeAttempt('attempt-new', 90))).rejects.toThrow('RLS/network error');
      expect(writeUserAppStateMock).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe(beforeRaw);
    });

    it('9a. keeps guest quiz saving strictly in localStorage', async () => {
      const guestAttempt = makeAttempt('guest-attempt-1', 88, 'anon_guest');
      await saveQuizAttempt(guestAttempt);

      expect(fromMock).not.toHaveBeenCalled();
      expect(writeUserAppStateMock).not.toHaveBeenCalled();
      expect(getQuizAttempts('anon_guest').map((a) => a.id)).toEqual(['guest-attempt-1']);
    });

    it('10. throws when existing cloud record has non-array value without writing or modifying localStorage', async () => {
      const localOld = makeAttempt('attempt-local-1', 60);
      const key = 'epitotudas_learning_attempts_v1_user-1';
      localStorage.setItem(key, JSON.stringify([localOld]));
      const beforeRaw = localStorage.getItem(key);

      mockUserAppStatesRead({ data: { value: { unexpected: true } }, error: null });

      await expect(saveQuizAttempt(makeAttempt('attempt-new', 95))).rejects.toThrow(
        'Érvénytelen felhős kvízelőzmény formátum.'
      );
      expect(writeUserAppStateMock).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe(beforeRaw);

      mockUserAppStatesRead({ data: { value: null }, error: null });

      await expect(saveQuizAttempt(makeAttempt('attempt-new-2', 95))).rejects.toThrow(
        'Érvénytelen felhős kvízelőzmény formátum.'
      );
      expect(writeUserAppStateMock).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe(beforeRaw);
    });

    it('11. throws when cloud array contains a record with missing or empty id without writing', async () => {
      const localOld = makeAttempt('attempt-local-1', 60);
      const key = 'epitotudas_learning_attempts_v1_user-1';
      localStorage.setItem(key, JSON.stringify([localOld]));
      const beforeRaw = localStorage.getItem(key);

      mockUserAppStatesRead({
        data: { value: [{ user_id: 'user-1', quiz_id: 'quiz-1', score: 80 }] },
        error: null,
      });

      await expect(saveQuizAttempt(makeAttempt('attempt-new', 95))).rejects.toThrow(
        'Hiányzó azonosítójú kvízelőzmény rekord.'
      );
      expect(writeUserAppStateMock).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe(beforeRaw);
    });

    it('12. excludes records belonging to another user_id from saved merged list', async () => {
      const otherUserCloud = makeAttempt('attempt-other-user', 75, 'other-user');
      const ownCloud = makeAttempt('attempt-own-cloud', 80, 'user-1');
      mockUserAppStatesRead({ data: { value: [otherUserCloud, ownCloud] }, error: null });

      const newAttempt = makeAttempt('attempt-new', 95, 'user-1');
      await saveQuizAttempt(newAttempt);

      const saved = writeUserAppStateMock.mock.calls[0][2] as QuizAttempt[];
      expect(saved.map((a) => a.id)).toEqual(['attempt-new', 'attempt-own-cloud']);
      expect(saved.some((a) => a.user_id === 'other-user')).toBe(false);
    });
  });

  describe('toggleChapterCompletion cross-device & error-safety', () => {
    const setupCourseProgressMock = (opts: {
      cloudRows?: Array<Record<string, unknown>>;
      readError?: { message: string } | null;
      upsertMock?: ReturnType<typeof vi.fn>;
    }) => {
      const upsertMock = opts.upsertMock ?? vi.fn().mockResolvedValue({ error: null });
      fromMock.mockImplementation((table: string) => {
        if (table === 'user_course_progress') {
          return {
            select: () => ({
              eq: () => ({
                eq: vi.fn().mockResolvedValue({
                  data: opts.readError ? null : (opts.cloudRows ?? []),
                  error: opts.readError ?? null,
                }),
              }),
            }),
            upsert: upsertMock,
          };
        }
        return {};
      });
      return upsertMock;
    };

    it('5. starts from fresher cloud state instead of stale localStorage (no stale union)', async () => {
      localStorage.setItem(
        'epitotudas_learning_progress_v1_user-1_course-1',
        JSON.stringify({
          id: 'prog-local',
          user_id: 'user-1',
          course_id: 'course-1',
          completed_chapter_ids: ['ch-stale'],
          progress_percent: 25,
          status: 'in_progress',
          last_accessed_at: '2026-12-01T10:00:00Z',
        })
      );

      const upsertMock = setupCourseProgressMock({
        cloudRows: [
          {
            id: 'prog-cloud',
            user_id: 'user-1',
            course_id: 'course-1',
            completed_chapter_ids: ['ch-1', 'ch-2'],
            progress_percent: 50,
            status: 'in_progress',
            last_accessed_at: '2026-12-02T10:00:00Z',
          },
        ],
      });

      const updated = await toggleChapterCompletion('user-1', 'course-1', 'ch-3', 4);

      expect(updated.completed_chapter_ids).toEqual(['ch-1', 'ch-2', 'ch-3']);
      expect(updated.progress_percent).toBe(75);
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({ completed_chapter_ids: ['ch-1', 'ch-2', 'ch-3'], progress_percent: 75 }),
        { onConflict: 'user_id,course_id' }
      );
      expect(getCourseProgress('user-1', 'course-1').completed_chapter_ids).toEqual(['ch-1', 'ch-2', 'ch-3']);
    });

    it('6. stops on cloud read error without calling upsert or modifying localStorage', async () => {
      const key = 'epitotudas_learning_progress_v1_user-1_course-1';
      localStorage.setItem(
        key,
        JSON.stringify({
          id: 'prog-local',
          user_id: 'user-1',
          course_id: 'course-1',
          completed_chapter_ids: ['ch-1'],
          progress_percent: 25,
          status: 'in_progress',
          last_accessed_at: '2026-12-01T10:00:00Z',
        })
      );
      const beforeRaw = localStorage.getItem(key);

      const upsertMock = setupCourseProgressMock({ readError: { message: 'Cloud fetch failed' } });

      await expect(toggleChapterCompletion('user-1', 'course-1', 'ch-2', 4)).rejects.toThrow('Cloud fetch failed');
      expect(upsertMock).not.toHaveBeenCalled();
      expect(localStorage.getItem(key)).toBe(beforeRaw);
    });

    it('7. unchecks a chapter while keeping other cloud-completed chapters', async () => {
      const upsertMock = setupCourseProgressMock({
        cloudRows: [
          {
            id: 'prog-cloud',
            user_id: 'user-1',
            course_id: 'course-1',
            completed_chapter_ids: ['ch-1', 'ch-2'],
            progress_percent: 50,
            status: 'in_progress',
            last_accessed_at: '2026-12-02T10:00:00Z',
          },
        ],
      });

      const updated = await toggleChapterCompletion('user-1', 'course-1', 'ch-2', 4);

      expect(updated.completed_chapter_ids).toEqual(['ch-1']);
      expect(updated.progress_percent).toBe(25);
      expect(updated.status).toBe('in_progress');
      expect(upsertMock).toHaveBeenCalledWith(
        expect.objectContaining({ completed_chapter_ids: ['ch-1'], progress_percent: 25 }),
        { onConflict: 'user_id,course_id' }
      );
    });

    it('8. starts from local state when no cloud course record exists yet', async () => {
      localStorage.setItem(
        'epitotudas_learning_progress_v1_user-1_course-1',
        JSON.stringify({
          id: 'prog-local',
          user_id: 'user-1',
          course_id: 'course-1',
          completed_chapter_ids: ['ch-1'],
          progress_percent: 25,
          status: 'in_progress',
          last_accessed_at: '2026-12-01T10:00:00Z',
        })
      );

      const upsertMock = setupCourseProgressMock({ cloudRows: [] });

      const updated = await toggleChapterCompletion('user-1', 'course-1', 'ch-2', 4);

      expect(updated.completed_chapter_ids).toEqual(['ch-1', 'ch-2']);
      expect(updated.progress_percent).toBe(50);
      expect(upsertMock).toHaveBeenCalledTimes(1);
    });

    it('9b. keeps guest chapter completion strictly in localStorage', async () => {
      const updated = await toggleChapterCompletion('anon_guest', 'course-1', 'ch-1', 2);

      expect(fromMock).not.toHaveBeenCalled();
      expect(updated.completed_chapter_ids).toEqual(['ch-1']);
      expect(updated.progress_percent).toBe(50);
      expect(getCourseProgress('anon_guest', 'course-1').completed_chapter_ids).toEqual(['ch-1']);
    });
  });
});
