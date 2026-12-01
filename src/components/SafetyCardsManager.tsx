import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Search,
  Edit2,
  Trash2,
  Plus,
  X,
  Lock,
  Users,
  GraduationCap,
  RefreshCw,
  Save,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import {
  loadSafetyCardsForAdmin,
  saveSafetyCardsToCloud,
  checkCanEditSafetyCards,
  loadSafetyCardAccessConfig,
  saveSafetyCardAccessConfig,
  loadSafetyCardAccessCandidates,
  KnowledgeHubConflictError,
  type SafetyCardItem,
  type SafetyCardAccessConfig,
  type SafetyCardEditorCandidate,
  type SafetyCardSchoolCandidate,
} from '../services/knowledgeHubService';
import type { SafetyCardLegalSource } from '../data/safetyCardsData';
import { useSiteSettings, adjustColorBrightness, getContrastTextColor } from '../services/siteSettingsService';
import ConfirmDialog from './ConfirmDialog';
import { useToast } from './ToastProvider';

const CARD_TYPE_OPTIONS = [
  'A) MUNKAVÉDELMI FOGALOM',
  'B) MUNKAVÉDELMI SZEMÉLY / SZEREPKÖR',
  'C) MUNKAVÉDELMI SZABÁLY',
  'D) MUNKAVÉDELMI KÖTELEZETTSÉG',
  'E) TILALOM / KORLÁTOZÁS',
];

interface SafetyCardsManagerProps {
  isAdmin?: boolean;
}

function createEmptyCard(): SafetyCardItem {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: `card-safe-${Date.now()}`,
    title: '',
    type: 'C) MUNKAVÉDELMI SZABÁLY',
    summary: '',
    danger: '',
    required_action: '',
    prohibited_action: '',
    why_it_matters: '',
    when_applicable: '',
    practical_example: '',
    legal_sources: [],
    source_checked_at: today,
    target_audience: ['munkavállaló', 'szakember'],
    confidence: 'magas',
  };
}

