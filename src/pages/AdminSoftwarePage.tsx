import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Laptop,
  Plus,
  Search,
  Pencil,
  Trash2,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  Power,
  PowerOff,
  X,
  Save,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import type { Tool } from '../lib/supabase';
import { listTools, setToolStatus, deleteTool } from '../services/toolService';
import {
  DEFAULT_SOFTWARE_CATALOG,
  SOFTWARE_CATEGORY_LABELS,
  listSoftwareCatalog,
  saveSoftwareCatalog,
  type SoftwareCategory,
  type SoftwareEntry,
} from '../services/softwareService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import EditToolModal from '../components/EditToolModal';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';
import { getContrastTextColor } from '../services/siteSettingsService';
import { sanitizeExternalUrl } from '../lib/urlUtils';

const SOFTWARE_TOOL_TYPE = 'Digitális eszközök és szoftverek';

type ActiveTab = 'catalog' | 'encyclopedia';
type CategoryFilter = 'all' | SoftwareCategory;
type ToolStatusFilter = 'all' | Tool['status'];

const STATUS_BADGE: Record<Tool['status'], { label: string; class: string }> = {
  active: { label: 'Aktív', class: 'bg-green-500/10 text-green-400 border-green-500/20' },
  discontinued: { label: 'Kivezetve', class: 'bg-gray-500/10 text-gray-400 border-gray-500/20' },
};

