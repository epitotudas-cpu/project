import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  BookOpen,
  Plus,
  Search,
  Pencil,
  Trash2,
  Copy,
  Eye,
  CheckCircle2,
  XCircle,
  Sparkles,
  FileText,
  Settings,
  Save,
  HardHat,
  Construction,
} from 'lucide-react';
import type { Article, Category } from '../lib/supabase';
import * as articleService from '../services/articleService';
import { listCategories } from '../services/categoryService';
import {
  getArticleSettingsForType,
  saveArticleSettingsForType,
  type TypePageSettings,
} from '../services/articleSettingsService';
import { useToast } from '../components/ToastProvider';
import EditArticleModal from '../components/EditArticleModal';
import ConfirmDialog from '../components/ConfirmDialog';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import { useAuth } from '../contexts/AuthContext';
import { hasModuleActionPermission } from '../services/permissionService';

export type GuidesSubTab = 'list' | 'by-trade' | 'templates' | 'settings';

const STATUS_BADGES: Record<Article['status'], { label: string; class: string }> = {
  draft: { label: 'Piszkozat', class: 'bg-gray-500/10 text-gray-400 border-gray-500/20' },
  pending: { label: 'Jóváhagyásra vár', class: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  review: { label: 'Felülvizsgálat', class: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  approved: { label: 'Jóváhagyva', class: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  published: { label: 'Közzétéve', class: 'bg-green-500/10 text-green-400 border-green-500/20' },
  rejected: { label: 'Elutasítva', class: 'bg-red-500/10 text-red-400 border-red-500/20' },
  archived: { label: 'Archivált', class: 'bg-gray-700/10 text-gray-500 border-gray-700/20' },
};

const DIFFICULTY_LABELS: Record<string, string> = {
  beginner: 'Kezdő',
  kezdő: 'Kezdő',
  intermediate: 'Középhaladó',
  középhaladó: 'Középhaladó',
  advanced: 'Haladó',
  haladó: 'Haladó',
  expert: 'Mester',
  mester: 'Mester',
};

const TRADES_LIST = [
  'Hőszigetelő',
  'Kőműves',
  'Szárazépítő / Gipszkartonozó',
  'Burkoló',
  'Ács / Zsaluzó',
  'Tetőfedő',
  'Épületgépész',
  'Villanyszerelő',
  'Festő & Mázoló',
];

const PREDEFINED_TEMPLATES = [
  {
    id: 'eps-insulation',
    title: 'EPS Homlokzati Hőszigetelés Lépésről Lépésre',
    trade: 'Hőszigetelő',
    difficulty: 'intermediate',
    excerpt: 'Gyakorlati útmutató EPS homlokzati hőszigetelés előkészítéséhez, ragasztásához, dübelezéséhez és hálózásához.',
    content: `## 1. BEVEZETÉS ÉS ALKALMAZÁSI TERÜLET
Az EPS (expandált polisztirol) homlokzati hőszigetelés az egyik leghatékonyabb és legelterjedtebb hőszigetelési technológia.

## 2. ELŐKÉSZÍTÉS ÉS FÜLEK
- Falfelület tisztítása, pormentesítése, alapozása
- Indítóprofil vízszintes rögzítése beütődűbellel

## 3. LÉPÉSRŐL LÉPÉSRE KIVITELEZÉS
1. **Ragasztó bekeverése**: Előírt vízmennyiséggel csomómentesre keverni.
2. **Pont-perem módszer**: A lapok szélén körbe, közepén 3 ponton kenjük a ragasztót (min. 40% fedés).
3. **Kötésben rakás**: A lapokat alulról felfelé, kötésben helyezzük el.
4. **Dübelezés**: Ragasztó száradása után (24h) m²-enként 6 db tárcsás dübel beépítése.
5. **Üvegszövet háló beágyazása**: Háló átfedése min. 10 cm.

## 4. GYAKORI KIVITELEZÉSI HIBAK
- Hézagok ragasztóval való kitöltése (hőhíd)
- Pont-perem módszer kihagyása (csak pogácsázás)
- Dübelezés elmulasztása vagy nem megfelelő mélysége

## 5. MINŐSÉGELLENŐRZÉSI ELLENŐRZŐLISTA
- [ ] Falfelület egyenessége és tapadása ellenőrizve
- [ ] Lapok síkpontossága ellenőrizve csiszolással
- [ ] Dübelek tányérja egy síkban van az EPS lappal
- [ ] Hálóátfedések min. 10 cm-esek`,
  },
  {
    id: 'drywall-wall',
    title: 'Gipszkarton Válaszfal Építése Szerkezetépítéssel',
    trade: 'Szárazépítő / Gipszkartonozó',
    difficulty: 'intermediate',
    excerpt: 'Lépésről lépésre gipszkarton válaszfal váza, szigetelése és borítása.',
    content: `## 1. ALAPOK ÉS ELŐKÉSZÍTÉS
UW profilok rögzítése aljzatra és födémre szigetelő szalaggal ellátva.

## 2. KIVITELEZÉS
1. CW profilok beállítása 60 cm tengelytávval.
2. Egyoldali gipszkarton borítás.
3. Ásványgyapot szigetelés elhelyezése.
4. Másik oldali borítás és hézagolás (Q1-Q4).`,
  },
  {
    id: 'tiling-bathroom',
    title: 'Fürdőszobai Hidegburkolás és Vízszigetelés Rétegrendje',
    trade: 'Burkoló',
    difficulty: 'advanced',
    excerpt: 'Szakszerű kenhető vízszigetelés és lapburkolás fürdőszobában.',
    content: `## 1. ELŐKÉSZÍTÉS
Aljzat kiegyenlítése, felület portalanítása és mélyalapozása.

## 2. LÉPÉSEK
1. **Hajlatszalag beágyazása**: A sarokcsatlakozásoknál rugalmas hajlatszalag beágyazása.
2. **Kent vízszigetelés**: Két réteg keresztirányú felhordása.
3. **Ragasztás (Kétoldali kenés)**: Csemperagasztó felhordása fogazott simítóval aljzatra és csempére egyaránt (Buttering-Floating).
4. **Fugázás és szilikonozás**: Csemperagasztó száradása után fugázás, sarkokban szaniter szilikon.`,
  },
];

interface AdminGuidesPageProps {
  initialSearchQuery?: string;
}

export default function AdminGuidesPage({ initialSearchQuery }: AdminGuidesPageProps = {}) {
  const toast = useToast();
  const { profile } = useAuth();
  const {
    cardHighlight,
    cardBorder,
    headerBg,
    inputBg,
    innerCardBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);
  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };
  const canCreateGuide = hasModuleActionPermission(profile?.role, 'guides', 'create');
  const canEditGuide = hasModuleActionPermission(profile?.role, 'guides', 'edit');
  const canPublishGuide = hasModuleActionPermission(profile?.role, 'guides', 'publish');
  const canDeleteGuide = hasModuleActionPermission(profile?.role, 'guides', 'delete');

  const [activeSubTab, setActiveSubTab] = useState<GuidesSubTab>('list');
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState(initialSearchQuery || '');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [tradeFilter, setTradeFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [difficultyFilter, setDifficultyFilter] = useState<string>('all');

  // Modals & Selection States
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [previewArticle, setPreviewArticle] = useState<Article | null>(null);
  const [deletingArticle, setDeletingArticle] = useState<Article | null>(null);

  // Page Settings for utmutatok
  const [pageSettings, setPageSettings] = useState<TypePageSettings>(() =>
    getArticleSettingsForType('utmutatok')
  );

  const canManageGuide = (art: Article): boolean =>
    profile?.role === 'admin' ||
    (profile?.role === 'editor' && art.created_by === profile.id && !art.partner_id);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const cats = await listCategories();
      setCategories(cats);

      // List all articles filtered by article_type === 'utmutatok' (or empty/undefined defaulting to utmutatok)
      const artsRes = await articleService.listArticles({
        pageSize: 300,
        ...(profile?.role === 'editor' && profile?.id ? { createdBy: profile.id } : {}),
      });
      const allArts = (artsRes.rows as unknown as Article[]) || [];
      const guidesOnly = allArts.filter(
        (a) =>
          (a.article_type || 'utmutatok') === 'utmutatok' &&
          (profile?.role !== 'editor' || (a.created_by === profile.id && !a.partner_id))
      );
      setArticles(guidesOnly);

      setPageSettings(getArticleSettingsForType('utmutatok'));
    } catch {
      toast.error('Hiba a Kivitelezési Útmutatók betöltésekor.');
    } finally {
      setLoading(false);
    }
  }, [toast, profile?.role, profile?.id]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Statistics
  const stats = useMemo(() => {
    const total = articles.length;
    const published = articles.filter((a) => a.status === 'published').length;
    const draft = articles.filter((a) => a.status === 'draft').length;
    const pending = articles.filter((a) => a.status === 'pending' || a.status === 'review').length;
    const archived = articles.filter((a) => a.status === 'archived').length;
    const totalViews = articles.reduce((sum, a) => sum + (a.views || 0), 0);

    const tradesSet = new Set<string>();
    articles.forEach((a) => {
      if (a.subcategory_name) tradesSet.add(a.subcategory_name);
    });

    return { total, published, draft, pending, archived, totalViews, tradesCount: tradesSet.size };
  }, [articles]);

  // Filtered Guides
  const filteredArticles = useMemo(() => {
    return articles.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && a.category_id !== categoryFilter) return false;
      if (tradeFilter !== 'all') {
        const tradeLower = tradeFilter.toLowerCase();
        const subLower = (a.subcategory_name || '').toLowerCase();
        if (!subLower.includes(tradeLower)) return false;
      }
      if (difficultyFilter !== 'all' && a.difficulty !== difficultyFilter) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const t = a.title.toLowerCase();
        const ex = (a.excerpt || '').toLowerCase();
        const sub = (a.subcategory_name || '').toLowerCase();
        const aut = (a.author || '').toLowerCase();
        return t.includes(q) || ex.includes(q) || sub.includes(q) || aut.includes(q);
      }
      return true;
    });
  }, [articles, statusFilter, categoryFilter, tradeFilter, difficultyFilter, search]);

  // Actions
  const handleOpenCreateModal = (template?: typeof PREDEFINED_TEMPLATES[0]) => {
    if (!canCreateGuide) {
      toast.error('Nincs jogosultsága új útmutató létrehozásához.');
      return;
    }
    if (template) {
      setEditingArticle({
        id: '',
        title: template.title,
        slug: '',
        excerpt: template.excerpt,
        content: template.content,
        article_type: 'utmutatok',
        difficulty: template.difficulty as Article['difficulty'],
        subcategory_name: template.trade,
        status: 'draft',
        created_at: new Date().toISOString(),
      } as Article);
    } else {
      setEditingArticle(null);
    }
    setEditorOpen(true);
  };

  const handleDuplicate = async (artId: string) => {
    const target = articles.find((a) => a.id === artId);
    if (!canCreateGuide || !target || !canManageGuide(target)) {
      toast.error('Nincs jogosultsága útmutató duplikálásához.');
      return;
    }
    try {
      const dup = await articleService.duplicateArticle(artId);
      if (dup) {
        toast.success(`Útmutató duplikálva: "${dup.title}"`);
        await loadData();
      }
    } catch {
      toast.error('Duplikálás hiba.');
    }
  };

  const handleTogglePublish = async (art: Article) => {
    if (!canPublishGuide || !canManageGuide(art)) {
      toast.error('Nincs jogosultsága útmutató közzétételéhez.');
      return;
    }
    try {
      const newStatus = art.status === 'published' ? 'draft' : 'published';
      await articleService.setArticleStatus(art.id, newStatus);
      toast.success(
        newStatus === 'published'
          ? `"${art.title}" útmutató közzétéve!`
          : `"${art.title}" útmutató piszkozatba helyezve.`
      );
      await loadData();
    } catch {
      toast.error('Státusz frissítési hiba.');
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deletingArticle) return;
    if (!canDeleteGuide || !canManageGuide(deletingArticle)) {
      toast.error('Nincs jogosultsága útmutató törléséhez.');
      setDeletingArticle(null);
      return;
    }
    try {
      await articleService.deleteArticle(deletingArticle.id);
      toast.success(`"${deletingArticle.title}" útmutató törölve.`);
      setDeletingArticle(null);
      await loadData();
    } catch {
      toast.error('Törlési hiba.');
    }
  };

  const handleSavePageSettings = () => {
    if (!canEditGuide) {
      toast.error('Nincs jogosultsága az útmutató oldal beállításainak módosításához.');
      return;
    }
    saveArticleSettingsForType('utmutatok', pageSettings);
    toast.success('Kivitelezési útmutatók oldal beállításai sikeresen elmentve!');
  };

  return (
    <div className="space-y-6 pb-16" style={{ color: textColor }}>
      {/* 1. Header Banner & Actions */}
      <AdminPageHeader
        title="Kivitelezési Útmutatók Kezelése"
        description="Strukturált gyakorlati útmutatók, lépésről lépésre technológiai leírások, munkavédelmi előírások és ellenőrzőlisták központi szerkesztése."
        icon={<Construction size={22} />}
        badge={`${stats.total} útmutató`}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={canCreateGuide ? (
          <button
            type="button"
            onClick={() => handleOpenCreateModal()}
            style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
            className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-md"
          >
            <Plus size={16} strokeWidth={2.5} />
            <span>Új Kivitelezési Útmutató</span>
          </button>
        ) : null}
      />

      {/* 2. Top Statistics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 et-admin-grid">
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-1">
          <span className="et-admin-muted font-medium" style={{ color: mutedTextColor }}>Összes Útmutató</span>
          <div className="text-2xl font-black" style={{ color: textColor }}>{stats.total}</div>
        </div>
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-1">
          <span className="et-admin-muted font-medium text-emerald-400">Közzétéve</span>
          <div className="text-2xl font-black text-emerald-400">{stats.published}</div>
        </div>
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-1">
          <span className="et-admin-muted font-medium text-amber-400">Jóváhagyásra vár</span>
          <div className="text-2xl font-black text-amber-400">{stats.pending}</div>
        </div>
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-1">
          <span className="et-admin-muted font-medium" style={{ color: mutedTextColor }}>Piszkozat</span>
          <div className="text-2xl font-black" style={{ color: mutedTextColor }}>{stats.draft}</div>
        </div>
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-1">
          <span className="et-admin-muted font-medium text-blue-400">Lefedett Szakmák</span>
          <div className="text-2xl font-black text-blue-400">{stats.tradesCount}</div>
        </div>
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-1">
          <span className="et-admin-muted font-medium" style={{ color: badgeTextColor }}>Összes Megtekintés</span>
          <div className="text-2xl font-black" style={{ color: badgeTextColor }}>{stats.totalViews}</div>
        </div>
      </div>

      {/* 3. Sub-navigation Tabs */}
      <div
        style={{ borderColor: cardBorder }}
        className="et-admin-glass et-dashboard-enter border p-2.5 flex flex-wrap items-center gap-2"
      >
        {(
          [
            { id: 'list' as const, label: `Útmutatók Listája (${filteredArticles.length})`, icon: FileText },
            { id: 'by-trade' as const, label: 'Szakmák & Munkafolyamatok', icon: HardHat },
            ...(canCreateGuide ? [{ id: 'templates' as const, label: 'Útmutató Sablonok & Segéd', icon: Sparkles }] : []),
            ...(canEditGuide ? [{ id: 'settings' as const, label: 'Oldal Beállítások', icon: Settings }] : []),
          ] as const
        ).map(({ id, label, icon: TabIcon }) => {
          const isActive = activeSubTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveSubTab(id)}
              style={
                isActive
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { color: mutedTextColor }
              }
              className={`et-admin-btn-secondary et-focus-ring px-4 py-2 ${
                isActive ? 'shadow-md' : 'hover:bg-white/5'
              }`}
            >
              <TabIcon size={15} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* 4. TAB 1: GUIDES LIST & FILTERS */}
      {activeSubTab === 'list' && (
        <div className="space-y-6">
          {/* Search & Multi-Filter Bar */}
          <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border p-4 md:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {/* Live Search Input */}
              <div className="relative lg:col-span-2">
                <Search size={16} style={{ color: mutedTextColor }} className="absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Keresés cím, szakma vagy szerző alapján..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={fieldStyle}
                  className="et-admin-input et-focus-ring w-full pl-9 pr-3 py-2 text-xs"
                />
              </div>

              {/* Status Filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input et-focus-ring text-xs px-3 py-2"
              >
                <option value="all">Minden Státusz</option>
                <option value="published">Közzétéve</option>
                <option value="draft">Piszkozat</option>
                <option value="pending">Jóváhagyásra vár</option>
                <option value="archived">Archivált</option>
              </select>

              {/* Trade Filter */}
              <select
                value={tradeFilter}
                onChange={(e) => setTradeFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input et-focus-ring text-xs px-3 py-2"
              >
                <option value="all">Minden Szakma</option>
                {TRADES_LIST.map((tr) => (
                  <option key={tr} value={tr}>
                    {tr}
                  </option>
                ))}
              </select>

              {/* Category Filter */}
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input et-focus-ring text-xs px-3 py-2"
              >
                <option value="all">Minden Kategória</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              {/* Difficulty Filter */}
              <select
                value={difficultyFilter}
                onChange={(e) => setDifficultyFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input et-focus-ring text-xs px-3 py-2"
              >
                <option value="all">Minden Nehézségi Szint</option>
                <option value="kezdő">Kezdő</option>
                <option value="intermediate">Középhaladó</option>
                <option value="haladó">Haladó</option>
                <option value="mester">Mester</option>
              </select>
            </div>
          </div>

          {/* Guides Table */}
          {loading ? (
            <div style={{ borderColor: cardBorder }} className="et-admin-glass border py-16 text-center space-y-3">
              <div
                className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-r-transparent"
                style={{ borderColor: cardHighlight, borderRightColor: 'transparent' }}
              />
              <p className="et-admin-muted font-bold" style={{ color: mutedTextColor }}>Kivitelezési útmutatók betöltése...</p>
            </div>
          ) : filteredArticles.length === 0 ? (
            <AdminEmptyState
              icon={<BookOpen size={28} />}
              title="Nincs találat"
              description="Próbáld meg módosítani a keresési vagy szűrési feltételeket, vagy hozz létre egy új kivitelezési útmutatót!"
              cardBorder={cardBorder}
              cardHighlight={cardHighlight}
              textColor={textColor}
              mutedTextColor={mutedTextColor}
              action={
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal()}
                  style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                  className="et-admin-btn-primary et-focus-ring px-4 py-2"
                >
                  <Plus size={14} /> Új Útmutató
                </button>
              }
            />
          ) : (
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border overflow-hidden">
              <div tabIndex={0} role="region" aria-label="Kivitelezési útmutatók táblázata" className="et-admin-table-wrap admin-scroll">
                <table className="et-admin-table">
                  <thead style={{ backgroundColor: headerBg, color: mutedTextColor, borderColor: cardBorder }} className="font-bold uppercase tracking-wider border-b">
                    <tr>
                      <th className="px-6 py-4">Útmutató Címe</th>
                      <th className="px-4 py-4">Szakma / Kategória</th>
                      <th className="px-4 py-4">Nehézség</th>
                      <th className="px-4 py-4">Státusz</th>
                      <th className="px-4 py-4 text-center">Megtekintés</th>
                      <th className="px-6 py-4 text-right">Műveletek</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredArticles.map((art) => {
                      const badge = STATUS_BADGES[art.status] || STATUS_BADGES.draft;
                      const catObj = categories.find((c) => c.id === art.category_id);

                      return (
                        <tr key={art.id}>
                          <td className="px-6 py-4">
                            <div className="font-bold text-sm leading-snug" style={{ color: textColor }}>
                              {art.title}
                            </div>
                            {art.excerpt && (
                              <p className="et-admin-muted line-clamp-1 mt-0.5" style={{ color: mutedTextColor }}>{art.excerpt}</p>
                            )}
                          </td>
                          <td className="px-4 py-4">
                            <div className="space-y-1">
                              {art.subcategory_name && (
                                <span
                                  style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}45`, color: badgeTextColor }}
                                  className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black border"
                                >
                                  {art.subcategory_name}
                                </span>
                              )}
                              {catObj && (
                                <div className="et-admin-muted font-medium" style={{ color: mutedTextColor }}>{catObj.name}</div>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-4">
                            <span className="text-xs font-semibold" style={{ color: textColor }}>
                              {DIFFICULTY_LABELS[(art.difficulty || '').toLowerCase()] || art.difficulty || 'Középhaladó'}
                            </span>
                          </td>
                          <td className="px-4 py-4">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${badge.class}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="px-4 py-4 text-center font-mono font-bold" style={{ color: badgeTextColor }}>
                            {art.views || 0}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewArticle(art)}
                                style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                                className="et-focus-ring p-1.5 border text-blue-400 hover:bg-blue-500/15 rounded-lg transition-colors cursor-pointer"
                                title="Előnézet"
                              >
                                <Eye size={15} />
                              </button>
                              {canEditGuide && canManageGuide(art) && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingArticle(art);
                                  setEditorOpen(true);
                                }}
                                style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                                className="et-focus-ring p-1.5 border text-amber-400 hover:bg-amber-500/15 rounded-lg transition-colors font-bold cursor-pointer"
                                title="Szerkesztés"
                              >
                                <Pencil size={15} />
                              </button>
                              )}
                              {canPublishGuide && canManageGuide(art) && (
                              <button
                                type="button"
                                onClick={() => handleTogglePublish(art)}
                                style={{ borderColor: cardBorder }}
                                className={`et-focus-ring p-1.5 border rounded-lg transition-colors cursor-pointer ${
                                  art.status === 'published'
                                    ? 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                                    : 'bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20'
                                }`}
                                title={art.status === 'published' ? 'Visszavonás piszkozatba' : 'Közzététel'}
                              >
                                {art.status === 'published' ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                              </button>
                              )}
                              {canCreateGuide && canManageGuide(art) && (
                              <button
                                type="button"
                                onClick={() => handleDuplicate(art.id)}
                                style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                                className="et-focus-ring p-1.5 border text-cyan-400 hover:bg-cyan-500/15 rounded-lg transition-colors cursor-pointer"
                                title="Duplikálás"
                              >
                                <Copy size={15} />
                              </button>
                              )}
                              {canDeleteGuide && canManageGuide(art) && (
                              <button
                                type="button"
                                onClick={() => setDeletingArticle(art)}
                                style={{ borderColor: cardBorder }}
                                className="et-focus-ring p-1.5 border bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer"
                                title="Törlés"
                              >
                                <Trash2 size={15} />
                              </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. TAB 2: GROUPED BY TRADE */}
      {activeSubTab === 'by-trade' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 et-admin-grid">
            {TRADES_LIST.map((tradeName) => {
              const tradeArticles = articles.filter((a) =>
                (a.subcategory_name || '').toLowerCase().includes(tradeName.toLowerCase())
              );

              return (
                <div key={tradeName} style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-4">
                  <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}45`, color: badgeTextColor }}
                        className="p-2 rounded-xl border"
                      >
                        <HardHat size={18} />
                      </div>
                      <h3 className="font-extrabold text-base" style={{ color: textColor }}>{tradeName}</h3>
                    </div>
                    <span
                      style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}45`, color: badgeTextColor }}
                      className="text-xs font-bold px-3 py-1 rounded-full border shrink-0 whitespace-nowrap"
                    >
                      {tradeArticles.length} útmutató
                    </span>
                  </div>

                  {tradeArticles.length === 0 ? (
                    <p className="et-admin-muted italic py-4 text-center" style={{ color: mutedTextColor }}>
                      Még nincs közzétett útmutató ehhez a szakmához.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {tradeArticles.map((art) => (
                        <div
                          key={art.id}
                          style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                          className="et-admin-glass-tile p-3 border flex items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="text-xs font-bold line-clamp-1" style={{ color: textColor }}>{art.title}</div>
                            <div className="text-[10px] flex items-center gap-2" style={{ color: mutedTextColor }}>
                              <span>{art.author || 'ÉpítőTudás'}</span>
                              <span>•</span>
                              <span style={{ color: badgeTextColor }}>{art.views || 0} megtekintés</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingArticle(art);
                              setEditorOpen(true);
                            }}
                            style={{ color: badgeTextColor }}
                            className="et-focus-ring p-1.5 hover:bg-white/10 rounded-lg transition-colors shrink-0 cursor-pointer"
                          >
                            <Pencil size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setEditingArticle({
                        id: '',
                        title: `${tradeName} kivitelezési útmutató`,
                        slug: '',
                        article_type: 'utmutatok',
                        subcategory_name: tradeName,
                        status: 'draft',
                      } as Article);
                      setEditorOpen(true);
                    }}
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                    className="et-admin-btn-secondary et-focus-ring w-full py-2 border"
                  >
                    <Plus size={14} /> Új Útmutató Ehhez a Szakmához
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 6. TAB 3: GUIDES TEMPLATES & ASSISTANT */}
      {activeSubTab === 'templates' && canCreateGuide && (
        <div className="space-y-6">
          <div style={{ borderColor: cardBorder }} className="et-admin-glass-hero et-dashboard-enter p-6 border space-y-2">
            <h2 className="et-admin-heading flex items-center gap-2" style={{ color: textColor }}>
              <Sparkles size={20} style={{ color: badgeTextColor }} /> Gyors Útmutató Sablonok &amp; Vázlatok
            </h2>
            <p className="et-admin-muted leading-relaxed max-w-3xl" style={{ color: mutedTextColor }}>
              Válassz az előre strukturált gyakorlati sablonok közül, hogy azonnal szabványos, könnyen érthető és lépésről lépésre tagolt kivitelezési tartalommal töltsd fel a rendszert!
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 et-admin-grid">
            {PREDEFINED_TEMPLATES.map((tmpl) => (
              <div
                key={tmpl.id}
                style={{ borderColor: cardBorder }}
                className="et-admin-glass et-admin-kpi-card et-dashboard-enter border space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <span
                    style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}45`, color: badgeTextColor }}
                    className="inline-block px-3 py-1 rounded-full text-xs font-bold border"
                  >
                    {tmpl.trade}
                  </span>
                  <h3 className="font-extrabold text-base leading-snug" style={{ color: textColor }}>{tmpl.title}</h3>
                  <p className="et-admin-muted leading-relaxed" style={{ color: mutedTextColor }}>{tmpl.excerpt}</p>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenCreateModal(tmpl)}
                  style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                  className="et-admin-btn-primary et-focus-ring w-full py-2.5 shadow-md"
                >
                  <Plus size={16} /> Vázlat Létrehozása Ebből a Sablonból
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 7. TAB 4: PAGE SETTINGS (utmutatok category page) */}
      {activeSubTab === 'settings' && canEditGuide && (
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border p-6 md:p-8 space-y-6 max-w-4xl">
          <div style={{ borderColor: cardBorder }} className="space-y-1 border-b pb-4">
            <h2 className="et-admin-heading flex items-center gap-2" style={{ color: textColor }}>
              <Settings size={20} style={{ color: badgeTextColor }} /> Kivitelezési Útmutatók Oldal Testreszabása
            </h2>
            <p className="et-admin-muted" style={{ color: mutedTextColor }}>
              A nyilvános `/category?type=utmutatok` listaoldal címsorának, leírásának és megjelenésének beállításai.
            </p>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold mb-1.5" style={{ color: mutedTextColor }}>Oldal Főcíme</label>
              <input
                type="text"
                value={pageSettings.articlesPageTitle}
                onChange={(e) =>
                  setPageSettings((prev) => ({ ...prev, articlesPageTitle: e.target.value }))
                }
                style={fieldStyle}
                className="et-admin-input w-full px-4 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5" style={{ color: mutedTextColor }}>Oldal Leírása</label>
              <textarea
                rows={3}
                value={pageSettings.articlesPageDescription}
                onChange={(e) =>
                  setPageSettings((prev) => ({ ...prev, articlesPageDescription: e.target.value }))
                }
                style={fieldStyle}
                className="et-admin-input w-full px-4 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1.5" style={{ color: mutedTextColor }}>Útmutatók Száma Oldalanként</label>
              <input
                type="number"
                min={4}
                max={48}
                value={pageSettings.articlesPerPage}
                onChange={(e) =>
                  setPageSettings((prev) => ({ ...prev, articlesPerPage: Number(e.target.value) || 12 }))
                }
                style={fieldStyle}
                className="et-admin-input w-full max-w-xs px-4 py-2 text-sm"
              />
            </div>

            <div style={{ borderColor: cardBorder }} className="pt-4 border-t">
              <button
                type="button"
                onClick={handleSavePageSettings}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring px-6 py-2.5 shadow-md"
              >
                <Save size={16} /> Beállítások Mentése
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT/CREATE ARTICLE MODAL (LOCKED TO utmutatok) */}
      {editorOpen && (
        <EditArticleModal
          article={editingArticle}
          categories={categories}
          lockedArticleType="utmutatok"
          onClose={() => setEditorOpen(false)}
          onSaved={async () => {
            setEditorOpen(false);
            await loadData();
          }}
        />
      )}

      {/* PREVIEW MODAL */}
      {previewArticle && (
        <div className="fixed inset-0 z-[1100] bg-black/80 backdrop-blur-sm flex justify-center p-4 overflow-y-auto">
          <div
            style={{ borderColor: cardBorder, color: textColor }}
            className="et-admin-glass et-admin-modal border w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 md:p-8 space-y-6 my-auto"
          >
            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-4">
              <div className="flex items-center gap-2 text-xs font-bold" style={{ color: badgeTextColor }}>
                <BookOpen size={14} /> Előnézet: {previewArticle.subcategory_name || 'Kivitelezési Útmutató'}
              </div>
              <button
                type="button"
                onClick={() => setPreviewArticle(null)}
                style={{ color: mutedTextColor }}
                className="et-focus-ring p-1.5 hover:bg-white/10 rounded-lg cursor-pointer"
              >
                <XCircle size={20} />
              </button>
            </div>

            <div className="space-y-3">
              <h2 className="et-admin-heading text-2xl" style={{ color: textColor }}>{previewArticle.title}</h2>
              {previewArticle.excerpt && (
                <p
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="text-sm leading-relaxed font-medium p-4 rounded-2xl border"
                >
                  {previewArticle.excerpt}
                </p>
              )}
            </div>

            <div className="max-w-none text-xs leading-relaxed" style={{ color: textColor }}>
              <div className="whitespace-pre-wrap">
                {(previewArticle.content || '').replace(/\[EPITOTUDAS_BLOCKS_DATA:[\s\S]*$/m, '').trim()}
              </div>
            </div>

            <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewArticle(null)}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring px-5 py-2 border"
              >
                Bezárás
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      <ConfirmDialog
        open={!!deletingArticle}
        title="Biztosan törölni szeretnéd?"
        message={`A(z) „${deletingArticle?.title || ''}” kivitelezési útmutató véglegesen törlődik a rendszerből.`}
        confirmLabel="Végleges Törlés"
        destructive
        onCancel={() => setDeletingArticle(null)}
        onConfirm={handleDeleteConfirmed}
      />
    </div>
  );
}
