import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  HardHat,
  Plus,
  Search,
  Edit2,
  Trash2,
  Archive,
  Copy,
  History,
  BookOpen,
  AlertCircle,
  RefreshCw,
  X,
  Save,
  Eye,
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Briefcase,
  Package,
  Presentation,
  Calendar,
} from 'lucide-react';
import {
  listOwnSafetyRules,
  createSafetyRule,
  updateSafetyRule,
  deleteSafetyRule,
  cloneOfficialSafetyCard,
  listSafetyRuleVersions,
  SafetyRuleConflictError,
  type SafetyStudioRule,
  type SafetyStudioRuleVersion,
  type SafetyRuleStatus,
  type SafetyRuleConfidence,
  type SafetyRuleTargetAudience,
  type SafetyStudioRuleCreateInput,
} from '../services/safetyStudioService';
import {
  getSafetyCardsLocal,
  fetchSafetyCardsFromCloud,
} from '../services/knowledgeHubService';
import type { SafetyCardItem, SafetyCardLegalSource } from '../data/safetyCardsData';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import ConfirmDialog from './ConfirmDialog';
import RichTextEditor from './RichTextEditor';
import SafetyRolesTab from './SafetyRolesTab';
import SafetyPackagesTab from './SafetyPackagesTab';
import SafetyPresentationsTab from './SafetyPresentationsTab';
import SafetyTrainingEventsTab from './SafetyTrainingEventsTab';

type StudioTab = 'rules' | 'roles' | 'packages' | 'presentations' | 'events' | 'clone' | 'history';
type StatusFilter = 'all' | SafetyRuleStatus;

const CARD_TYPE_OPTIONS = [
  'A) MUNKAVÉDELMI FOGALOM',
  'B) EGYÉNI VÉDŐESZKÖZ',
  'C) MUNKAVÉDELMI SZABÁLY',
  'D) MUNKAVÉDELMI KÖTELEZETTSÉG',
  'E) TILALOM / KORLÁTOZÁS',
  'J) MAGASBAN VÉGZETT MUNKA',
  'L) ÁLLVÁNYOZÁS',
  'M) FÖLDMUNKA',
  'N) BONTÁS',
  'O) EMELÉS / ANYAGMOZGATÁS',
  'I) GÉP- ÉS ESZKÖZBIZTONSÁG',
  'P) VILLAMOS BIZTONSÁG',
  'Q) ZAJ / REZGÉS',
  'R) POR / VEGYI KOCKÁZAT',
  'S) TŰZ- ÉS ROBBANÁSVÉDELEM',
];

