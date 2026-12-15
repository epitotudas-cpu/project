import { useState, useEffect } from 'react';
import { X, Plus, Trash2, HelpCircle, CheckCircle2, AlertCircle } from 'lucide-react';
import type { Quiz, QuizQuestion, CourseDifficulty, LearningStatus } from '../lib/supabase';
import { saveQuiz } from '../services/learningService';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from './admin/adminTheme';

interface EditQuizModalProps {
  quiz?: Quiz | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  partnerId?: string | null;
  partnerName?: string | null;
  forceAdminTheme?: boolean;
}

export default function EditQuizModal({
  quiz,
  isOpen,
  onClose,
  onSaved,
  partnerId,
  partnerName,
  forceAdminTheme = false,
}: EditQuizModalProps) {
  const adminTheme = useAdminTheme();
  const isPartnerContext = Boolean(partnerId) && !forceAdminTheme;
  const cardBg = isPartnerContext ? '#0f172a' : adminTheme.cardBg;
  const cardHighlight = isPartnerContext ? '#3b82f6' : adminTheme.cardHighlight;
  const cardBorder = isPartnerContext ? '#1e293b' : adminTheme.cardBorder;
  const headerBg = isPartnerContext ? '#0f172a' : adminTheme.headerBg;
  const inputBg = isPartnerContext ? '#020617' : adminTheme.inputBg;
  const innerCardBg = isPartnerContext ? 'rgba(30, 41, 59, 0.5)' : adminTheme.innerCardBg;
  const textColor = isPartnerContext ? '#f1f5f9' : adminTheme.textColor;
  const inputTextColor = isPartnerContext ? '#f1f5f9' : adminTheme.inputTextColor;
  const mutedTextColor = isPartnerContext ? '#94a3b8' : adminTheme.mutedTextColor;
  const badgeTextColor = isPartnerContext ? '#60a5fa' : adminTheme.badgeTextColor;
  const highlightTextColor = getContrastTextColor(cardHighlight);

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('cat-1');
  const [categoryName, setCategoryName] = useState('Építési technológiák');
  const [difficulty, setDifficulty] = useState<CourseDifficulty>('beginner');
  const [passingScore, setPassingScore] = useState(75);
  const [timeLimit, setTimeLimit] = useState<number | null>(10);
  const [assessmentMode, setAssessmentMode] = useState<'practice' | 'exam'>('practice');
  const [maxAttempts, setMaxAttempts] = useState(1);
  const [resultVisibility, setResultVisibility] = useState<'score_only' | 'detailed_review'>('score_only');
  const [status, setStatus] = useState<LearningStatus>('published');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');

  useEffect(() => {
    if (quiz) {
      setTitle(quiz.title || '');
      setDescription(quiz.description || '');
      setCategoryId(quiz.category_id || 'cat-1');
      setCategoryName(quiz.category_name || 'Építési technológiák');
      setDifficulty(quiz.difficulty || 'beginner');
      setPassingScore(quiz.passing_score_percent || 75);
      setTimeLimit(quiz.time_limit_minutes ?? 10);
      setAssessmentMode(quiz.assessment_mode || 'practice');
      setMaxAttempts(quiz.max_attempts ?? 1);
      setResultVisibility(quiz.result_visibility || 'score_only');
      setStatus(quiz.status || 'published');
      setQuestions(quiz.questions || []);
    } else {
      setTitle('');
      setDescription('');
      setCategoryId('cat-1');
      setCategoryName('Építési technológiák');
      setDifficulty('beginner');
      setPassingScore(75);
      setTimeLimit(10);
      setAssessmentMode('practice');
      setMaxAttempts(1);
      setResultVisibility('score_only');
      setStatus(partnerId ? 'draft' : 'published');
      setQuestions([
        {
          id: `q-${Date.now()}-1`,
          question: '1. Kérdés megfogalmazása...',
          question_type: 'single',
          options: ['Válaszlehetőség A', 'Válaszlehetőség B', 'Válaszlehetőség C', 'Válaszlehetőség D'],
          correct_options: [0],
          explanation: 'Részletes oktatási magyarázat a helyes válaszról...',
          points: 10,
        },
      ]);
    }
  }, [quiz, partnerId, isOpen]);

  if (!isOpen) return null;

  const handleAddQuestion = () => {
    const newQ: QuizQuestion = {
      id: `q-${Date.now()}`,
      question: 'Új tesztkérdés...',
      question_type: 'single',
      options: ['Válasz A', 'Válasz B'],
      correct_options: [0],
      explanation: 'Oktatási magyarázat...',
      points: 10,
    };
    setQuestions([...questions, newQ]);
  };

  const handleRemoveQuestion = (id: string) => {
    setQuestions(questions.filter((q) => q.id !== id));
  };

  const handleQuestionChange = <K extends keyof QuizQuestion>(id: string, field: K, val: QuizQuestion[K]) => {
    setQuestions(questions.map((q) => (q.id === id ? { ...q, [field]: val } : q)));
  };

  const handleOptionChange = (qId: string, optIdx: number, val: string) => {
    setQuestions(
      questions.map((q) => {
        if (q.id !== qId) return q;
        const updatedOpts = [...(q.options || [])];
        updatedOpts[optIdx] = val;
        return { ...q, options: updatedOpts };
      })
    );
  };

  const handleCorrectOptionSelect = (qId: string, optIdx: number) => {
    setQuestions(
      questions.map((q) => {
        if (q.id !== qId) return q;
        return { ...q, correct_options: [optIdx] };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;

    try {
      setSaving(true);
      setSaveStatus('saving');
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9áéíóöőúüű]+/g, '-')
        .replace(/^-|-$/g, '');

      await saveQuiz({
        id: quiz?.id,
        title: title.trim(),
        slug: quiz?.slug || slug,
        description: description.trim(),
        category_id: categoryId,
        category_name: categoryName,
        difficulty,
        passing_score_percent: passingScore,
        time_limit_minutes: timeLimit,
        assessment_mode: assessmentMode,
        max_attempts: assessmentMode === 'exam' ? maxAttempts : undefined,
        result_visibility: assessmentMode === 'exam' ? resultVisibility : undefined,
        questions,
        status,
        updated_at: quiz?.updated_at,
        partner_id: partnerId || quiz?.partner_id || null,
        partner_name: partnerName || quiz?.partner_name || null,
      });

      setSaveStatus('success');
      setTimeout(() => {
        onSaved();
        onClose();
        setSaveStatus('idle');
      }, 1200);
    } catch (e) {
      console.warn('Hiba a teszt mentésekor:', e);
      setSaveStatus('error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-md flex justify-center p-4 overflow-y-auto">
      <div
        style={{ backgroundColor: isPartnerContext ? cardBg : undefined, borderColor: cardBorder, color: textColor }}
        className={`${isPartnerContext ? 'rounded-3xl shadow-2xl' : 'et-admin-glass et-admin-modal'} border max-w-4xl w-full p-6 sm:p-8 space-y-6 my-auto`}
      >
        <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-4">
          <h3 style={{ color: textColor }} className="text-xl font-black flex items-center gap-2">
            <HelpCircle size={20} style={{ color: badgeTextColor }} />
            {quiz ? 'Teszt Szerkesztése' : 'Új Teszt Létrehozása'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            style={{ color: mutedTextColor }}
            className="et-focus-ring hover:bg-white/10 rounded-lg font-bold p-1.5 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 text-xs">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            
            <div className="md:col-span-2">
              <label style={{ color: mutedTextColor }} className="block text-xs font-bold mb-1">Teszt Neve *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full px-4 py-2.5 text-sm font-bold"
              />
            </div>

            <div className="md:col-span-2">
              <label style={{ color: mutedTextColor }} className="block text-xs font-bold mb-1">Leírás *</label>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full p-3 text-xs font-medium"
              />
            </div>

            <div>
              <label style={{ color: mutedTextColor }} className="block text-xs font-bold mb-1">Nehézségi Szint</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as CourseDifficulty)}
                style={fieldStyle}
                className="et-admin-input w-full px-4 py-2.5 text-xs font-bold cursor-pointer"
              >
                <option value="beginner" style={{ backgroundColor: cardBg, color: textColor }}>Kezdő</option>
                <option value="intermediate" style={{ backgroundColor: cardBg, color: textColor }}>Középhaladó</option>
                <option value="advanced" style={{ backgroundColor: cardBg, color: textColor }}>Haladó</option>
                <option value="professional" style={{ backgroundColor: cardBg, color: textColor }}>Szakmai / Mester</option>
              </select>
            </div>

            <div>
              <label style={{ color: textColor }} className="block text-xs font-bold mb-1">Sikerességi Küszöb (%)</label>
              <input
                type="number"
                min={50}
                max={100}
                value={passingScore}
                onChange={(e) => setPassingScore(Number(e.target.value))}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-bold"
              />
            </div>

            <div>
              <label style={{ color: mutedTextColor }} className="block text-xs font-bold mb-1">Időkorlát (perc)</label>
              <input
                type="number"
                min={1}
                max={240}
                required={assessmentMode === 'exam'}
                value={timeLimit ?? ''}
                onChange={(e) => setTimeLimit(e.target.value ? Number(e.target.value) : null)}
                style={fieldStyle}
                className="et-admin-input w-full px-4 py-2.5 text-xs font-bold"
              />
            </div>

            <div>
              <label style={{ color: mutedTextColor }} className="block text-xs font-bold mb-1">Teszt típusa</label>
              <select
                value={assessmentMode}
                onChange={(e) => setAssessmentMode(e.target.value as 'practice' | 'exam')}
                style={fieldStyle}
                className="et-admin-input w-full px-4 py-2.5 text-xs font-bold cursor-pointer"
              >
                <option value="practice" style={{ backgroundColor: cardBg, color: textColor }}>Gyakorló kvíz</option>
                <option value="exam" style={{ backgroundColor: cardBg, color: textColor }}>Időkorlátos vizsga</option>
              </select>
            </div>

            {assessmentMode === 'exam' && (
              <>
                <div>
                  <label style={{ color: mutedTextColor }} className="block text-xs font-bold mb-1">Maximális próbálkozás</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(Math.min(20, Math.max(1, Number(e.target.value) || 1)))}
                    style={fieldStyle}
                    className="et-admin-input w-full px-4 py-2.5 text-xs font-bold"
                  />
                </div>
                <div>
                  <label style={{ color: mutedTextColor }} className="block text-xs font-bold mb-1">Eredmény megjelenítése</label>
                  <select
                    value={resultVisibility}
                    onChange={(e) => setResultVisibility(e.target.value as 'score_only' | 'detailed_review')}
                    style={fieldStyle}
                    className="et-admin-input w-full px-4 py-2.5 text-xs font-bold cursor-pointer"
                  >
                    <option value="score_only" style={{ backgroundColor: cardBg, color: textColor }}>Csak pontszám</option>
                    <option value="detailed_review" style={{ backgroundColor: cardBg, color: textColor }}>Részletes kiértékelés</option>
                  </select>
                </div>
              </>
            )}
          </div>

          {assessmentMode === 'exam' && (
            <p className="text-[11px] leading-relaxed rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-emerald-700 dark:text-emerald-300">
              A vizsga bejelentkezett felhasználóknak érhető el. Az időkorlát, a válaszmentés és a pontozás szerveroldalon történik.
            </p>
          )}

          {/* QUESTIONS SECTION */}
          <div className="space-y-4 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between">
              <h4 style={{ color: textColor }} className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                <HelpCircle size={16} style={{ color: cardHighlight }} /> Tesztkérdések ({questions.length})
              </h4>
              <button
                type="button"
                onClick={handleAddQuestion}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring px-3.5 py-1.5 border"
              >
                <Plus size={14} /> Kérdés Hozzáadása
              </button>
            </div>

            <div className="space-y-4">
              {questions.map((q, qIdx) => (
                <div key={q.id} style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="border rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: badgeTextColor }} className="text-xs font-extrabold">{qIdx + 1}. Kérdés</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveQuestion(q.id)}
                      className="et-focus-ring text-red-400 hover:text-red-300 p-1 cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Kérdés megfogalmazása..."
                    value={q.question}
                    onChange={(e) => handleQuestionChange(q.id, 'question', e.target.value)}
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs font-bold"
                  />

                  <div style={{ borderColor: cardBorder }} className="space-y-2 pt-2 border-t">
                    <label style={{ color: textColor }} className="block text-[11px] font-bold mb-1">
                      Válaszlehetőségek (Jelöld be a helyes választ!):
                    </label>
                    {(q.options || ['Válasz A', 'Válasz B', 'Válasz C', 'Válasz D']).map((opt, optIdx) => {
                      const isCorrect = (q.correct_options || []).includes(optIdx);
                      return (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${q.id}`}
                            checked={isCorrect}
                            onChange={() => handleCorrectOptionSelect(q.id, optIdx)}
                            style={{ accentColor: cardHighlight }}
                            className="cursor-pointer"
                          />
                          <input
                            type="text"
                            placeholder={`Válasz ${optIdx + 1}...`}
                            value={opt}
                            onChange={(e) => handleOptionChange(q.id, optIdx, e.target.value)}
                            style={fieldStyle}
                            className="et-admin-input w-full px-3 py-1.5 text-xs font-medium"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <label style={{ color: textColor }} className="block text-[11px] font-bold mb-1">
                      Oktatási Magyarázat (Hibás válasz esetén megjelenik a tanulónak):
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Magyarázat a helyes válaszról..."
                      value={q.explanation}
                      onChange={(e) => handleQuestionChange(q.id, 'explanation', e.target.value)}
                      style={fieldStyle}
                      className="w-full border rounded-xl p-2 text-xs font-medium"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ backgroundColor: headerBg, borderColor: cardBorder }} className="flex flex-wrap items-center justify-between gap-3 pt-3 pb-3 px-4 border-t sticky bottom-0 z-10 rounded-b-3xl backdrop-blur-md">
            <div className="flex flex-wrap items-center gap-3 ml-auto">
              {saveStatus === 'saving' && (
                <span className="flex items-center gap-2 px-3.5 py-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold rounded-xl animate-pulse">
                  <span className="w-3.5 h-3.5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin shrink-0" />
                  Mentés folyamatban...
                </span>
              )}

              {saveStatus === 'success' && (
                <span className="flex items-center gap-2 px-3.5 py-1.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold rounded-xl animate-fadeIn">
                  <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                  A módosítások sikeresen mentve.
                </span>
              )}

              {saveStatus === 'error' && (
                <span className="flex items-center gap-2 px-3.5 py-1.5 bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold rounded-xl animate-fadeIn">
                  <AlertCircle size={16} className="text-red-400 shrink-0" />
                  A mentés nem sikerült. Próbáld újra.
                </span>
              )}

              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring px-5 py-2 border"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring px-6 py-2 shadow-md"
              >
                {saving ? 'Mentés...' : 'Teszt Mentése'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