function normalizeSearchText(value: string): string {
  return value
    .toLocaleLowerCase('hu-HU')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

interface CatalogFormState {
  name: string;
  vendor: string;
  category: SoftwareCategory;
  license: string;
  platform: string;
  summary: string;
  highlightsText: string;
  targetRolesText: string;
  websiteUrl: string;
}

const EMPTY_CATALOG_FORM: CatalogFormState = {
  name: '',
  vendor: '',
  category: 'bim_cad',
  license: '',
  platform: '',
  summary: '',
  highlightsText: '',
  targetRolesText: '',
  websiteUrl: '',
};

interface AdminSoftwarePageProps {
  initialSearchQuery?: string;
}

export default function AdminSoftwarePage({ initialSearchQuery }: AdminSoftwarePageProps = {}) {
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
    badgeBgColor,
    badgeTextColor,
  } = useAdminTheme();

  const [activeTab, setActiveTab] = useState<ActiveTab>('catalog');
  const [search, setSearch] = useState(initialSearchQuery || '');

  // Tab 1: Software Catalog (__SYSTEM_CONFIG_SOFTWARE_CATALOG__)
  const [catalog, setCatalog] = useState<SoftwareEntry[]>(DEFAULT_SOFTWARE_CATALOG);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [editingEntry, setEditingEntry] = useState<SoftwareEntry | null>(null);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [catalogForm, setCatalogForm] = useState<CatalogFormState>(EMPTY_CATALOG_FORM);
  const [savingCatalog, setSavingCatalog] = useState(false);
  const [entryToDelete, setEntryToDelete] = useState<SoftwareEntry | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Tab 2: Encyclopedia software tools (tools table, type === 'Digitális eszközök és szoftverek')
  const [encTools, setEncTools] = useState<Tool[]>([]);
  const [encLoading, setEncLoading] = useState(true);
  const [encError, setEncError] = useState<string | null>(null);
  const [encStatusFilter, setEncStatusFilter] = useState<ToolStatusFilter>('all');
  const [editingTool, setEditingTool] = useState<Tool | null>(null);
  const [toolModalOpen, setToolModalOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toolToDelete, setToolToDelete] = useState<Tool | null>(null);

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearch(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const loadCatalog = useCallback(async () => {
    setCatalogLoading(true);
    try {
      const items = await listSoftwareCatalog();
      setCatalog(items);
    } catch {
      setCatalog(DEFAULT_SOFTWARE_CATALOG);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const loadEncTools = useCallback(async () => {
    setEncLoading(true);
    setEncError(null);
    try {
      const all = await listTools({ status: 'all' });
      setEncTools(all.filter((t) => (t.type ?? '').trim() === SOFTWARE_TOOL_TYPE));
    } catch (err) {
      setEncError(err instanceof Error ? err.message : 'Hiba történt a szoftverek betöltésekor.');
    } finally {
      setEncLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
    loadEncTools();
  }, [loadCatalog, loadEncTools]);

  const filteredCatalog = useMemo(() => {
    const q = normalizeSearchText(search);
    return catalog.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        normalizeSearchText(item.name).includes(q) ||
        normalizeSearchText(item.vendor).includes(q) ||
        normalizeSearchText(item.summary).includes(q) ||
        normalizeSearchText(item.platform).includes(q) ||
        item.highlights.some((h) => normalizeSearchText(h).includes(q)) ||
        item.targetRoles.some((r) => normalizeSearchText(r).includes(q))
      );
    });
  }, [catalog, categoryFilter, search]);

  const filteredEncTools = useMemo(() => {
    const q = normalizeSearchText(search);
    return encTools.filter((t) => {
      if (encStatusFilter !== 'all' && t.status !== encStatusFilter) return false;
      if (!q) return true;
      return (
        normalizeSearchText(t.name).includes(q) ||
        normalizeSearchText(t.subtype ?? '').includes(q) ||
        normalizeSearchText(t.brand ?? '').includes(q)
      );
    });
  }, [encTools, encStatusFilter, search]);

  function openCreateCatalog() {
    setEditingEntry(null);
    setCatalogForm(EMPTY_CATALOG_FORM);
    setCatalogModalOpen(true);
  }

  function openEditCatalog(entry: SoftwareEntry) {
    setEditingEntry(entry);
    setCatalogForm({
      name: entry.name,
      vendor: entry.vendor,
      category: entry.category,
      license: entry.license,
      platform: entry.platform,
      summary: entry.summary,
      highlightsText: entry.highlights.join('\n'),
      targetRolesText: entry.targetRoles.join(', '),
      websiteUrl: entry.websiteUrl,
    });
    setCatalogModalOpen(true);
  }

  async function handleSaveCatalog(e: React.FormEvent) {
    e.preventDefault();
    if (!catalogForm.name.trim()) {
      toast.error('A szoftver neve kötelező.');
      return;
    }

    setSavingCatalog(true);
    try {
      const highlights = catalogForm.highlightsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const targetRoles = catalogForm.targetRolesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const nextEntry: SoftwareEntry = {
        id:
          editingEntry?.id ||
          catalogForm.name
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') ||
          `software-${Date.now()}`,
        name: catalogForm.name.trim(),
        vendor: catalogForm.vendor.trim(),
        category: catalogForm.category,
        categoryLabel: SOFTWARE_CATEGORY_LABELS[catalogForm.category],
        license: catalogForm.license.trim(),
        platform: catalogForm.platform.trim(),
        summary: catalogForm.summary.trim(),
        highlights,
        targetRoles,
        websiteUrl: catalogForm.websiteUrl.trim(),
      };

      const nextCatalog = editingEntry
        ? catalog.map((item) => (item.id === editingEntry.id ? nextEntry : item))
        : [nextEntry, ...catalog];

      await saveSoftwareCatalog(nextCatalog);
      setCatalog(nextCatalog);
      setCatalogModalOpen(false);
      setEditingEntry(null);
      toast.success(editingEntry ? 'Szoftver frissítve.' : 'Új szoftver hozzáadva.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a mentéskor.');
    } finally {
      setSavingCatalog(false);
    }
  }

  async function handleDeleteCatalogEntry() {
    if (!entryToDelete) return;
    try {
      const nextCatalog = catalog.filter((item) => item.id !== entryToDelete.id);
      await saveSoftwareCatalog(nextCatalog);
      setCatalog(nextCatalog);
      toast.success('Szoftver törölve a katalógusból.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba a törlés során.');
    } finally {
      setEntryToDelete(null);
    }
  }

  async function handleResetCatalog() {
    try {
      await saveSoftwareCatalog(DEFAULT_SOFTWARE_CATALOG);
      setCatalog(DEFAULT_SOFTWARE_CATALOG);
      toast.success('Alapértelmezett szoftverkatalógus visszaállítva.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba a visszaállítás során.');
    } finally {
      setResetConfirmOpen(false);
    }
  }

  async function handleToggleToolStatus(tool: Tool) {
    const next: Tool['status'] = tool.status === 'active' ? 'discontinued' : 'active';
    setTogglingId(tool.id);
    try {
      await setToolStatus(tool.id, next);
      setEncTools((prev) =>
        prev.map((t) => (t.id === tool.id ? { ...t, status: next, updated_at: new Date().toISOString() } : t))
      );
      toast.success(`Szoftver ${next === 'active' ? 'aktiválva' : 'kivezetve'}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Státusz módosítás sikertelen.');
    } finally {
      setTogglingId(null);
    }
  }

  function handleSavedTool(saved: Tool) {
    setEncTools((prev) => {
      if ((saved.type ?? '').trim() !== SOFTWARE_TOOL_TYPE) {
        return prev.filter((t) => t.id !== saved.id);
      }
      const existed = prev.some((t) => t.id === saved.id || (Boolean(saved.slug) && t.slug === saved.slug));
      if (existed) {
        return prev.map((t) => (t.id === saved.id || (Boolean(saved.slug) && t.slug === saved.slug) ? { ...t, ...saved } : t));
      }
      return [saved, ...prev];
    });
    toast.success('Bejegyzés sikeresen elmentve.');
    setToolModalOpen(false);
    setEditingTool(null);
  }

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Szoftverek Kezelő"
        description="Építőipari tervező-, költségvetés-készítő, statikai és építésvezetési szoftverek központi kezelése."
        icon={<Laptop size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            {activeTab === 'catalog' ? (
              <>
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(true)}
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
                >
                  <RotateCcw size={14} /> Alapértelmezett
                </button>
                <button
                  type="button"
                  onClick={openCreateCatalog}
                  style={{ backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }}
                  className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-lg"
                >
                  <Plus size={15} /> Új szoftver hozzáadása
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={loadEncTools}
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
                >
                  <RefreshCw size={14} /> Frissítés
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTool(null);
                    setToolModalOpen(true);
                  }}
                  style={{ backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }}
                  className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-lg"
                >
                  <Plus size={15} /> Új enciklopédia szoftver
                </button>
              </>
            )}
          </div>
        }
      />

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('catalog')}
          style={
            activeTab === 'catalog'
              ? { backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }
              : { backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }
          }
          className={`et-focus-ring px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'catalog' ? 'shadow-md font-extrabold' : 'border hover:opacity-90'
          }`}
        >
          Szoftverkatalógus ({catalog.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('encyclopedia')}
          style={
            activeTab === 'encyclopedia'
              ? { backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }
              : { backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }
          }
          className={`et-focus-ring px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === 'encyclopedia' ? 'shadow-md font-extrabold' : 'border hover:opacity-90'
          }`}
        >
          Enciklopédia szoftverek ({encTools.length})
        </button>
      </div>

      {/* Filters & Search */}
      <div style={{ borderColor: cardBorder }} className="et-admin-glass flex flex-col lg:flex-row lg:items-center justify-between gap-4 border p-4 rounded-2xl">
        <div className="relative w-full lg:w-80 shrink-0">
          <Search size={15} aria-hidden="true" style={{ color: mutedTextColor }} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Keresés szoftver, gyártó vagy funkció szerint..."
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
            className="et-admin-input w-full pl-9 pr-3 py-2 text-xs placeholder:opacity-60"
          />
        </div>

        {activeTab === 'catalog' ? (
          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { id: 'all', label: 'Összes' },
                { id: 'bim_cad', label: 'BIM & CAD' },
                { id: 'koltsegvetes', label: 'Költségvetés' },
                { id: 'statika', label: 'Statika' },
                { id: 'projekt', label: 'Építésvezetés' },
              ] as const
            ).map((cat) => {
              const selected = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  style={
                    selected
                      ? { backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }
                      : { backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }
                  }
                  className={`et-focus-ring px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    selected ? 'shadow-md font-extrabold' : 'border hover:opacity-90'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-2 flex-wrap">
            {(
              [
                { id: 'all', label: 'Összes státusz' },
                { id: 'active', label: 'Aktív' },
                { id: 'discontinued', label: 'Kivezetve' },
              ] as const
            ).map((st) => {
              const selected = encStatusFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setEncStatusFilter(st.id)}
                  style={
                    selected
                      ? { backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }
                      : { backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }
                  }
                  className={`et-focus-ring px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    selected ? 'shadow-md font-extrabold' : 'border hover:opacity-90'
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* TAB 1: Software Catalog Grid */}
      {activeTab === 'catalog' && (
        <>
          {catalogLoading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div
                  key={idx}
                  style={{ borderColor: cardBorder }}
                  className="et-admin-glass border rounded-2xl p-5 h-56 animate-pulse"
                />
              ))}
            </div>
          ) : filteredCatalog.length === 0 ? (
            <AdminEmptyState
              icon={<Laptop size={24} />}
              title="Nincs megjeleníthető szoftver"
              description="Próbálj meg más keresőkifejezést vagy kategóriaszűrőt választani, vagy adj hozzá új szoftvert."
              cardBorder={cardBorder}
              cardHighlight={cardHighlight}
              textColor={textColor}
              mutedTextColor={mutedTextColor}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredCatalog.map((entry) => {
                const safeUrl = sanitizeExternalUrl(entry.websiteUrl);
                return (
                  <div
                    key={entry.id}
                    style={{ borderColor: cardBorder, color: textColor }}
                    className="et-admin-glass et-admin-kpi-card !p-0 border rounded-2xl overflow-hidden flex flex-col justify-between"
                  >
                    <div className="p-5 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          style={{
                            backgroundColor: badgeBgColor,
                            borderColor: `${cardHighlight}44`,
                            color: badgeTextColor,
                          }}
                          className="px-2.5 py-1 border rounded-full text-[10px] font-bold uppercase tracking-wider"
                        >
                          {entry.categoryLabel}
                        </span>
                        {safeUrl && (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: mutedTextColor }}
                            className="et-focus-ring p-1 rounded-lg hover:opacity-80 transition-opacity"
                            title="Hivatalos weboldal"
                            aria-label={`${entry.name} weboldala`}
                          >
                            <ExternalLink size={14} />
                          </a>
                        )}
                      </div>

                      <div>
                        <h3 style={{ color: textColor }} className="text-base font-extrabold leading-snug">
                          {entry.name}
                        </h3>
                        <p style={{ color: mutedTextColor }} className="text-xs font-semibold mt-0.5">
                          {entry.vendor} • {entry.platform || '—'}
                        </p>
                      </div>

                      <p style={{ color: mutedTextColor }} className="text-xs leading-relaxed line-clamp-3">
                        {entry.summary}
                      </p>

                      {entry.highlights.length > 0 && (
                        <ul className="space-y-1 pt-1">
                          {entry.highlights.slice(0, 3).map((hl) => (
                            <li key={hl} style={{ color: textColor }} className="text-[11px] flex items-start gap-1.5">
                              <CheckCircle2 size={12} style={{ color: badgeTextColor }} className="shrink-0 mt-0.5" />
                              <span className="line-clamp-1">{hl}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div
                      style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                      className="p-4 border-t flex items-center justify-between gap-2"
                    >
                      <span style={{ color: mutedTextColor }} className="text-[11px] truncate">
                        {entry.license || '—'}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditCatalog(entry)}
                          style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                          className="et-admin-btn-secondary et-focus-ring border px-3 py-1.5 !min-h-0 text-xs"
                        >
                          <Pencil size={13} /> Szerkesztés
                        </button>
                        <button
                          type="button"
                          onClick={() => setEntryToDelete(entry)}
                          className="et-admin-btn-danger et-focus-ring !p-1.5 !min-h-0"
                          title="Törlés"
                          aria-label={`${entry.name} törlése`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 2: Encyclopedia Software Tools Table */}
      {activeTab === 'encyclopedia' && (
        <>
          {encError && (
            <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3">
              <AlertCircle size={18} className="text-red-400 shrink-0" />
              <p className="text-red-400 text-sm flex-1">{encError}</p>
              <button onClick={loadEncTools} className="text-red-400 text-sm font-bold hover:text-red-300">
                Újrapróbálás
              </button>
            </div>
          )}

          {!encLoading && filteredEncTools.length === 0 ? (
            <AdminEmptyState
              icon={<Laptop size={24} />}
              title="Nincs enciklopédia szoftverbejegyzés"
              description="Adj hozzá egy digitális eszközt vagy szoftvert az enciklopédiához."
              cardBorder={cardBorder}
              cardHighlight={cardHighlight}
              textColor={textColor}
              mutedTextColor={mutedTextColor}
            />
          ) : (
            <div style={{ borderColor: cardBorder }} className="et-admin-glass border rounded-2xl overflow-hidden">
              <div className="et-admin-table-wrap overflow-x-auto">
                <table className="et-admin-table w-full text-sm">
                  <thead>
                    <tr style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="border-b text-left">
                      <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide">
                        Szoftver
                      </th>
                      <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                        Altípus / Márka
                      </th>
                      <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                        Státusz
                      </th>
                      <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-right">
                        Műveletek
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {encLoading ? (
                      Array.from({ length: 3 }).map((_, idx) => (
                        <tr key={idx}>
                          <td colSpan={4} className="px-4 py-4">
                            <div className="h-5 rounded bg-white/10 animate-pulse" />
                          </td>
                        </tr>
                      ))
                    ) : (
                      filteredEncTools.map((t) => {
                        const badge = STATUS_BADGE[t.status];
                        return (
                          <tr key={t.id} style={{ borderColor: cardBorder }} className="border-b last:border-b-0">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                {t.image_url ? (
                                  <img
                                    src={t.image_url}
                                    alt={t.name}
                                    className="w-9 h-9 rounded-lg object-cover border shrink-0"
                                    style={{ borderColor: cardBorder, backgroundColor: inputBg }}
                                  />
                                ) : (
                                  <div
                                    className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                                    style={{ borderColor: cardBorder, backgroundColor: inputBg, color: mutedTextColor }}
                                  >
                                    <Laptop size={14} />
                                  </div>
                                )}
                                <span style={{ color: textColor }} className="font-bold">
                                  {t.name}
                                </span>
                              </div>
                            </td>
                            <td style={{ color: mutedTextColor }} className="px-4 py-3 text-xs">
                              {[t.subtype, t.brand].filter(Boolean).join(' • ') || '—'}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.class}`}>
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={togglingId === t.id}
                                  onClick={() => handleToggleToolStatus(t)}
                                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                                  className="et-admin-btn-secondary et-focus-ring border !p-1.5 !min-h-0"
                                  title={t.status === 'active' ? 'Kivezetés' : 'Aktiválás'}
                                  aria-label={t.status === 'active' ? 'Kivezetés' : 'Aktiválás'}
                                >
                                  {t.status === 'active' ? <PowerOff size={14} /> : <Power size={14} />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTool(t);
                                    setToolModalOpen(true);
                                  }}
                                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                                  className="et-admin-btn-secondary et-focus-ring border px-2.5 py-1.5 !min-h-0 text-xs"
                                >
                                  <Pencil size={13} /> Szerkesztés
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setToolToDelete(t)}
                                  className="et-admin-btn-danger et-focus-ring !p-1.5 !min-h-0"
                                  title="Törlés"
                                  aria-label={`${t.name} törlése`}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Catalog Create/Edit Modal */}
      {catalogModalOpen && (
        <div className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-md flex justify-center p-2 sm:p-4 overflow-y-auto">
          <div
            style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
            className="et-admin-modal my-auto w-full max-w-2xl border shadow-2xl overflow-hidden"
          >
            <div
              style={{ backgroundColor: headerBg, borderColor: cardBorder }}
              className="px-6 py-4 border-b flex items-center justify-between"
            >
              <h2 style={{ color: textColor }} className="text-base font-black flex items-center gap-2">
                <Laptop size={18} style={{ color: cardHighlight }} />
                {editingEntry ? 'Szoftver szerkesztése' : 'Új szoftver hozzáadása'}
              </h2>
              <button
                type="button"
                onClick={() => setCatalogModalOpen(false)}
                style={{ backgroundColor: innerCardBg, color: textColor }}
                className="et-focus-ring p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                aria-label="Bezárás"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveCatalog} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Szoftver neve *
                  </label>
                  <input
                    type="text"
                    required
                    value={catalogForm.name}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="pl. Graphisoft Archicad"
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Fejlesztő / Gyártó
                  </label>
                  <input
                    type="text"
                    value={catalogForm.vendor}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, vendor: e.target.value }))}
                    placeholder="pl. Graphisoft"
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Kategória
                  </label>
                  <select
                    value={catalogForm.category}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, category: e.target.value as SoftwareCategory }))}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  >
                    {(Object.entries(SOFTWARE_CATEGORY_LABELS) as Array<[SoftwareCategory, string]>).map(([val, lbl]) => (
                      <option key={val} value={val}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Licenc típusa
                  </label>
                  <input
                    type="text"
                    value={catalogForm.license}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, license: e.target.value }))}
                    placeholder="pl. Előfizetés / Oktatási"
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Platform
                  </label>
                  <input
                    type="text"
                    value={catalogForm.platform}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, platform: e.target.value }))}
                    placeholder="pl. Windows, macOS"
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                  Rövid leírás
                </label>
                <textarea
                  rows={3}
                  value={catalogForm.summary}
                  onChange={(e) => setCatalogForm((f) => ({ ...f, summary: e.target.value }))}
                  placeholder="A szoftver rövid szakmai bemutatása..."
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                  className="et-admin-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Fő funkciók (soronként egy)
                  </label>
                  <textarea
                    rows={3}
                    value={catalogForm.highlightsText}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, highlightsText: e.target.value }))}
                    placeholder="Valós idejű 2D/3D dokumentáció..."
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Célcsoportok (vesszővel elválasztva)
                  </label>
                  <input
                    type="text"
                    value={catalogForm.targetRolesText}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, targetRolesText: e.target.value }))}
                    placeholder="Építész tervező, BIM menedzser, Tanuló"
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs mb-3"
                  />
                  <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                    Hivatalos weboldal URL
                  </label>
                  <input
                    type="url"
                    value={catalogForm.websiteUrl}
                    onChange={(e) => setCatalogForm((f) => ({ ...f, websiteUrl: e.target.value }))}
                    placeholder="https://..."
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div
                style={{ borderColor: cardBorder }}
                className="pt-4 border-t flex items-center justify-end gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => setCatalogModalOpen(false)}
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  disabled={savingCatalog}
                  style={{ backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }}
                  className="et-admin-btn-primary et-focus-ring px-5 py-2 shadow-md"
                >
                  <Save size={14} /> {savingCatalog ? 'Mentés...' : 'Mentés'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Encyclopedia Tool Editor Modal */}
      {toolModalOpen && (
        <EditToolModal
          tool={editingTool}
          onClose={() => {
            setToolModalOpen(false);
            setEditingTool(null);
          }}
          onSaved={handleSavedTool}
          defaultType={SOFTWARE_TOOL_TYPE}
        />
      )}

      {/* Delete Catalog Entry Confirm */}
      <ConfirmDialog
        open={!!entryToDelete}
        title="Szoftver törlése"
        message={`Biztosan törölni szeretnéd a(z) „${entryToDelete?.name || ''}” szoftvert a katalógusból?`}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setEntryToDelete(null)}
        onConfirm={handleDeleteCatalogEntry}
      />

      {/* Reset Catalog Confirm */}
      <ConfirmDialog
        open={resetConfirmOpen}
        title="Alapértelmezett katalógus visszaállítása"
        message="Biztosan visszaállítod a gyári szoftverkatalógust? A jelenlegi módosítások felülíródnak."
        confirmLabel="Visszaállítás"
        onCancel={() => setResetConfirmOpen(false)}
        onConfirm={handleResetCatalog}
      />

      {/* Delete Encyclopedia Tool Confirm */}
      <ConfirmDialog
        open={!!toolToDelete}
        title="Szoftver törlése"
        message={`Biztosan törölni szeretnéd a(z) „${toolToDelete?.name || ''}” bejegyzést?`}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setToolToDelete(null)}
        onConfirm={async () => {
          if (!toolToDelete) return;
          try {
            await deleteTool(toolToDelete.id);
            setEncTools((prev) => prev.filter((item) => item.id !== toolToDelete.id));
            toast.success('Szoftver sikeresen törölve.');
          } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Hiba a szoftver törlésekor.');
          } finally {
            setToolToDelete(null);
          }
        }}
      />
    </div>
  );
}