const STATUS_META: Record<SafetyRuleStatus, { label: string; cls: string }> = {
  draft: { label: 'Piszkozat', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  active: { label: 'Aktív', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  archived: { label: 'Archivált', cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30' },
};

const CHANGE_TYPE_LABELS: Record<SafetyStudioRuleVersion['change_type'], string> = {
  create: 'Létrehozás',
  clone: 'Központi kártya klónozása',
  update: 'Tartalmi módosítás',
  status_change: 'Státuszváltás',
  archive: 'Archiválás',
};

function formatDateTimeHu(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('hu-HU', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

interface RuleFormState {
  title: string;
  card_type: string;
  summary: string;
  content: string;
  danger: string;
  required_action: string;
  prohibited_action: string;
  why_it_matters: string;
  when_applicable: string;
  practical_example: string;
  ppe_requirements_text: string;
  job_role_label: string;
  legal_sources: SafetyCardLegalSource[];
  target_audience: SafetyRuleTargetAudience[];
  confidence: SafetyRuleConfidence;
  status: SafetyRuleStatus;
}

function createEmptyFormState(): RuleFormState {
  return {
    title: '',
    card_type: 'C) MUNKAVÉDELMI SZABÁLY',
    summary: '',
    content: '',
    danger: '',
    required_action: '',
    prohibited_action: '',
    why_it_matters: '',
    when_applicable: '',
    practical_example: '',
    ppe_requirements_text: '',
    job_role_label: '',
    legal_sources: [],
    target_audience: ['munkavállaló', 'szakember'],
    confidence: 'magas',
    status: 'draft',
  };
}

function ruleToFormState(rule: SafetyStudioRule): RuleFormState {
  return {
    title: rule.title,
    card_type: rule.card_type || 'C) MUNKAVÉDELMI SZABÁLY',
    summary: rule.summary || '',
    content: rule.content || '',
    danger: rule.danger || '',
    required_action: rule.required_action || '',
    prohibited_action: rule.prohibited_action || '',
    why_it_matters: rule.why_it_matters || '',
    when_applicable: rule.when_applicable || '',
    practical_example: rule.practical_example || '',
    ppe_requirements_text: Array.isArray(rule.ppe_requirements) ? rule.ppe_requirements.join(', ') : '',
    job_role_label: rule.job_role_label || '',
    legal_sources: Array.isArray(rule.legal_sources) ? rule.legal_sources : [],
    target_audience: Array.isArray(rule.target_audience) && rule.target_audience.length > 0
      ? rule.target_audience
      : ['munkavállaló', 'szakember'],
    confidence: rule.confidence || 'magas',
    status: rule.status || 'draft',
  };
}

export default function SafetyStudioPanel() {
  const { user } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<StudioTab>('rules');

  // Rules state
  const [rules, setRules] = useState<SafetyStudioRule[]>([]);
  const [loadingRules, setLoadingRules] = useState(true);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [ruleSearch, setRuleSearch] = useState('');

  // Editor modal state
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<SafetyStudioRule | null>(null);
  const [form, setForm] = useState<RuleFormState>(createEmptyFormState);
  const [savingRule, setSavingRule] = useState(false);

  // Archive / Delete state
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SafetyStudioRule | null>(null);

  // Central cards clone state
  const [centralCards, setCentralCards] = useState<SafetyCardItem[]>(() => getSafetyCardsLocal());
  const [loadingCentral, setLoadingCentral] = useState(false);
  const [centralSearch, setCentralSearch] = useState('');
  const [centralTypeFilter, setCentralTypeFilter] = useState('all');
  const [previewCard, setPreviewCard] = useState<SafetyCardItem | null>(null);
  const [cloningCardId, setCloningCardId] = useState<string | null>(null);

  // Version history state
  const [versions, setVersions] = useState<SafetyStudioRuleVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [historyRuleFilter, setHistoryRuleFilter] = useState<SafetyStudioRule | null>(null);
  const [expandedVersionId, setExpandedVersionId] = useState<string | null>(null);

  const loadRules = useCallback(async () => {
    setLoadingRules(true);
    setRulesError(null);
    try {
      const data = await listOwnSafetyRules();
      setRules(data);
    } catch (err) {
      setRulesError(err instanceof Error ? err.message : 'Nem sikerült betölteni a saját szabályokat.');
    } finally {
      setLoadingRules(false);
    }
  }, []);

  const loadCentralCards = useCallback(async () => {
    setLoadingCentral(true);
    try {
      const cloud = await fetchSafetyCardsFromCloud();
      if (cloud && cloud.length > 0) {
        setCentralCards(cloud);
      } else {
        setCentralCards(getSafetyCardsLocal());
      }
    } catch {
      setCentralCards(getSafetyCardsLocal());
    } finally {
      setLoadingCentral(false);
    }
  }, []);

  const loadVersions = useCallback(
    async (ruleFilter: SafetyStudioRule | null) => {
      setLoadingVersions(true);
      setVersionsError(null);
      try {
        const data = await listSafetyRuleVersions(
          ruleFilter
            ? { ruleId: ruleFilter.id }
            : user?.id
            ? { ownerUserId: user.id }
            : undefined
        );
        setVersions(data);
      } catch (err) {
        setVersionsError(err instanceof Error ? err.message : 'Nem sikerült betölteni a verziótörténetet.');
      } finally {
        setLoadingVersions(false);
      }
    },
    [user?.id]
  );

  useEffect(() => {
    void loadRules();
    void loadCentralCards();
  }, [loadRules, loadCentralCards]);

  useEffect(() => {
    if (activeTab === 'history') {
      void loadVersions(historyRuleFilter);
    }
  }, [activeTab, historyRuleFilter, loadVersions]);

  const filteredRules = useMemo(() => {
    const q = ruleSearch.trim().toLowerCase();
    return rules.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.card_type.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        (r.job_role_label && r.job_role_label.toLowerCase().includes(q)) ||
        (r.source_card_id && r.source_card_id.toLowerCase().includes(q))
      );
    });
  }, [rules, statusFilter, ruleSearch]);

  const centralTypes = useMemo(() => {
    const set = new Set<string>();
    centralCards.forEach((c) => {
      if (c.type) set.add(c.type);
    });
    return Array.from(set).sort();
  }, [centralCards]);

  const filteredCentralCards = useMemo(() => {
    const q = centralSearch.trim().toLowerCase();
    return centralCards.filter((c) => {
      if (centralTypeFilter !== 'all' && c.type !== centralTypeFilter) return false;
      if (!q) return true;
      return (
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.summary.toLowerCase().includes(q) ||
        c.type.toLowerCase().includes(q)
      );
    });
  }, [centralCards, centralTypeFilter, centralSearch]);

  function openCreateModal() {
    setEditingRule(null);
    setForm(createEmptyFormState());
    setIsEditorOpen(true);
  }

  function openEditModal(rule: SafetyStudioRule) {
    setEditingRule(rule);
    setForm(ruleToFormState(rule));
    setIsEditorOpen(true);
  }

  async function handleSaveRule(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error('A szabály címe kötelező.');
      return;
    }
    if (form.target_audience.length === 0) {
      toast.error('Legalább egy célközönséget ki kell választani.');
      return;
    }

    const ppeList = form.ppe_requirements_text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: SafetyStudioRuleCreateInput = {
      title: form.title.trim(),
      card_type: form.card_type.trim() || 'C) MUNKAVÉDELMI SZABÁLY',
      summary: form.summary,
      content: form.content,
      danger: form.danger,
      required_action: form.required_action,
      prohibited_action: form.prohibited_action,
      why_it_matters: form.why_it_matters,
      when_applicable: form.when_applicable,
      practical_example: form.practical_example,
      ppe_requirements: ppeList,
      job_role_label: form.job_role_label.trim() ? form.job_role_label.trim() : null,
      legal_sources: form.legal_sources.filter((ls) => ls.name.trim() || ls.section.trim() || ls.url.trim()),
      target_audience: form.target_audience,
      confidence: form.confidence,
      status: form.status,
    };

    setSavingRule(true);
    try {
      if (editingRule) {
        const updated = await updateSafetyRule(editingRule.id, payload, editingRule.version);
        toast.success(`Szabály frissítve (v${updated.version}).`);
      } else {
        const created = await createSafetyRule(payload);
        toast.success(`Új saját szabály létrehozva (v${created.version}).`);
      }
      setIsEditorOpen(false);
      setEditingRule(null);
      await loadRules();
    } catch (err) {
      if (err instanceof SafetyRuleConflictError) {
        toast.error(err.message);
        void loadRules();
      } else {
        toast.error(err instanceof Error ? err.message : 'A szabály mentése nem sikerült.');
      }
    } finally {
      setSavingRule(false);
    }
  }

  async function handleArchiveRule(rule: SafetyStudioRule) {
    if (busyRuleId === rule.id) return;
    setBusyRuleId(rule.id);
    try {
      const updated = await updateSafetyRule(rule.id, { status: 'archived' }, rule.version);
      toast.success(`Szabály archiválva (v${updated.version}).`);
      await loadRules();
    } catch (err) {
      if (err instanceof SafetyRuleConflictError) {
        toast.error(err.message);
        void loadRules();
      } else {
        toast.error(err instanceof Error ? err.message : 'A szabály archiválása nem sikerült.');
      }
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleConfirmDeleteRule(rule: SafetyStudioRule) {
    setBusyRuleId(rule.id);
    try {
      await deleteSafetyRule(rule.id);
      toast.success('Saját szabály törölve (a verziótörténet megőrződött).');
      await loadRules();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A szabály törlése nem sikerült.');
    } finally {
      setBusyRuleId(null);
    }
  }

  async function handleCloneCard(card: SafetyCardItem) {
    if (cloningCardId) return;
    setCloningCardId(card.id);
    try {
      const cloned = await cloneOfficialSafetyCard(card.id);
      toast.success(`"${card.title}" lemásolva saját piszkozatként (v${cloned.version}).`);
      setPreviewCard(null);
      await loadRules();
      setActiveTab('rules');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A központi kártya klónozása nem sikerült.');
    } finally {
      setCloningCardId(null);
    }
  }

  function handleOpenRuleHistory(rule: SafetyStudioRule) {
    setHistoryRuleFilter(rule);
    setExpandedVersionId(null);
    setActiveTab('history');
  }

  function toggleAudience(aud: SafetyRuleTargetAudience) {
    setForm((prev) => {
      const exists = prev.target_audience.includes(aud);
      const next = exists
        ? prev.target_audience.filter((x) => x !== aud)
        : [...prev.target_audience, aud];
      return { ...prev, target_audience: next };
    });
  }

  return (
    <div className="space-y-6">
      {/* Studio Header Card */}
      <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
            <HardHat size={15} /> Aktív Munkavédelmi Szakértő
          </div>
          <h3 className="text-xl font-black text-white">Munkavédelmi Stúdió – Privát Szabálytár</h3>
          <p className="text-xs text-gray-400 max-w-2xl">
            Itt kezelheted saját, privát munkavédelmi szabályaidat, másolhatsz kiindulási példányokat a {centralCards.length} hivatalos központi kártyából, és tekintheted át a verziótörténetet. A hivatalos központi kártyák itt nem módosíthatók.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs transition-colors flex items-center gap-1.5 cursor-pointer shadow-md"
          >
            <Plus size={15} /> Új saját szabály
          </button>
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-[#262626] pb-3 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('rules')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'rules'
              ? 'bg-[#4165b4] text-white shadow-md'
              : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
          }`}
        >
          <BookOpen size={14} /> Saját szabályaim ({rules.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('roles')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'roles'
              ? 'bg-[#4165b4] text-white shadow-md'
              : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
          }`}
        >
          <Briefcase size={14} /> Feladatkörök
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('packages')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'packages'
              ? 'bg-[#4165b4] text-white shadow-md'
              : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
          }`}
        >
          <Package size={14} /> Oktatási csomagok
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('presentations')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'presentations'
              ? 'bg-[#4165b4] text-white shadow-md'
              : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
          }`}
        >
          <Presentation size={14} /> Prezentációk
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('events')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'events'
              ? 'bg-[#4165b4] text-white shadow-md'
              : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
          }`}
        >
          <Calendar size={14} /> Oktatási események
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clone')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'clone'
              ? 'bg-[#4165b4] text-white shadow-md'
              : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
          }`}
        >
          <Copy size={14} /> Központi kártyák ({centralCards.length})
        </button>

        <button
          type="button"
          onClick={() => {
            setHistoryRuleFilter(null);
            setActiveTab('history');
          }}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${
            activeTab === 'history'
              ? 'bg-[#4165b4] text-white shadow-md'
              : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
          }`}
        >
          <History size={14} /> Verziótörténet
        </button>
      </div>

      {/* TAB 1: OWN RULES */}
      {activeTab === 'rules' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'draft', 'active', 'archived'] as StatusFilter[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === st
                      ? 'bg-white text-black'
                      : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
                  }`}
                >
                  {st === 'all' ? 'Összes' : STATUS_META[st].label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                value={ruleSearch}
                onChange={(e) => setRuleSearch(e.target.value)}
                placeholder="Keresés cím, típus, feladatkör..."
                className="w-full pl-9 pr-3 py-2 bg-[#141414] border border-[#262626] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#4165b4]"
              />
            </div>
          </div>

          {loadingRules && (
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
              Saját munkavédelmi szabályok betöltése...
            </div>
          )}

          {!loadingRules && rulesError && (
            <div className="bg-red-950/50 border border-red-500/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200">
              <span className="flex items-center gap-2">
                <AlertCircle size={16} className="text-red-400 shrink-0" />
                {rulesError}
              </span>
              <button
                type="button"
                onClick={() => void loadRules()}
                className="px-3.5 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 rounded-xl font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RefreshCw size={13} /> Újrapróbálás
              </button>
            </div>
          )}

          {!loadingRules && !rulesError && filteredRules.length === 0 && (
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-10 text-center space-y-3">
              <HardHat size={32} className="mx-auto text-gray-500" />
              <p className="text-sm font-bold text-white">
                {rules.length === 0 ? 'Még nincs saját munkavédelmi szabályod' : 'Nincs találat a megadott szűrőkkel'}
              </p>
              <p className="text-xs text-gray-400 max-w-md mx-auto">
                {rules.length === 0
                  ? 'Hozz létre új saját szabályt, vagy másolj egy kiindulási példányt a 32 hivatalos központi kártyából.'
                  : 'Módosítsd a keresőkifejezést vagy a státuszszűrőt.'}
              </p>
              {rules.length === 0 && (
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs cursor-pointer"
                  >
                    + Új saját szabály
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('clone')}
                    className="px-4 py-2 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-gray-200 border border-[#333] font-bold rounded-xl text-xs cursor-pointer"
                  >
                    Központi kártyák böngészése
                  </button>
                </div>
              )}
            </div>
          )}

          {!loadingRules && !rulesError && filteredRules.length > 0 && (
            <div className="grid grid-cols-1 gap-3">
              {filteredRules.map((rule) => {
                const stMeta = STATUS_META[rule.status] || STATUS_META.draft;
                const isBusy = busyRuleId === rule.id;
                return (
                  <div
                    key={rule.id}
                    className="bg-[#141414] border border-[#262626] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#3A3A3A] transition-colors"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${stMeta.cls}`}>
                          {stMeta.label}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#1F1F1F] text-[#60a5fa] border border-[#2F2F2F]">
                          v{rule.version}
                        </span>
                        <span className="text-[11px] font-bold text-gray-400">
                          {rule.card_type}
                        </span>
                        {rule.source_card_id && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-blue-500/10 text-blue-300 border border-blue-500/20">
                            Forrás: {rule.source_card_id}
                          </span>
                        )}
                      </div>

                      <h4 className="text-base font-black text-white break-words">{rule.title}</h4>
                      {rule.summary && (
                        <p className="text-xs text-gray-400 line-clamp-2">{rule.summary}</p>
                      )}
                      <div className="text-[11px] text-gray-500 font-mono">
                        Utolsó módosítás: {formatDateTimeHu(rule.updated_at)}
                        {rule.job_role_label ? ` • Feladatkör: ${rule.job_role_label}` : ''}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(rule)}
                        disabled={isBusy}
                        className="px-3 py-2 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-white border border-[#333] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <Edit2 size={13} /> Szerkesztés
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenRuleHistory(rule)}
                        disabled={isBusy}
                        className="px-3 py-2 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-gray-200 border border-[#333] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <History size={13} /> Verziótörténet
                      </button>

                      {rule.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => void handleArchiveRule(rule)}
                          disabled={isBusy}
                          className="px-3 py-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                        >
                          <Archive size={13} /> Archiválás
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(rule)}
                        disabled={isBusy}
                        className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <Trash2 size={13} /> Törlés
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: SAFETY ROLES */}
      {activeTab === 'roles' && <SafetyRolesTab />}

      {/* TAB: TRAINING PACKAGES */}
      {activeTab === 'packages' && <SafetyPackagesTab />}

      {/* TAB: PRESENTATIONS */}
      {activeTab === 'presentations' && <SafetyPresentationsTab />}

      {/* TAB: TRAINING EVENTS */}
      {activeTab === 'events' && <SafetyTrainingEventsTab />}

      {/* TAB 2: CENTRAL OFFICIAL CARDS CLONE */}
      {activeTab === 'clone' && (
        <div className="space-y-4">
          <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="text-xs text-gray-300 flex items-center gap-2">
              <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
              <span>
                Válassz egy hivatalos központi kártyát a klónozáshoz. A másolat saját piszkozatként jön létre, az eredeti kártya változatlan marad.
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 shrink-0">
              <select
                value={centralTypeFilter}
                onChange={(e) => setCentralTypeFilter(e.target.value)}
                className="px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
              >
                <option value="all">Minden kártyatípus ({centralCards.length})</option>
                {centralTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>

              <div className="relative sm:w-64">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                <input
                  type="text"
                  value={centralSearch}
                  onChange={(e) => setCentralSearch(e.target.value)}
                  placeholder="Keresés ID vagy cím alapján..."
                  className="w-full pl-9 pr-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#4165b4]"
                />
              </div>
            </div>
          </div>

          {loadingCentral && (
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 text-center text-xs text-gray-400">
              Központi kártyák frissítése...
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredCentralCards.map((card) => (
              <div
                key={card.id}
                className="bg-[#141414] border border-[#262626] rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono text-[#60a5fa] bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 rounded">
                      {card.id}
                    </span>
                    <span className="text-[10px] text-gray-400 font-bold truncate">{card.type}</span>
                  </div>
                  <h4 className="text-sm font-bold text-white">{card.title}</h4>
                  <p className="text-xs text-gray-400 line-clamp-2">{card.summary}</p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#222]">
                  <button
                    type="button"
                    onClick={() => setPreviewCard(card)}
                    className="px-3 py-1.5 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-gray-200 border border-[#333] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye size={13} /> Részletek
                  </button>

                  <button
                    type="button"
                    disabled={cloningCardId !== null}
                    onClick={() => void handleCloneCard(card)}
                    className="px-3 py-1.5 bg-[#4165b4] hover:bg-[#365496] text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Copy size={13} />
                    {cloningCardId === card.id ? 'Másolás...' : 'Saját példány készítése'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: READ-ONLY VERSION HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-gray-300">
              {historyRuleFilter ? (
                <span>
                  Szűrt szabály: <strong className="text-white">{historyRuleFilter.title}</strong>
                </span>
              ) : (
                <span>Teljes saját verziótörténet (beleértve a törölt szabályok megőrzött verzióit is)</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {historyRuleFilter && (
                <button
                  type="button"
                  onClick={() => setHistoryRuleFilter(null)}
                  className="px-3 py-1.5 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-gray-200 border border-[#333] rounded-lg text-xs font-bold cursor-pointer"
                >
                  Összes verzió mutatása
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadVersions(historyRuleFilter)}
                className="px-3 py-1.5 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-gray-200 border border-[#333] rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw size={12} /> Frissítés
              </button>
            </div>
          </div>

          {loadingVersions && (
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
              Verziótörténet betöltése...
            </div>
          )}

          {!loadingVersions && versionsError && (
            <div className="bg-red-950/50 border border-red-500/30 rounded-2xl p-5 text-xs text-red-200">
              {versionsError}
            </div>
          )}

          {!loadingVersions && !versionsError && versions.length === 0 && (
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
              Még nincs rögzített verzióbejegyzés.
            </div>
          )}

          {!loadingVersions && !versionsError && versions.length > 0 && (
            <div className="space-y-3">
              {versions.map((ver) => {
                const isExpanded = expandedVersionId === ver.id;
                const snap = ver.snapshot;
                const isDeletedRule = ver.rule_id === null;
                return (
                  <div
                    key={ver.id}
                    className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md text-xs font-mono font-bold bg-[#1F1F1F] text-[#60a5fa] border border-[#2F2F2F]">
                          v{ver.version}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/10 text-blue-300 border border-blue-500/20">
                          {CHANGE_TYPE_LABELS[ver.change_type] || ver.change_type}
                        </span>
                        {isDeletedRule && (
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-red-500/10 text-red-300 border border-red-500/20">
                            Törölt szabály (eredeti ID: {snap?.id || '—'})
                          </span>
                        )}
                        <span className="text-sm font-bold text-white">{snap?.title || 'Névtelen szabály'}</span>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="text-[11px] text-gray-400 font-mono">
                          {formatDateTimeHu(ver.created_at)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpandedVersionId(isExpanded ? null : ver.id)}
                          className="px-2.5 py-1 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-gray-200 border border-[#333] rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          {isExpanded ? 'Elrejtés' : 'Pillanatkép'}
                        </button>
                      </div>
                    </div>

                    {isExpanded && snap && (
                      <div className="bg-[#0E0E0E] border border-[#262626] rounded-xl p-4 space-y-2 text-xs text-gray-300">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div><strong className="text-gray-400">Típus:</strong> {snap.card_type}</div>
                          <div><strong className="text-gray-400">Státusz:</strong> {STATUS_META[snap.status]?.label || snap.status}</div>
                          <div><strong className="text-gray-400">Megbízhatóság:</strong> {snap.confidence}</div>
                          <div><strong className="text-gray-400">Feladatkör:</strong> {snap.job_role_label || '—'}</div>
                        </div>
                        {snap.summary && <div><strong className="text-gray-400">Összefoglaló:</strong> {snap.summary}</div>}
                        {snap.danger && <div><strong className="text-gray-400">Veszélyforrás:</strong> {snap.danger}</div>}
                        {snap.required_action && <div><strong className="text-gray-400">Megelőző intézkedés:</strong> {snap.required_action}</div>}
                        {snap.prohibited_action && <div><strong className="text-gray-400">Tilalom:</strong> {snap.prohibited_action}</div>}
                        {snap.content && <div><strong className="text-gray-400">Részletes tartalom:</strong> {snap.content}</div>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* CENTRAL CARD PREVIEW MODAL */}
      {previewCard && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141414] border border-[#262626] rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto shadow-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-[#262626] pb-3">
              <div>
                <span className="text-[11px] font-mono text-[#60a5fa]">{previewCard.id} • {previewCard.type}</span>
                <h4 className="text-lg font-black text-white mt-0.5">{previewCard.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setPreviewCard(null)}
                className="p-1.5 text-gray-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-xs text-gray-300">
              <p><strong className="text-white block">Összefoglaló:</strong>{previewCard.summary}</p>
              <p><strong className="text-red-300 block">Veszélyforrás:</strong>{previewCard.danger}</p>
              <p><strong className="text-emerald-300 block">Előírt teendő:</strong>{previewCard.required_action}</p>
              <p><strong className="text-amber-300 block">Tilalom:</strong>{previewCard.prohibited_action}</p>
              <p><strong className="text-white block">Miért fontos:</strong>{previewCard.why_it_matters}</p>
              <p><strong className="text-white block">Alkalmazási kör:</strong>{previewCard.when_applicable}</p>
              {previewCard.practical_example && (
                <p><strong className="text-white block">Gyakorlati példa:</strong>{previewCard.practical_example}</p>
              )}
              <div className="text-[11px] text-gray-400">
                Ellenőrzés dátuma: {previewCard.source_checked_at} • Források: {previewCard.legal_sources.map((l) => `${l.name} (${l.section})`).join('; ')}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#262626]">
              <button
                type="button"
                onClick={() => setPreviewCard(null)}
                className="px-4 py-2 bg-[#1F1F1F] text-gray-200 border border-[#333] rounded-xl text-xs font-bold cursor-pointer"
              >
                Bezárás
              </button>
              <button
                type="button"
                disabled={cloningCardId !== null}
                onClick={() => void handleCloneCard(previewCard)}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Copy size={14} />
                {cloningCardId === previewCard.id ? 'Másolás...' : 'Saját példány készítése'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE / EDIT RULE MODAL */}
      {isEditorOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveRule(e)}
            className="bg-[#141414] border border-[#262626] rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[#262626] pb-3">
              <div>
                <h4 className="text-lg font-black text-white">
                  {editingRule ? `Szabály szerkesztése (v${editingRule.version})` : 'Új saját munkavédelmi szabály'}
                </h4>
                {editingRule && (
                  <span className="text-[11px] text-gray-400 font-mono">
                    ID: {editingRule.id} • Mentéskor a verziószám szerveroldalon növekszik
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="p-1.5 text-gray-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="md:col-span-2">
                <label className="block font-bold text-gray-300 mb-1">Cím *</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                  placeholder="Pl. Homlokzati állványzat napi ellenőrzése"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Szabály típusa</label>
                <select
                  value={form.card_type}
                  onChange={(e) => setForm({ ...form, card_type: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                >
                  {CARD_TYPE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Státusz</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as SafetyRuleStatus })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                >
                  <option value="draft">Piszkozat</option>
                  <option value="active">Aktív</option>
                  <option value="archived">Archivált</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Kapcsolódó feladatkör</label>
                <input
                  type="text"
                  value={form.job_role_label}
                  onChange={(e) => setForm({ ...form, job_role_label: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                  placeholder="Pl. Állványozó, Zsaluzó ács"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Megbízhatóság</label>
                <select
                  value={form.confidence}
                  onChange={(e) => setForm({ ...form, confidence: e.target.value as SafetyRuleConfidence })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                >
                  <option value="magas">Magas</option>
                  <option value="közepes">Közepes</option>
                  <option value="alacsony">Alacsony</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-gray-300 mb-1">Rövid összefoglaló</label>
                <textarea
                  rows={2}
                  value={form.summary}
                  onChange={(e) => setForm({ ...form, summary: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block font-bold text-gray-300 mb-1">Részletes tartalom</label>
                <RichTextEditor
                  value={form.content}
                  onChange={(md) => setForm({ ...form, content: md })}
                  placeholder="Részletes szakmai leírás..."
                  backgroundColor="#1C1C1C"
                  borderColor="#2F2F2F"
                  textColor="#FFFFFF"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Veszélyforrások</label>
                <textarea
                  rows={2}
                  value={form.danger}
                  onChange={(e) => setForm({ ...form, danger: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Megelőző intézkedések</label>
                <textarea
                  rows={2}
                  value={form.required_action}
                  onChange={(e) => setForm({ ...form, required_action: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Tilalmak</label>
                <textarea
                  rows={2}
                  value={form.prohibited_action}
                  onChange={(e) => setForm({ ...form, prohibited_action: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Miért fontos?</label>
                <textarea
                  rows={2}
                  value={form.why_it_matters}
                  onChange={(e) => setForm({ ...form, why_it_matters: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Alkalmazási kör</label>
                <textarea
                  rows={2}
                  value={form.when_applicable}
                  onChange={(e) => setForm({ ...form, when_applicable: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Gyakorlati példa</label>
                <textarea
                  rows={2}
                  value={form.practical_example}
                  onChange={(e) => setForm({ ...form, practical_example: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Szükséges védőeszközök (vesszővel elválasztva)</label>
                <input
                  type="text"
                  value={form.ppe_requirements_text}
                  onChange={(e) => setForm({ ...form, ppe_requirements_text: e.target.value })}
                  className="w-full px-3 py-2 bg-[#1C1C1C] border border-[#2F2F2F] rounded-xl text-white"
                  placeholder="Pl. Védősisak, S3 bakancs, Testheveder"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-300 mb-1">Célközönség</label>
                <div className="flex items-center gap-4 py-2">
                  {(['munkavállaló', 'szakember'] as SafetyRuleTargetAudience[]).map((aud) => (
                    <label key={aud} className="inline-flex items-center gap-1.5 text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.target_audience.includes(aud)}
                        onChange={() => toggleAudience(aud)}
                      />
                      <span>{aud}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="md:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-bold text-gray-300">Jogszabályi források</label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        legal_sources: [
                          ...prev.legal_sources,
                          { name: '', section: '', url: '', status: 'hatályos' },
                        ],
                      }))
                    }
                    className="px-2.5 py-1 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-[#60a5fa] border border-[#333] rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    + Forrás hozzáadása
                  </button>
                </div>

                {form.legal_sources.map((ls, idx) => (
                  <div key={idx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 bg-[#1C1C1C] p-2.5 rounded-xl border border-[#2A2A2A]">
                    <input
                      type="text"
                      placeholder="Jogszabály neve"
                      value={ls.name}
                      onChange={(e) => {
                        const next = [...form.legal_sources];
                        next[idx] = { ...next[idx], name: e.target.value };
                        setForm({ ...form, legal_sources: next });
                      }}
                      className="px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-white"
                    />
                    <input
                      type="text"
                      placeholder="Szakasz (pl. 54. §)"
                      value={ls.section}
                      onChange={(e) => {
                        const next = [...form.legal_sources];
                        next[idx] = { ...next[idx], section: e.target.value };
                        setForm({ ...form, legal_sources: next });
                      }}
                      className="px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-white"
                    />
                    <input
                      type="text"
                      placeholder="URL"
                      value={ls.url}
                      onChange={(e) => {
                        const next = [...form.legal_sources];
                        next[idx] = { ...next[idx], url: e.target.value };
                        setForm({ ...form, legal_sources: next });
                      }}
                      className="px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-white"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        placeholder="Státusz"
                        value={ls.status}
                        onChange={(e) => {
                          const next = [...form.legal_sources];
                          next[idx] = { ...next[idx], status: e.target.value };
                          setForm({ ...form, legal_sources: next });
                        }}
                        className="w-full px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-white"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            legal_sources: prev.legal_sources.filter((_, i) => i !== idx),
                          }))
                        }
                        className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg cursor-pointer"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#262626]">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                disabled={savingRule}
                className="px-4 py-2 bg-[#1F1F1F] text-gray-200 border border-[#333] rounded-xl text-xs font-bold cursor-pointer"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={savingRule}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Save size={14} /> {savingRule ? 'Mentés...' : 'Mentés'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRM DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Saját szabály törlése"
        message={
          deleteTarget
            ? `Biztosan törlöd a(z) "${deleteTarget.title}" szabályt? A szabály törlése után a korábbi verziótörténet megmarad.`
            : ''
        }
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) await handleConfirmDeleteRule(target);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
