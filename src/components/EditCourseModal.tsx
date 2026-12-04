import { useState, useEffect } from 'react';
import { X, Plus, Trash2, BookOpen, Layers, Sparkles, CheckCircle2, AlertCircle } from 'lucide-react';
import type { LearningCourse, LearningChapter, KeyTermItem, CourseDifficulty, TargetAudience, LearningStatus } from '../lib/supabase';
import { saveCourse } from '../services/learningService';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from './admin/adminTheme';

interface EditCourseModalProps {
  course?: LearningCourse | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  partnerId?: string | null;
  partnerName?: string | null;
  forceAdminTheme?: boolean;
}

export default function EditCourseModal({
  course,
  isOpen,
  onClose,
  onSaved,
  partnerId,
  partnerName,
  forceAdminTheme = false,
}: EditCourseModalProps) {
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
  const [excerpt, setExcerpt] = useState('');
  const [content, setContent] = useState('');
  const [categoryId, setCategoryId] = useState('cat-1');
  const [categoryName, setCategoryName] = useState('Építési technológiák');
  const [subcategoryName, setSubcategoryName] = useState('');
  const [topic, setTopic] = useState('Szerkezetépítés');
  const [difficulty, setDifficulty] = useState<CourseDifficulty>('beginner');
  const [audience, setAudience] = useState<TargetAudience>('everyone');
  const [estimatedTime, setEstimatedTime] = useState(30);
  const [featuredImage, setFeaturedImage] = useState('');
  const [tagsStr, setTagsStr] = useState('');
  const [status, setStatus] = useState<LearningStatus>('published');
  const [chapters, setChapters] = useState<LearningChapter[]>([]);
  const [keyTerms, setKeyTerms] = useState<KeyTermItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');

  useEffect(() => {
    if (course) {
      setTitle(course.title || '');
      setExcerpt(course.excerpt || '');
      setContent(course.content || '');
      setCategoryId(course.category_id || 'cat-1');
      setCategoryName(course.category_name || 'Építési technológiák');
      setSubcategoryName(course.subcategory_name || '');
      setTopic(course.topic || '');
      setDifficulty(course.difficulty || 'beginner');
      setAudience(course.audience || 'everyone');
      setEstimatedTime(course.estimated_time_minutes || 30);
      setFeaturedImage(course.featured_image || '');
      setTagsStr(course.tags?.join(', ') || '');
      setStatus(course.status || 'published');
      setChapters(course.chapters || []);
      setKeyTerms(course.key_terms || []);
    } else {
      setTitle('');
      setExcerpt('');
      setContent('');
      setCategoryId('cat-1');
      setCategoryName('Építési technológiák');
      setSubcategoryName('');
      setTopic('Általános');
      setDifficulty('beginner');
      setAudience('everyone');
      setEstimatedTime(30);
      setFeaturedImage('https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=1200&q=80');
      setTagsStr('oktatás, építőipar');
      setStatus(partnerId ? 'draft' : 'published');
      setChapters([
        {
          id: `chap-${Date.now()}-1`,
          title: '1. Fejezet: Bevezetés és Alapismeretek',
          summary: 'A fejezet összefoglalása.',
          content: 'A fejezet részletes szöveges és szakmai tartalma...',
          estimated_minutes: 15,
        },
      ]);
      setKeyTerms([]);
    }
  }, [course, partnerId, isOpen]);

  if (!isOpen) return null;

  const handleAddChapter = () => {
    const newChap: LearningChapter = {
      id: `chap-${Date.now()}`,
      title: `${chapters.length + 1}. Fejezet: Új fejezet címe`,
      summary: '',
      content: '',
      estimated_minutes: 10,
    };
    setChapters([...chapters, newChap]);
  };

  const handleRemoveChapter = (id: string) => {
    setChapters(chapters.filter((c) => c.id !== id));
  };

  const handleChapterChange = <K extends keyof LearningChapter>(id: string, field: K, val: LearningChapter[K]) => {
    setChapters(chapters.map((c) => (c.id === id ? { ...c, [field]: val } : c)));
  };

  const handleAddKeyTerm = () => {
    const newTerm: KeyTermItem = {
      id: `kt-${Date.now()}`,
      term: 'Új Fogalom',
      definition: 'Fogalom leírása...',
    };
    setKeyTerms([...keyTerms, newTerm]);
  };

  const handleRemoveKeyTerm = (id: string) => {
    setKeyTerms(keyTerms.filter((k) => k.id !== id));
  };

  const handleKeyTermChange = (id: string, field: keyof KeyTermItem, val: string) => {
    setKeyTerms(keyTerms.map((k) => (k.id === id ? { ...k, [field]: val } : k)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !excerpt.trim()) return;

    try {
      setSaving(true);
      setSaveStatus('saving');
      const tags = tagsStr.split(',').map((t) => t.trim()).filter(Boolean);
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9áéíóöőúüű]+/g, '-')
        .replace(/^-|-$/g, '');

      await saveCourse({
        id: course?.id,
        title: title.trim(),
        slug: course?.slug || slug,
        excerpt: excerpt.trim(),
        content: content.trim(),
        category_id: categoryId,
        category_name: categoryName,
        subcategory_name: subcategoryName.trim() || undefined,
        topic: topic.trim(),
        difficulty,
        audience,
        estimated_time_minutes: estimatedTime,
        featured_image: featuredImage.trim(),
        tags,
        chapters,
        key_terms: keyTerms,
        status,
        updated_at: course?.updated_at,
        partner_id: partnerId || course?.partner_id || null,
        partner_name: partnerName || course?.partner_name || null,
      });

      setSaveStatus('success');
      setTimeout(() => {
        onSaved();
        onClose();
        setSaveStatus('idle');
      }, 1200);
    } catch (e) {
      console.warn('Hiba a tananyag mentésekor:', e);
      setSaveStatus('error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
      <div
        style={{ backgroundColor: isPartnerContext ? cardBg : undefined, borderColor: cardBorder, color: textColor }}
        className={`${isPartnerContext ? 'rounded-3xl shadow-2xl' : 'et-admin-glass et-admin-modal'} border max-w-4xl w-full p-6 sm:p-8 space-y-6 my-8`}
      >
        <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-4">
          <h3 style={{ color: textColor }} className="text-xl font-black flex items-center gap-2">
            <BookOpen size={20} style={{ color: badgeTextColor }} />
            {course ? 'Tananyag Szerkesztése' : 'Új Tananyag Létrehozása'}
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
              <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>Tananyag Címe *</label>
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
              <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>Rövid Összefoglaló (Excerpt) *</label>
              <textarea
                required
                rows={2}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full p-3 text-xs font-medium"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>Nehézségi Szint</label>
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
              <label className="block text-xs font-bold text-gray-300 mb-1">Célközönség</label>
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value as TargetAudience)}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer"
              >
                <option value="everyone" style={{ backgroundColor: cardBg, color: textColor }}>Mindenkinek</option>
                <option value="students" style={{ backgroundColor: cardBg, color: textColor }}>Tanulóknak</option>
                <option value="beginners" style={{ backgroundColor: cardBg, color: textColor }}>Kezdőknek</option>
                <option value="specialists" style={{ backgroundColor: cardBg, color: textColor }}>Szakembereknek</option>
                <option value="instructors" style={{ backgroundColor: cardBg, color: textColor }}>Oktatóknak</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-300 mb-1">Becsült Tanulási Idő (perc)</label>
              <input
                type="number"
                min={5}
                max={300}
                value={estimatedTime}
                onChange={(e) => setEstimatedTime(Number(e.target.value))}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-300 mb-1">Kiemelt Kép URL</label>
              <input
                type="url"
                value={featuredImage}
                onChange={(e) => setFeaturedImage(e.target.value)}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-medium"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-gray-300 mb-1">Címkék (vesszővel elválasztva)</label>
              <input
                type="text"
                value={tagsStr}
                onChange={(e) => setTagsStr(e.target.value)}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-medium"
              />
            </div>

          </div>

          {/* FEJEZETEK SECTION */}
          <div style={{ borderColor: cardBorder }} className="space-y-4 pt-4 border-t">
            <div className="flex items-center justify-between">
              <h4 style={{ color: textColor }} className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                <Layers size={16} style={{ color: badgeTextColor }} /> Tananyag Fejezetek ({chapters.length})
              </h4>
              <button
                type="button"
                onClick={handleAddChapter}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring px-3.5 py-1.5 border"
              >
                <Plus size={14} /> Fejezet Hozzáadása
              </button>
            </div>

            <div className="space-y-4">
              {chapters.map((chap, idx) => (
                <div key={chap.id} style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="border rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold" style={{ color: badgeTextColor }}>{idx + 1}. Fejezet</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveChapter(chap.id)}
                      className="et-focus-ring text-red-400 hover:text-red-300 p-1 cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Fejezet címe..."
                    value={chap.title}
                    onChange={(e) => handleChapterChange(chap.id, 'title', e.target.value)}
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs font-bold"
                  />
                  <textarea
                    rows={2}
                    placeholder="Fejezet rövid összefoglalása..."
                    value={chap.summary}
                    onChange={(e) => handleChapterChange(chap.id, 'summary', e.target.value)}
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs font-medium"
                  />
                  <textarea
                    rows={5}
                    placeholder="Fejezet részletes szakmai tartalma..."
                    value={chap.content}
                    onChange={(e) => handleChapterChange(chap.id, 'content', e.target.value)}
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* FONTOS FOGALMAK SECTION */}
          <div style={{ borderColor: cardBorder }} className="space-y-4 pt-4 border-t">
            <div className="flex items-center justify-between">
              <h4 style={{ color: textColor }} className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
                <Sparkles size={16} style={{ color: badgeTextColor }} /> Fontos Fogalmak ({keyTerms.length})
              </h4>
              <button
                type="button"
                onClick={handleAddKeyTerm}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring px-3.5 py-1.5 border"
              >
                <Plus size={14} /> Fogalom Hozzáadása
              </button>
            </div>

            <div className="space-y-3">
              {keyTerms.map((kt) => (
                <div key={kt.id} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="border rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      placeholder="Fogalom címe (pl. UW Profil)..."
                      value={kt.term}
                      onChange={(e) => handleKeyTermChange(kt.id, 'term', e.target.value)}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-1.5 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveKeyTerm(kt.id)}
                      className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <input
                    type="text"
                    placeholder="Definíció / Magyarázat..."
                    value={kt.definition}
                    onChange={(e) => handleKeyTermChange(kt.id, 'definition', e.target.value)}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3 py-1.5 text-xs font-medium"
                  />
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
                {saving ? 'Mentés...' : 'Tananyag Mentése'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
