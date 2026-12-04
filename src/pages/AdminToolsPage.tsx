import { useState, useEffect, useCallback, useMemo } from 'react';
import { Pencil, AlertCircle, RefreshCw, Wrench, Plus, Search, Power, PowerOff, Trash2, List, LayoutGrid, X } from 'lucide-react';
import type { Tool } from '../lib/supabase';
import { listTools, setToolStatus, deleteTool } from '../services/toolService';
import { useToast } from '../components/ToastProvider';
import EditToolModal from '../components/EditToolModal';
import ConfirmDialog from '../components/ConfirmDialog';
import PaginationControls, { usePagination } from '../components/PaginationControls';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';

type StatusFilter = 'all' | Tool['status'];
type ViewMode = 'list' | 'grid';

const ITEMS_PER_PAGE = 20;
const SOFTWARE_TOOL_TYPE = 'Digitális eszközök és szoftverek';
const VIEW_MODE_STORAGE_KEY = 'et_admin_tools_view_mode';

function readStoredViewMode(): ViewMode {
  try {
    const val = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (val === 'grid' || val === 'list') return val;
  } catch {
    // Storage unavailable
  }
  return 'list';
}

function stripMarkdownPreview(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeSearchText(value: string): string {
  return value
    .toLocaleLowerCase('hu-HU')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const STATUS_BADGE: Record<Tool['status'], { label: string; class: string }> = {
  active: { label: 'Aktív', class: 'bg-green-500/10 text-green-400 border-green-500/20' },
  discontinued: { label: 'Kivezetve', class: 'bg-gray-500/10 text-gray-400 border-gray-500/20' },
};

interface AdminToolsPageProps {
  initialSearchQuery?: string;
  readOnly?: boolean;
}

export default function AdminToolsPage({ initialSearchQuery, readOnly = false }: AdminToolsPageProps = {}) {
  const toast = useToast();
  const [tools, setTools] = useState<Tool[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(initialSearchQuery || '');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>(() => readStoredViewMode());
  const [editing, setEditing] = useState<Tool | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [toolToDelete, setToolToDelete] = useState<Tool | null>(null);

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearch(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const loadTools = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listTools({ status: 'all' });
      setTools(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba történt az eszközök betöltésekor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTools();
  }, [loadTools]);

  const nonSoftwareTools = useMemo(
    () => tools.filter((t) => (t.type ?? '').trim() !== SOFTWARE_TOOL_TYPE),
    [tools]
  );

  const availableCategories = useMemo(() => {
    return Array.from(
      new Set(
        nonSoftwareTools
          .map((t) => (t.type ?? '').trim())
          .filter((type) => type.length > 0)
      )
    ).sort((a, b) => a.localeCompare(b, 'hu'));
  }, [nonSoftwareTools]);

  const availableBrands = useMemo(() => {
    return Array.from(
      new Set(
        nonSoftwareTools
          .map((t) => (t.brand ?? '').trim())
          .filter((b) => b.length > 0)
      )
    ).sort((a, b) => a.localeCompare(b, 'hu'));
  }, [nonSoftwareTools]);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(search);
    return nonSoftwareTools.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && (t.type ?? '').trim() !== categoryFilter) return false;
      if (brandFilter !== 'all' && (t.brand ?? '').trim() !== brandFilter) return false;
      if (!q) return true;
      return (
        normalizeSearchText(t.name).includes(q) ||
        normalizeSearchText(t.type ?? '').includes(q) ||
        normalizeSearchText(t.subtype ?? '').includes(q) ||
        normalizeSearchText(t.brand ?? '').includes(q) ||
        normalizeSearchText(t.description ?? '').includes(q)
      );
    });
  }, [nonSoftwareTools, search, categoryFilter, brandFilter, statusFilter]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    paginatedItems,
  } = usePagination(filtered, ITEMS_PER_PAGE, `${search}|${categoryFilter}|${brandFilter}|${statusFilter}`);

  function handleViewModeChange(next: ViewMode) {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, next);
    } catch {
      // Storage unavailable
    }
  }

  function clearAllFilters() {
    setSearch('');
    setCategoryFilter('all');
    setBrandFilter('all');
    setStatusFilter('all');
  }

  const hasActiveFilters = Boolean(
    search.trim() || categoryFilter !== 'all' || brandFilter !== 'all' || statusFilter !== 'all'
  );

  useEffect(() => {
    if (search && filtered.length > 0) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`admin-tool-${filtered[0].id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('ring-4', 'ring-amber-400', 'transition-all');
          setTimeout(() => {
            el.classList.remove('ring-4', 'ring-amber-400');
          }, 2500);
        }
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [search, filtered]);

  async function toggleStatus(tool: Tool) {
    const next: Tool['status'] = tool.status === 'active' ? 'discontinued' : 'active';
    setTogglingId(tool.id);
    try {
      await setToolStatus(tool.id, next);
      setTools((prev) =>
        prev.map((t) => (t.id === tool.id ? { ...t, status: next, updated_at: new Date().toISOString() } : t))
      );
      toast.success(`Eszköz ${next === 'active' ? 'aktíválva' : 'kivezetve'}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Státusz módosítás sikertelen.');
    } finally {
      setTogglingId(null);
    }
  }

  function openCreate() {
    setEditing(null);
    setEditorOpen(true);
  }

  function openEdit(tool: Tool) {
    setEditing(tool);
    setEditorOpen(true);
  }

  function closeEditor() {
    setEditorOpen(false);
    setEditing(null);
  }

  function handleSaved(saved: Tool) {
    setTools((prev) => {
      const existed = prev.some((t) => t.id === saved.id || (Boolean(saved.slug) && t.slug === saved.slug));
      if (existed) {
        return prev.map((t) => (t.id === saved.id || (Boolean(saved.slug) && t.slug === saved.slug) ? { ...t, ...saved } : t));
      }
      return [saved, ...prev];
    });
    toast.success('Eszköz sikeresen elmentve.');
    closeEditor();
  }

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

  const selectClass =
    'et-admin-input px-3 py-2 text-xs font-semibold';

  if (readOnly) {
    return (
      <div className="space-y-6 sm:space-y-8 animate-fadeIn text-slate-100">
        {/* Partner Header Banner */}
        <div className="bg-gradient-to-r from-slate-900 via-blue-950/40 to-slate-900 border border-blue-500/20 rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold uppercase tracking-wider">
              <Wrench className="w-3.5 h-3.5" /> Katalógus
            </div>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              Eszközök &amp; gépek enciklopédiája
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm max-w-2xl leading-relaxed">
              {tools.length} eszköz rögzítve a platform katalógusában.
            </p>
          </div>
          {!loading && (
            <button
              onClick={loadTools}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold rounded-xl transition-colors cursor-pointer shrink-0"
            >
              <RefreshCw size={14} /> Frissítés
            </button>
          )}
        </div>

        {/* Filter Bar */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Keresés eszköz vagy gép neve alapján..."
              className="w-full bg-slate-800 border border-slate-700 text-white placeholder-slate-400 rounded-xl pl-9 pr-3 py-2 text-xs font-medium focus:outline-none focus:border-blue-500 transition-colors"
            />
          </div>
          <select
            className="bg-slate-800 border border-slate-700 text-white rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-blue-500 transition-colors cursor-pointer"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all" className="bg-slate-900 text-white">Összes kategória</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat} className="bg-slate-900 text-white">{cat}</option>
            ))}
          </select>
          <select
            className="bg-slate-800 border border-slate-700 text-white rounded-xl px-3 py-2 text-xs font-bold focus:outline-none focus:border-blue-500 transition-colors cursor-pointer"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          >
            <option value="all" className="bg-slate-900 text-white">Összes státusz</option>
            <option value="active" className="bg-slate-900 text-white">Aktív</option>
            <option value="discontinued" className="bg-slate-900 text-white">Kivezetve</option>
          </select>
        </div>

        {error && (
          <div className="p-4 bg-red-950/50 border border-red-500/30 rounded-2xl flex items-center gap-3">
            <AlertCircle size={18} className="text-red-400 flex-shrink-0" />
            <p className="text-red-300 text-xs flex-1">{error}</p>
            <button onClick={loadTools} className="text-red-300 text-xs font-bold hover:text-white cursor-pointer">
              Újrapróbálás
            </button>
          </div>
        )}

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/60 border-b border-slate-800 text-slate-400 font-bold uppercase tracking-wider">
                  <th className="px-4 py-3">Eszköz / Gép</th>
                  <th className="px-4 py-3 whitespace-nowrap">Kategória</th>
                  <th className="px-4 py-3 whitespace-nowrap">Státusz</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {loading &&
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      <td className="px-4 py-3.5"><div className="h-4 w-40 bg-slate-800 rounded animate-pulse" /></td>
                      <td className="px-4 py-3.5"><div className="h-4 w-24 bg-slate-800 rounded animate-pulse" /></td>
                      <td className="px-4 py-3.5"><div className="h-5 w-20 bg-slate-800 rounded-full animate-pulse" /></td>
                    </tr>
                  ))}

                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={3} className="px-4 py-14 text-center">
                      <Wrench size={32} className="mx-auto text-slate-600 mb-3" />
                      <p className="text-slate-400 text-xs">
                        {search || categoryFilter !== 'all' || statusFilter !== 'all'
                          ? 'Nincs a szűrőknek megfelelő eszköz vagy gép.'
                          : 'Még nincs eszköz rögzítve.'}
                      </p>
                    </td>
                  </tr>
                )}

                {!loading &&
                  paginatedItems.map((t) => {
                    const badge = STATUS_BADGE[t.status];
                    return (
                      <tr key={t.id} id={`admin-tool-${t.id}`} className="hover:bg-slate-800/40 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {t.image_url ? (
                              <img
                                src={t.image_url}
                                alt={t.name}
                                className="w-9 h-9 rounded-lg object-cover border border-slate-700 shrink-0 bg-slate-950"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg border border-slate-700 bg-slate-950 flex items-center justify-center shrink-0 text-slate-500">
                                <Wrench size={14} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-white line-clamp-1">{t.name}</p>
                              {(t.subtype || t.brand) && (
                                <p className="text-slate-400 text-[11px] line-clamp-1 mt-0.5">
                                  {[t.subtype, t.brand].filter(Boolean).join(' • ')}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-300 whitespace-nowrap">{t.type ?? '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          {!loading && totalPages > 1 && (
            <div className="px-4 pb-4">
              <PaginationControls
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={filtered.length}
                itemLabel="eszköz"
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Eszközök & gépek enciklopédiája"
        description={`Összesen ${nonSoftwareTools.length} bejegyzés${hasActiveFilters ? ` • Szűrt találat: ${filtered.length}` : ''}`}
        icon={<Wrench size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            {!loading && (
              <button
                type="button"
                onClick={loadTools}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
              >
                <RefreshCw size={14} /> Frissítés
              </button>
            )}
            {!readOnly && (
              <button
                type="button"
                onClick={openCreate}
                style={{ backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }}
                className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-lg"
              >
                <Plus size={15} /> Új eszköz hozzáadása
              </button>
            )}
          </div>
        }
      />

      {/* Search, Filters & View Mode Switcher */}
      <div style={{ borderColor: cardBorder }} className="et-admin-glass border rounded-2xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0">
            <Search size={15} aria-hidden="true" style={{ color: mutedTextColor }} className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Keresés név, kategória, gyártó vagy leírás alapján..."
              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
              className="et-admin-input w-full pl-9 pr-8 py-2 text-xs sm:text-sm placeholder:opacity-60"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                style={{ color: mutedTextColor }}
                className="et-focus-ring absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md hover:opacity-80 cursor-pointer"
                aria-label="Keresés törlése"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* View Mode Toggle */}
          <div
            style={{ backgroundColor: inputBg, borderColor: cardBorder }}
            className="inline-flex items-center p-1 border rounded-xl shrink-0 self-start lg:self-auto"
            role="group"
            aria-label="Nézet kiválasztása"
          >
            <button
              type="button"
              onClick={() => handleViewModeChange('list')}
              aria-pressed={viewMode === 'list'}
              style={
                viewMode === 'list'
                  ? { backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }
                  : { color: mutedTextColor }
              }
              className={`et-focus-ring inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                viewMode === 'list' ? 'font-extrabold shadow-sm' : 'font-semibold hover:opacity-90'
              }`}
            >
              <List size={14} /> Lista nézet
            </button>
            <button
              type="button"
              onClick={() => handleViewModeChange('grid')}
              aria-pressed={viewMode === 'grid'}
              style={
                viewMode === 'grid'
                  ? { backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }
                  : { color: mutedTextColor }
              }
              className={`et-focus-ring inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                viewMode === 'grid' ? 'font-extrabold shadow-sm' : 'font-semibold hover:opacity-90'
              }`}
            >
              <LayoutGrid size={14} /> Csempe nézet
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Kategóriaszűrő"
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
            className={`${selectClass} et-focus-ring`}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="all">Összes kategória</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>

          <select
            aria-label="Gyártószűrő"
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
            className={`${selectClass} et-focus-ring max-w-full sm:max-w-[240px]`}
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
          >
            <option value="all">Összes gyártó</option>
            {availableBrands.map((brand) => (
              <option key={brand} value={brand}>{brand}</option>
            ))}
          </select>

          <select
            aria-label="Státuszszűrő"
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
            className={`${selectClass} et-focus-ring`}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          >
            <option value="all">Összes státusz</option>
            <option value="active">Aktív</option>
            <option value="discontinued">Kivezetve</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAllFilters}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-admin-btn-secondary et-focus-ring border px-3 py-1.5 !min-h-[38px] text-xs"
            >
              <X size={13} /> Szűrők törlése
            </button>
          )}

          <span style={{ color: mutedTextColor }} className="text-xs font-semibold ml-auto">
            Találatok: {filtered.length} / {nonSoftwareTools.length}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3">
          <AlertCircle size={18} className="text-red-400 flex-shrink-0" />
          <p className="text-red-400 text-sm flex-1">{error}</p>
          <button onClick={loadTools} className="text-red-400 text-sm font-bold hover:text-red-300 cursor-pointer">
            Újrapróbálás
          </button>
        </div>
      )}

      {!loading && filtered.length === 0 ? (
        <AdminEmptyState
          icon={<Wrench size={24} />}
          title={hasActiveFilters ? 'Nincs a szűrőknek megfelelő eszköz vagy gép' : 'Még nincs eszköz rögzítve'}
          description={
            hasActiveFilters
              ? 'Próbálj meg más keresőkifejezést vagy töröld a szűrőket.'
              : 'Adj hozzá új eszközt vagy gépet a nyilvános katalógushoz.'
          }
          cardBorder={cardBorder}
          cardHighlight={cardHighlight}
          textColor={textColor}
          mutedTextColor={mutedTextColor}
        />
      ) : viewMode === 'list' ? (
        <div style={{ borderColor: cardBorder }} className="et-admin-glass border rounded-2xl overflow-hidden">
          <div className="et-admin-table-wrap overflow-x-auto">
            <table className="et-admin-table w-full text-sm">
              <thead>
                <tr style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="border-b text-left">
                  <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide">
                    Eszköz / Gép
                  </th>
                  <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Kategória
                  </th>
                  <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Gyártó
                  </th>
                  <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide whitespace-nowrap">
                    Státusz
                  </th>
                  {!readOnly && (
                    <th style={{ color: mutedTextColor }} className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-right">
                      Műveletek
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {loading &&
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} style={{ borderColor: cardBorder }} className="border-b">
                      <td className="px-4 py-3.5"><div className="h-4 w-48 bg-white/10 rounded animate-pulse" /></td>
                      <td className="px-4 py-3.5"><div className="h-4 w-24 bg-white/10 rounded animate-pulse" /></td>
                      <td className="px-4 py-3.5"><div className="h-4 w-28 bg-white/10 rounded animate-pulse" /></td>
                      <td className="px-4 py-3.5"><div className="h-5 w-20 bg-white/10 rounded-full animate-pulse" /></td>
                      <td className="px-4 py-3.5"><div className="h-4 w-24 bg-white/10 rounded animate-pulse ml-auto" /></td>
                    </tr>
                  ))}

                {!loading &&
                  paginatedItems.map((t) => {
                    const badge = STATUS_BADGE[t.status];
                    const isActive = t.status === 'active';
                    return (
                      <tr key={t.id} id={`admin-tool-${t.id}`} style={{ borderColor: cardBorder }} className="border-b last:border-b-0">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {t.image_url ? (
                              <img
                                src={t.image_url}
                                alt={t.name}
                                className="w-10 h-10 rounded-lg object-cover border shrink-0"
                                style={{ borderColor: cardBorder, backgroundColor: inputBg }}
                              />
                            ) : (
                              <div
                                style={{ borderColor: cardBorder, backgroundColor: inputBg, color: mutedTextColor }}
                                className="w-10 h-10 rounded-lg border flex items-center justify-center shrink-0"
                              >
                                <Wrench size={15} />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p style={{ color: textColor }} className="font-bold line-clamp-1">{t.name}</p>
                              {t.subtype && (
                                <p style={{ color: mutedTextColor }} className="text-xs line-clamp-1 mt-0.5">
                                  {t.subtype}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td style={{ color: mutedTextColor }} className="px-4 py-3 whitespace-nowrap text-xs">
                          {t.type ?? '—'}
                        </td>
                        <td style={{ color: mutedTextColor }} className="px-4 py-3 text-xs max-w-[200px] truncate">
                          {t.brand || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                        </td>
                        {!readOnly && (
                          <td className="px-4 py-3.5">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEdit(t)}
                                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                                className="et-admin-btn-secondary et-focus-ring border px-2.5 py-1.5 !min-h-0 text-xs"
                              >
                                <Pencil size={12} /> Szerkesztés
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleStatus(t)}
                                disabled={togglingId === t.id}
                                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: isActive ? '#FBBF24' : '#34D399' }}
                                className="et-admin-btn-secondary et-focus-ring border px-2.5 py-1.5 !min-h-0 text-xs disabled:opacity-40"
                                title={isActive ? 'Kivezet' : 'Aktivál'}
                              >
                                {isActive ? <PowerOff size={12} /> : <Power size={12} />}
                                {isActive ? 'Kivezet' : 'Aktivál'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setToolToDelete(t)}
                                className="et-admin-btn-danger et-focus-ring !p-1.5 !min-h-0"
                                title="Eszköz törlése"
                                aria-label={`${t.name} törlése`}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
          {!loading && totalPages > 1 && (
            <div className="px-4 pb-4">
              <PaginationControls
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={filtered.length}
                itemLabel="eszköz"
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} style={{ borderColor: cardBorder }} className="et-admin-glass border rounded-2xl h-72 animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {paginatedItems.map((t) => {
                const badge = STATUS_BADGE[t.status];
                const isActive = t.status === 'active';
                const shortDesc = stripMarkdownPreview(t.description);
                return (
                  <div
                    key={t.id}
                    id={`admin-tool-${t.id}`}
                    style={{ borderColor: cardBorder, color: textColor }}
                    className="et-admin-glass et-admin-kpi-card !p-0 border rounded-2xl overflow-hidden flex flex-col justify-between group"
                  >
                    <div>
                      <div className="relative h-44 overflow-hidden flex items-center justify-center" style={{ backgroundColor: inputBg }}>
                        {t.image_url ? (
                          <img
                            src={t.image_url}
                            alt={t.name}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 opacity-90"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <div style={{ color: mutedTextColor }} className="flex flex-col items-center gap-2 opacity-60">
                            <Wrench size={30} />
                            <span className="text-[11px] font-semibold">Nincs feltöltött kép</span>
                          </div>
                        )}
                        <div
                          aria-hidden="true"
                          className="absolute inset-0 pointer-events-none"
                          style={{ background: `linear-gradient(to top, ${cardBg}, transparent 60%)` }}
                        />
                        {t.type && (
                          <span
                            style={{ backgroundColor: `${cardBg}E6`, borderColor: `${cardHighlight}55`, color: badgeTextColor }}
                            className="absolute top-3 left-3 px-2.5 py-1 backdrop-blur-md border rounded-full text-[10px] font-bold max-w-[60%] truncate"
                          >
                            {t.type}
                          </span>
                        )}
                        <span
                          style={{ backgroundColor: `${cardBg}E6` }}
                          className={`absolute top-3 right-3 px-2.5 py-0.5 backdrop-blur-md rounded-full text-[10px] font-bold border ${badge.class}`}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="p-5 space-y-2.5">
                        <h3 style={{ color: textColor }} className="text-base font-extrabold leading-snug line-clamp-2">
                          {t.name}
                        </h3>
                        {(t.brand || t.subtype) && (
                          <p style={{ color: badgeTextColor }} className="text-xs font-bold line-clamp-1">
                            {[t.brand, t.subtype].filter(Boolean).join(' • ')}
                          </p>
                        )}
                        {shortDesc && (
                          <p style={{ color: mutedTextColor }} className="text-xs leading-relaxed line-clamp-2">
                            {shortDesc}
                          </p>
                        )}
                      </div>
                    </div>

                    {!readOnly && (
                      <div
                        style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                        className="p-4 border-t flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => toggleStatus(t)}
                          disabled={togglingId === t.id}
                          style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: isActive ? '#FBBF24' : '#34D399' }}
                          className="et-admin-btn-secondary et-focus-ring border px-2.5 py-1.5 !min-h-0 text-xs disabled:opacity-40"
                          title={isActive ? 'Kivezet' : 'Aktivál'}
                        >
                          {isActive ? <PowerOff size={12} /> : <Power size={12} />}
                          {isActive ? 'Kivezet' : 'Aktivál'}
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEdit(t)}
                            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                            className="et-admin-btn-secondary et-focus-ring border px-3 py-1.5 !min-h-0 text-xs"
                          >
                            <Pencil size={12} /> Szerkesztés
                          </button>
                          <button
                            type="button"
                            onClick={() => setToolToDelete(t)}
                            className="et-admin-btn-danger et-focus-ring !p-1.5 !min-h-0"
                            title="Eszköz törlése"
                            aria-label={`${t.name} törlése`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {!loading && totalPages > 1 && (
            <PaginationControls
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filtered.length}
              itemLabel="eszköz"
              onPageChange={setCurrentPage}
            />
          )}
        </div>
      )}

      {editorOpen && (
        <EditToolModal
          tool={editing}
          onClose={closeEditor}
          onSaved={handleSaved}
          excludeSoftwareCategory
        />
      )}

      <ConfirmDialog
        open={!!toolToDelete}
        title="Eszköz törlése"
        message={`Biztosan törölni szeretnéd a(z) „${toolToDelete?.name || ''}” eszközt?`}
        confirmLabel="Törlés"
        destructive
        onCancel={() => setToolToDelete(null)}
        onConfirm={async () => {
          if (!toolToDelete) return;
          try {
            await deleteTool(toolToDelete.id);
            setTools((prev) => prev.filter((item) => item.id !== toolToDelete.id));
            toast.success('Eszköz sikeresen törölve.');
          } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Hiba az eszköz törlésekor.');
          } finally {
            setToolToDelete(null);
          }
        }}
      />
    </div>
  );
}
