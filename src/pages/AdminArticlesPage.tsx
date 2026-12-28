import { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  FolderTree,
  Edit3,
  Search,
  Plus,
  Pencil,
  Trash2,
  Copy,
  Archive,
  AlertCircle,
  ChevronRight,
  Save,
  ArrowLeft,
  Link,
  CheckSquare,
  ArrowUp,
  ArrowDown,
  Settings,
  Newspaper,
  Sparkles,
  BookOpen,
  Layers,
  X,
  Eye,
  CheckCircle2,
  XCircle,
  Image as ImageIcon,
  Clock,
  Calendar,
  User,
  MessageSquare,
} from 'lucide-react';
import { ArticleSupportModal } from '../components/ArticleSupportModal';
import type { Article, Category } from '../lib/supabase';
import * as articleService from '../services/articleService';
import { listCategories } from '../services/categoryService';
import {
  getArticleSettings,
  saveArticleSettings,
  getArticleSettingsForType,
  saveArticleSettingsForType,
  type ArticleSettings,
  type TypePageSettings,
} from '../services/articleSettingsService';
import { getArticleRedirects, type ArticleRedirect } from '../services/articleRedirectsService';
import { getRecommendationsMap, saveRecommendationConfig } from '../services/articleRecommendationsService';
import { useToast } from '../components/ToastProvider';
import EditArticleModal from '../components/EditArticleModal';
import EditCategoryModal from '../components/EditCategoryModal';
import DeleteCategoryModal from '../components/DeleteCategoryModal';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import { useAuth } from '../contexts/AuthContext';
import { hasModuleActionPermission } from '../services/permissionService';

import type { AdminView } from '../components/AdminSidebar';

export type ArticleHubSubTab =
  | 'overview'
  | 'list-hirek'
  | 'list-ujdonsagok'
  | 'list-all'
  | 'categories'
  | 'content'
  | 'detail_layout'
  | 'category_layout'
  | 'recommendations'
  | 'seo';

function getArticleModule(articleType: Article['article_type'] | string | null | undefined): 'news' | 'articles' | 'guides' {
  if (articleType === 'hirek') return 'news';
  if (articleType === 'utmutatok') return 'guides';
  return 'articles';
}

