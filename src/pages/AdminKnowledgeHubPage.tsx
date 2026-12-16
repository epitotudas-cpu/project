import { useState, useEffect, useCallback, useRef } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Search,
  Edit2,
  Trash2,
  Eye,
  CheckCircle,
  Clock,
  FileText,
  X,
  BookOpen,
  GraduationCap,
  HardHat,
} from 'lucide-react';
import {
  loadKnowledgeItemsForAdmin,
  saveKnowledgeItemsToCloud,
  KnowledgeHubConflictError,
  type EducationalContentItem,
  type EducationalDocument,
} from '../services/knowledgeHubService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';
import { useAuth } from '../contexts/AuthContext';
import SafetyCardsManager from '../components/SafetyCardsManager';

interface AdminKnowledgeHubPageProps {
  initialSearchQuery?: string;
}

export default function AdminKnowledgeHubPage({ initialSearchQuery = '' }: AdminKnowledgeHubPageProps) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin';
  const [hubSection, setHubSection] = useState<'articles' | 'cards'>('cards');
  const toast = useToast();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const { cardBg, cardHighlight, cardBorder, textColor, mutedTextColor } = useAdminTheme();

  const [items, setItems] = useState<EducationalContentItem[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const savingRef = useRef(false);
  const cloudUpdatedAtRef = useRef<string | null>(null);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [sectionFilter, setSectionFilter] = useState<'all' | 'safety' | 'standards'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EducationalContentItem | null>(null);
  const [activeTab, setActiveTab] = useState<'basic' | 'content' | 'media' | 'seo'>('basic');
  const [previewItem, setPreviewItem] = useState<EducationalContentItem | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<EducationalContentItem>>({
    hub_type: 'safety',
    title: '',
    slug: '',
    summary: '',
    content: '',
    important_notes: '',
    practical_examples: '',
    topic: 'Építőipari munkavédelem',
    standard_code: '',
    target_audience: 'all',
    difficulty_level: 'beginner',
    keywords: [],
    tags: [],
    documents: [],
    author: 'ÉpítőTudás Szakértői Csoport',
    status: 'published',
    featured: false,
    sort_order: 1,
    views: 0,
    seo_title: '',
    seo_description: '',
  });

  const [keywordInput, setKeywordInput] = useState('');
  const [docNameInput, setDocNameInput] = useState('');
  const [docUrlInput, setDocUrlInput] = useState('');
  const [docDescInput, setDocDescInput] = useState('');

  const loadFromCloud = useCallback(async () => {
    setLoadingCloud(true);
    setLoadError(null);
    try {
      const res = await loadKnowledgeItemsForAdmin();
      setItems(res.items);
      cloudUpdatedAtRef.current = res.updatedAt;
      setCloudLoaded(true);
      setConflictMessage(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Nem sikerült betölteni a Tudástár felhős adatait.';
      setLoadError(msg);
      setCloudLoaded(false);
    } finally {
      setLoadingCloud(false);
    }
  }, []);

  useEffect(() => {
    void loadFromCloud();
  }, [loadFromCloud]);

  const isMutationBlocked = loadingCloud || !cloudLoaded || Boolean(loadError) || saving;
  const isEditingItemDeleted = Boolean(
    editingItem && cloudLoaded && !items.some((i) => i.id === editingItem.id)
  );

  const handleOpenCreateModal = (hubType: 'safety' | 'standards' = 'safety') => {
    if (isMutationBlocked || savingRef.current) return;
    setConflictMessage(null);
    setEditingItem(null);
    setFormData({
      hub_type: hubType,
      title: '',
      slug: '',
      summary: '',
      content: '',
      important_notes: '',
      practical_examples: '',
      topic: hubType === 'safety' ? 'Egyéni védőeszközök' : 'Munkavédelmi szabványok',
      standard_code: '',
      target_audience: 'all',
      difficulty_level: 'beginner',
      keywords: ['munkavédelem', 'építőipar'],
      tags: ['oktatás'],
      documents: [],
      author: 'ÉpítőTudás Szakértői Csoport',
      status: 'published',
      featured: false,
      sort_order: items.length + 1,
      views: 0,
      seo_title: '',
      seo_description: '',
    });
    setActiveTab('basic');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item: EducationalContentItem) => {
    if (isMutationBlocked || savingRef.current) return;
    setConflictMessage(null);
    setEditingItem(item);
    setFormData({ ...item });
    setActiveTab('basic');
    setIsModalOpen(true);
  };

  const handleDeleteItem = (id: string) => {
    if (isMutationBlocked || savingRef.current) return;
    setConflictMessage(null);
    setConfirmDeleteId(id);
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cloudLoaded || loadError || loadingCloud || savingRef.current) {
      toast.error('A mentés jelenleg nem engedélyezett, amíg a felhős adatok nincsenek betöltve.');
      return;
    }
    if (!formData.title?.trim() || !formData.topic?.trim() || !formData.summary?.trim()) {
      toast.notify('Kérjük, töltse ki a címet, a témakört és a rövid összefoglalót!', 'warning');
      return;
    }

    const generatedSlug =
      formData.slug ||
      formData.title
        .toLowerCase()
        .replace(/[^a-z0-9áéíóöőúüű]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

    const now = new Date().toISOString();
    let updatedList: EducationalContentItem[];

    if (editingItem) {
      if (!items.some((i) => i.id === editingItem.id)) {
        toast.error(
          'Ezt a Tudástár-elemet egy másik adminisztrátor időközben törölte. A törölt elem mentése nem engedélyezett.'
        );
        return;
      }
      updatedList = items.map((i) =>
        i.id === editingItem.id
          ? ({
              ...i,
              ...formData,
              slug: generatedSlug,
              updated_at: now,
            } as EducationalContentItem)
          : i
      );
    } else {
      const newItem: EducationalContentItem = {
        id: `kh-custom-${Date.now()}`,
        hub_type: formData.hub_type || 'safety',
        title: formData.title || '',
        slug: generatedSlug,
        summary: formData.summary || '',
        content: formData.content || '',
        important_notes: formData.important_notes || null,
        practical_examples: formData.practical_examples || null,
        category_id: formData.category_id || null,
        category_name: formData.category_name || null,
        topic: formData.topic || 'Általános témakör',
        standard_code: formData.standard_code || null,
        target_audience: formData.target_audience || 'all',
        difficulty_level: formData.difficulty_level || 'beginner',
        keywords: formData.keywords || [],
        tags: formData.tags || [],
        documents: formData.documents || [],
        related_rule_ids: formData.related_rule_ids || [],
        related_item_ids: formData.related_item_ids || [],
        image_url: formData.image_url || null,
        video_url: formData.video_url || null,
        author: formData.author || 'Adminisztrátor',
        status: formData.status || 'published',
        featured: formData.featured || false,
        sort_order: formData.sort_order || 1,
        views: formData.views || 0,
        seo_title: formData.seo_title || null,
        seo_description: formData.seo_description || null,
        created_at: now,
        updated_at: now,
      };
      updatedList = [newItem, ...items];
    }

    savingRef.current = true;
    setSaving(true);
    setConflictMessage(null);
    try {
      const saved = await saveKnowledgeItemsToCloud(updatedList, cloudUpdatedAtRef.current);
      cloudUpdatedAtRef.current = saved.updatedAt;
      setItems(saved.items);
      setIsModalOpen(false);
      toast.success('Tudástár tartalom sikeresen mentve a felhőbe.');
    } catch (err) {
      if (err instanceof KnowledgeHubConflictError) {
        setConflictMessage(err.message);
        toast.error(err.message);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Hiba történt a Tudástár mentésekor.';
        toast.error(msg);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleAddKeyword = () => {
    if (!keywordInput.trim()) return;
    const kw = keywordInput.trim();
    if (!formData.keywords?.includes(kw)) {
      setFormData({ ...formData, keywords: [...(formData.keywords || []), kw] });
    }
    setKeywordInput('');
  };

  const handleRemoveKeyword = (kw: string) => {
    setFormData({
      ...formData,
      keywords: formData.keywords?.filter((k) => k !== kw),
    });
  };

  const handleAddDocument = () => {
    if (!docNameInput.trim() || !docUrlInput.trim()) {
      toast.notify('Kérjük, adja meg a dokumentum nevét és a fájl URL-jét!', 'warning');
      return;
    }
    const newDoc: EducationalDocument = {
      id: `doc-${Date.now()}`,
      name: docNameInput.trim(),
      file_url: docUrlInput.trim(),
      file_type: docUrlInput.endsWith('.pdf') ? 'pdf' : 'doc',
      description: docDescInput.trim() || undefined,
    };
    setFormData({
      ...formData,
      documents: [...(formData.documents || []), newDoc],
    });
    setDocNameInput('');
    setDocUrlInput('');
    setDocDescInput('');
  };

  const handleRemoveDocument = (docId: string) => {
    setFormData({
      ...formData,
      documents: formData.documents?.filter((d) => d.id !== docId),
    });
  };

  // Filtered Items for Table
  const filteredItems = items.filter((item) => {
    const matchesSection = sectionFilter === 'all' || item.hub_type === sectionFilter;
    const matchesStatus = statusFilter === 'all' || item.status === statusFilter;
    const q = searchQuery.toLowerCase().trim();
    const matchesQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      (item.standard_code && item.standard_code.toLowerCase().includes(q)) ||
      item.topic.toLowerCase().includes(q);

    return matchesSection && matchesStatus && matchesQuery;
  });

  return (
    <div style={{ color: textColor }} className="space-y-6">
      {/* Header Bar */}
      <AdminPageHeader
        title="Munkavédelem & Szabályok, Szabványok Kezelése"
        description="Hivatalos munkavédelmi kártyák, oktatási tartalmak, témakörök és szabványismertetők adminisztrációja."
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          hubSection === 'articles' ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleOpenCreateModal('safety')}
                disabled={isMutationBlocked}
                className="et-admin-btn-secondary et-focus-ring px-4 py-2.5 text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ShieldAlert size={15} className="text-amber-400" /> Új Munkavédelmi Tartalom
              </button>
              <button
                type="button"
                onClick={() => handleOpenCreateModal('standards')}
                disabled={isMutationBlocked}
                className="et-admin-btn-primary et-focus-ring px-5 py-2.5 text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <ShieldCheck size={15} /> Új Szabvány / Szabály
              </button>
            </div>
          ) : undefined
        }
      />

      {/* Top-level Section Switcher */}
      <div
        style={{ borderColor: cardBorder }}
        className="et-admin-glass inline-flex flex-wrap p-1.5 rounded-2xl border gap-1.5"
      >
        <button
          type="button"
          onClick={() => setHubSection('cards')}
          className={`et-focus-ring px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
            hubSection === 'cards' ? 'et-admin-btn-primary shadow-sm' : 'et-admin-muted hover:text-white hover:bg-white/5'
          }`}
        >
          <ShieldCheck size={15} /> Hivatalos Munkavédelmi Kártyák
        </button>
        <button
          type="button"
          onClick={() => setHubSection('articles')}
          className={`et-focus-ring px-4 py-2 rounded-xl text-xs font-extrabold transition-all flex items-center gap-2 cursor-pointer ${
            hubSection === 'articles' ? 'et-admin-btn-primary shadow-sm' : 'et-admin-muted hover:text-white hover:bg-white/5'
          }`}
        >
          <BookOpen size={15} /> Oktatási Tartalmak &amp; Szabványok ({items.length})
        </button>
      </div>

      {hubSection === 'cards' ? (
        <SafetyCardsManager isAdmin={isAdmin} />
      ) : (
        <>

      {loadingCloud && (
        <div style={{ borderColor: cardBorder, color: mutedTextColor }} className="et-admin-glass p-4 rounded-2xl border text-xs font-medium">
          Tudástár felhős adatainak betöltése... (A szerkesztés és mentés a betöltés végéig zárolva van.)
        </div>
      )}

      {loadError && (
        <div className="p-4 rounded-2xl border border-red-500/40 bg-red-500/10 text-xs text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>
            <strong>Felhőbetöltési hiba:</strong> {loadError} (Adatvesztés megelőzése érdekében a szerkesztés és mentés tiltva van.)
          </span>
          <button
            type="button"
            onClick={() => void loadFromCloud()}
            disabled={loadingCloud}
            className="et-focus-ring px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 font-bold text-xs text-white cursor-pointer shrink-0"
          >
            Újrapróbálás
          </button>
        </div>
      )}

      {conflictMessage && !isModalOpen && (
        <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>{conflictMessage}</span>
          <button
            type="button"
            onClick={() => void loadFromCloud()}
            disabled={loadingCloud}
            className="et-focus-ring px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 font-bold text-xs text-white cursor-pointer shrink-0"
          >
            Friss adatok betöltése
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div style={{ borderColor: cardBorder }} className="et-admin-glass p-4 rounded-2xl border flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 w-full">
          <Search size={16} style={{ color: mutedTextColor }} className="absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Keresés cím, témakör vagy szabványszám alapján..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="et-admin-input et-focus-ring w-full pl-9 pr-4 py-2 text-xs font-medium"
          />
        </div>

        {/* Section & Status Filters */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Section Filter */}
          <div style={{ borderColor: cardBorder }} className="flex items-center p-1 rounded-xl text-xs font-bold border bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setSectionFilter('all')}
              style={{
                backgroundColor: sectionFilter === 'all' ? cardHighlight : 'transparent',
                color: sectionFilter === 'all' ? '#000000' : textColor,
              }}
              className="et-focus-ring px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Összes modul
            </button>
            <button
              type="button"
              onClick={() => setSectionFilter('safety')}
              style={{
                backgroundColor: sectionFilter === 'safety' ? `${cardHighlight}33` : 'transparent',
                color: sectionFilter === 'safety' ? cardHighlight : textColor,
              }}
              className="et-focus-ring px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Munkavédelem
            </button>
            <button
              type="button"
              onClick={() => setSectionFilter('standards')}
              style={{
                backgroundColor: sectionFilter === 'standards' ? `${cardHighlight}33` : 'transparent',
                color: sectionFilter === 'standards' ? cardHighlight : textColor,
              }}
              className="et-focus-ring px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Szabályok, szabványok
            </button>
          </div>

          {/* Status Filter */}
          <div style={{ borderColor: cardBorder }} className="flex items-center p-1 rounded-xl text-xs font-bold border bg-white/[0.03]">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              style={{
                backgroundColor: statusFilter === 'all' ? cardHighlight : 'transparent',
                color: statusFilter === 'all' ? '#000000' : textColor,
              }}
              className="et-focus-ring px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Összes státusz
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('published')}
              className={`et-focus-ring px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                statusFilter === 'published' ? 'bg-emerald-500/30 text-emerald-300 font-extrabold' : 'text-emerald-400'
              }`}
            >
              Publikált
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('draft')}
              className={`et-focus-ring px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                statusFilter === 'draft' ? 'bg-amber-500/30 text-amber-300 font-extrabold' : 'text-amber-400'
              }`}
            >
              Piszkozat
            </button>
          </div>
        </div>
      </div>

      {/* Table Container */}
      <div className="et-admin-table-wrap">
        <div className="overflow-x-auto">
          <table className="et-admin-table w-full text-left border-collapse text-xs">
            <thead>
              <tr style={{ borderColor: cardBorder, color: mutedTextColor }} className="border-b font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4">Modul / Típus</th>
                <th className="py-3.5 px-4">Cím &amp; Témakör</th>
                <th className="py-3.5 px-4">Célközönség</th>
                <th className="py-3.5 px-4">Dokumentumok</th>
                <th className="py-3.5 px-4">Státusz</th>
                <th className="py-3.5 px-4 text-right">Műveletek</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6">
                    <AdminEmptyState
                      icon={<BookOpen size={24} />}
                      title="Nincs találat"
                      description="Nincs a keresési vagy szűrési feltételeknek megfelelő oktatási tartalom."
                      cardBorder={cardBorder}
                      cardHighlight={cardHighlight}
                      textColor={textColor}
                      mutedTextColor={mutedTextColor}
                    />
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-white/5 transition-colors">
                  <td className="py-3.5 px-4">
                    {item.hub_type === 'safety' ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold rounded-lg text-[11px]">
                        <ShieldAlert size={12} /> Munkavédelem
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold rounded-lg text-[11px]">
                        <ShieldCheck size={12} /> Szabvány
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="space-y-0.5 max-w-md">
                      <span style={{ color: textColor }} className="font-bold block truncate">{item.title}</span>
                      <div className="flex items-center gap-2 text-[11px]" style={{ color: mutedTextColor }}>
                        <span className="font-medium">{item.topic}</span>
                        {item.standard_code && (
                          <span style={{ borderColor: cardBorder }} className="font-mono border bg-white/[0.04] px-1.5 py-0.5 rounded text-amber-300">
                            {item.standard_code}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    {item.target_audience === 'students' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-500/20 text-blue-300 border border-blue-500/30 font-bold rounded text-[10px]">
                        <GraduationCap size={11} /> Tanuló
                      </span>
                    ) : item.target_audience === 'professionals' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-white/10 text-slate-200 border border-white/15 font-bold rounded text-[10px]">
                        <HardHat size={11} /> Szakember
                      </span>
                    ) : (
                      <span style={{ color: mutedTextColor }} className="text-[11px]">Mindenki</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    {item.documents && item.documents.length > 0 ? (
                      <span style={{ color: cardHighlight }} className="inline-flex items-center gap-1 font-bold text-[11px]">
                        <FileText size={13} /> {item.documents.length} db PDF
                      </span>
                    ) : (
                      <span style={{ color: mutedTextColor }} className="text-[11px]">Nincs</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    {item.status === 'published' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-300 font-bold text-[11px]">
                        <CheckCircle size={13} /> Publikált
                      </span>
                    ) : item.status === 'draft' ? (
                      <span className="inline-flex items-center gap-1 text-amber-300 font-bold text-[11px]">
                        <Clock size={13} /> Piszkozat
                      </span>
                    ) : (
                      <span style={{ color: mutedTextColor }} className="text-[11px]">Archivált</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="et-admin-btn-secondary et-focus-ring !p-1.5 rounded-lg cursor-pointer"
                        title="Előnézet"
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(item)}
                        disabled={isMutationBlocked}
                        className="et-admin-btn-secondary et-focus-ring !p-1.5 rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Szerkesztés"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        disabled={isMutationBlocked}
                        className="et-admin-btn-danger et-focus-ring !p-1.5 rounded-lg cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title="Törlés"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── CREATE / EDIT MODAL ── */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal rounded-3xl border max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl relative flex flex-col">
            {/* Header */}
            <div style={{ borderColor: cardBorder }} className="p-6 rounded-t-3xl sticky top-0 z-10 flex items-center justify-between border-b bg-white/[0.03] backdrop-blur-md">
              <h2 style={{ color: textColor }} className="text-lg font-black flex items-center gap-2">
                {formData.hub_type === 'safety' ? <ShieldAlert size={18} style={{ color: cardHighlight }} /> : <ShieldCheck size={18} style={{ color: cardHighlight }} />}
                {editingItem ? 'Oktatási Tartalom Szerkesztése' : 'Új Oktatási Tartalom / Szabvány Felvitele'}
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="et-focus-ring p-1.5 text-gray-400 hover:text-white rounded-full transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Subnav Tabs */}
            <div style={{ borderColor: cardBorder }} className="flex border-b px-6 pt-3 gap-2 bg-white/[0.02] overflow-x-auto">
              {[
                { id: 'basic', label: 'Alapadatok' },
                { id: 'content', label: 'Tartalom & Leírás' },
                { id: 'media', label: 'Média & Dokumentumok' },
                { id: 'seo', label: 'SEO' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id as typeof activeTab)}
                  style={{
                    backgroundColor: activeTab === t.id ? 'rgba(255,255,255,0.06)' : 'transparent',
                    color: activeTab === t.id ? cardHighlight : textColor,
                    borderColor: activeTab === t.id ? cardHighlight : 'transparent',
                  }}
                  className="et-focus-ring px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer shrink-0 rounded-t-lg"
                >
                  {t.label}
                </button>
              ))}
            </div>


            {/* Form Form */}
            <form onSubmit={handleSaveForm} className="p-6 space-y-5 text-xs">
              {/* TAB 1: BASIC INFO */}
              {activeTab === 'basic' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Modul Típusa</label>
                      <select
                        value={formData.hub_type}
                        onChange={(e) => setFormData({ ...formData, hub_type: e.target.value as typeof formData.hub_type })}
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        <option value="safety" style={{ backgroundColor: cardBg, color: textColor }}>Munkavédelem</option>
                        <option value="standards" style={{ backgroundColor: cardBg, color: textColor }}>Szabályok, szabványok</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Státusz</label>
                      <select
                        value={formData.status}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value as typeof formData.status })}
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        <option value="published" style={{ backgroundColor: cardBg, color: textColor }}>Publikált</option>
                        <option value="draft" style={{ backgroundColor: cardBg, color: textColor }}>Piszkozat</option>
                        <option value="archived" style={{ backgroundColor: cardBg, color: textColor }}>Archivált</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Cím / Megnevezés *</label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                      placeholder="pl. Magasban végzett munka és állványozási biztonság"
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-bold"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Témakör *</label>
                      <input
                        type="text"
                        value={formData.topic}
                        onChange={(e) => setFormData({ ...formData, topic: e.target.value })}
                        placeholder="pl. Egyéni védőeszközök"
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium"
                      />
                    </div>

                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Szabványszám / Jogszabály hivatkozás</label>
                      <input
                        type="text"
                        value={formData.standard_code || ''}
                        onChange={(e) => setFormData({ ...formData, standard_code: e.target.value })}
                        placeholder="pl. MSZ EN 361:2002"
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Célközönség</label>
                      <select
                        value={formData.target_audience}
                        onChange={(e) => setFormData({ ...formData, target_audience: e.target.value as typeof formData.target_audience })}
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        <option value="all" style={{ backgroundColor: cardBg, color: textColor }}>Mindenki (Tanuló &amp; Szakember)</option>
                        <option value="students" style={{ backgroundColor: cardBg, color: textColor }}>Kifejezetten tanulók részére</option>
                        <option value="professionals" style={{ backgroundColor: cardBg, color: textColor }}>Tapasztalt szakembereknek</option>
                      </select>
                    </div>

                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Szerző / Forrás</label>
                      <input
                        type="text"
                        value={formData.author}
                        onChange={(e) => setFormData({ ...formData, author: e.target.value })}
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: CONTENT */}
              {activeTab === 'content' && (
                <div className="space-y-4">
                  <div>
                    <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Rövid Összefoglaló *</label>
                    <textarea
                      rows={3}
                      value={formData.summary}
                      onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                      placeholder="Néhány mondatos áttekintés a kártyás nézethez..."
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Részletes Oktatási Tartalom (Markdown / HTML)</label>
                    <textarea
                      rows={8}
                      value={formData.content}
                      onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                      placeholder="Teljes leírás, alcímekkel és részletes magyarázattal..."
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-amber-400 block mb-1 flex items-center gap-1">
                      <ShieldAlert size={14} /> Fontos Munkavédelmi Figyelmeztetés (Kiemelt kártya)
                    </label>
                    <textarea
                      rows={2}
                      value={formData.important_notes || ''}
                      onChange={(e) => setFormData({ ...formData, important_notes: e.target.value })}
                      placeholder="Kiemelt figyelmeztetés..."
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-blue-400 block mb-1 flex items-center gap-1">
                      <BookOpen size={14} /> Gyakorlati Példa / Esettanulmány (Kék kártya)
                    </label>
                    <textarea
                      rows={2}
                      value={formData.practical_examples || ''}
                      onChange={(e) => setFormData({ ...formData, practical_examples: e.target.value })}
                      placeholder="Gyakorlati szemléltető példa vagy esettanulmány..."
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium"
                    />
                  </div>
                </div>
              )}

              {/* TAB 3: MEDIA & DOCUMENTS */}
              {activeTab === 'media' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Kiemelt Kép URL</label>
                      <input
                        type="text"
                        value={formData.image_url || ''}
                        onChange={(e) => setFormData({ ...formData, image_url: e.target.value })}
                        placeholder="https://..."
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs"
                      />
                    </div>

                    <div>
                      <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Beágyazott Videó URL</label>
                      <input
                        type="text"
                        value={formData.video_url || ''}
                        onChange={(e) => setFormData({ ...formData, video_url: e.target.value })}
                        placeholder="https://www.youtube.com/..."
                        className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  {/* Attached Documents Section */}
                  <div style={{ borderColor: cardBorder }} className="border-t pt-4 space-y-3">
                    <h4 style={{ color: textColor }} className="font-extrabold flex items-center gap-1.5">
                      <FileText size={15} style={{ color: cardHighlight }} /> Csatolt PDF Dokumentumok Kezelése
                    </h4>

                    {formData.documents && formData.documents.length > 0 && (
                      <div className="space-y-2">
                        {formData.documents.map((d) => (
                          <div key={d.id} style={{ borderColor: cardBorder }} className="border bg-white/[0.03] rounded-xl p-3 flex items-center justify-between">
                            <div>
                              <span style={{ color: textColor }} className="font-bold block">{d.name}</span>
                              <span style={{ color: mutedTextColor }} className="text-[11px] font-mono">{d.file_url}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveDocument(d.id)}
                              className="et-admin-btn-danger et-focus-ring !p-1.5 rounded-lg cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ borderColor: cardBorder }} className="p-3.5 rounded-2xl border bg-white/[0.03] space-y-2">
                      <span style={{ color: mutedTextColor }} className="font-bold block text-[11px]">Új Dokumentum Csatolása</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="text"
                          placeholder="Dokumentum neve (pl. Állványozási_Csekklista.pdf)"
                          value={docNameInput}
                          onChange={(e) => setDocNameInput(e.target.value)}
                          className="et-admin-input et-focus-ring px-3 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Fájl URL (pl. /docs/allvanyozas.pdf)"
                          value={docUrlInput}
                          onChange={(e) => setDocUrlInput(e.target.value)}
                          className="et-admin-input et-focus-ring px-3 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddDocument}
                        className="et-admin-btn-primary et-focus-ring px-3.5 py-1.5 text-xs cursor-pointer"
                      >
                        Csatolás
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: SEO & KEYWORDS */}
              {activeTab === 'seo' && (
                <div className="space-y-4">
                  <div>
                    <label style={{ color: mutedTextColor }} className="font-bold block mb-1">SEO Cím (Title)</label>
                    <input
                      type="text"
                      value={formData.seo_title || ''}
                      onChange={(e) => setFormData({ ...formData, seo_title: e.target.value })}
                      placeholder="pl. Munkavédelem és Egyéni Védőeszközök | ÉpítőTudás"
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <label style={{ color: mutedTextColor }} className="font-bold block mb-1">SEO Leírás (Meta Description)</label>
                    <textarea
                      rows={3}
                      value={formData.seo_description || ''}
                      onChange={(e) => setFormData({ ...formData, seo_description: e.target.value })}
                      placeholder="Google keresőben megjelenő leírás..."
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  {/* Keywords */}
                  <div>
                    <label style={{ color: mutedTextColor }} className="font-bold block mb-1">Kulcsszavak</label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {formData.keywords?.map((kw) => (
                        <span key={kw} style={{ borderColor: cardBorder, color: cardHighlight }} className="px-2.5 py-1 border bg-white/[0.04] font-bold rounded-lg text-[11px] flex items-center gap-1.5">
                          #{kw}
                          <button type="button" onClick={() => handleRemoveKeyword(kw)} className="et-focus-ring hover:text-red-400 cursor-pointer">
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Új kulcsszó hozzáadása..."
                        value={keywordInput}
                        onChange={(e) => setKeywordInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                            e.preventDefault();
                            handleAddKeyword();
                          }
                        }}
                        className="et-admin-input et-focus-ring px-3 py-1.5 text-xs flex-1 font-medium"
                      />
                      <button
                        type="button"
                        onClick={handleAddKeyword}
                        className="et-admin-btn-secondary et-focus-ring px-3.5 py-1.5 text-xs cursor-pointer"
                      >
                        Hozzáadás
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {isEditingItemDeleted && (
                <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-200">
                  <strong>Az elem időközben törölve lett:</strong> Ezt a Tudástár-elemet egy másik adminisztrátor törölte a felhőből. A szerkesztett adatok itt megmaradnak, amíg bezárod a modalt, de a törölt elem nem menthető vissza.
                </div>
              )}

              {conflictMessage && (
                <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span>{conflictMessage}</span>
                  <button
                    type="button"
                    onClick={() => void loadFromCloud()}
                    disabled={loadingCloud || saving}
                    className="et-focus-ring px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 font-bold text-xs text-white cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    Friss adatok betöltése
                  </button>
                </div>
              )}

              {/* Submit Buttons */}
              <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                  className="et-admin-btn-secondary et-focus-ring px-4 py-2 text-xs cursor-pointer disabled:opacity-50"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  disabled={isMutationBlocked || isEditingItemDeleted}
                  className="et-admin-btn-primary et-focus-ring px-5 py-2.5 text-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? 'Mentés...' : 'Mentés & Publikálás'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── LIVE PREVIEW MODAL ── */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal rounded-3xl border max-w-3xl w-full max-h-[85vh] overflow-y-auto shadow-2xl relative p-6 space-y-4">
            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-3">
              <span className="font-extrabold text-xs flex items-center gap-1.5" style={{ color: cardHighlight }}>
                <Eye size={15} /> Élő Előnézet (Admin Preview)
              </span>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="et-focus-ring p-1 text-gray-400 hover:text-white rounded-full cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <h2 style={{ color: textColor }} className="text-xl font-bold">{previewItem.title}</h2>
              <p style={{ borderColor: cardBorder, color: textColor }} className="leading-relaxed font-medium p-3 rounded-xl border bg-white/[0.03] shadow-xs">
                {previewItem.summary}
              </p>
              <div style={{ color: textColor }} className="prose prose-invert text-xs whitespace-pre-line">{previewItem.content}</div>
            </div>
            <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="et-admin-btn-primary et-focus-ring px-4 py-2 text-xs cursor-pointer"
              >
                Bezárás
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Oktatási tartalom törlése"
        message="Biztosan törölni szeretné ezt az oktatási tartalmat?"
        confirmLabel={saving ? 'Törlés...' : 'Törlés'}
        destructive
        onConfirm={async () => {
          if (!confirmDeleteId || !cloudLoaded || loadError || loadingCloud || savingRef.current) return;
          const updated = items.filter((i) => i.id !== confirmDeleteId);
          savingRef.current = true;
          setSaving(true);
          setConflictMessage(null);
          try {
            const saved = await saveKnowledgeItemsToCloud(updated, cloudUpdatedAtRef.current);
            cloudUpdatedAtRef.current = saved.updatedAt;
            setItems(saved.items);
            setConfirmDeleteId(null);
            toast.success('Oktatási tartalom törölve.');
          } catch (err) {
            if (err instanceof KnowledgeHubConflictError) {
              setConflictMessage(err.message);
              setConfirmDeleteId(null);
              toast.error(err.message);
            } else {
              const msg =
                err instanceof Error && err.message
                  ? err.message
                  : 'Hiba történt a törlés során.';
              toast.error(msg);
            }
          } finally {
            savingRef.current = false;
            setSaving(false);
          }
        }}
        onCancel={() => {
          if (!saving) setConfirmDeleteId(null);
        }}
      />
        </>
      )}
    </div>
  );
}