export default function SafetyCardsManager({ isAdmin = false }: SafetyCardsManagerProps) {
  const toast = useToast();
  const siteSettings = useSiteSettings();
  const cardBg = siteSettings.adminCardBgColor || '#111111';
  const cardHighlight = siteSettings.adminCardHighlightColor || siteSettings.adminAccentColor || '#FFC400';
  const cardBorder = adjustColorBrightness(cardBg, 12);
  const inputBg = adjustColorBrightness(cardBg, -4);
  const textColor = getContrastTextColor(cardBg);
  const inputTextColor = getContrastTextColor(inputBg);

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const [subView, setSubView] = useState<'cards' | 'access'>('cards');

  // Permission state (DB-enforced via can_edit_safety_cards RPC)
  const [checkingPermission, setCheckingPermission] = useState(true);
  const [canEditCards, setCanEditCards] = useState(false);

  // Cards cloud state
  const [cards, setCards] = useState<SafetyCardItem[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(true);
  const [cloudLoaded, setCloudLoaded] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const savingRef = useRef(false);
  const cloudUpdatedAtRef = useRef<string | null>(null);

  // Filtering
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');

  // Card modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<SafetyCardItem | null>(null);
  const [formData, setFormData] = useState<SafetyCardItem>(() => createEmptyCard());
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Legal source draft inputs
  const [srcName, setSrcName] = useState('');
  const [srcSection, setSrcSection] = useState('');
  const [srcUrl, setSrcUrl] = useState('');
  const [srcStatus, setSrcStatus] = useState('hatályos');

  // Admin-only access control state
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [accessError, setAccessError] = useState<string | null>(null);
  const [accessSaving, setAccessSaving] = useState(false);
  const [accessConflict, setAccessConflict] = useState<string | null>(null);
  const accessUpdatedAtRef = useRef<string | null>(null);
  const [accessConfig, setAccessConfig] = useState<SafetyCardAccessConfig>({
    editor_user_ids: [],
    school_partner_ids: [],
  });
  const [editorCandidates, setEditorCandidates] = useState<SafetyCardEditorCandidate[]>([]);
  const [schoolCandidates, setSchoolCandidates] = useState<SafetyCardSchoolCandidate[]>([]);
  const [editorSearch, setEditorSearch] = useState('');
  const [schoolSearch, setSchoolSearch] = useState('');

  const loadCardsFromCloud = useCallback(async () => {
    setLoadingCloud(true);
    setLoadError(null);
    try {
      const [permAllowed, res] = await Promise.all([
        checkCanEditSafetyCards(),
        loadSafetyCardsForAdmin(),
      ]);
      setCanEditCards(permAllowed);
      setCards(res.cards);
      setIsNewRecord(res.isNewRecord);
      cloudUpdatedAtRef.current = res.updatedAt;
      setCloudLoaded(true);
      setConflictMessage(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Nem sikerült betölteni a hivatalos munkavédelmi kártyákat.';
      setLoadError(msg);
      setCloudLoaded(false);
    } finally {
      setCheckingPermission(false);
      setLoadingCloud(false);
    }
  }, []);

  const loadAccessManagement = useCallback(async () => {
    if (!isAdmin) return;
    setAccessLoading(true);
    setAccessError(null);
    try {
      const [configRes, candidatesRes] = await Promise.all([
        loadSafetyCardAccessConfig(),
        loadSafetyCardAccessCandidates(),
      ]);
      setAccessConfig(configRes.config);
      accessUpdatedAtRef.current = configRes.updatedAt;
      setEditorCandidates(candidatesRes.editors);
      setSchoolCandidates(candidatesRes.schools);
      setAccessLoaded(true);
      setAccessConflict(null);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Nem sikerült betölteni a jogosultsági beállításokat.';
      setAccessError(msg);
      setAccessLoaded(false);
    } finally {
      setAccessLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadCardsFromCloud();
  }, [loadCardsFromCloud]);

  useEffect(() => {
    if (isAdmin && subView === 'access' && !accessLoaded && !accessLoading) {
      void loadAccessManagement();
    }
  }, [isAdmin, subView, accessLoaded, accessLoading, loadAccessManagement]);

  const isMutationBlocked =
    checkingPermission || !canEditCards || loadingCloud || !cloudLoaded || Boolean(loadError) || saving;

  const isEditingCardDeleted = Boolean(
    isModalOpen && editingCard && !cards.some((c) => c.id === editingCard.id)
  );

  const availableTypes = useMemo(() => {
    const set = new Set<string>(CARD_TYPE_OPTIONS);
    cards.forEach((c) => {
      if (c.type) set.add(c.type);
    });
    return Array.from(set);
  }, [cards]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return cards.filter((card) => {
      const matchesType = typeFilter === 'all' || card.type === typeFilter;
      const matchesQuery =
        !q ||
        card.title.toLowerCase().includes(q) ||
        card.summary.toLowerCase().includes(q) ||
        card.id.toLowerCase().includes(q) ||
        card.legal_sources.some((s) => s.name.toLowerCase().includes(q));
      return matchesType && matchesQuery;
    });
  }, [cards, searchQuery, typeFilter]);

  const handleOpenCreateModal = () => {
    if (isMutationBlocked) return;
    setEditingCard(null);
    setFormData(createEmptyCard());
    setSrcName('');
    setSrcSection('');
    setSrcUrl('');
    setSrcStatus('hatályos');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (card: SafetyCardItem) => {
    setEditingCard(card);
    setFormData({
      ...card,
      legal_sources: Array.isArray(card.legal_sources) ? card.legal_sources.map((s) => ({ ...s })) : [],
      target_audience: Array.isArray(card.target_audience) ? [...card.target_audience] : ['munkavállaló'],
    });
    setSrcName('');
    setSrcSection('');
    setSrcUrl('');
    setSrcStatus('hatályos');
    setIsModalOpen(true);
  };

  const handleAddLegalSource = () => {
    if (!srcName.trim()) return;
    const newSource: SafetyCardLegalSource = {
      name: srcName.trim(),
      section: srcSection.trim(),
      url: srcUrl.trim(),
      status: srcStatus.trim() || 'hatályos',
    };
    setFormData((prev) => ({
      ...prev,
      legal_sources: [...prev.legal_sources, newSource],
    }));
    setSrcName('');
    setSrcSection('');
    setSrcUrl('');
    setSrcStatus('hatályos');
  };

  const handleRemoveLegalSource = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      legal_sources: prev.legal_sources.filter((_, idx) => idx !== index),
    }));
  };

  const handleToggleAudience = (aud: 'munkavállaló' | 'szakember') => {
    setFormData((prev) => {
      const exists = prev.target_audience.includes(aud);
      const next = exists
        ? prev.target_audience.filter((a) => a !== aud)
        : [...prev.target_audience, aud];
      return {
        ...prev,
        target_audience: next.length > 0 ? next : [aud],
      };
    });
  };

  const handleSaveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isMutationBlocked || savingRef.current) return;
    if (!formData.title.trim()) {
      toast.error('A kártya címe kötelező!');
      return;
    }

    if (editingCard && !cards.some((c) => c.id === editingCard.id)) {
      toast.error('Ez a munkavédelmi kártya időközben törölve lett a felhőből.');
      return;
    }

    const normalizedCard: SafetyCardItem = {
      ...formData,
      id: editingCard ? editingCard.id : formData.id.trim() || `card-safe-${Date.now()}`,
      title: formData.title.trim(),
      type: formData.type.trim() || 'C) MUNKAVÉDELMI SZABÁLY',
      summary: formData.summary.trim(),
      danger: formData.danger.trim(),
      required_action: formData.required_action.trim(),
      prohibited_action: formData.prohibited_action.trim(),
      why_it_matters: formData.why_it_matters.trim(),
      when_applicable: formData.when_applicable.trim(),
      practical_example: formData.practical_example.trim(),
      source_checked_at: formData.source_checked_at.trim() || new Date().toISOString().slice(0, 10),
    };

    const updatedCards = editingCard
      ? cards.map((c) => (c.id === editingCard.id ? normalizedCard : c))
      : [normalizedCard, ...cards];

    savingRef.current = true;
    setSaving(true);
    setConflictMessage(null);

    try {
      const saved = await saveSafetyCardsToCloud(updatedCards, cloudUpdatedAtRef.current);
      cloudUpdatedAtRef.current = saved.updatedAt;
      setCards(saved.cards);
      setIsNewRecord(false);
      setIsModalOpen(false);
      toast.success(editingCard ? 'Munkavédelmi kártya frissítve a felhőben.' : 'Új munkavédelmi kártya létrehozva a felhőben.');
    } catch (err) {
      if (err instanceof KnowledgeHubConflictError) {
        setConflictMessage(err.message);
        toast.error(err.message);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Hiba történt a munkavédelmi kártya mentése során.';
        toast.error(msg);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteId || isMutationBlocked || savingRef.current) return;
    const updatedCards = cards.filter((c) => c.id !== confirmDeleteId);
    savingRef.current = true;
    setSaving(true);
    setConflictMessage(null);

    try {
      const saved = await saveSafetyCardsToCloud(updatedCards, cloudUpdatedAtRef.current);
      cloudUpdatedAtRef.current = saved.updatedAt;
      setCards(saved.cards);
      setIsNewRecord(false);
      setConfirmDeleteId(null);
      toast.success('Munkavédelmi kártya törölve a felhőből.');
    } catch (err) {
      if (err instanceof KnowledgeHubConflictError) {
        setConflictMessage(err.message);
        setConfirmDeleteId(null);
        toast.error(err.message);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Hiba történt a kártya törlése során.';
        toast.error(msg);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleToggleEditorId = (editorId: string) => {
    setAccessConfig((prev) => {
      const exists = prev.editor_user_ids.includes(editorId);
      return {
        ...prev,
        editor_user_ids: exists
          ? prev.editor_user_ids.filter((id) => id !== editorId)
          : [...prev.editor_user_ids, editorId],
      };
    });
  };

  const handleToggleSchoolId = (schoolId: string) => {
    setAccessConfig((prev) => {
      const exists = prev.school_partner_ids.includes(schoolId);
      return {
        ...prev,
        school_partner_ids: exists
          ? prev.school_partner_ids.filter((id) => id !== schoolId)
          : [...prev.school_partner_ids, schoolId],
      };
    });
  };

  const handleSaveAccessConfig = async () => {
    if (!isAdmin || accessSaving || accessLoading || !accessLoaded) return;
    setAccessSaving(true);
    setAccessConflict(null);
    try {
      const saved = await saveSafetyCardAccessConfig(accessConfig, accessUpdatedAtRef.current);
      accessUpdatedAtRef.current = saved.updatedAt;
      setAccessConfig(saved.config);
      toast.success('Munkavédelmi kártya szerkesztési jogosultságok elmentve.');
    } catch (err) {
      if (err instanceof KnowledgeHubConflictError) {
        setAccessConflict(err.message);
        toast.error(err.message);
      } else {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Hiba történt a jogosultságok mentése során.';
        toast.error(msg);
      }
    } finally {
      setAccessSaving(false);
    }
  };

  const filteredEditors = useMemo(() => {
    const q = editorSearch.toLowerCase().trim();
    return editorCandidates.filter((ed) => {
      if (!q) return true;
      return (
        (ed.full_name || '').toLowerCase().includes(q) ||
        (ed.email || '').toLowerCase().includes(q) ||
        ed.id.toLowerCase().includes(q)
      );
    });
  }, [editorCandidates, editorSearch]);

  const filteredSchools = useMemo(() => {
    const q = schoolSearch.toLowerCase().trim();
    return schoolCandidates.filter((sc) => {
      if (!q) return true;
      return sc.name.toLowerCase().includes(q) || sc.id.toLowerCase().includes(q);
    });
  }, [schoolCandidates, schoolSearch]);

  return (
    <div style={{ color: textColor }} className="space-y-6">
      {/* Header & Admin Sub-navigation */}
      <div
        style={{ backgroundColor: cardBg, borderColor: cardBorder }}
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-3xl border shadow-xl"
      >
        <div>
          <h2 style={{ color: textColor }} className="text-xl font-black flex items-center gap-2">
            <ShieldCheck size={22} style={{ color: cardHighlight }} />
            Hivatalos Munkavédelmi Kártyák ({cards.length} db)
          </h2>
          <p className="text-xs text-gray-400 mt-1">
            Felhőben tárolt hivatalos munkavédelmi kártyák kezelése (optimista CAS verziókövetéssel).
            {isNewRecord && cloudLoaded && ' (Még nincs mentett felhőrekord: az első mentés létrehozza a 32 alapértelmezett kártyából.)'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && (
            <div
              style={{ backgroundColor: inputBg, borderColor: cardBorder }}
              className="flex items-center p-1 rounded-xl border"
            >
              <button
                type="button"
                onClick={() => setSubView('cards')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  subView === 'cards' ? 'text-black shadow-sm' : 'text-gray-300 hover:text-white'
                }`}
                style={subView === 'cards' ? { backgroundColor: cardHighlight } : undefined}
              >
                Kártyák ({cards.length})
              </button>
              <button
                type="button"
                onClick={() => setSubView('access')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                  subView === 'access' ? 'text-black shadow-sm' : 'text-gray-300 hover:text-white'
                }`}
                style={subView === 'access' ? { backgroundColor: cardHighlight } : undefined}
              >
                <Lock size={13} /> Szerkesztési jogosultságok
              </button>
            </div>
          )}

          {subView === 'cards' && (
            <>
              <button
                type="button"
                onClick={() => void loadCardsFromCloud()}
                disabled={loadingCloud || saving}
                style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                className="px-3.5 py-2.5 border font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer hover:border-accent disabled:opacity-50"
              >
                <RefreshCw size={14} className={loadingCloud ? 'animate-spin' : ''} /> Frissítés
              </button>
              <button
                type="button"
                onClick={handleOpenCreateModal}
                disabled={isMutationBlocked}
                style={{ backgroundColor: cardHighlight, color: '#000000' }}
                className="px-4 py-2.5 font-extrabold text-xs rounded-xl shadow-lg hover:opacity-90 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Plus size={15} /> Új kártya
              </button>
            </>
          )}
        </div>
      </div>

      {/* ── SUBVIEW 1: SAFETY CARDS LIST & CRUD ── */}
      {subView === 'cards' && (
        <div className="space-y-4">
          {!checkingPermission && !canEditCards && (
            <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 flex items-start gap-2.5">
              <Lock size={16} className="shrink-0 mt-0.5 text-amber-400" />
              <div>
                <strong>Csak olvasható hozzáférés:</strong> Jelenleg nincs szerkesztési jogosultságod a hivatalos munkavédelmi kártyákhoz. Kérj kijelölést az adminisztrátortól.
              </div>
            </div>
          )}

          {loadingCloud && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-4 rounded-2xl border text-xs text-gray-300">
              Hivatalos munkavédelmi kártyák betöltése a felhőből...
            </div>
          )}

          {loadError && (
            <div className="p-4 rounded-2xl border border-red-500/40 bg-red-500/10 text-xs text-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                <strong>Betöltési hiba:</strong> {loadError}
              </span>
              <button
                type="button"
                onClick={() => void loadCardsFromCloud()}
                disabled={loadingCloud}
                className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 font-bold text-xs text-white cursor-pointer shrink-0"
              >
                Újrapróbálás
              </button>
            </div>
          )}

          {conflictMessage && (
            <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertTriangle size={15} className="text-amber-400 shrink-0" />
                {conflictMessage}
              </span>
              <button
                type="button"
                onClick={() => void loadCardsFromCloud()}
                disabled={loadingCloud || saving}
                className="px-4 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 font-bold text-xs text-white cursor-pointer shrink-0 disabled:opacity-50"
              >
                Friss adatok betöltése
              </button>
            </div>
          )}

          {/* Filters */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-4 rounded-2xl border flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Keresés cím, leírás, ID vagy jogszabály szerint..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={fieldStyle}
                className="w-full pl-9 pr-4 py-2.5 border rounded-xl text-xs font-medium focus:outline-none"
              />
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              style={fieldStyle}
              className="px-3.5 py-2.5 border rounded-xl text-xs font-bold focus:outline-none"
            >
              <option value="all">Minden kártyatípus ({cards.length})</option>
              {availableTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          {/* Cards Table */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="rounded-3xl border overflow-hidden shadow-lg">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr style={{ borderColor: cardBorder }} className="border-b text-[11px] uppercase tracking-wider text-gray-400">
                    <th className="py-3.5 px-4 font-bold">Kártya címe &amp; azonosító</th>
                    <th className="py-3.5 px-4 font-bold">Típus</th>
                    <th className="py-3.5 px-4 font-bold">Célcsoport</th>
                    <th className="py-3.5 px-4 font-bold">Jogszabályok</th>
                    <th className="py-3.5 px-4 font-bold text-right">Műveletek</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 text-xs">
                  {filteredCards.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-gray-400">
                        {loadingCloud ? 'Betöltés folyamatban...' : 'Nincs a szűrésnek megfelelő munkavédelmi kártya.'}
                      </td>
                    </tr>
                  ) : (
                    filteredCards.map((card) => (
                      <tr key={card.id} className="hover:bg-white/[0.02] transition-colors">
                        <td className="py-3.5 px-4 max-w-md">
                          <div className="font-bold text-white leading-snug">{card.title}</div>
                          <div className="text-[11px] text-gray-400 line-clamp-1 mt-0.5">{card.summary}</div>
                          <div className="text-[10px] text-gray-500 mt-0.5 font-mono">{card.id}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-bold inline-block">
                            {card.type}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-[11px] text-gray-300">
                          {card.target_audience.join(', ')}
                        </td>
                        <td className="py-3.5 px-4 text-[11px] text-gray-300">
                          {card.legal_sources.length} forrás
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(card)}
                              disabled={isMutationBlocked}
                              title="Szerkesztés"
                              className="p-2 rounded-lg border border-white/10 hover:border-accent text-gray-200 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(card.id)}
                              disabled={isMutationBlocked}
                              title="Törlés"
                              className="p-2 rounded-lg border border-red-500/20 hover:bg-red-500/20 text-red-400 hover:text-red-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 size={14} />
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
        </div>
      )}

      {/* ── SUBVIEW 2: ADMIN-ONLY ACCESS CONTROL ── */}
      {isAdmin && subView === 'access' && (
        <div className="space-y-6">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-5 rounded-3xl border space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <Lock size={16} style={{ color: cardHighlight }} />
                  Szerkesztési jogosultságok kezelése (`__SYSTEM_CONFIG_SAFETY_CARD_ACCESS__`)
                </h3>
                <p className="text-xs text-gray-400 mt-1">
                  Kizárólag az itt kijelölt Editor felhasználók és a kijelölt, publikált (<code className="text-amber-300">published</code>) iskolák jogosult tagjai (<code className="text-amber-300">owner</code>, <code className="text-amber-300">admin</code>, <code className="text-amber-300">school_admin</code>, <code className="text-amber-300">partner_admin</code>, <code className="text-amber-300">instructor</code>) szerkeszthetik a hivatalos kártyákat.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadAccessManagement()}
                  disabled={accessLoading || accessSaving}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-3.5 py-2 border font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={14} className={accessLoading ? 'animate-spin' : ''} /> Frissítés
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveAccessConfig()}
                  disabled={accessLoading || !accessLoaded || accessSaving || Boolean(accessError)}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 font-extrabold text-xs rounded-xl shadow-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Save size={14} /> {accessSaving ? 'Mentés...' : 'Jogosultságok mentése'}
                </button>
              </div>
            </div>

            {accessLoading && (
              <div className="text-xs text-gray-300 p-3 rounded-xl bg-white/5">
                Jogosultságok és választható felhasználók/iskolák betöltése...
              </div>
            )}

            {accessError && (
              <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-200">
                <strong>Betöltési hiba:</strong> {accessError}
              </div>
            )}

            {accessConflict && (
              <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 flex items-center justify-between gap-2">
                <span>{accessConflict}</span>
                <button
                  type="button"
                  onClick={() => void loadAccessManagement()}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-white font-bold cursor-pointer shrink-0"
                >
                  Friss adatok betöltése
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Editors selection */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 rounded-2xl border space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <Users size={16} className="text-blue-400" />
                    Kijelölt Editorok ({accessConfig.editor_user_ids.length} / {editorCandidates.length})
                  </h4>
                </div>
                <input
                  type="text"
                  placeholder="Editor keresése név vagy e-mail alapján..."
                  value={editorSearch}
                  onChange={(e) => setEditorSearch(e.target.value)}
                  style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                  className="w-full px-3 py-2 border rounded-xl text-xs"
                />
                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                  {filteredEditors.length === 0 ? (
                    <div className="text-xs text-gray-400 py-4 text-center">
                      Nincs megjeleníthető Editor felhasználó.
                    </div>
                  ) : (
                    filteredEditors.map((ed) => {
                      const checked = accessConfig.editor_user_ids.includes(ed.id);
                      return (
                        <label
                          key={ed.id}
                          className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                            checked ? 'border-amber-400/50 bg-amber-500/10' : 'border-white/5 hover:border-white/20'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {ed.full_name || ed.email || ed.id}
                            </div>
                            <div className="text-[11px] text-gray-400 truncate">
                              {ed.email || ed.id}
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleEditorId(ed.id)}
                            className="w-4 h-4 accent-amber-400 cursor-pointer shrink-0"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Schools selection */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 rounded-2xl border space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-white flex items-center gap-2">
                    <GraduationCap size={16} className="text-emerald-400" />
                    Kijelölt Iskolák ({accessConfig.school_partner_ids.length} / {schoolCandidates.length})
                  </h4>
                </div>
                <input
                  type="text"
                  placeholder="Iskola keresése név alapján..."
                  value={schoolSearch}
                  onChange={(e) => setSchoolSearch(e.target.value)}
                  style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                  className="w-full px-3 py-2 border rounded-xl text-xs"
                />
                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                  {filteredSchools.length === 0 ? (
                    <div className="text-xs text-gray-400 py-4 text-center">
                      Nincs megjeleníthető `iskola` kategóriájú partner.
                    </div>
                  ) : (
                    filteredSchools.map((sc) => {
                      const checked = accessConfig.school_partner_ids.includes(sc.id);
                      const isPublished = sc.status === 'published';
                      return (
                        <label
                          key={sc.id}
                          className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors ${
                            checked ? 'border-emerald-400/50 bg-emerald-500/10' : 'border-white/5 hover:border-white/20'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate flex items-center gap-2">
                              <span className="truncate">{sc.name}</span>
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-bold shrink-0 ${
                                  isPublished
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-gray-500/20 text-gray-300'
                                }`}
                              >
                                {sc.status || 'ismeretlen'}
                              </span>
                            </div>
                            <div className="text-[11px] text-gray-400 font-mono truncate">{sc.id}</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleSchoolId(sc.id)}
                            className="w-4 h-4 accent-emerald-400 cursor-pointer shrink-0"
                          />
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── CREATE / EDIT CARD MODAL ── */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div
            style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
            className="rounded-3xl border max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                <ShieldAlert size={18} style={{ color: cardHighlight }} />
                {editingCard ? 'Hivatalos Munkavédelmi Kártya Szerkesztése' : 'Új Hivatalos Munkavédelmi Kártya'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-gray-400 hover:text-white rounded-full cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCard} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block font-bold mb-1">Kártya címe *</label>
                  <input
                    type="text"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">Kategória / Típus</label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  >
                    {availableTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold mb-1">Megbízhatóság</label>
                    <select
                      value={formData.confidence}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          confidence: e.target.value as SafetyCardItem['confidence'],
                        })
                      }
                      style={fieldStyle}
                      className="w-full px-3 py-2 border rounded-xl"
                    >
                      <option value="magas">magas</option>
                      <option value="közepes">közepes</option>
                      <option value="alacsony">alacsony</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold mb-1">Ellenőrizve</label>
                    <input
                      type="text"
                      value={formData.source_checked_at}
                      onChange={(e) => setFormData({ ...formData, source_checked_at: e.target.value })}
                      placeholder="YYYY-MM-DD"
                      style={fieldStyle}
                      className="w-full px-3 py-2 border rounded-xl"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Célcsoport</label>
                <div className="flex items-center gap-4">
                  {(['munkavállaló', 'szakember'] as const).map((aud) => (
                    <label key={aud} className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.target_audience.includes(aud)}
                        onChange={() => handleToggleAudience(aud)}
                        className="w-4 h-4 accent-amber-400"
                      />
                      <span>{aud}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">Összefoglaló</label>
                <textarea
                  rows={2}
                  value={formData.summary}
                  onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                  style={fieldStyle}
                  className="w-full px-3 py-2 border rounded-xl"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold mb-1">Veszélyforrás / Kockázat</label>
                  <textarea
                    rows={3}
                    value={formData.danger}
                    onChange={(e) => setFormData({ ...formData, danger: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Kötelező intézkedés</label>
                  <textarea
                    rows={3}
                    value={formData.required_action}
                    onChange={(e) => setFormData({ ...formData, required_action: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Tiltott tevékenység</label>
                  <textarea
                    rows={2}
                    value={formData.prohibited_action}
                    onChange={(e) => setFormData({ ...formData, prohibited_action: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Miért fontos?</label>
                  <textarea
                    rows={2}
                    value={formData.why_it_matters}
                    onChange={(e) => setFormData({ ...formData, why_it_matters: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Mikor alkalmazandó?</label>
                  <textarea
                    rows={2}
                    value={formData.when_applicable}
                    onChange={(e) => setFormData({ ...formData, when_applicable: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">Gyakorlati / oktatási példa</label>
                  <textarea
                    rows={2}
                    value={formData.practical_example}
                    onChange={(e) => setFormData({ ...formData, practical_example: e.target.value })}
                    style={fieldStyle}
                    className="w-full px-3 py-2 border rounded-xl"
                  />
                </div>
              </div>

              {/* Legal sources */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3.5 rounded-2xl border space-y-2.5">
                <div className="font-bold text-white">Jogszabályi hivatkozások ({formData.legal_sources.length})</div>
                {formData.legal_sources.map((src, idx) => (
                  <div key={`${src.name}-${idx}`} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-black/20 border border-white/5">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {src.name} {src.section ? `– ${src.section}` : ''}
                      </div>
                      {src.url && (
                        <div className="text-[11px] text-blue-300 flex items-center gap-1 truncate">
                          <ExternalLink size={11} /> {src.url} ({src.status})
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveLegalSource(idx)}
                      className="p-1 text-red-400 hover:text-red-200 cursor-pointer shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                  <input
                    type="text"
                    placeholder="Jogszabály neve"
                    value={srcName}
                    onChange={(e) => setSrcName(e.target.value)}
                    style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                    className="px-2.5 py-1.5 border rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="Szakasz (pl. 54. §)"
                    value={srcSection}
                    onChange={(e) => setSrcSection(e.target.value)}
                    style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                    className="px-2.5 py-1.5 border rounded-lg"
                  />
                  <input
                    type="text"
                    placeholder="URL (https://...)"
                    value={srcUrl}
                    onChange={(e) => setSrcUrl(e.target.value)}
                    style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                    className="px-2.5 py-1.5 border rounded-lg"
                  />
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Státusz"
                      value={srcStatus}
                      onChange={(e) => setSrcStatus(e.target.value)}
                      style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                      className="px-2.5 py-1.5 border rounded-lg flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={handleAddLegalSource}
                      style={{ backgroundColor: cardHighlight, color: '#000000' }}
                      className="px-3 py-1.5 rounded-lg font-bold cursor-pointer shrink-0"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              {isEditingCardDeleted && (
                <div className="p-3 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-200">
                  <strong>A kártya időközben törölve lett:</strong> A módosításaid itt megmaradnak, amíg bezárod az ablakot, de a törölt kártya nem menthető vissza.
                </div>
              )}

              {conflictMessage && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs text-amber-200 flex items-center justify-between gap-2">
                  <span>{conflictMessage}</span>
                  <button
                    type="button"
                    onClick={() => void loadCardsFromCloud()}
                    disabled={loadingCloud || saving}
                    className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-white font-bold cursor-pointer shrink-0"
                  >
                    Friss adatok betöltése
                  </button>
                </div>
              )}

              <div className="pt-3 border-t border-white/10 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={saving}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-4 py-2 border font-bold rounded-xl cursor-pointer disabled:opacity-50"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  disabled={isMutationBlocked || isEditingCardDeleted}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-5 py-2.5 font-extrabold rounded-xl shadow-lg cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving ? 'Mentés...' : 'Mentés a felhőbe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDeleteId)}
        title="Hivatalos munkavédelmi kártya törlése"
        message="Biztosan törölni szeretnéd ezt a hivatalos munkavédelmi kártyát?"
        confirmLabel={saving ? 'Törlés...' : 'Törlés'}
        destructive
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          if (!saving) setConfirmDeleteId(null);
        }}
      />
    </div>
  );
}
