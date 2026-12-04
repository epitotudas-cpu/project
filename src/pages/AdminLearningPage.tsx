import { useState, useEffect, useCallback } from 'react';
import { Search, Pencil, CheckCircle2, XCircle, Plus, BookOpen, HelpCircle, AlertCircle } from 'lucide-react';
import type { LearningCourse, Quiz, LearningStatus } from '../lib/supabase';
import {
  listCourses,
  listQuizzes,
  setCourseStatus,
  setQuizStatus,
  deleteCourse,
  deleteQuiz,
} from '../services/learningService';
import EditCourseModal from '../components/EditCourseModal';
import EditQuizModal from '../components/EditQuizModal';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';

const STATUS_BADGE: Record<LearningStatus, { label: string; class: string }> = {
  draft: { label: 'Piszkozat', class: 'bg-gray-500/10 text-gray-400 border-gray-500/20' },
  pending: { label: 'Jóváhagyásra vár', class: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  review: { label: 'Felülvizsgálat', class: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  approved: { label: 'Jóváhagyva', class: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  published: { label: 'Közzétéve', class: 'bg-green-500/10 text-green-400 border-green-500/20' },
  rejected: { label: 'Elutasítva', class: 'bg-red-500/10 text-red-400 border-red-500/20' },
  archived: { label: 'Archivált', class: 'bg-gray-700/10 text-gray-500 border-gray-700/20' },
};

export default function AdminLearningPage() {
  const toast = useToast();
  const {
    cardBg,
    cardHighlight,
    cardBorder,
    headerBg,
    inputBg,
    innerCardBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeTextColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const [activeTab, setActiveTab] = useState<'courses' | 'quizzes'>('courses');
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);
  const [courses, setCourses] = useState<LearningCourse[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Modals
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<LearningCourse | null>(null);

  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);

  // Rejection modal
  const [rejectModalItem, setRejectModalItem] = useState<{ id: string; type: 'course' | 'quiz'; title: string } | null>(null);
  const [rejectionNoteInput, setRejectionNoteInput] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [cData, qData] = await Promise.all([
        listCourses({ status: statusFilter, search }),
        listQuizzes({ status: statusFilter, search }),
      ]);
      setCourses(cData);
      setQuizzes(qData);
    } catch (e) {
      console.warn('Hiba az admin oktatási adatok betöltésekor:', e);
      toast.error('Nem sikerült betölteni az oktatási anyagokat.');
    }
  }, [statusFilter, search, toast]);

  useEffect(() => {
    loadData();
    window.addEventListener('learning-updated', loadData);
    return () => window.removeEventListener('learning-updated', loadData);
  }, [loadData]);

  const handleApproveCourse = async (id: string) => {
    try {
      await setCourseStatus(id, 'published');
      toast.success('Tananyag jóváhagyva.');
      await loadData();
    } catch (e) {
      console.error('Hiba a tananyag jóváhagyásakor:', e);
      toast.error(e instanceof Error ? e.message : 'Hiba a tananyag jóváhagyásakor.');
    }
  };

  const handleApproveQuiz = async (id: string) => {
    try {
      await setQuizStatus(id, 'published');
      toast.success('Teszt jóváhagyva.');
      await loadData();
    } catch (e) {
      console.error('Hiba a teszt jóváhagyásakor:', e);
      toast.error(e instanceof Error ? e.message : 'Hiba a teszt jóváhagyásakor.');
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectModalItem || !rejectionNoteInput.trim()) return;
    try {
      if (rejectModalItem.type === 'course') {
        await setCourseStatus(rejectModalItem.id, 'rejected', rejectionNoteInput.trim());
      } else {
        await setQuizStatus(rejectModalItem.id, 'rejected', rejectionNoteInput.trim());
      }
      setRejectModalItem(null);
      setRejectionNoteInput('');
      toast.success('Tartalom elutasítva.');
      await loadData();
    } catch (e) {
      console.error('Hiba az elutasítás során:', e);
      toast.error(e instanceof Error ? e.message : 'Hiba az elutasítás során.');
    }
  };

  const handleDeleteCourse = (id: string) => {
    setConfirmState({
      title: 'Tananyag törlése',
      message: 'Biztosan törölni szeretnéd ezt a tananyagot?',
      onConfirm: async () => {
        try {
          await deleteCourse(id);
          toast.success('Tananyag törölve.');
          await loadData();
        } catch (e) {
          console.error('Hiba a tananyag törlésekor:', e);
          toast.error(e instanceof Error ? e.message : 'Hiba a tananyag törlésekor.');
        }
      },
    });
  };

  const handleDeleteQuiz = (id: string) => {
    setConfirmState({
      title: 'Teszt törlése',
      message: 'Biztosan törölni szeretnéd ezt a tesztet?',
      onConfirm: async () => {
        try {
          await deleteQuiz(id);
          toast.success('Teszt törölve.');
          await loadData();
        } catch (e) {
          console.error('Hiba a teszt törlésekor:', e);
          toast.error(e instanceof Error ? e.message : 'Hiba a teszt törlésekor.');
        }
      },
    });
  };

  return (
    <div style={{ color: textColor }} className="space-y-6">
      {/* Header */}
      <AdminPageHeader
        title="Tanulási & Oktatási Rendszer Kezelése"
        description="Központi tananyagok, tesztek és partneri beküldések jóváhagyási munkafolyamata."
        icon={<BookOpen size={22} />}
        badge={`${courses.length} tananyag • ${quizzes.length} teszt`}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setEditingCourse(null);
                setCourseModalOpen(true);
              }}
              style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
              className="et-admin-btn-primary et-focus-ring px-5 py-2 shadow-md"
            >
              <Plus size={15} /> Új Tananyag
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingQuiz(null);
                setQuizModalOpen(true);
              }}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
            >
              <Plus size={15} /> Új Teszt
            </button>
          </>
        }
      />

      {/* Tabs & Filters Bar */}
      <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter p-4 border flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('courses')}
            style={
              activeTab === 'courses'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { backgroundColor: innerCardBg, color: mutedTextColor, borderColor: cardBorder }
            }
            className={`et-admin-btn-secondary et-focus-ring px-4 py-2 ${activeTab === 'courses' ? 'shadow-sm' : 'border'}`}
          >
            <BookOpen size={14} /> Tananyagok ({courses.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('quizzes')}
            style={
              activeTab === 'quizzes'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { backgroundColor: innerCardBg, color: mutedTextColor, borderColor: cardBorder }
            }
            className={`et-admin-btn-secondary et-focus-ring px-4 py-2 ${activeTab === 'quizzes' ? 'shadow-sm' : 'border'}`}
          >
            <HelpCircle size={14} /> Tesztek ({quizzes.length})
          </button>
        </div>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative flex-1 md:w-64">
            <Search size={15} style={{ color: mutedTextColor }} className="absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Keresés..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={fieldStyle}
              className="et-admin-input w-full pl-9 pr-3 py-1.5 text-xs font-medium"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={fieldStyle}
            className="et-admin-input px-3 py-1.5 text-xs font-bold cursor-pointer"
          >
            <option value="all" style={{ backgroundColor: cardBg, color: textColor }}>Minden státusz</option>
            <option value="published" style={{ backgroundColor: cardBg, color: textColor }}>Közzétéve</option>
            <option value="pending" style={{ backgroundColor: cardBg, color: textColor }}>Jóváhagyásra vár</option>
            <option value="draft" style={{ backgroundColor: cardBg, color: textColor }}>Piszkozat</option>
            <option value="rejected" style={{ backgroundColor: cardBg, color: textColor }}>Elutasítva</option>
          </select>
        </div>
      </div>

      {/* COURSES TABLE */}
      {activeTab === 'courses' && (
        courses.length === 0 ? (
          <AdminEmptyState
            icon={<BookOpen size={28} />}
            title="Nincs megjeleníthető tananyag"
            description="Módosítsd a szűrőt, vagy hozz létre egy új tananyagot."
            cardBorder={cardBorder}
            cardHighlight={cardHighlight}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
          />
        ) : (
          <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border overflow-hidden">
            <div tabIndex={0} role="region" aria-label="Tananyagok táblázata" className="et-admin-table-wrap admin-scroll">
              <table className="et-admin-table">
                <thead style={{ backgroundColor: headerBg, color: mutedTextColor, borderColor: cardBorder }} className="border-b uppercase tracking-wider font-extrabold">
                  <tr>
                    <th className="py-3 px-4">Tananyag Címe</th>
                    <th className="py-3 px-4">Kategória</th>
                    <th className="py-3 px-4">Szerző / Partner</th>
                    <th className="py-3 px-4">Nehézség</th>
                    <th className="py-3 px-4">Státusz</th>
                    <th className="py-3 px-4 text-right">Műveletek</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-medium">
                  {courses.map((course) => {
                    const badge = STATUS_BADGE[course.status] || STATUS_BADGE.published;

                    return (
                      <tr key={course.id}>
                        <td className="py-3 px-4 font-bold max-w-xs truncate" style={{ color: textColor }}>
                          {course.title}
                        </td>
                        <td className="py-3 px-4" style={{ color: mutedTextColor }}>{course.category_name}</td>
                        <td className="py-3 px-4" style={{ color: mutedTextColor }}>
                          {course.partner_name ? (
                            <span className="font-bold" style={{ color: badgeTextColor }}>Partner: {course.partner_name}</span>
                          ) : (
                            course.author
                          )}
                        </td>
                        <td className="py-3 px-4 uppercase text-[10px] font-extrabold" style={{ color: textColor }}>{course.difficulty}</td>
                        <td className="py-3 px-4">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {course.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => handleApproveCourse(course.id)}
                                className="et-focus-ring px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 size={13} /> Jóváhagyás
                              </button>
                            )}
                            {course.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRejectModalItem({ id: course.id, type: 'course', title: course.title })
                                }
                                className="et-focus-ring px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle size={13} /> Elutasítás
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCourse(course);
                                setCourseModalOpen(true);
                              }}
                              style={{ color: mutedTextColor }}
                              className="et-focus-ring p-1.5 hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                              title="Szerkesztés"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCourse(course.id)}
                              className="et-focus-ring p-1.5 text-red-400 hover:bg-red-500/15 rounded-lg transition-colors cursor-pointer"
                              title="Törlés"
                            >
                              <XCircle size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* QUIZZES TABLE */}
      {activeTab === 'quizzes' && (
        quizzes.length === 0 ? (
          <AdminEmptyState
            icon={<HelpCircle size={28} />}
            title="Nincs megjeleníthető teszt"
            description="Módosítsd a szűrőt, vagy hozz létre egy új tesztet."
            cardBorder={cardBorder}
            cardHighlight={cardHighlight}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
          />
        ) : (
          <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border overflow-hidden">
            <div tabIndex={0} role="region" aria-label="Tesztek táblázata" className="et-admin-table-wrap admin-scroll">
              <table className="et-admin-table">
                <thead style={{ backgroundColor: headerBg, color: mutedTextColor, borderColor: cardBorder }} className="border-b uppercase tracking-wider font-extrabold">
                  <tr>
                    <th className="py-3 px-4">Teszt Neve</th>
                    <th className="py-3 px-4">Kategória</th>
                    <th className="py-3 px-4">Küszöb</th>
                    <th className="py-3 px-4">Kérdések</th>
                    <th className="py-3 px-4">Státusz</th>
                    <th className="py-3 px-4 text-right">Műveletek</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 font-medium">
                  {quizzes.map((quiz) => {
                    const badge = STATUS_BADGE[quiz.status] || STATUS_BADGE.published;

                    return (
                      <tr key={quiz.id}>
                        <td className="py-3 px-4 font-bold max-w-xs truncate" style={{ color: textColor }}>
                          {quiz.title}
                        </td>
                        <td className="py-3 px-4" style={{ color: mutedTextColor }}>{quiz.category_name}</td>
                        <td className="py-3 px-4 text-emerald-400 font-extrabold">{quiz.passing_score_percent}%</td>
                        <td className="py-3 px-4" style={{ color: mutedTextColor }}>{quiz.questions?.length || 0} db</td>
                        <td className="py-3 px-4">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {quiz.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => handleApproveQuiz(quiz.id)}
                                className="et-focus-ring px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 size={13} /> Jóváhagyás
                              </button>
                            )}
                            {quiz.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setRejectModalItem({ id: quiz.id, type: 'quiz', title: quiz.title })
                                }
                                className="et-focus-ring px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle size={13} /> Elutasítás
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setEditingQuiz(quiz);
                                setQuizModalOpen(true);
                              }}
                              style={{ color: mutedTextColor }}
                              className="et-focus-ring p-1.5 hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
                              title="Szerkesztés"
                            >
                              <Pencil size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuiz(quiz.id)}
                              className="et-focus-ring p-1.5 text-red-400 hover:bg-red-500/15 rounded-lg transition-colors cursor-pointer"
                              title="Törlés"
                            >
                              <XCircle size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* EDIT MODALS */}
      <EditCourseModal
        course={editingCourse}
        isOpen={courseModalOpen}
        onClose={() => setCourseModalOpen(false)}
        onSaved={loadData}
      />

      <EditQuizModal
        quiz={editingQuiz}
        isOpen={quizModalOpen}
        onClose={() => setQuizModalOpen(false)}
        onSaved={loadData}
      />

      {/* REJECTION REASON MODAL */}
      {rejectModalItem && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal border max-w-md w-full p-6 space-y-4">
            <h3 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
              <AlertCircle size={20} className="text-red-500" /> Tartalom Elutasítása Indoklással
            </h3>
            <p className="et-admin-muted" style={{ color: mutedTextColor }}>
              Indokold meg, miért kell a kért javításokat elvégeznie a partnernek a(z) <strong style={{ color: textColor }}>„{rejectModalItem.title}”</strong> tartalmon!
            </p>
            <textarea
              rows={3}
              required
              placeholder="pl. Kérjük bővítsd a munkavédelmi fejezetet és pontosítsd az ábrák forrását..."
              value={rejectionNoteInput}
              onChange={(e) => setRejectionNoteInput(e.target.value)}
              style={fieldStyle}
              className="et-admin-input w-full p-3 text-xs"
            />
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setRejectModalItem(null)}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
              >
                Mégse
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                className="et-admin-btn-danger et-focus-ring px-5 py-2"
              >
                Elutasítás Beküldése
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          if (!confirmState) return;
          try {
            await confirmState.onConfirm();
          } finally {
            setConfirmState(null);
          }
        }}
        onCancel={() => setConfirmState(null)}
      />

    </div>
  );
}