const STATUS_BADGES: Record<Article['status'], { label: string; class: string }> = {
  draft: { label: 'Piszkozat', class: 'bg-gray-500/10 text-gray-400 border-gray-500/20' },
  pending: { label: 'Jóváhagyásra vár', class: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  review: { label: 'Felülvizsgálat', class: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  approved: { label: 'Jóváhagyva', class: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  published: { label: 'Közzétéve', class: 'bg-green-500/10 text-green-400 border-green-500/20' },
  rejected: { label: 'Elutasítva', class: 'bg-red-500/10 text-red-400 border-red-500/20' },
  archived: { label: 'Archivált', class: 'bg-gray-700/10 text-gray-500 border-gray-700/20' },
};

interface AdminArticlesPageProps {
  initialSearchQuery?: string;
  onNavigateView?: (view: AdminView) => void;
}

export default function AdminArticlesPage({ initialSearchQuery, onNavigateView }: AdminArticlesPageProps = {}) {
  const toast = useToast();
  const { profile } = useAuth();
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
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);
  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };
  const canViewNews = hasModuleActionPermission(profile?.role, 'news', 'view');
  const canViewArticles = hasModuleActionPermission(profile?.role, 'articles', 'view');
  const canCreateNews = canViewNews && hasModuleActionPermission(profile?.role, 'news', 'create');
  const canCreateArticles = canViewArticles && hasModuleActionPermission(profile?.role, 'articles', 'create');
  const canCreateArticle = canCreateNews || canCreateArticles;
  const canViewGuides = hasModuleActionPermission(profile?.role, 'guides', 'view');
  const canViewCategories = hasModuleActionPermission(profile?.role, 'categories', 'view');
  const canCreateCategory = hasModuleActionPermission(profile?.role, 'categories', 'create');
  const canEditCategory = hasModuleActionPermission(profile?.role, 'categories', 'edit');
  const canDeleteCategory = hasModuleActionPermission(profile?.role, 'categories', 'delete');

  const [subTab, setSubTab] = useState<ArticleHubSubTab>('overview');
  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [redirects, setRedirects] = useState<ArticleRedirect[]>([]);
  const [articleSettings, setArticleSettingsState] = useState<ArticleSettings>(() => getArticleSettings());
  const [loading, setLoading] = useState(true);

  // Filters for Article List
  const [search, setSearch] = useState(initialSearchQuery || '');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [featuredFilter, setFeaturedFilter] = useState<string>('all');
  const [sortMode, setSortMode] = useState<'latest' | 'oldest' | 'title' | 'manual'>('latest');

  // Modals & Selection States
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [lockedArticleTypeForModal, setLockedArticleTypeForModal] = useState<
    'hirek' | 'ujdonsagok' | 'utmutatok' | undefined
  >(undefined);

  const [previewArticle, setPreviewArticle] = useState<Article | null>(null);
  const [supportArticle, setSupportArticle] = useState<Article | null>(null);

  const [typeSettingsModalType, setTypeSettingsModalType] = useState<'hirek' | 'ujdonsagok' | null>(null);
  const [editingTypeSettings, setEditingTypeSettings] = useState<TypePageSettings | null>(null);

  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const [deletingCategory, setDeletingCategory] = useState<Category | null>(null);
  const [deleteCategoryModalOpen, setDeleteCategoryModalOpen] = useState(false);

  const [deletingArticle, setDeletingArticle] = useState<Article | null>(null);

  // Curated Recommendations Selection
  const [selectedRecArticleId, setSelectedRecArticleId] = useState<string>('');
  const [pinnedRecIds, setPinnedRecIds] = useState<string[]>([]);
  const [excludedRecIds, setExcludedRecIds] = useState<string[]>([]);

  const canManageArticle = (art: Article): boolean => {
    if (profile?.role === 'admin') return true;
    if (profile?.role === 'editor') {
      return art.created_by === profile.id && !art.partner_id;
    }
    return false;
  };

  const loadAllData = useCallback(async () => {
    setLoading(true);
    try {
      const cats = await listCategories();
      setCategories(cats);

      const isEditorOnly = profile?.role === 'editor';
      const artsRes = await articleService.listArticles(
        isEditorOnly && profile?.id
          ? { pageSize: 250, createdBy: profile.id }
          : { pageSize: 250 }
      );
      const rows = artsRes.rows as unknown as Article[];
      setArticles(
        isEditorOnly
          ? rows.filter((art) => art.created_by === profile?.id && !art.partner_id)
          : rows
      );

      setRedirects(getArticleRedirects());
      setArticleSettingsState(getArticleSettings());
    } catch {
      toast.error('Hiba az adatok betöltésekor.');
    } finally {
      setLoading(false);
    }
  }, [toast, profile?.role, profile?.id]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  // Sync recommendations form when selected article changes
  useEffect(() => {
    if (selectedRecArticleId) {
      const configMap = getRecommendationsMap();
      const cfg = configMap[selectedRecArticleId];
      if (cfg) {
        setPinnedRecIds(cfg.pinnedArticleIds || []);
        setExcludedRecIds(cfg.excludedArticleIds || []);
      } else {
        setPinnedRecIds([]);
        setExcludedRecIds([]);
      }
    }
  }, [selectedRecArticleId]);

  // Actions
  const handleSaveArticleSettings = (updated: ArticleSettings) => {
    saveArticleSettings(updated);
    setArticleSettingsState(updated);
    toast.success('Beállítások sikeresen elmentve!');
  };

  const handleOpenTypeSettingsModal = (type: 'hirek' | 'ujdonsagok') => {
    setTypeSettingsModalType(type);
    setEditingTypeSettings(getArticleSettingsForType(type));
  };

  const handleSaveTypeSettingsConfirmed = () => {
    if (!typeSettingsModalType || !editingTypeSettings) return;
    saveArticleSettingsForType(typeSettingsModalType, editingTypeSettings);
    setArticleSettingsState(getArticleSettings());
    const label = typeSettingsModalType === 'hirek' ? 'Hírek' : 'Újdonságok';
    toast.success(`${label} oldal beállításai sikeresen elmentve!`);
    setTypeSettingsModalType(null);
    setEditingTypeSettings(null);
  };

  const handleDuplicateArticle = async (articleId: string) => {
    const target = articles.find((a) => a.id === articleId);
    if (!target || !hasModuleActionPermission(profile?.role, getArticleModule(target.article_type), 'create')) {
      toast.error('Nincs jogosultsága ilyen típusú tartalom duplikálásához.');
      return;
    }
    if (!canManageArticle(target)) {
      toast.error('Csak saját, nem partneri cikk duplikálható.');
      return;
    }
    try {
      const dup = await articleService.duplicateArticle(articleId);
      if (dup) {
        toast.success(`Cikk sikeresen duplikálva: "${dup.title}"`);
        await loadAllData();
      }
    } catch {
      toast.error('Duplikálás sikertelen.');
    }
  };

  const handleTogglePublishStatus = async (art: Article) => {
    if (!hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'publish') || !canManageArticle(art)) {
      toast.error('Nincs jogosultsága a cikk közzétételéhez vagy visszavonásához.');
      return;
    }
    try {
      const newStatus = art.status === 'published' ? 'draft' : 'published';
      await articleService.setArticleStatus(art.id, newStatus);
      toast.success(
        newStatus === 'published'
          ? `"${art.title}" cikk sikeresen közzétéve!`
          : `"${art.title}" cikk piszkozatba helyezve.`
      );
      await loadAllData();
    } catch {
      toast.error('Státuszmódosítás hiba.');
    }
  };

  const handleToggleArchiveArticle = async (art: Article) => {
    if (!hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'edit') || !canManageArticle(art)) {
      toast.error('Nincs jogosultsága a cikk archiválásához.');
      return;
    }
    try {
      const newStatus = art.status === 'archived' ? 'draft' : 'archived';
      await articleService.setArticleStatus(art.id, newStatus);
      toast.success(`Cikk státusza frissítve: ${newStatus === 'archived' ? 'Archivált' : 'Piszkozat'}`);
      await loadAllData();
    } catch {
      toast.error('Státuszmódosítás hiba.');
    }
  };

  const handleDeleteArticleConfirmed = async () => {
    if (!deletingArticle) return;
    if (!hasModuleActionPermission(profile?.role, getArticleModule(deletingArticle.article_type), 'delete') || !canManageArticle(deletingArticle)) {
      toast.error('Nincs jogosultsága a cikk törléséhez.');
      setDeletingArticle(null);
      return;
    }
    try {
      await articleService.deleteArticle(deletingArticle.id);
      toast.success('Cikk sikeresen törölve.');
      setDeletingArticle(null);
      await loadAllData();
    } catch {
      toast.error('Törlés hiba.');
    }
  };

  const handleMoveArticleOrder = async (art: Article, direction: 'up' | 'down', currentList: Article[]) => {
    const idx = currentList.findIndex((a) => a.id === art.id);
    if (idx < 0) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= currentList.length) return;

    const newList = [...currentList];
    const temp = newList[idx];
    newList[idx] = newList[targetIdx];
    newList[targetIdx] = temp;

    const orderedIds = newList.map((a) => a.id);
    try {
      await articleService.reorderArticles(orderedIds);
      toast.success('Cikkek sorrendje frissítve!');
      await loadAllData();
    } catch {
      toast.error('Sorrend módosítása hiba.');
    }
  };

  const handleSaveRecommendationConfig = () => {
    if (!selectedRecArticleId) return;
    saveRecommendationConfig({
      articleId: selectedRecArticleId,
      pinnedArticleIds: pinnedRecIds,
      excludedArticleIds: excludedRecIds,
      updatedAt: new Date().toISOString(),
    });
    toast.success('Cikkajánló beállítások elmentve!');
  };

  // Determine current active sub-page category filter
  const currentTabType = subTab === 'list-hirek' ? 'hirek' : subTab === 'list-ujdonsagok' ? 'ujdonsagok' : 'all';
  const canCreateCurrentType =
    subTab === 'list-hirek' ? canCreateNews : subTab === 'list-ujdonsagok' ? canCreateArticles : canCreateArticle;
  const canEditCurrentType = hasModuleActionPermission(
    profile?.role,
    subTab === 'list-hirek' ? 'news' : 'articles',
    'edit'
  );

  // Filtered articles list for current active view
  let filteredArticles = articles.filter((a) => {
    if (currentTabType !== 'all') {
      const artType = a.article_type || 'utmutatok';
      if (artType !== currentTabType) return false;
    }
    if (getArticleModule(a.article_type || 'utmutatok') === 'guides') return false;
    if (!hasModuleActionPermission(profile?.role, getArticleModule(a.article_type || 'utmutatok'), 'view')) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchTitle = a.title.toLowerCase().includes(q);
      const matchExcerpt = a.excerpt?.toLowerCase().includes(q);
      if (!matchTitle && !matchExcerpt) return false;
    }
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (categoryFilter !== 'all' && a.category_id !== categoryFilter) return false;
    if (authorFilter !== 'all' && a.author !== authorFilter) return false;
    if (featuredFilter !== 'all') {
      const isFeat = featuredFilter === 'true';
      if (Boolean(a.featured) !== isFeat) return false;
    }
    return true;
  });

  // Sorting
  if (sortMode === 'latest') {
    filteredArticles = [...filteredArticles].sort(
      (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  } else if (sortMode === 'oldest') {
    filteredArticles = [...filteredArticles].sort(
      (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
    );
  } else if (sortMode === 'title') {
    filteredArticles = [...filteredArticles].sort((a, b) => a.title.localeCompare(b.title, 'hu'));
  }

  // Keep counts and filters within the content modules the current user can view.
  const accessibleArticles = articles.filter((a) =>
    getArticleModule(a.article_type || 'utmutatok') !== 'guides' &&
    hasModuleActionPermission(profile?.role, getArticleModule(a.article_type || 'utmutatok'), 'view')
  );
  const authorsList = Array.from(new Set(accessibleArticles.map((a) => a.author).filter(Boolean)));

  // Published articles only (strictly enforced for recommendations)
  const publishedArticles = accessibleArticles.filter((a) => a.status === 'published');

  // Per-Type Counts for the main cards
  const hirekArticles = accessibleArticles.filter((a) => a.article_type === 'hirek');
  const hirekTotal = hirekArticles.length;
  const hirekPublished = hirekArticles.filter((a) => a.status === 'published').length;
  const hirekDraft = hirekArticles.filter((a) => a.status === 'draft' || a.status === 'pending' || a.status === 'review').length;

  const ujdonsagArticles = accessibleArticles.filter((a) => a.article_type === 'ujdonsagok');
  const ujdonsagTotal = ujdonsagArticles.length;
  const ujdonsagPublished = ujdonsagArticles.filter((a) => a.status === 'published').length;
  const ujdonsagDraft = ujdonsagArticles.filter((a) => a.status === 'draft' || a.status === 'pending' || a.status === 'review').length;

  // KPI Calculations
  const totalCount = accessibleArticles.length;

  const isListTab = subTab.startsWith('list-');

  return (
    <div className="space-y-6 pb-20" style={{ color: textColor }}>
      {/* HUB TOP BANNER */}
      <AdminPageHeader
        title="Cikkek Kezelése Központ"
        description="Egységes kezelőközpont a hírek és szakmai cikkek elkülönített szerkesztéséhez."
        icon={<FileText size={22} />}
        badge="Szakmai Adminisztráció"
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          subTab !== 'overview' ? (
            <button
              type="button"
              onClick={() => setSubTab('overview')}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
            >
              <ArrowLeft size={16} /> Vissza a Kezdőlapra
            </button>
          ) : undefined
        }
      />

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTAB 0: OVERVIEW HUB (CSEMPÉS KEZDŐLAP 3 NAGY KEZELŐCSEMPÉVEL) */}
      {/* ---------------------------------------------------------------------- */}
      {subTab === 'overview' && (
        <div className="space-y-8">
          {/* SECTION HEADER */}
          <div>
            <h2 className="et-admin-heading flex items-center gap-2" style={{ color: textColor }}>
              <span>Fő Kezelőmodulok</span>
              <span className="et-admin-muted font-normal" style={{ color: mutedTextColor }}>(Válassz egy típust a belépéshez)</span>
            </h2>
            <p className="et-admin-muted mt-1" style={{ color: mutedTextColor }}>
              Kattints a kártyákra vagy a gyorsgombokra az adott cikk-típus elkülönített kezeléséhez.
            </p>
          </div>

          {/* 2 LARGE MAIN TYPE TILES */}
          <div className="grid grid-cols-1 md:grid-cols-2 et-admin-grid">
            {/* TILE 1: HÍREK KEZELÉSE */}
            {canViewNews && (
            <div
              style={{ borderColor: cardBorder }}
              className="et-admin-glass et-admin-kpi-card et-dashboard-enter group border flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="p-3 bg-blue-500/10 text-blue-400 border border-blue-500/20 rounded-xl">
                    <Newspaper size={28} />
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-blue-400/10 text-blue-400 border border-blue-400/20 font-bold uppercase tracking-wider">
                    1. Típus
                  </span>
                </div>

                <div>
                  <h3 className="text-xl font-black transition-colors" style={{ color: textColor }}>
                    Hírek Kezelése
                  </h3>
                  <p className="et-admin-muted mt-1 leading-relaxed" style={{ color: mutedTextColor }}>
                    Legfrissebb iparági hírek, piaci elemzések, jogszabályi változások és ágazati bejelentések.
                  </p>
                </div>

                {/* COUNTS COUNTER BADGES */}
                <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="grid grid-cols-3 gap-2 p-3 border rounded-xl text-center">
                  <div>
                    <div className="text-[10px] font-bold uppercase" style={{ color: mutedTextColor }}>Összes</div>
                    <div className="text-base font-black" style={{ color: textColor }}>{hirekTotal} db</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase" style={{ color: mutedTextColor }}>Publikált</div>
                    <div className="text-base font-black text-emerald-400">{hirekPublished} db</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase" style={{ color: mutedTextColor }}>Piszkozat</div>
                    <div className="text-base font-black" style={{ color: badgeTextColor }}>{hirekDraft} db</div>
                  </div>
                </div>
              </div>

              {/* CARD ACTIONS */}
              <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex flex-wrap items-center gap-2">
                {canCreateNews && (
                <button
                  type="button"
                  onClick={() => {
                    setLockedArticleTypeForModal('hirek');
                    setEditingArticle(null);
                    setEditorOpen(true);
                  }}
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring flex-1 px-3 py-2 border"
                >
                  <Plus size={14} /> Új Hír
                </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubTab('list-hirek')}
                  style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                  className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-md"
                >
                  Kezelés &rarr;
                </button>
              </div>
            </div>

            )}
            {/* TILE 2: SZAKMAI CIKKEK KEZELÉSE */}
            {canViewArticles && (
            <div
              style={{ borderColor: cardBorder }}
              className="et-admin-glass et-admin-kpi-card et-dashboard-enter group border flex flex-col justify-between space-y-5"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="p-3 bg-purple-500/10 text-purple-400 border border-purple-500/20 rounded-xl">
                    <Sparkles size={28} />
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-full bg-purple-400/10 text-purple-400 border border-purple-400/20 font-bold uppercase tracking-wider">
                    2. Típus
                  </span>
                </div>

                <div>
                  <h3 className="text-xl font-black transition-colors" style={{ color: textColor }}>
                    Szakmai Cikkek Kezelése
                  </h3>
                  <p className="et-admin-muted mt-1 leading-relaxed" style={{ color: mutedTextColor }}>
                    Új technológiák, innovatív építőanyagok, modern szerszámok és prémium termékek bemutatói.
                  </p>
                </div>

                {/* COUNTS COUNTER BADGES */}
                <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="grid grid-cols-3 gap-2 p-3 border rounded-xl text-center">
                  <div>
                    <div className="text-[10px] font-bold uppercase" style={{ color: mutedTextColor }}>Összes</div>
                    <div className="text-base font-black" style={{ color: textColor }}>{ujdonsagTotal} db</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase" style={{ color: mutedTextColor }}>Publikált</div>
                    <div className="text-base font-black text-emerald-400">{ujdonsagPublished} db</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold uppercase" style={{ color: mutedTextColor }}>Piszkozat</div>
                    <div className="text-base font-black" style={{ color: badgeTextColor }}>{ujdonsagDraft} db</div>
                  </div>
                </div>
              </div>

              {/* CARD ACTIONS */}
              <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex flex-wrap items-center gap-2">
                {canCreateArticles && (
                <button
                  type="button"
                  onClick={() => {
                    setLockedArticleTypeForModal('ujdonsagok');
                    setEditingArticle(null);
                    setEditorOpen(true);
                  }}
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring flex-1 px-3 py-2 border"
                >
                  <Plus size={14} /> Új Szakmai Cikk / Újdonság
                </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubTab('list-ujdonsagok')}
                  style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                  className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-md"
                >
                  Kezelés &rarr;
                </button>
              </div>
            </div>
            )}
          </div>

          {/* SECONDARY TILES: ÖSSZES CIKK, ÚTMUTATÓK ÖNÁLLÓ MENU & EGYÉB MODULOK */}
          <div style={{ borderColor: cardBorder }} className="grid grid-cols-1 md:grid-cols-3 et-admin-grid pt-4 border-t">
            {/* KIVITELEZÉSI ÚTMUTATÓK DEDICATED MENU LINK */}
            {canViewGuides && (
              <div
                onClick={() => onNavigateView?.('utmutatok')}
                style={{ borderColor: cardBorder }}
                className="et-admin-glass et-admin-kpi-card et-dashboard-enter group cursor-pointer border flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                  <div className="p-3 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-xl shrink-0">
                    <BookOpen size={24} />
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-base font-bold transition-colors flex items-center gap-2 flex-wrap" style={{ color: textColor }}>
                      <span>Kivitelezési Útmutatók</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold uppercase">Új önálló menü</span>
                    </h4>
                    <p className="et-admin-muted mt-0.5" style={{ color: mutedTextColor }}>
                      Ugrás a különálló Kivitelezési Útmutatók kezelőfelületére.
                    </p>
                  </div>
                </div>
                <ChevronRight size={20} style={{ color: mutedTextColor }} className="group-hover:translate-x-1 transition-all shrink-0" />
              </div>
            )}
            {/* ÖSSZES CIKK SECONDARY CARD */}
            {(canViewNews || canViewArticles) && (
            <div
              onClick={() => setSubTab('list-all')}
              style={{ borderColor: cardBorder }}
              className="et-admin-glass et-admin-kpi-card et-dashboard-enter group cursor-pointer border flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div
                  style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}45`, color: badgeTextColor }}
                  className="p-3 border rounded-xl shrink-0"
                >
                  <Layers size={24} />
                </div>
                <div className="min-w-0">
                  <h4 className="text-base font-bold transition-colors" style={{ color: textColor }}>
                    Összes Cikk Együttes Áttekintése ({totalCount} db)
                  </h4>
                  <p className="et-admin-muted mt-0.5" style={{ color: mutedTextColor }}>
                    Másodlagos nézet: az összes cikk keresése, szűrése és tömeges ellenőrzése.
                  </p>
                </div>
              </div>
              <ChevronRight size={20} style={{ color: mutedTextColor }} className="group-hover:translate-x-1 transition-all shrink-0" />
            </div>

            )}
            {/* CIKK KATEGÓRIÁK CARD */}
            {canViewCategories && (
            <div
              onClick={() => setSubTab('categories')}
              style={{ borderColor: cardBorder }}
              className="et-admin-glass et-admin-kpi-card et-dashboard-enter group cursor-pointer border flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                  className="p-3 border rounded-xl shrink-0"
                >
                  <FolderTree size={24} />
                </div>
                <div className="min-w-0">
                  <h4 className="text-base font-bold transition-colors" style={{ color: textColor }}>
                    Cikk Kategóriák Kezelése ({categories.length} kategória)
                  </h4>
                  <p className="et-admin-muted mt-0.5" style={{ color: mutedTextColor }}>
                    Kategóriák nevei, leírásai, színei és törlési áthelyezési szabályai.
                  </p>
                </div>
              </div>
              <ChevronRight size={20} style={{ color: mutedTextColor }} className="group-hover:translate-x-1 transition-all shrink-0" />
            </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTABS 1: HÍREK, ÚJDONSÁGOK, ÚTMUTATÓK ÉS ÖSSZES CIKK DEDIKÁLT NÉZETEI */}
      {/* ---------------------------------------------------------------------- */}
      {isListTab && (
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter p-3.5 sm:p-5 md:p-6 border space-y-5 sm:space-y-6">
          {/* TOP ARTICLE SUB-HUB NAV TABS */}
          <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 p-1.5 border rounded-xl">
            {canViewNews && (
            <button
              type="button"
              onClick={() => setSubTab('list-hirek')}
              style={
                subTab === 'list-hirek'
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { color: mutedTextColor }
              }
              className={`et-admin-btn-secondary et-focus-ring w-full sm:w-auto justify-center sm:justify-start px-3 sm:px-4 py-2 ${
                subTab === 'list-hirek' ? 'shadow-md' : 'hover:bg-white/5'
              }`}
            >
              <Newspaper size={16} /> 1. Hírek Kezelése ({hirekTotal} db)
            </button>

            )}
            {canViewArticles && (
            <button
              type="button"
              onClick={() => setSubTab('list-ujdonsagok')}
              style={
                subTab === 'list-ujdonsagok'
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { color: mutedTextColor }
              }
              className={`et-admin-btn-secondary et-focus-ring w-full sm:w-auto justify-center sm:justify-start px-3 sm:px-4 py-2 ${
                subTab === 'list-ujdonsagok' ? 'shadow-md' : 'hover:bg-white/5'
              }`}
            >
              <Sparkles size={16} /> 2. Szakmai cikkek / újdonságok ({ujdonsagTotal} db)
            </button>

            )}
            {(canViewNews || canViewArticles) && (
            <button
              type="button"
              onClick={() => setSubTab('list-all')}
              style={
                subTab === 'list-all'
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { color: mutedTextColor }
              }
              className={`et-admin-btn-secondary et-focus-ring w-full sm:w-auto justify-center sm:justify-start px-3 sm:px-4 py-2 ${
                subTab === 'list-all' ? 'shadow-md' : 'hover:bg-white/5'
              }`}
            >
              <Layers size={16} /> Összes Cikk ({totalCount} db)
            </button>
            )}
          </div>

          {/* SUB-PAGE HEADER BAR */}
          <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-3.5 sm:p-4 border rounded-xl">
            <div className="min-w-0">
              <h2 className="text-base font-bold flex items-center gap-2" style={{ color: textColor }}>
                {subTab === 'list-hirek' && <>📰 Hírek Kezelése</>}
                {subTab === 'list-ujdonsagok' && <>Szakmai cikkek / újdonságok kezelése</>}
                {subTab === 'list-all' && <>📂 Összes Cikk Kezelése</>}
              </h2>
              <p className="et-admin-muted mt-0.5" style={{ color: mutedTextColor }}>
                {subTab === 'list-hirek' && 'Kizárólag a Hírek típusú cikkek listája, kategórián belüli sorrendezése és egyedi oldalbeállításai.'}
                {subTab === 'list-ujdonsagok' && 'Szakmai cikkek és újdonságok kezelése. A meglévő adatbázisban ez a tartalomtípus „Újdonságok” azonosítóval szerepel.'}
                {subTab === 'list-all' && 'Az ÉpítőTudás teljes cikkbázisának áttekintése keresővel és szűrőkkel.'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:flex items-center gap-2.5 sm:gap-3 flex-wrap w-full md:w-auto">
              {(subTab === 'list-hirek' || subTab === 'list-ujdonsagok') && canEditCurrentType && (
                <button
                  type="button"
                  onClick={() =>
                    handleOpenTypeSettingsModal(
                      subTab === 'list-hirek' ? 'hirek' : 'ujdonsagok'
                    )
                  }
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: badgeTextColor }}
                  className="et-admin-btn-secondary et-focus-ring px-3.5 py-2 border"
                >
                  <Settings size={15} /> Oldal Beállításai
                </button>
              )}

              {canCreateCurrentType && (
              <button
                type="button"
                onClick={() => {
                  if (subTab === 'list-hirek') setLockedArticleTypeForModal('hirek');
                  else if (subTab === 'list-ujdonsagok') setLockedArticleTypeForModal('ujdonsagok');
                  else setLockedArticleTypeForModal(undefined);

                  setEditingArticle(null);
                  setEditorOpen(true);
                }}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-md"
              >
                <Plus size={16} />
                {subTab === 'list-hirek' && 'Új Hír Létrehozása'}
                {subTab === 'list-ujdonsagok' && 'Új Szakmai Cikk Létrehozása'}
                {subTab === 'list-all' && 'Új Cikk Létrehozása'}
              </button>
              )}
            </div>
          </div>

          {/* FILTER & SORT TOOLBAR */}
          <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="grid grid-cols-1 md:grid-cols-6 gap-3 p-4 border rounded-xl">
            {/* Search */}
            <div className="md:col-span-2 relative">
              <Search size={16} style={{ color: mutedTextColor }} className="absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={
                  subTab === 'list-hirek'
                    ? 'Keresés a hírek között...'
                    : subTab === 'list-ujdonsagok'
                    ? 'Keresés az újdonságok között...'
                    : 'Keresés az összes cikk között...'
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full pl-9 pr-3 py-2 text-xs"
              />
            </div>

            {/* Category Filter */}
            <div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full px-3 py-2 text-xs"
              >
                <option value="all">Minden Kategória</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Filter */}
            <div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full px-3 py-2 text-xs"
              >
                <option value="all">Minden Státusz</option>
                <option value="draft">Piszkozat</option>
                <option value="pending">Jóváhagyásra vár</option>
                <option value="review">Felülvizsgálat</option>
                <option value="approved">Jóváhagyva</option>
                <option value="published">Közzétéve</option>
                <option value="rejected">Elutasítva</option>
                <option value="archived">Archivált</option>
              </select>
            </div>

            {/* Author Filter */}
            <div>
              <select
                value={authorFilter}
                onChange={(e) => setAuthorFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full px-3 py-2 text-xs"
              >
                <option value="all">Minden Szerző</option>
                {authorsList.filter((a): a is string => Boolean(a)).map((auth) => (
                  <option key={auth} value={auth}>
                    {auth}
                  </option>
                ))}
              </select>
            </div>

            {/* Featured Filter */}
            <div>
              <select
                value={featuredFilter}
                onChange={(e) => setFeaturedFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full px-3 py-2 text-xs"
              >
                <option value="all">Minden Cikk</option>
                <option value="true">Kiemelt Cikkek</option>
                <option value="false">Nem Kiemelt</option>
              </select>
            </div>

            {/* Sort Mode Select */}
            <div>
              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as typeof sortMode)}
                style={{ ...fieldStyle, color: badgeTextColor }}
                className="et-admin-input w-full px-3 py-2 text-xs font-bold"
              >
                <option value="latest">Legújabb elöl</option>
                <option value="oldest">Legrégebbi elöl</option>
                <option value="title">Cím szerint (A-Z)</option>
                <option value="manual">Kézi megadott sorrend</option>
              </select>
            </div>
          </div>

          {/* ARTICLE TABLE */}
          {!loading && filteredArticles.length === 0 ? (
            <AdminEmptyState
              icon={<FileText size={28} />}
              title="Nem található cikk"
              description="Nem található cikk a megadott keresési vagy szűrési feltételekkel."
              cardBorder={cardBorder}
              cardHighlight={cardHighlight}
              textColor={textColor}
              mutedTextColor={mutedTextColor}
            />
          ) : (
            <>
              {/* MOBILE CARD LIST */}
              <div className="md:hidden space-y-3">
                {loading ? (
                  <div style={{ borderColor: cardBorder, color: mutedTextColor }} className="border rounded-xl p-6 text-center text-sm">
                    Cikkek betöltése...
                  </div>
                ) : (
                  filteredArticles.map((art, idx) => {
                    const catObj = categories.find((c) => c.id === art.category_id);
                    const badge = STATUS_BADGES[art.status || 'draft'] || STATUS_BADGES.draft;
                    const isPub = art.status === 'published';

                    return (
                      <div
                        key={art.id}
                        style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                        className="border rounded-xl p-3.5 space-y-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-gray-900 border border-gray-800 overflow-hidden shrink-0 flex items-center justify-center">
                            {art.featured_image ? (
                              <img src={art.featured_image} alt={art.title} className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon size={18} className="text-gray-600" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-sm leading-snug break-words" style={{ color: textColor }}>
                              {art.title}
                            </div>
                            <div className="text-[11px] font-mono truncate mt-0.5" style={{ color: mutedTextColor }}>
                              /{art.slug}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${badge.class}`}>
                                {badge.label}
                              </span>
                              <span className="px-2 py-0.5 rounded bg-gray-800 border border-gray-700 text-gray-300 text-[10px] font-medium">
                                {catObj?.name || 'Általános'}
                              </span>
                              {art.featured && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] font-bold">
                                  Kiemelt
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div style={{ borderColor: cardBorder, color: mutedTextColor }} className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-[11px]">
                          <span>{art.author || 'Szerkesztőség'}</span>
                          <span>{art.updated_at ? new Date(art.updated_at).toLocaleDateString('hu-HU') : '-'}</span>
                        </div>

                        <div style={{ borderColor: cardBorder }} className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t">
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] font-mono text-gray-500">#{idx + 1}</span>
                            {subTab !== 'list-all' && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveArticleOrder(art, 'up', filteredArticles)}
                                  title="Mozgatás felfelé"
                                  className="p-1.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-30 text-gray-300 rounded-lg"
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === filteredArticles.length - 1}
                                  onClick={() => handleMoveArticleOrder(art, 'down', filteredArticles)}
                                  title="Mozgatás lefelé"
                                  className="p-1.5 bg-gray-800 hover:bg-gray-700 disabled:opacity-30 text-gray-300 rounded-lg"
                                >
                                  <ArrowDown size={13} />
                                </button>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setPreviewArticle(art)}
                              title="Előnézet"
                              className="p-2 bg-gray-800 hover:bg-gray-700 text-blue-400 rounded-lg"
                            >
                              <Eye size={15} />
                            </button>
                            {canManageArticle(art) && (
                              <>
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'publish') && (
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePublishStatus(art)}
                                    title={isPub ? 'Visszavonás piszkozatba' : 'Közzététel'}
                                    className={`p-2 rounded-lg ${
                                      isPub ? 'bg-green-500/20 text-green-400' : 'bg-gray-800 text-gray-400'
                                    }`}
                                  >
                                    {isPub ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                                  </button>
                                )}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'edit') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLockedArticleTypeForModal(
                                        (art.article_type as typeof lockedArticleTypeForModal) || undefined
                                      );
                                      setEditingArticle(art);
                                      setEditorOpen(true);
                                    }}
                                    title="Szerkesztés"
                                    className="p-2 bg-gray-800 hover:bg-gray-700 text-amber-400 rounded-lg"
                                  >
                                    <Pencil size={15} />
                                  </button>
                                )}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'create') && (
                                  <button
                                    type="button"
                                    onClick={() => handleDuplicateArticle(art.id)}
                                    title="Duplikálás"
                                    className="p-2 bg-gray-800 hover:bg-gray-700 text-cyan-400 rounded-lg"
                                  >
                                    <Copy size={15} />
                                  </button>
                                )}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'edit') && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleArchiveArticle(art)}
                                    title={art.status === 'archived' ? 'Visszaállítás' : 'Archiválás'}
                                    className="p-2 bg-gray-800 hover:bg-gray-700 text-purple-400 rounded-lg"
                                  >
                                    <Archive size={15} />
                                  </button>
                                )}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'delete') && (
                                  <button
                                    type="button"
                                    onClick={() => setDeletingArticle(art)}
                                    title="Törlés"
                                    className="p-2 bg-gray-800 hover:bg-red-900/50 text-red-400 rounded-lg"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                )}
                                {profile?.role === 'editor' && (
                                  <button
                                    type="button"
                                    onClick={() => setSupportArticle(art)}
                                    title="Üzenet a Supportnak"
                                    className="p-2 bg-gray-800 hover:bg-cyan-900/40 text-cyan-300 rounded-lg"
                                  >
                                    <MessageSquare size={15} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* DESKTOP TABLE */}
              <div style={{ borderColor: cardBorder }} className="hidden md:block border rounded-xl overflow-hidden">
              <div tabIndex={0} role="region" aria-label="Cikkek táblázata" className="et-admin-table-wrap admin-scroll">
                <table className="et-admin-table">
                  <thead style={{ backgroundColor: headerBg, color: mutedTextColor, borderColor: cardBorder }} className="border-b uppercase font-bold tracking-wider">
                    <tr>
                      <th className="p-3 w-16">Sorrend</th>
                      <th className="p-3">Borítókép &amp; Cikk Címe</th>
                      <th className="p-3">Kategória</th>
                      <th className="p-3">Státusz</th>
                      <th className="p-3">Szerző</th>
                      <th className="p-3">Publikálva &amp; Módosítva</th>
                      <th className="p-3 text-right">Műveletek</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {loading ? (
                      <tr>
                        <td colSpan={7} className="p-8 text-center" style={{ color: mutedTextColor }}>
                          Cikkek betöltése...
                        </td>
                      </tr>
                    ) : (
                      filteredArticles.map((art, idx) => {
                    const catObj = categories.find((c) => c.id === art.category_id);
                    const badge = STATUS_BADGES[art.status || 'draft'] || STATUS_BADGES.draft;
                    const isPub = art.status === 'published';

                    return (
                      <tr key={art.id} className="hover:bg-gray-800/40 transition-colors">
                        {/* ORDERING REORDER BUTTONS */}
                        <td className="p-3">
                          <div className="flex items-center gap-1">
                            <span className="text-[11px] font-mono text-gray-500 w-4 text-center">#{idx + 1}</span>
                            {subTab !== 'list-all' && (
                              <div className="flex flex-col gap-0.5">
                                <button
                                  disabled={idx === 0}
                                  onClick={() => handleMoveArticleOrder(art, 'up', filteredArticles)}
                                  title="Mozgatás felfelé"
                                  className="p-1 bg-gray-800 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed text-gray-300 rounded transition-colors"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  disabled={idx === filteredArticles.length - 1}
                                  onClick={() => handleMoveArticleOrder(art, 'down', filteredArticles)}
                                  title="Mozgatás lefelé"
                                  className="p-1 bg-gray-800 hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed text-gray-300 rounded transition-colors"
                                >
                                  <ArrowDown size={12} />
                                </button>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* COVER THUMBNAIL & TITLE */}
                        <td className="p-3">
                          <div className="flex items-center gap-3">
                            <div className="w-12 h-12 rounded-xl bg-gray-900 border border-gray-800 overflow-hidden shrink-0 flex items-center justify-center">
                              {art.featured_image ? (
                                <img src={art.featured_image} alt={art.title} className="w-full h-full object-cover" />
                              ) : (
                                <ImageIcon size={20} className="text-gray-600" />
                              )}
                            </div>
                            <div>
                              <div className="font-bold text-white text-sm leading-snug">{art.title}</div>
                              <div className="text-[11px] text-gray-500 font-mono flex items-center gap-2 mt-0.5">
                                <span>/{art.slug}</span>
                                {art.featured && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-400/20 text-amber-300 text-[10px] font-bold">
                                    Kiemelt
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="p-3">
                          <span className="px-2 py-1 rounded bg-gray-800 border border-gray-700 text-gray-300 font-medium">
                            {catObj?.name || 'Általános'}
                          </span>
                        </td>

                        <td className="p-3">
                          <span className={`px-2.5 py-1 rounded-full border text-[11px] font-bold ${badge.class}`}>
                            {badge.label}
                          </span>
                        </td>

                        <td className="p-3 font-medium text-gray-300">
                          {art.author || 'Szerkesztőség'}
                        </td>

                        <td className="p-3 text-[11px] text-gray-400 space-y-0.5">
                          <div>Publikálva: {art.created_at ? new Date(art.created_at).toLocaleDateString('hu-HU') : '-'}</div>
                          <div className="text-gray-500">Frissítve: {art.updated_at ? new Date(art.updated_at).toLocaleDateString('hu-HU') : '-'}</div>
                        </td>

                        {/* ACTION BUTTONS */}
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* PREVIEW */}
                            <button
                              onClick={() => setPreviewArticle(art)}
                              title="Előnézet"
                              className="p-1.5 bg-gray-800 hover:bg-gray-700 text-blue-400 rounded-lg transition-colors"
                            >
                              <Eye size={15} />
                            </button>

                            {canManageArticle(art) && (
                              <>
                                {/* PUBLISH TOGGLE */}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'publish') && (
                                  <button
                                    onClick={() => handleTogglePublishStatus(art)}
                                    title={isPub ? 'Visszavonás piszkozatba' : 'Közzététel'}
                                    className={`p-1.5 rounded-lg transition-colors ${
                                      isPub ? 'bg-green-500/20 text-green-400 hover:bg-green-500/30' : 'bg-gray-800 text-gray-400 hover:text-green-400'
                                    }`}
                                  >
                                    {isPub ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                                  </button>
                                )}

                                {/* EDIT */}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'edit') && (
                                  <button
                                    onClick={() => {
                                      setLockedArticleTypeForModal(
                                        (art.article_type as typeof lockedArticleTypeForModal) || undefined
                                      );
                                      setEditingArticle(art);
                                      setEditorOpen(true);
                                    }}
                                    title="Szerkesztés"
                                    className="p-1.5 bg-gray-800 hover:bg-gray-700 text-amber-400 rounded-lg transition-colors"
                                  >
                                    <Pencil size={15} />
                                  </button>
                                )}

                                {/* DUPLICATE */}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'create') && (
                                  <button
                                    onClick={() => handleDuplicateArticle(art.id)}
                                    title="Duplikálás"
                                    className="p-1.5 bg-gray-800 hover:bg-gray-700 text-cyan-400 rounded-lg transition-colors"
                                  >
                                    <Copy size={15} />
                                  </button>
                                )}

                                {/* ARCHIVE */}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'edit') && (
                                  <button
                                    onClick={() => handleToggleArchiveArticle(art)}
                                    title={art.status === 'archived' ? 'Visszaállítás' : 'Archiválás'}
                                    className="p-1.5 bg-gray-800 hover:bg-gray-700 text-purple-400 rounded-lg transition-colors"
                                  >
                                    <Archive size={15} />
                                  </button>
                                )}

                                {/* DELETE */}
                                {hasModuleActionPermission(profile?.role, getArticleModule(art.article_type), 'delete') && (
                                  <button
                                    onClick={() => setDeletingArticle(art)}
                                    title="Törlés"
                                    className="p-1.5 bg-gray-800 hover:bg-red-900/50 text-red-400 rounded-lg transition-colors"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                )}

                                {/* SUPPORT MESSAGE */}
                                {profile?.role === 'editor' && (
                                  <button
                                    onClick={() => setSupportArticle(art)}
                                    title="Üzenet a Supportnak"
                                    className="p-1.5 bg-gray-800 hover:bg-cyan-900/40 text-cyan-300 rounded-lg transition-colors"
                                  >
                                    <MessageSquare size={15} />
                                  </button>
                                )}
                              </>
                            )}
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
            </>
          )}
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTAB 2: CIKK KATEGÓRIÁK */}
      {/* ---------------------------------------------------------------------- */}
      {subTab === 'categories' && canViewCategories && (
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter p-6 border space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="et-admin-heading" style={{ color: textColor }}>Cikk Kategóriák Kezelése</h2>
              <p className="et-admin-muted" style={{ color: mutedTextColor }}>
                A nyilvános „Hírek / Újdonságok / Útmutatók” menüsáv automatikusan ezekből a kezelt kategóriákból épül fel.
              </p>
            </div>
            {canCreateCategory && (
              <button
                type="button"
                onClick={() => {
                  setEditingCategory(null);
                  setCategoryModalOpen(true);
                }}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-md"
              >
                <Plus size={16} /> Új Kategória Hozzáadása
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 et-admin-grid">
            {categories.map((cat) => {
              const artCount = articles.filter((a) => a.category_id === cat.id).length;
              return (
                <div
                  key={cat.id}
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                  className="et-admin-glass-tile p-5 border space-y-3 relative group"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div
                        style={{ backgroundColor: `${cat.color || cardHighlight}20`, color: cat.color || badgeTextColor, borderColor: cardBorder }}
                        className="p-2 rounded-lg border"
                      >
                        <FolderTree size={18} />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold" style={{ color: textColor }}>{cat.name}</h3>
                        <span className="text-[11px] font-mono" style={{ color: mutedTextColor }}>/{cat.slug}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      {canEditCategory && (
                        <button
                          onClick={() => {
                            setEditingCategory(cat);
                            setCategoryModalOpen(true);
                          }}
                          className="p-1.5 text-gray-400 hover:text-amber-400 transition-colors"
                          title="Szerkesztés"
                        >
                          <Pencil size={15} />
                        </button>
                      )}
                      {canDeleteCategory && (
                        <button
                          onClick={() => {
                            setDeletingCategory(cat);
                            setDeleteCategoryModalOpen(true);
                          }}
                          className="p-1.5 text-gray-400 hover:text-red-400 transition-colors"
                          title="Törlés áthelyezéssel"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-gray-400 line-clamp-2 min-h-[2.5rem]">
                    {cat.description || 'Nincs leírás megadva.'}
                  </p>

                  <div className="pt-3 border-t border-gray-800/80 flex items-center justify-between text-xs text-gray-400">
                    <span>Cikkek száma: <strong className="text-amber-400">{artCount} db</strong></span>
                    <span>Sorrend: <strong className="text-gray-200">#{cat.sort_order || 1}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTAB 3: CIKK TARTALMA & SZERKESZTŐ & REDIRECTS */}
      {/* ---------------------------------------------------------------------- */}
      {subTab === 'content' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-6 border rounded-2xl space-y-6">
          <div>
            <h2 className="text-lg font-bold text-white">Cikk Tartalma, Szerkesztő & URL Átirányítások</h2>
            <p className="text-xs text-gray-400">
              Válassz ki egy cikket a blokkalapú tartalomszerkesztő megnyitásához, vagy tekintsd át a meglévő URL slug átirányításokat.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Quick Article Content Editor Selector */}
            <div className="p-5 bg-black/40 border border-gray-800 rounded-xl space-y-4">
              <h3 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                <Edit3 size={16} /> Cikk Tartalmának Szerkesztése
              </h3>
              <p className="text-xs text-gray-400">
                Nyisd meg a cikkszerkesztőt vázlatmentéssel, előnézettel és beépített blokkeszközökkel.
              </p>

              <select
                onChange={(e) => {
                  const found = articles.find((a) => a.id === e.target.value);
                  if (found) {
                    setLockedArticleTypeForModal((found.article_type as typeof lockedArticleTypeForModal) || undefined);
                    setEditingArticle(found);
                    setEditorOpen(true);
                  }
                }}
                className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                <option value="">-- Válassz ki egy cikket szerkesztésre --</option>
                {articles.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title} ({a.status})
                  </option>
                ))}
              </select>
            </div>

            {/* Active URL Redirects List */}
            <div className="p-5 bg-black/40 border border-gray-800 rounded-xl space-y-4">
              <h3 className="text-sm font-bold text-blue-400 flex items-center gap-2">
                <Link size={16} /> Regisztrált URL Átirányítások ({redirects.length} db)
              </h3>
              <p className="text-xs text-gray-400">
                Amikor egy cikk URL slug-ja megváltozik, a rendszer automatikusan átirányítja a régi címet az újra.
              </p>

              <div className="max-h-48 overflow-y-auto space-y-2 pr-1 text-xs">
                {redirects.length === 0 ? (
                  <div className="text-gray-500 italic py-4 text-center">Nincsenek aktív URL átirányítások.</div>
                ) : (
                  redirects.map((r) => (
                    <div key={r.id} className="p-2.5 bg-gray-900/80 border border-gray-800 rounded-lg flex items-center justify-between">
                      <div className="truncate pr-2 font-mono text-[11px]">
                        <span className="text-red-400">/{r.oldSlug}</span> &rarr; <span className="text-green-400">/{r.newSlug}</span>
                      </div>
                      <span className="text-[10px] text-gray-500 shrink-0">
                        {new Date(r.createdAt).toLocaleDateString('hu-HU')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTAB 4: CIKKOLDAL ELEMEI */}
      {/* ---------------------------------------------------------------------- */}
      {subTab === 'detail_layout' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-6 border rounded-2xl space-y-6">
          <div>
            <h2 className="text-lg font-bold text-white">Részletes Cikkoldal Elemei & Layout Beállítások</h2>
            <p className="text-xs text-gray-400">
              Kapcsold be vagy ki a cikkoldalakon megjelenő közös tartalmi elemeket. A cikkoldalak egységes, széles 1-oszlopos elrendezést használnak.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[
              { key: 'showAuthor', label: 'Szerző Megjelenítése', desc: 'Cikk írójának / partnérének neve a fejlécben' },
              { key: 'showDate', label: 'Publikálási Dátum', desc: 'Közzététel dátumának kijelzése' },
              { key: 'showReadTime', label: 'Olvasási Idő', desc: 'Becsült olvasási idő percben' },
              { key: 'showFeaturedImage' as const, label: 'Kiemelt Kép', desc: 'Felső kiemelt borítókép megjelenítése' },
              { key: 'showTags' as const, label: 'Címkék & Kulcsszavak', desc: 'Kapcsolódó témacímkék a cikk alján' },
              { key: 'showShareButtons' as const, label: 'Közösségi Megosztás', desc: 'Megosztási gombok (Facebook, Linkedin, Link)' },
              { key: 'showRelatedArticles' as const, label: 'Kapcsolódó Cikkek Blokk', desc: 'Ajánlott cikkek rácsa a cikk végén' },
              { key: 'showComments' as const, label: 'Hozzászólások Blokk', desc: 'Szakmai visszajelzések és kommentek felülete' },
              { key: 'showPartnerBlock' as const, label: 'Partneri Sponzor Kártya', desc: 'Partnerek által jegyzett tartalmi doboz' },
            ].map((item) => {
              const val = articleSettings[item.key as keyof typeof articleSettings];
              return (
                <div key={item.key} className="p-4 bg-black/40 border border-gray-800 rounded-xl flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-white">{item.label}</h3>
                    <p className="text-xs text-gray-400">{item.desc}</p>
                  </div>
                  <button
                    onClick={() =>
                      handleSaveArticleSettings({
                        ...articleSettings,
                        [item.key]: !val,
                      })
                    }
                    className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors ${
                      val ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-gray-800 text-gray-500 border border-gray-700'
                    }`}
                  >
                    {val ? 'BEKAPCSOLVA' : 'KIKAPCSOLVA'}
                  </button>
                </div>
              );
            })}
          </div>

          <div className="p-4 bg-blue-950/40 border border-blue-800/40 rounded-xl flex items-center gap-3 text-xs text-blue-200">
            <CheckSquare size={20} className="text-blue-400 shrink-0" />
            <span>
              <strong>Egyoszlopos elrendezés megerősítve:</strong> A részletes cikkoldalak jobb oldali oldalsávja ki van kapcsolva, a tartalom 100%-ban kitölti a rendelkezésre álló felületet.
            </span>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTAB 5: KATEGÓRIAOLDAL ELEMEI */}
      {/* ---------------------------------------------------------------------- */}
      {subTab === 'category_layout' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-6 border rounded-2xl space-y-6">
          <div>
            <h2 className="text-lg font-bold text-white">Kategória- és Cikklista Oldal Beállításai</h2>
            <p className="text-xs text-gray-400">
              Módosítsd a nyilvános cikklista oldal címét, leírását, keresőjét, kártyaelrendezését és lapozási módját.
            </p>
          </div>

          <div className="space-y-4 max-w-2xl">
            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Oldalcím</label>
              <input
                type="text"
                value={articleSettings.articlesPageTitle}
                onChange={(e) => setArticleSettingsState({ ...articleSettings, articlesPageTitle: e.target.value })}
                className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Bevezető Leírás</label>
              <textarea
                rows={2}
                value={articleSettings.articlesPageDescription}
                onChange={(e) => setArticleSettingsState({ ...articleSettings, articlesPageDescription: e.target.value })}
                className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400 resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Keresőmező Placeholder Szövege</label>
              <input
                type="text"
                value={articleSettings.searchPlaceholderText}
                onChange={(e) => setArticleSettingsState({ ...articleSettings, searchPlaceholderText: e.target.value })}
                className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Üres Állapot Szövege</label>
              <input
                type="text"
                value={articleSettings.emptyStateText}
                onChange={(e) => setArticleSettingsState({ ...articleSettings, emptyStateText: e.target.value })}
                className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Cikkek Száma Oldalanként</label>
                <input
                  type="number"
                  min={3}
                  max={48}
                  value={articleSettings.articlesPerPage}
                  onChange={(e) => setArticleSettingsState({ ...articleSettings, articlesPerPage: Number(e.target.value) })}
                  className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Grid Oszlopok (Desktop)</label>
                <select
                  value={articleSettings.desktopGridColumns}
                  onChange={(e) => setArticleSettingsState({ ...articleSettings, desktopGridColumns: Number(e.target.value) as typeof articleSettings.desktopGridColumns })}
                  className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400"
                >
                  <option value={2}>2 Oszlop</option>
                  <option value={3}>3 Oszlop (Alapértelmezett)</option>
                  <option value={4}>4 Oszlop</option>
                </select>
              </div>
            </div>

            <button
              onClick={() => handleSaveArticleSettings(articleSettings)}
              style={{ backgroundColor: cardHighlight }}
              className="flex items-center gap-2 px-6 py-2.5 text-black font-extrabold text-xs rounded-xl shadow-lg hover:brightness-110 transition-all mt-4"
            >
              <Save size={16} /> Kategóriaoldal Beállítások Mentése
            </button>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTAB 6: CIKKAJÁNLÓK */}
      {/* ---------------------------------------------------------------------- */}
      {subTab === 'recommendations' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-6 border rounded-2xl space-y-6">
          <div>
            <h2 className="text-lg font-bold text-white">Cikkajánlók & Kapcsolódó Cikkek Kezelése</h2>
            <p className="text-xs text-gray-400">
              Szigorú felületi szabály: Csak publikált cikkek jelenhetnek meg ajánlóként. Vázlatok, elutasított vagy archivált cikkek automatikusan ki vannak zárva.
            </p>
          </div>

          <div className="space-y-6 max-w-3xl">
            <div>
              <label className="block text-xs font-bold text-amber-400 uppercase mb-1">1. Válassz ki egy cikket a kurált ajánlók beállításához:</label>
              <select
                value={selectedRecArticleId}
                onChange={(e) => setSelectedRecArticleId(e.target.value)}
                className="w-full bg-black/60 border border-gray-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-amber-400"
              >
                <option value="">-- Válassz ki egy cikket --</option>
                {publishedArticles.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </div>

            {selectedRecArticleId && (
              <div className="space-y-5 p-5 bg-black/40 border border-gray-800 rounded-xl">
                <div>
                  <h3 className="text-sm font-bold text-green-400 mb-2">Manuálisan Rögzített Kapcsolódó Cikkek (max 3 db)</h3>
                  <div className="space-y-2">
                    {publishedArticles
                      .filter((a) => a.id !== selectedRecArticleId)
                      .map((a) => {
                        const isPinned = pinnedRecIds.includes(a.id);
                        return (
                          <div key={a.id} className="flex items-center justify-between p-2 bg-gray-900/80 rounded-lg text-xs">
                            <span className="truncate pr-2 font-medium text-gray-200">{a.title}</span>
                            <button
                              onClick={() => {
                                if (isPinned) {
                                  setPinnedRecIds((prev) => prev.filter((id) => id !== a.id));
                                } else {
                                  if (pinnedRecIds.length >= 3) {
                                    toast.error('Maximum 3 cikk rögzíthető!');
                                    return;
                                  }
                                  setPinnedRecIds((prev) => [...prev, a.id]);
                                }
                              }}
                              className={`px-2.5 py-1 rounded text-[11px] font-bold ${
                                isPinned ? 'bg-green-500 text-black' : 'bg-gray-800 text-gray-400 hover:text-white'
                              }`}
                            >
                              {isPinned ? 'RÖGZÍTVE' : '+ RÖGZÍTÉS'}
                            </button>
                          </div>
                        );
                      })}
                  </div>
                </div>

                <button
                  onClick={handleSaveRecommendationConfig}
                  style={{ backgroundColor: cardHighlight }}
                  className="flex items-center gap-2 px-5 py-2.5 text-black font-extrabold text-xs rounded-xl shadow-lg hover:brightness-110 transition-all"
                >
                  <Save size={16} /> Ajánlási Szabályok Mentése
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* SUBTAB 7: SEO KÖZPONT */}
      {/* ---------------------------------------------------------------------- */}
      {subTab === 'seo' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-6 border rounded-2xl space-y-6">
          <div>
            <h2 className="text-lg font-bold text-white">Keresőoptimalizálás (SEO Audit Központ)</h2>
            <p className="text-xs text-gray-400">
              Tekintsd át a cikkek kötelező SEO elemeinek hiányosságait publikálás előtt.
            </p>
          </div>

          <div className="overflow-x-auto border border-gray-800 rounded-xl">
            <table className="w-full text-left text-xs text-gray-300">
              <thead className="bg-black/60 border-b border-gray-800 text-gray-400 uppercase font-bold tracking-wider">
                <tr>
                  <th className="p-3">Cikk Címe</th>
                  <th className="p-3">Kategória</th>
                  <th className="p-3">Kiemelt Kép</th>
                  <th className="p-3">Lead / Bevezető</th>
                  <th className="p-3">SEO Állapot</th>
                  <th className="p-3 text-right">Művelet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {articles.map((art) => {
                  const hasImage = Boolean(art.featured_image);
                  const hasExcerpt = Boolean(art.excerpt && art.excerpt.length > 20);
                  const hasCat = Boolean(art.category_id);
                  const isComplete = hasImage && hasExcerpt && hasCat;

                  return (
                    <tr key={art.id} className="hover:bg-gray-800/40 transition-colors">
                      <td className="p-3 font-bold text-white">{art.title}</td>
                      <td className="p-3">{categories.find((c) => c.id === art.category_id)?.name || '-'}</td>
                      <td className="p-3">
                        {hasImage ? (
                          <span className="text-green-400 font-bold">Rendben</span>
                        ) : (
                          <span className="text-red-400 font-bold">Hiányzik</span>
                        )}
                      </td>
                      <td className="p-3">
                        {hasExcerpt ? (
                          <span className="text-green-400 font-bold">Rendben</span>
                        ) : (
                          <span className="text-red-400 font-bold">Hiányzik</span>
                        )}
                      </td>
                      <td className="p-3">
                        {isComplete ? (
                          <span className="px-2 py-1 rounded bg-green-500/20 text-green-400 border border-green-500/30 font-bold">
                            Hiánytalan
                          </span>
                        ) : (
                          <span className="px-2 py-1 rounded bg-red-500/20 text-red-400 border border-red-500/30 font-bold">
                            Hiányos
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        <button
                          onClick={() => {
                            setLockedArticleTypeForModal((art.article_type as typeof lockedArticleTypeForModal) || undefined);
                            setEditingArticle(art);
                            setEditorOpen(true);
                          }}
                          className="px-3 py-1 bg-amber-400 text-black font-bold rounded-lg text-xs hover:brightness-110"
                        >
                          SEO Javítása
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODALS */}
      {/* ---------------------------------------------------------------------- */}

      {/* ARTICLE PREVIEW MODAL */}
      {previewArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
          <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal border max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div style={{ backgroundColor: headerBg, borderColor: cardBorder }} className="p-4 border-b flex items-center justify-between">
              <div className="flex items-center gap-2" style={{ color: badgeTextColor }}>
                <Eye size={20} />
                <h3 className="text-base font-bold" style={{ color: textColor }}>Cikk Előnézete</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewArticle(null)}
                style={{ color: mutedTextColor }}
                className="et-focus-ring p-1 hover:bg-white/10 rounded-lg cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              <div>
                <span
                  style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}45`, color: badgeTextColor }}
                  className="px-2.5 py-1 rounded border font-bold text-xs uppercase"
                >
                  {previewArticle.article_type === 'hirek'
                    ? 'Hír'
                    : previewArticle.article_type === 'ujdonsagok'
                    ? 'Újdonság'
                    : 'Útmutató'}
                </span>
                <h1 className="et-admin-heading text-2xl mt-2 leading-tight" style={{ color: textColor }}>{previewArticle.title}</h1>
                <div className="flex items-center gap-4 text-xs mt-2" style={{ color: mutedTextColor }}>
                  <span className="flex items-center gap-1"><User size={13} /> {previewArticle.author || 'Szerkesztőség'}</span>
                  <span className="flex items-center gap-1"><Calendar size={13} /> {new Date(previewArticle.created_at || Date.now()).toLocaleDateString('hu-HU')}</span>
                  <span className="flex items-center gap-1"><Clock size={13} /> {previewArticle.read_time || 5} perc</span>
                </div>
              </div>

              {previewArticle.excerpt && (
                <p
                  style={{ backgroundColor: innerCardBg, borderColor: cardHighlight, color: textColor }}
                  className="text-sm italic p-4 border-l-4 rounded-r-xl"
                >
                  {previewArticle.excerpt}
                </p>
              )}

              {previewArticle.featured_image && (
                <div style={{ borderColor: cardBorder }} className="w-full aspect-video rounded-xl overflow-hidden border">
                  <img src={previewArticle.featured_image} alt={previewArticle.title} className="w-full h-full object-cover" />
                </div>
              )}

              <div style={{ borderColor: cardBorder, color: textColor }} className="text-sm leading-relaxed space-y-4 whitespace-pre-line border-t pt-6 font-sans">
                {previewArticle.content?.replace(/\[EPITOTUDAS_BLOCKS_DATA:.*\]$/s, '') || 'Nincs megjeleníthető tartalom.'}
              </div>
            </div>

            {/* Modal Footer */}
            <div style={{ backgroundColor: headerBg, borderColor: cardBorder }} className="p-4 border-t flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPreviewArticle(null)}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
              >
                Bezárás
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT ARTICLE MODAL */}
      {supportArticle && (
        <ArticleSupportModal
          article={supportArticle}
          onClose={() => setSupportArticle(null)}
        />
      )}

      {editorOpen && (
        <EditArticleModal
          article={editingArticle}
          categories={categories}
          lockedArticleType={lockedArticleTypeForModal}
          onClose={() => {
            if (lockedArticleTypeForModal === 'hirek') setSubTab('list-hirek');
            else if (lockedArticleTypeForModal === 'ujdonsagok') setSubTab('list-ujdonsagok');

            setEditorOpen(false);
            setEditingArticle(null);
            setLockedArticleTypeForModal(undefined);
          }}
          onSaved={(savedData) => {
            const targetType = savedData.article_type || lockedArticleTypeForModal || 'hirek';
            if (targetType === 'hirek') {
              setSubTab('list-hirek');
              toast.success(
                `Hír (${savedData.status === 'published' ? 'Közzétéve' : 'Piszkozat'}) sikeresen elmentve! Megjelenik a Hírek kezelése listában és a publikus Hírek fül alatt.`
              );
            } else if (targetType === 'ujdonsagok') {
              setSubTab('list-ujdonsagok');
              toast.success(
                `Újdonság (${savedData.status === 'published' ? 'Közzétéve' : 'Piszkozat'}) sikeresen elmentve! Megjelenik az Újdonságok kezelése listában és a publikus Újdonságok fül alatt.`
              );
            } else {
              setSubTab('list-all');
              toast.success(
                `Tartalom (${savedData.status === 'published' ? 'Közzétéve' : 'Piszkozat'}) sikeresen elmentve! Megjelenik a cikkek listájában.`
              );
            }

            setEditorOpen(false);
            setEditingArticle(null);
            setLockedArticleTypeForModal(undefined);
            loadAllData();
          }}
        />
      )}

      {/* ISOLATED TYPE PAGE SETTINGS MODAL */}
      {typeSettingsModalType && editingTypeSettings && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fadeIn">
          <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal border max-w-2xl w-full p-6 space-y-5">
            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-3" style={{ color: badgeTextColor }}>
                <Settings size={24} />
                <div>
                  <h3 className="text-lg font-bold" style={{ color: textColor }}>
                    {typeSettingsModalType === 'hirek'
                      ? 'Hírek Oldal Elkülenített Beállításai'
                      : typeSettingsModalType === 'ujdonsagok'
                      ? 'Újdonságok Oldal Elkülönített Beállításai'
                      : 'Útmutatók Oldal Elkülönített Beállításai'}
                  </h3>
                  <p className="et-admin-muted" style={{ color: mutedTextColor }}>Kizárólag a publikus {typeSettingsModalType} oldal felületi beállításait módosítja.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setTypeSettingsModalType(null);
                  setEditingTypeSettings(null);
                }}
                style={{ color: mutedTextColor }}
                className="et-focus-ring p-1 hover:bg-white/10 rounded-lg cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-1 text-xs">
              <div>
                <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>1. Oldalcím (H1)</label>
                <input
                  type="text"
                  value={editingTypeSettings.articlesPageTitle}
                  onChange={(e) =>
                    setEditingTypeSettings({ ...editingTypeSettings, articlesPageTitle: e.target.value })
                  }
                  style={fieldStyle}
                  className="et-admin-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>2. Rövid Bevezető / Leírás</label>
                <textarea
                  rows={2}
                  value={editingTypeSettings.articlesPageDescription}
                  onChange={(e) =>
                    setEditingTypeSettings({ ...editingTypeSettings, articlesPageDescription: e.target.value })
                  }
                  style={fieldStyle}
                  className="et-admin-input w-full px-3 py-2 text-xs resize-none"
                />
              </div>

              <div>
                <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>3. Keresőmező Helyőrző Szövege</label>
                <input
                  type="text"
                  value={editingTypeSettings.searchPlaceholderText}
                  onChange={(e) =>
                    setEditingTypeSettings({ ...editingTypeSettings, searchPlaceholderText: e.target.value })
                  }
                  style={fieldStyle}
                  className="et-admin-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>4. Üres Állapot Címe</label>
                  <input
                    type="text"
                    value={editingTypeSettings.emptyStateTitle || ''}
                    onChange={(e) =>
                      setEditingTypeSettings({ ...editingTypeSettings, emptyStateTitle: e.target.value })
                    }
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>5. Üres Állapot Szövege</label>
                  <input
                    type="text"
                    value={editingTypeSettings.emptyStateText}
                    onChange={(e) =>
                      setEditingTypeSettings({ ...editingTypeSettings, emptyStateText: e.target.value })
                    }
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div>
                  <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>6. Oldalonkénti Cikkek</label>
                  <input
                    type="number"
                    min={3}
                    max={48}
                    value={editingTypeSettings.articlesPerPage}
                    onChange={(e) =>
                      setEditingTypeSettings({ ...editingTypeSettings, articlesPerPage: Number(e.target.value) })
                    }
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>7. Desktop Grid Oszlopok</label>
                  <select
                    value={editingTypeSettings.desktopGridColumns}
                    onChange={(e) =>
                      setEditingTypeSettings({
                        ...editingTypeSettings,
                        desktopGridColumns: Number(e.target.value) as NonNullable<typeof editingTypeSettings>['desktopGridColumns'],
                      })
                    }
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  >
                    <option value={2}>2 Oszlop</option>
                    <option value={3}>3 Oszlop (Alapértelmezett)</option>
                    <option value={4}>4 Oszlop</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>8. Kiemeltek Kezelése</label>
                  <select
                    value={editingTypeSettings.featuredMode || 'pin'}
                    onChange={(e) =>
                      setEditingTypeSettings({
                        ...editingTypeSettings,
                        featuredMode: e.target.value as NonNullable<typeof editingTypeSettings>['featuredMode'],
                      })
                    }
                    style={fieldStyle}
                    className="et-admin-input w-full px-3 py-2 text-xs"
                  >
                    <option value="pin">Rögzítés a lista tetején</option>
                    <option value="show">Normál sorrendben</option>
                    <option value="hide">Elrejtés a listából</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase mb-1" style={{ color: mutedTextColor }}>9. Alapértelmezett Rendezési Mód</label>
                <select
                  value={editingTypeSettings.defaultSortMode}
                  onChange={(e) =>
                    setEditingTypeSettings({
                      ...editingTypeSettings,
                      defaultSortMode: e.target.value as NonNullable<typeof editingTypeSettings>['defaultSortMode'],
                    })
                  }
                  style={fieldStyle}
                  className="et-admin-input w-full px-3 py-2 text-xs"
                >
                  <option value="latest">Legújabb elöl</option>
                  <option value="oldest">Legrégebbi elöl</option>
                  <option value="featured">Kiemeltek elöl</option>
                  <option value="manual">Kézi megadott sorrend</option>
                </select>
              </div>
            </div>

            <div style={{ borderColor: cardBorder }} className="flex items-center justify-end gap-3 pt-3 border-t">
              <button
                type="button"
                onClick={() => {
                  setTypeSettingsModalType(null);
                  setEditingTypeSettings(null);
                }}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
              >
                Mégse
              </button>
              <button
                type="button"
                onClick={handleSaveTypeSettingsConfirmed}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring px-5 py-2 shadow-md"
              >
                <Save size={16} /> Beállítások Mentése
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT CATEGORY MODAL */}
      {categoryModalOpen && (editingCategory ? canEditCategory : canCreateCategory) && (
        <EditCategoryModal
          category={editingCategory}
          onClose={() => {
            setCategoryModalOpen(false);
            setEditingCategory(null);
          }}
          onSaved={() => {
            setCategoryModalOpen(false);
            setEditingCategory(null);
            loadAllData();
          }}
        />
      )}

      {/* DELETE CATEGORY MODAL WITH REASSIGNMENT */}
      {deleteCategoryModalOpen && canDeleteCategory && deletingCategory && (
        <DeleteCategoryModal
          category={deletingCategory}
          allCategories={categories}
          isOpen={deleteCategoryModalOpen}
          onClose={() => {
            setDeleteCategoryModalOpen(false);
            setDeletingCategory(null);
          }}
          onSuccess={() => {
            setDeleteCategoryModalOpen(false);
            setDeletingCategory(null);
            loadAllData();
          }}
        />
      )}

      {/* DELETE ARTICLE CONFIRMATION MODAL */}
      {deletingArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
          <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal border max-w-md w-full p-6 space-y-4">
            <div style={{ borderColor: cardBorder }} className="flex items-center gap-3 text-red-400 border-b pb-3">
              <AlertCircle size={22} />
              <h3 className="text-lg font-bold" style={{ color: textColor }}>Cikk Törlése Megerősítéssel</h3>
            </div>
            <p className="text-sm" style={{ color: mutedTextColor }}>
              Biztosan törölni szeretnéd a(z) <strong style={{ color: textColor }}>"{deletingArticle.title}"</strong> című cikket? A művelet nem vonható vissza.
            </p>
            <div className="flex items-center justify-end gap-3 pt-3">
              <button
                type="button"
                onClick={() => setDeletingArticle(null)}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
              >
                Mégse
              </button>
              <button
                type="button"
                onClick={handleDeleteArticleConfirmed}
                className="et-admin-btn-danger et-focus-ring px-4 py-2"
              >
                Törlés
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
