import { useState, useEffect, useMemo, useCallback } from 'react';
import { optimizeImageUrl } from '../utils/imageOptimizer';
import {
  ChevronRight,
  Clock,
  Star,
  Search,
  Home,
  Layers,
  AlertCircle,
  Thermometer,
  Droplets,
  Zap,
  Paintbrush,
  Wrench,
  Hammer,
  Building,
  Shield,
  HardHat,
  Truck,
  Ruler,
  Compass,
  Grid,
  Settings,
  BookOpen,
  Filter,
  FileText,
  X,
  ChevronDown,
  Sparkles,
  Calendar,
  Bookmark,
  BookmarkCheck,
  Calculator,
  Construction,
  Drill,
  BrickWall,
  PencilRuler,
  PaintRoller,
  Scale,
} from 'lucide-react';
import SectionSubNav from '../components/SectionSubNav';
import { getCategories, getArticles } from '../lib/api';
import { useArticleSettings, getArticleSettingsForType } from '../services/articleSettingsService';
import type { Category, Article } from '../lib/supabase';
import { TopAdBanner, InFeedAdBanner, SidebarAdBanner, InGridTileAd } from '../components/ModernAdBanner';
import { getTileAdSettings, listTileAdSettings, type TileAdSettings } from '../services/bannerCreativeService';
import { useAuth } from '../contexts/AuthContext';
import { toggleSaveItem, getSavedItems } from '../services/bookmarkService';
import { getContentRatingsMap, resolveContentRating, type RatingSummary } from '../services/communityService';
import AuthPromptModal from '../components/AuthPromptModal';
import { searchAll, type GlobalSearchAllResult } from '../services/searchService';
import { getUserDetailedProfile } from '../services/userProfileService';

interface CategoryPageProps {
  onNavigate: (page: string, params?: { articleSlug?: string }) => void;
}

const categoryIconMap: Record<string, React.ElementType> = {
  Layers,
  Thermometer,
  Droplets,
  Zap,
  Paintbrush,
  Wrench,
  Hammer,
  Building,
  Home,
  Shield,
  HardHat,
  Truck,
  Ruler,
  Compass,
  Grid,
  Settings,
};

function formatDateHu(dateStr?: string | null): string {
  if (!dateStr) return '2026. augusztus 16.';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '2026. augusztus 16.';
    return d.toLocaleDateString('hu-HU', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return '2026. augusztus 16.';
  }
}

export default function CategoryPage({ onNavigate }: CategoryPageProps) {
  const { user } = useAuth();
  const articleSettings = useArticleSettings();
  const [contentPersonalization, setContentPersonalization] = useState({ news: false, articles: false, guides: false });
  const [contentSignals, setContentSignals] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    async function loadPersonalization() {
      if (!user?.id) {
        setContentPersonalization({ news: false, articles: false, guides: false });
        setContentSignals([]);
        return;
      }
      try {
        const cloudPreferences = user.user_metadata?.preferences as {
          contentPersonalization?: Partial<{ news: boolean; articles: boolean; guides: boolean }>;
          selectedInterests?: string[];
        } | undefined;
        let preferences = cloudPreferences;
        if (!preferences) {
          try {
            const stored = localStorage.getItem(`epitotudas_user_pref_${user.id}`);
            if (stored) preferences = JSON.parse(stored);
          } catch {
            // Ignore malformed local preference data.
          }
        }
        const profile = await getUserDetailedProfile(user.id, user.email, user.user_metadata?.full_name);
        if (!active) return;
        setContentPersonalization({
          news: preferences?.contentPersonalization?.news === true,
          articles: preferences?.contentPersonalization?.articles === true,
          guides: preferences?.contentPersonalization?.guides === true,
        });
        setContentSignals([profile.specialization || '', ...(preferences?.selectedInterests || [])].filter(Boolean));
      } catch {
        if (active) {
          setContentPersonalization({ news: false, articles: false, guides: false });
          setContentSignals([]);
        }
      }
    }
    void loadPersonalization();
    return () => { active = false; };
  }, [user?.id, user?.user_metadata]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [articleRatings, setArticleRatings] = useState<Record<string, RatingSummary>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters State
  const [selectedArticleType, setSelectedArticleType] = useState<'hirek' | 'ujdonsagok' | 'utmutatok'>('hirek');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isGlobalSearchPage, setIsGlobalSearchPage] = useState(false);
  const [globalSearchResults, setGlobalSearchResults] = useState<GlobalSearchAllResult | null>(null);
  const [globalSearchLoading, setGlobalSearchLoading] = useState(false);

  const typePageSettings = useMemo(() => {
    void articleSettings;
    return getArticleSettingsForType(selectedArticleType);
  }, [selectedArticleType, articleSettings]);

  // Modals / Dropdowns State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());
  const markImageFailed = (id: string) => {
    setFailedImageIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };
  const [visibleCount, setVisibleCount] = useState<number>(typePageSettings.articlesPerPage || 12);


  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [savedArticleIds, setSavedArticleIds] = useState<Set<string>>(new Set());
  const [tileAdSettings, setTileAdSettings] = useState<TileAdSettings>(() => getTileAdSettings());

  useEffect(() => {
    async function syncTileAd() {
      const cloudSettings = await listTileAdSettings();
      setTileAdSettings(cloudSettings);
    }
    syncTileAd();

    function handleTileAdChange() {
      setTileAdSettings(getTileAdSettings());
    }
    window.addEventListener('ad-tile-settings-changed', handleTileAdChange);
    return () => {
      window.removeEventListener('ad-tile-settings-changed', handleTileAdChange);
    };
  }, []);

  useEffect(() => {
    const items = getSavedItems(user?.id);
    const articleIds = new Set<string>();
    items.filter((i) => i.itemType === 'article').forEach((i) => {
      articleIds.add(i.itemId);
      if (i.slug) articleIds.add(i.slug);
    });
    setSavedArticleIds(articleIds);
  }, [user]);

  const handleToggleBookmark = async (e: React.MouseEvent, article: Article, catName?: string) => {
    e.stopPropagation();
    try {
      const res = await toggleSaveItem(user?.id, {
        itemId: article.id,
        itemType: 'article',
        title: article.title,
        subtitle: catName || article.author || 'ÉpítőTudás',
        description: article.excerpt || undefined,
        slug: article.slug,
        imageUrl: article.featured_image || undefined,
        readTime: article.read_time,
      });

      setSavedArticleIds((prev) => {
      const next = new Set(prev);
      if (res.isSaved) {
        next.add(article.id);
        if (article.slug) next.add(article.slug);
      } else {
        next.delete(article.id);
        if (article.slug) next.delete(article.slug);
      }
      return next;
    });
    } catch (err) {
      console.warn('A könyvjelző mentése sikertelen volt:', err);
    }
  };

  // --------------------------------------------------------------------------
  // URL Hash Sync
  // --------------------------------------------------------------------------
  const syncFromHash = useCallback(() => {
    try {
      const hash = window.location.hash || '';
      const queryPart = hash.includes('?') ? hash.split('?')[1] : '';
      let typeParam = '';
      let catParam = '';
      let qParam = '';
      let searchPageParam = false;

      if (queryPart) {
        const params = new URLSearchParams(queryPart);
        typeParam = params.get('type') || '';
        catParam = params.get('cat') || '';
        qParam = params.get('q') || '';
        searchPageParam = params.get('search') === '1';
      } else if (hash.startsWith('#')) {
        const fragment = hash.replace('#', '');
        if (['hirek', 'ujdonsagok', 'utmutatok'].includes(fragment)) {
          typeParam = fragment;
        }
      }

      if (['hirek', 'ujdonsagok', 'utmutatok'].includes(typeParam)) {
        setSelectedArticleType(typeParam as 'hirek' | 'ujdonsagok' | 'utmutatok');
      } else {
        setSelectedArticleType('hirek');
      }

      if (catParam) {
        setSelectedCategories(catParam.split(',').filter(Boolean));
      } else {
        setSelectedCategories([]);
      }

      setSearchQuery(qParam);
      setIsGlobalSearchPage(searchPageParam || qParam.trim().length >= 2);
    } catch {
      // ignore parsing errors
    }
  }, []);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        const [categoriesData, articlesData, ratingsMap] = await Promise.all([
          getCategories(),
          getArticles({ limit: 100 }),
          getContentRatingsMap('article'),
        ]);

        const publishedOnly = articlesData.filter((a) => a.status === 'published' || !a.status);
        setCategories(categoriesData);
        setArticles(publishedOnly);
        setArticleRatings(ratingsMap);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Hiba történt az adatok betöltésekor');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  useEffect(() => {
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [syncFromHash]);

  useEffect(() => {
    let cancelled = false;
    const query = searchQuery.trim();
    if (query.length < 2) {
      setGlobalSearchResults(null);
      setGlobalSearchLoading(false);
      return;
    }
    setGlobalSearchLoading(true);
    searchAll(query, 12, false)
      .then((results) => { if (!cancelled) setGlobalSearchResults(results); })
      .catch(() => { if (!cancelled) setGlobalSearchResults(null); })
      .finally(() => { if (!cancelled) setGlobalSearchLoading(false); });
    return () => { cancelled = true; };
  }, [searchQuery]);

  // Update URL hash when filters change
  const updateUrlParams = useCallback((type: string, cats: string[], q: string) => {
    try {
      const params = new URLSearchParams();
      if (type) params.set('type', type);
      if (cats.length > 0) params.set('cat', cats.join(','));
      if (q.trim()) params.set('q', q.trim());

      const queryString = params.toString();
      const newHash = queryString ? `#category?${queryString}` : '#category';

      if (window.location.hash !== newHash) {
        window.history.replaceState(null, '', newHash);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleCategoryToggle = (catId: string) => {
    setSelectedCategories((prev) => {
      const next = prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId];
      updateUrlParams(selectedArticleType, next, searchQuery);
      return next;
    });
  };

  const handleClearAllFilters = () => {
    setSelectedCategories([]);
    setSearchQuery('');
    updateUrlParams(selectedArticleType, [], '');
  };

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsCategoryModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Compute Category Counts
  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    articles.forEach((a) => {
      const aType = a.article_type || 'utmutatok';
      if (aType !== selectedArticleType) return;

      if (a.category_id) {
        const catObj = categories.find(
          (c) => c.id === a.category_id || c.slug === a.category_id || c.name === a.category_id
        );
        const key = catObj ? catObj.id : a.category_id;
        map.set(key, (map.get(key) || 0) + 1);
        if (catObj?.slug && catObj.slug !== key) {
          map.set(catObj.slug, (map.get(catObj.slug) || 0) + 1);
        }
      }
    });
    return map;
  }, [articles, selectedArticleType, categories]);

  // Display Categories (Filtered by empty setting if configured)
  const displayCategories = useMemo(() => {
    let list = [...categories].sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
    if (!articleSettings.showEmptyCategoriesInFilter) {
      list = list.filter((c) => (categoryCounts.get(c.id) || 0) > 0 || (c.slug && (categoryCounts.get(c.slug) || 0) > 0));
    }
    return list;
  }, [categories, categoryCounts, articleSettings.showEmptyCategoriesInFilter]);

  // Filtered & Sorted Articles
  const filteredArticles = useMemo(() => {
    const list = articles.filter((article) => {
      // 1. Article Type Filter (hirek | ujdonsagok | utmutatok)
      const aType = article.article_type || 'utmutatok';
      const matchType = aType === selectedArticleType;

      // 2. Category Filter
      let matchCat = true;
      if (selectedCategories.length > 0) {
        matchCat = selectedCategories.some((selCat) => {
          if (!article.category_id) return false;

          if (article.category_id === selCat) return true;

          const catObj = categories.find(
            (c) => c.id === article.category_id || c.slug === article.category_id || c.name === article.category_id
          );

          if (catObj) {
            return (
              catObj.id === selCat ||
              catObj.slug === selCat ||
              catObj.slug.toLowerCase() === selCat.toLowerCase() ||
              catObj.name.toLowerCase() === selCat.toLowerCase()
            );
          }

          const normArtCat = article.category_id.toLowerCase().replace(/[^a-z0-9]/g, '');
          const normSelCat = selCat.toLowerCase().replace(/[^a-z0-9]/g, '');
          return normArtCat === normSelCat || article.category_id.toLowerCase() === selCat.toLowerCase();
        });
      }

      // 3. Search Query Filter
      const q = searchQuery.toLowerCase().trim();
      const matchQuery =
        !q ||
        article.title.toLowerCase().includes(q) ||
        (article.excerpt && article.excerpt.toLowerCase().includes(q)) ||
        (article.tags && article.tags.some((t: string) => t.toLowerCase().includes(q)));

      return matchType && matchCat && matchQuery;
    });

    // Apply the existing sorting mode first.
    switch (typePageSettings.defaultSortMode) {
      case 'featured':
        list.sort((a, b) => (b.views || 0) - (a.views || 0));
        break;
      case 'popular':
        list.sort((a, b) => (b.views || 0) - (a.views || 0));
        break;
      case 'manual':
        // Keep order or default sort
        break;
      case 'latest':
      default:
        list.sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime());
        break;
    }

    const personalizationKey = selectedArticleType === 'hirek'
      ? 'news'
      : selectedArticleType === 'ujdonsagok'
        ? 'articles'
        : 'guides';
    if (contentPersonalization[personalizationKey] && contentSignals.length > 0) {
      const normalize = (value: string) => value.toLocaleLowerCase('hu-HU').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const signals = contentSignals.flatMap((value) => normalize(value).split(/[^a-z0-9]+/).filter((signal) => signal.length > 1));
      const score = (article: Article) => {
        const category = categories.find((item) =>
          item.id === article.category_id || item.slug === article.category_id || item.name === article.category_id
        );
        const categoryText = normalize(category?.name || article.category_id || '');
        const searchable = normalize([
          article.title,
          article.excerpt || '',
          ...(article.tags || []),
          category?.name || '',
        ].join(' '));
        return signals.reduce((total, signal) => {
          if (categoryText.includes(signal) || signal.includes(categoryText) && categoryText.length > 2) return total + 5;
          return total + (searchable.includes(signal) ? 2 : 0);
        }, 0);
      };
      list.sort((a, b) => score(b) - score(a));
    }

    return list;
  }, [articles, selectedArticleType, selectedCategories, searchQuery, typePageSettings.defaultSortMode, categories, contentPersonalization, contentSignals]);

  const paginatedArticles = useMemo(() => {
    return filteredArticles.slice(0, visibleCount);
  }, [filteredArticles, visibleCount]);

  if (loading) {
    return (
      <div className="bg-background min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent mb-3" />
          <p className="text-gray-600 text-sm font-medium">Cikkek betöltése...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-background min-h-screen flex items-center justify-center">
        <div className="text-center max-w-md mx-auto px-4 space-y-4">
          <AlertCircle size={48} className="mx-auto text-red-500" />
          <h2 className="text-lg font-bold text-gray-900">Hiba történt</h2>
          <p className="text-gray-600 text-sm">{error}</p>
          <button
            onClick={() => onNavigate('home')}
            className="px-4 py-2 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary-700 transition-colors"
          >
            Vissza a főoldalra
          </button>
        </div>
      </div>
    );
  }



  if (isGlobalSearchPage || searchQuery.trim().length >= 2) {
    const resultGroups = [
      { key: 'glossary', title: 'Fogalomtár', items: globalSearchResults?.glossary ?? [], getTitle: (item: any) => item.term, getDescription: (item: any) => item.definition, open: (item: any) => onNavigate(`glossary?q=${encodeURIComponent(item.term)}`) },
      { key: 'articles', title: 'Szakmai cikkek és hírek', items: globalSearchResults?.articles ?? [], getTitle: (item: any) => item.title, getDescription: (item: any) => item.excerpt, open: (item: any) => onNavigate('article', { articleSlug: item.slug }) },
      { key: 'knowledge', title: 'Tudástár, szabványok és munkavédelem', items: globalSearchResults?.knowledge ?? [], getTitle: (item: any) => item.title, getDescription: (item: any) => item.summary, open: (item: any) => onNavigate(item.hub_type === 'safety' ? 'safety' : item.hub_type === 'standards' ? 'standards' : 'tudastar') },
      { key: 'tools', title: 'Eszközök és gépek', items: globalSearchResults?.tools ?? [], getTitle: (item: any) => item.name, getDescription: (item: any) => item.type, open: (item: any) => onNavigate(`tool?slug=${encodeURIComponent(item.slug || item.id)}`) },
      { key: 'materials', title: 'Építőanyagok', items: globalSearchResults?.materials ?? [], getTitle: (item: any) => item.name, getDescription: (item: any) => [item.brand, item.category_name].filter(Boolean).join(' · '), open: (item: any) => onNavigate(`materials?slug=${encodeURIComponent(item.slug || item.id)}`) },
      { key: 'books', title: 'Szakkönyvek', items: globalSearchResults?.books ?? [], getTitle: (item: any) => item.title, getDescription: (item: any) => item.author, open: () => onNavigate('books') },
      { key: 'calculators', title: 'Kalkulátorok', items: globalSearchResults?.calculators ?? [], getTitle: (item: any) => item.name, getDescription: (item: any) => item.description, open: (item: any) => onNavigate(`calculations?mode=interactive&tab=${encodeURIComponent(item.tab)}`) },
      { key: 'categories', title: 'Témakörök', items: globalSearchResults?.categories ?? [], getTitle: (item: any) => item.name, getDescription: () => 'Szakmai témakör', open: (item: any) => onNavigate(`category?cat=${encodeURIComponent(item.id)}`) },
    ];
    const total = resultGroups.reduce((sum, group) => sum + group.items.length, 0);
    return (
      <div className="min-h-screen bg-slate-50 text-slate-800">
        <section className="relative overflow-hidden border-b border-[#263b58] bg-primary">
          <div className="relative mx-auto max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8">
            <div className="mb-3 text-xs font-semibold text-slate-300"><button onClick={() => onNavigate('home')} className="hover:text-white">Főoldal</button><span className="mx-2">/</span>Keresési eredmények</div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Keresési eredmények</h1>
            <p className="mt-2 text-sm text-slate-300">Találatok erre: <strong className="text-teal-300">„{searchQuery}”</strong></p>
            <form className="mt-5 max-w-3xl" onSubmit={(event) => { event.preventDefault(); const value = (event.currentTarget.elements.namedItem('results-search') as HTMLInputElement | null)?.value.trim(); if (value) { setSearchQuery(value); updateUrlParams('', [], value); } }}>
              {!searchQuery ? <div className="et-search-shell relative flex h-12 max-w-full items-center overflow-hidden rounded-full border border-slate-300 bg-white shadow-lg shadow-slate-950/10 transition-shadow duration-200 focus-within:border-blue-700 focus-within:shadow-[0_0_0_3px_rgba(30,58,95,0.16)]"><input name="results-search" type="search" defaultValue={searchQuery} aria-label="Keresés az ÉpítőTudás tartalmaiban" placeholder="Keresés a tudásbázisban..." className="et-search-input h-full w-full min-w-0 rounded-full border-0 bg-transparent pr-16 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0" /><button type="submit" aria-label="Keresés indítása" className="et-search-submit focus:outline-none focus:ring-2 focus:ring-blue-300 focus:ring-offset-2 focus:ring-offset-white"><Search size={20} aria-hidden="true" /></button><style>{`
@keyframes et-search-bar-reveal { from { transform: scaleX(.06); } to { transform: scaleX(1); } }
@keyframes et-search-icon-arrive {
  from { left: 47%; opacity: 0; }
  10% { opacity: 1; }
  to { left: calc(100% - 2.75rem); opacity: 1; }
}
@keyframes et-search-input-reveal { 0%, 55% { opacity: 0; } 100% { opacity: 1; } }
.et-search-shell { position: relative; isolation: isolate; width: 100%; border-color: transparent; background: transparent; box-shadow: none; }
.et-search-shell::before { content: ""; position: absolute; inset: 0; z-index: 0; border: 1px solid #cbd5e1; border-radius: 9999px; background: #fff; box-shadow: inset 0 2px 4px rgba(15,23,42,.12), inset 0 -1px 2px rgba(15,23,42,.04), 0 10px 24px rgba(15,23,42,.08); transform: scaleX(.06); transform-origin: center; animation: et-search-bar-reveal 1.35s linear .1s both; }
.et-search-shell:focus-within::before { border-color: #1e3a5f; box-shadow: inset 0 2px 4px rgba(15,23,42,.12), inset 0 -1px 2px rgba(15,23,42,.04), 0 0 0 3px rgba(30,58,95,.13), 0 10px 24px rgba(15,23,42,.08); }
.et-search-submit { position: absolute; z-index: 3; top: 50%; left: 47%; display: flex; height: 2.5rem; width: 2.5rem; align-items: center; justify-content: center; border-radius: 9999px; color: #fff; background: #1e3a5f; box-shadow: 0 5px 12px rgba(15,23,42,.42), 0 2px 5px rgba(15,23,42,.28); transform: translateY(-50%); animation: et-search-icon-arrive 1.35s linear .1s both; }
.et-search-submit:hover { background: #294d78; }
.et-search-input { position: relative; z-index: 1; padding-left: 1.25rem; padding-right: 3.75rem; opacity: 0; animation: et-search-input-reveal .7s ease 1s forwards; }
@media (max-width: 640px) { .et-search-shell::before { animation-duration: 1.05s; } .et-search-submit { animation-duration: 1.05s; } .et-search-input { animation-duration: .7s; animation-delay: .78s; } }
@media (prefers-reduced-motion: reduce) { .et-search-shell::before { transform: none; animation: none; } .et-search-submit { left: calc(100% - 2.75rem); transform: translateY(-50%); animation: none; } .et-search-input { opacity: 1; animation: none; } }
`}</style></div> : <div className="et-search-shell relative flex h-12 w-full items-center overflow-hidden rounded-full border border-slate-300 bg-white shadow-lg shadow-slate-950/10 transition-shadow duration-200 focus-within:border-blue-700 focus-within:shadow-[0_0_0_3px_rgba(30,58,95,0.16)]"><input name="results-search" type="search" defaultValue={searchQuery} aria-label="Keresés az ÉpítőTudás tartalmaiban" placeholder="Keress az építőipari tudásanyagok között..." className="h-full w-full min-w-0 rounded-full border-0 bg-transparent px-5 pr-16 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:ring-0" /><button type="submit" aria-label="Keresés indítása" className="absolute right-1 top-1/2 flex h-10 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-[#1e3a5f] text-white transition-colors hover:bg-[#294d78] focus:outline-none focus:ring-2 focus:ring-blue-300"><Search size={20} aria-hidden="true" /></button></div>}
            </form>
          </div>
        </section>
        <main className="mx-auto grid max-w-[1440px] grid-cols-1 gap-7 px-4 py-8 sm:px-6 lg:grid-cols-[250px_minmax(0,1fr)] lg:px-8">
          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Találatok tartalomtípus szerint</h2>
            <p className="mt-1 text-xs text-slate-500">A keresés az elérhető szakmai tartalmak között fut.</p>
            <div className="mt-4 space-y-2">{resultGroups.map((group) => <div key={group.key} className="flex items-center justify-between gap-3 text-sm"><span className="text-slate-600">{group.title}</span><span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold tabular-nums text-primary">{group.items.length}</span></div>)}</div>
          </aside>
          <section className="min-w-0">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold text-slate-900">Találatok</h2><span className="text-xs text-slate-500">{globalSearchLoading ? 'Keresés folyamatban…' : `${total} találat`}</span></div>
            {!searchQuery.trim() ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center"><Search size={28} className="mx-auto text-slate-300" /><h3 className="mt-3 font-bold text-slate-800">Mit keresel?</h3><p className="mt-1 text-sm text-slate-500">Írj be egy szakkifejezést, témát vagy eszköznevet a kereséshez.</p></div> : globalSearchLoading && !globalSearchResults ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">Tartalmak keresése…</div> : total === 0 ? <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center"><Search size={28} className="mx-auto text-slate-300" /><h3 className="mt-3 font-bold text-slate-800">Nincs találat</h3><p className="mt-1 text-sm text-slate-500">Próbálj más kifejezést vagy rövidebb keresést.</p></div> : <div className="space-y-6">{resultGroups.filter((group) => group.items.length > 0).map((group) => <section key={group.key}><h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-primary"><span className="h-5 w-1 rounded-full bg-teal-500" />{group.title}<span className="text-xs font-medium text-slate-400">({group.items.length})</span></h3><div className="grid gap-3">{group.items.map((item: any) => <button key={item.id} type="button" onClick={() => group.open(item)} className="group w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-teal-300 hover:shadow-md"><span className="block text-sm font-bold text-slate-900 transition-colors group-hover:text-primary">{group.getTitle(item)}</span>{group.getDescription(item) && <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-slate-500">{group.getDescription(item)}</span>}<span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-primary">Megnyitás <ChevronRight size={13} /></span></button>)}</div></section>)}</div>}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="bg-[#f8fafc] text-[#1e293b] min-h-screen pb-20">
      {/* Hero Header */}
      <div className="relative bg-primary text-white border-b border-primary-700 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1440px] mx-auto space-y-4">
          <div className="flex items-center gap-2 text-xs text-gray-400">
            <button onClick={() => onNavigate('home')} className="flex items-center gap-1 hover:text-white transition-colors">
              <Home size={13} /> Főoldal
            </button>
            {selectedArticleType === 'utmutatok' ? (
              <>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('tudastar')} className="hover:text-white transition-colors">
                  Tudástár
                </button>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('category?type=utmutatok')} className="hover:text-white transition-colors">
                  Kivitelezési útmutatók
                </button>
                {selectedCategories.length === 1 && (() => {
                  const catObj = categories.find(
                    (c) => c.id === selectedCategories[0] || c.slug === selectedCategories[0]
                  );
                  return catObj ? (
                    <>
                      <ChevronRight size={13} />
                      <span className="text-gray-200 font-medium">{catObj.name}</span>
                    </>
                  ) : null;
                })()}
              </>
            ) : (
              <>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('category?type=hirek')} className="hover:text-white transition-colors">
                  Cikkek
                </button>
                <ChevronRight size={13} />
                <span className="text-gray-200 font-medium">
                  {selectedArticleType === 'hirek' ? 'Hírek' : 'Újdonságok'}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2">
              <h1 className="text-3xl md:text-4xl font-black text-white tracking-tight">
                {typePageSettings.articlesPageTitle}
              </h1>
              <p className="text-gray-300 text-sm md:text-base max-w-3xl leading-relaxed">
                {typePageSettings.articlesPageDescription}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <span className="text-xs bg-white/10 border border-white/20 text-white font-bold px-4 py-2 rounded-xl backdrop-blur-sm">
                Összesen: <strong className="text-accent">{filteredArticles.length}</strong> {selectedArticleType === 'utmutatok' ? 'útmutató' : 'publikált cikk'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation Ribbon Bar */}
      <SectionSubNav
        ariaLabel={selectedArticleType === 'utmutatok' ? 'Tudástár almenü navigáció' : 'Cikkek almenü navigáció'}
        onNavigate={onNavigate}
        items={
          selectedArticleType === 'utmutatok'
            ? [
                {
                  label: 'Gépek',
                  page: 'tool?view=gepek',
                  icon: <Drill size={14} className="text-accent" />,
                  active: false,
                },
                {
                  label: 'Kivitelezési útmutatók',
                  page: 'category?type=utmutatok',
                  icon: <Construction size={14} className="text-accent" />,
                  active: true,
                },
                {
                  label: 'Fogalomtár',
                  page: 'glossary',
                  icon: <BookOpen size={14} className="text-accent" />,
                  active: false,
                },
                {
                  label: 'Kalkulátorok',
                  page: 'calculations',
                  icon: <Calculator size={14} className="text-accent" />,
                  active: false,
                },
                {
                  label: 'Munkavédelem',
                  page: 'safety',
                  icon: <HardHat size={14} className="text-accent" />,
                  active: false,
                },
                {
                  label: 'Szabályok és szabványok',
                  page: 'standards',
                  icon: <Scale size={14} className="text-accent" />,
                  active: false,
                },
              ]
            : [
                {
                  label: 'Hírek',
                  page: 'category?type=hirek',
                  icon: <Sparkles size={14} className="text-accent" />,
                  active: selectedArticleType === 'hirek',
                },
                {
                  label: 'Újdonságok',
                  page: 'category?type=ujdonsagok',
                  icon: <Calendar size={14} className="text-accent" />,
                  active: selectedArticleType === 'ujdonsagok',
                },
              ]
        }
      />
      <TopAdBanner />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">

        {/* WORKFLOW BROWSER FOR EXECUTION GUIDES */}
        {selectedArticleType === 'utmutatok' && (
          <div className="bg-white rounded-3xl border border-gray-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
                  <Compass size={18} className="text-accent" />
                  <span>Böngészés munkafolyamat szerint</span>
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Válassz szakmai szakterületet a célzott kivitelezési útmutatók megjelenítéséhez!
                </p>
              </div>
              {(selectedCategories.length > 0 || searchQuery) && (
                <button
                  onClick={handleClearAllFilters}
                  className="text-xs font-bold text-accent hover:underline cursor-pointer"
                >
                  Szűrők törlése
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {[
                { label: 'Szerkezetépítés', slug: 'szerkezetepites', icon: BrickWall },
                { label: 'Hőszigetelés', slug: 'hoszigeteles', icon: Thermometer },
                { label: 'Tető', slug: 'tetofedes', icon: Home },
                { label: 'Burkolás', slug: 'burkolas', icon: Grid },
                { label: 'Szárazépítés', slug: 'szarazepites', icon: PencilRuler },
                { label: 'Felületképzés', slug: 'feluletkepzes', icon: PaintRoller },
                { label: 'Épületgépészet', slug: 'epuletgepeszet', icon: Wrench },
                { label: 'Villanyszerelés', slug: 'villanyszereles', icon: Zap },
              ].map((wf) => {
                const IconComp = wf.icon;
                const catObj = categories.find((c) => c.slug === wf.slug || c.id === wf.slug);
                const targetCatId = catObj ? catObj.id : wf.slug;
                const isActive = selectedCategories.includes(targetCatId) || selectedCategories.includes(wf.slug);

                return (
                  <button
                    key={wf.label}
                    onClick={() => {
                      if (isActive) {
                        const next = selectedCategories.filter((id) => id !== targetCatId && id !== wf.slug);
                        setSelectedCategories(next);
                        updateUrlParams('utmutatok', next, searchQuery);
                      } else {
                        const next = [targetCatId];
                        setSelectedCategories(next);
                        updateUrlParams('utmutatok', next, searchQuery);
                      }
                    }}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border text-center transition-all cursor-pointer ${
                      isActive
                        ? 'bg-primary text-white border-primary-700 font-extrabold shadow-md scale-102'
                        : 'bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-800 font-bold hover:border-gray-300'
                    }`}
                  >
                    <IconComp size={20} className={isActive ? 'text-accent mb-1.5' : 'text-primary mb-1.5'} />
                    <span className="text-xs leading-tight line-clamp-1">{wf.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* SEARCH BAR & FILTERS */}
        <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-sm space-y-4">
          <div className="flex flex-col md:flex-row items-center gap-4">
            
            {/* Live Search Input */}
            <div className="relative flex-1 w-full">
              <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                id="category-search-input"
                name="category-search"
                type="text"
                placeholder={typePageSettings.searchPlaceholderText || 'Keresés cikkek között (pl. betonozás, szigetelés, csempézés)...'}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  updateUrlParams(selectedArticleType, selectedCategories, e.target.value);
                }}
                className="w-full bg-gray-50 border border-gray-200 rounded-2xl pl-10 pr-10 py-3 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-accent font-medium"
              />
              {searchQuery && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    updateUrlParams(selectedArticleType, selectedCategories, '');
                  }}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-1"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Compact Filter Action Buttons */}
            <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
              
              {/* Category Filter Button */}
              <div className="relative flex-1 md:flex-initial">
                <button
                  onClick={() => setIsCategoryModalOpen(true)}
                  className={`w-full md:w-auto px-4 py-3 rounded-2xl text-xs font-extrabold transition-all flex items-center justify-between gap-2 border shadow-xs ${
                    selectedCategories.length > 0
                      ? 'bg-primary text-white border-primary-700 shadow-md'
                      : 'bg-gray-100 hover:bg-gray-200 border-gray-200 text-gray-800'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Filter size={15} />
                    <span>
                      {selectedCategories.length > 0
                        ? `Kategóriák (${selectedCategories.length})`
                        : 'Kategóriák'}
                    </span>
                  </div>
                  <ChevronDown size={15} />
                </button>
              </div>

            </div>
          </div>

          {/* ACTIVE FILTER REMOVABLE CHIPS */}
          {(selectedCategories.length > 0 || searchQuery.trim()) && (
            <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-gray-100">
              <span className="text-xs font-bold text-gray-500">Aktív szűrők:</span>

              {/* Category Chips */}
              {selectedCategories.map((catId) => {
                const cat = categories.find((c) => c.id === catId || c.slug === catId || c.name.toLowerCase() === catId.toLowerCase());
                const displayName = cat ? cat.name : catId;
                return (
                  <span
                    key={catId}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-primary/10 border border-primary/20 text-primary-950 font-bold text-xs rounded-full shadow-2xs"
                  >
                    <span>{displayName}</span>
                    <button
                      onClick={() => handleCategoryToggle(catId)}
                      className="hover:bg-primary/20 rounded-full p-0.5"
                    >
                      <X size={13} />
                    </button>
                  </span>
                );
              })}

              {/* Search Query Chip */}
              {searchQuery.trim() && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-100 border border-amber-300 text-amber-900 font-bold text-xs rounded-full shadow-2xs">
                  <span>Keresés: „{searchQuery}”</span>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      updateUrlParams(selectedArticleType, selectedCategories, '');
                    }}
                    className="hover:bg-amber-200 rounded-full p-0.5"
                  >
                    <X size={13} />
                  </button>
                </span>
              )}

              {/* Clear All Button */}
              <button
                onClick={handleClearAllFilters}
                className="text-xs font-bold text-accent hover:underline ml-2"
              >
                Összes szűrő törlése
              </button>
            </div>
          )}
        </div>

        {/* OPTIONAL CATEGORY TILES BLOCK (OFF BY DEFAULT) */}
        {articleSettings.showCategoryTilesBlock && !searchQuery && selectedCategories.length === 0 && (
          <div className="space-y-4 bg-white p-6 rounded-3xl border border-gray-200 shadow-sm">
            <h2 className="text-lg font-black text-gray-900">Építőipari Szakági Kategóriák</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayCategories.map((cat) => {
                const count = categoryCounts.get(cat.id) || 0;
                const IconComp = (cat.icon_name && categoryIconMap[cat.icon_name]) || Layers;
                const catColor = cat.color || '#FFC400';
                return (
                  <button
                    key={cat.id}
                    onClick={() => handleCategoryToggle(cat.id)}
                    className="p-4 rounded-2xl border border-gray-200 hover:border-primary text-left transition-all hover:shadow-md flex items-center justify-between group"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className="w-10 h-10 rounded-xl flex items-center justify-center border shadow-2xs"
                        style={{
                          backgroundColor: `${catColor}20`,
                          borderColor: `${catColor}50`,
                          color: catColor,
                        }}
                      >
                        <IconComp size={20} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-gray-900 group-hover:text-primary transition-colors">{cat.name}</h4>
                        <p className="text-xs text-gray-500 mt-0.5">{count} cikk</p>
                      </div>
                    </div>
                    <ChevronRight size={16} className="text-primary group-hover:translate-x-0.5 transition-transform" />
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* MAIN ARTICLES & RIGHT SIDEBAR GRID WRAPPER */}
        {(() => {
          const hasSidebar = filteredArticles.length >= 6;
          const popularArticles = [...articles].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);

          return (
            <div className={`grid ${hasSidebar ? 'grid-cols-1 lg:grid-cols-[1fr_300px]' : 'grid-cols-1'} gap-8 items-start`}>
              
              {/* MAIN ARTICLES AREA */}
              <div className="space-y-6 min-w-0">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-black text-gray-900 flex items-center gap-2">
                    <FileText className="text-accent" size={22} />
                    <span>Elérhető Szakmai Cikkek</span>
                    <span className="text-xs font-normal text-gray-500">
                      ({filteredArticles.length} találat)
                    </span>
                  </h2>
                </div>

                {filteredArticles.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-gray-200 p-12 text-center max-w-lg mx-auto space-y-4 shadow-sm">
                    <BookOpen size={48} className="mx-auto text-gray-300" />
                    <h3 className="text-lg font-bold text-gray-900">{articleSettings.emptyStateText || 'Nem található a megadott szűrésnek megfelelő cikk'}</h3>
                    <p className="text-xs text-gray-500 leading-relaxed">
                      Nincs a megadott szűrésnek megfelelő cikk. Próbálj meg más kategóriát vagy keresőkifejezést választani.
                    </p>
                    <button
                      onClick={handleClearAllFilters}
                      className="px-5 py-2.5 bg-primary text-white font-bold text-xs rounded-xl hover:bg-primary-700 transition-colors shadow-md"
                    >
                      Szűrők Alaphelyzetbe Állítása
                    </button>
                  </div>
                ) : (
                  <div className={`grid grid-cols-1 ${hasSidebar ? 'md:grid-cols-2 lg:grid-cols-2' : 'md:grid-cols-2 lg:grid-cols-3'} gap-6 items-stretch`}>
                    {(() => {
                      const gridNodes: React.ReactNode[] = [];
                      const effectiveFreq = Math.max(1, tileAdSettings.frequency || 3);
                      let tileAdCount = 0;

                      paginatedArticles.forEach((article, index) => {
                        const catObj = categories.find((c) => c.id === article.category_id);
                        const hasImage = Boolean(article.featured_image) && !failedImageIds.has(article.id);

                        gridNodes.push(
                          <article
                            key={article.id}
                            onClick={() => onNavigate('article', { articleSlug: article.slug })}
                            className="h-full flex flex-col justify-between bg-white border border-gray-200 hover:border-primary/40 hover:shadow-xl rounded-3xl transition-all duration-300 group cursor-pointer overflow-hidden shadow-xs"
                          >
                            <div>
                              {/* Cover Header */}
                              <div className="w-full aspect-[16/9] relative overflow-hidden bg-primary flex items-center justify-center">
                                {hasImage ? (
                                  <img
                                    src={optimizeImageUrl(article.featured_image, 600)}
                                    alt={article.title}
                                    loading="lazy"
                                    decoding="async"
                                    onError={() => markImageFailed(article.id)}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out opacity-90 group-hover:opacity-100"
                                  />
                                ) : (
                                  <div className="w-full h-full bg-gradient-to-br from-primary via-primary-800 to-primary-950 flex flex-col items-center justify-center p-4 text-center">
                                    <BookOpen size={36} className="text-accent mb-2 opacity-80" />
                                    <span className="text-white/70 text-[10px] font-bold uppercase tracking-wider">
                                      ÉpítőTudás Szakcikk
                                    </span>
                                  </div>
                                )}

                                <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />

                                {/* Top Badges */}
                                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
                                  <div className="flex items-center gap-1.5">
                                    {catObj && (
                                      <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-black/60 text-white backdrop-blur-md border border-white/20">
                                        {catObj.name}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5">
                                    {(article.views && article.views > 2500) && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black bg-accent text-primary-950 shadow-sm">
                                        <Sparkles size={11} /> Kiemelt
                                      </span>
                                    )}
                                    <button
                                      onClick={(e) => handleToggleBookmark(e, article, catObj?.name)}
                                      className={`p-1.5 rounded-full backdrop-blur-md transition-all shadow-md ${
                                        savedArticleIds.has(article.id)
                                          ? 'bg-amber-400 text-primary-950'
                                          : 'bg-black/50 text-white hover:bg-black/70'
                                      }`}
                                      title={savedArticleIds.has(article.id) ? 'Mentés eltávolítása' : 'Elmentés a mentéseim közé'}
                                    >
                                      {savedArticleIds.has(article.id) ? (
                                        <BookmarkCheck size={14} className="fill-primary-950" />
                                      ) : (
                                        <Bookmark size={14} />
                                      )}
                                    </button>
                                  </div>
                                </div>

                                {/* Title Overlay in Cover */}
                                <div className="absolute bottom-3 left-4 right-4 text-white">
                                  <h3 className="text-base sm:text-lg font-extrabold leading-snug line-clamp-2 group-hover:text-accent transition-colors">
                                    {article.title}
                                  </h3>
                                </div>
                              </div>

                              {/* Body Excerpt */}
                              <div className="p-5 space-y-3">
                                <p className="text-xs text-gray-600 leading-relaxed line-clamp-3">
                                  {article.excerpt || 'Részletes építőipari technológiai leírás, munkavédelmi előírások és gyakorlati útmutató.'}
                                </p>
                              </div>
                            </div>

                            {/* Card Footer Metadata */}
                            <div className="p-5 pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-gray-500 font-medium">
                              <div className="flex items-center gap-3">
                                <span className="flex items-center gap-1">
                                  <Clock size={13} className="text-gray-400" />
                                  <span>{article.read_time || 5} perc olvasás</span>
                                </span>
                                <span>•</span>
                                <span className="flex items-center gap-1">
                                  <Calendar size={13} className="text-gray-400" />
                                  <span>Frissítve: {formatDateHu(article.updated_at || article.created_at)}</span>
                                </span>
                              </div>

                              {articleSettings.showViewCount && (article.views || 0) > 0 && (
                                <span className="text-[11px] font-bold text-gray-700 flex items-center gap-1">
                                  👁 {article.views}
                                </span>
                              )}

                              {articleSettings.showRatings && (() => {
                                const ratingSummary = resolveContentRating(articleRatings, article.id, article.slug);
                                if (ratingSummary.count === 0) return null;
                                return (
                                  <span className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
                                    <Star size={12} className="fill-amber-400 text-amber-400" />
                                    {ratingSummary.average.toFixed(1)}/5 ({ratingSummary.count})
                                  </span>
                                );
                              })()}
                            </div>
                          </article>
                        );

                        if (tileAdSettings.enabled && (index + 1) % effectiveFreq === 0) {
                          gridNodes.push(<InGridTileAd key={`tile-ad-${index}`} />);
                          tileAdCount++;
                        }
                      });

                      if (tileAdSettings.enabled && tileAdCount === 0 && paginatedArticles.length >= 2) {
                        const pos = Math.min(2, paginatedArticles.length);
                        gridNodes.splice(pos, 0, <InGridTileAd key="tile-ad-fallback" />);
                      }

                      return gridNodes;
                    })()}
                  </div>
                )}

                {/* LOAD MORE BUTTON */}
                {articleSettings.showLoadMoreButton && filteredArticles.length > visibleCount && (
                  <div className="text-center pt-6">
                    <button
                      onClick={() => setVisibleCount((prev) => prev + (articleSettings.articlesPerPage || 12))}
                      className="px-8 py-3.5 bg-primary hover:bg-primary-700 text-white font-extrabold text-xs rounded-2xl shadow-md transition-all inline-flex items-center gap-2 cursor-pointer"
                    >
                      <span>További cikkek betöltése ({filteredArticles.length - visibleCount} maradt)</span>
                      <ChevronDown size={16} />
                    </button>
                  </div>
                )}

                {/* Bottom In-Feed Ad Banner */}
                <InFeedAdBanner onNavigate={onNavigate} />
              </div>

              {/* RIGHT SIDEBAR COLUMN (Only rendered when hasSidebar is true) */}
              {hasSidebar && (
                <aside className="w-full space-y-6 lg:sticky lg:top-24">
                  {/* Single Sidebar Ad Banner */}
                  <SidebarAdBanner />

                  {/* Popular Articles Module */}
                  {popularArticles.length > 0 && (
                    <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-xs space-y-4">
                      <h3 className="text-sm font-black text-gray-900 flex items-center gap-2">
                        <Sparkles size={16} className="text-accent" />
                        <span>Népszerű Szakmai Cikkek</span>
                      </h3>
                      <div className="space-y-3">
                        {popularArticles.map((pop) => (
                          <div
                            key={pop.id}
                            onClick={() => onNavigate('article', { articleSlug: pop.slug })}
                            className="flex items-center gap-3 group cursor-pointer p-2 rounded-2xl hover:bg-gray-50 transition-colors"
                          >
                            {pop.featured_image && !failedImageIds.has(pop.id) ? (
                              <img
                                src={optimizeImageUrl(pop.featured_image, 150)}
                                alt={pop.title}
                                onError={() => markImageFailed(pop.id)}
                                className="w-14 h-14 rounded-xl object-cover shrink-0 border border-gray-200"
                              />
                            ) : (
                              <div className="w-14 h-14 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                                <FileText size={18} />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <h4 className="text-xs font-bold text-gray-900 group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                                {pop.title}
                              </h4>
                              <span className="text-[11px] text-gray-500 font-medium flex items-center gap-2 mt-1">
                                <Clock size={11} /> {pop.read_time || 5} perc
                                {(pop.views || 0) > 0 && <span>• 👁 {pop.views}</span>}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Calculators Shortcut Module */}
                  <div className="bg-gradient-to-br from-primary via-primary-900 to-primary-950 text-white rounded-3xl p-5 shadow-sm space-y-3 border border-primary-800">
                    <div className="flex items-center gap-2 text-xs font-bold text-accent uppercase tracking-wider">
                      <BookOpen size={15} /> Szakmai Számítások
                    </div>
                    <h4 className="text-sm font-extrabold leading-snug">
                      Építőipari Kalkulátorok
                    </h4>
                    <p className="text-xs text-gray-300 leading-relaxed">
                      Számítsd ki az anyagszükségletet és normaidőt gyorsan a beépített kalkulátorainkkal!
                    </p>
                    <button
                      onClick={() => onNavigate('calculations')}
                      className="w-full py-2.5 bg-accent hover:bg-yellow-400 text-primary-950 font-extrabold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>Kalkulátorok megnyitása</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                </aside>
              )}
            </div>
          );
        })()}
      </div>

      {/* COMPACT CATEGORY FILTER MODAL / POPUP */}
      {isCategoryModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsCategoryModalOpen(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="cat-modal-title"
        >
          <div className="bg-white border border-gray-200 rounded-3xl w-full max-w-lg p-6 space-y-5 shadow-2xl relative text-gray-900 max-h-[85vh] flex flex-col overflow-hidden">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-gray-100 pb-4">
              <div className="space-y-0.5">
                <h3 id="cat-modal-title" className="text-lg font-black text-gray-900 flex items-center gap-2">
                  <Filter size={18} className="text-primary" /> Kategóriák Szűrése
                </h3>
                <p className="text-xs text-gray-500">
                  Válassz ki egy vagy több kategóriát a cikkek szűréséhez:
                </p>
              </div>
              <button
                onClick={() => setIsCategoryModalOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-700 rounded-xl hover:bg-gray-100 transition-colors"
                aria-label="Bezárás"
              >
                <X size={18} />
              </button>
            </div>

            {/* Checkbox List */}
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              <button
                onClick={() => {
                  setSelectedCategories([]);
                  updateUrlParams(selectedArticleType, [], searchQuery);
                }}
                className={`w-full p-3 rounded-2xl border text-left font-bold text-xs transition-all flex items-center justify-between ${
                  selectedCategories.length === 0
                    ? 'bg-primary/10 border-primary text-primary-950 font-black'
                    : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                }`}
              >
                <span>Összes kategória</span>
                <span className="text-xs bg-white px-2.5 py-0.5 rounded-full border border-gray-200">
                  {articles.length} cikk
                </span>
              </button>

              {displayCategories.map((cat) => {
                const count = categoryCounts.get(cat.id) || 0;
                const isChecked = selectedCategories.includes(cat.id);
                const catColor = cat.color || '#FFC400';

                return (
                  <label
                    key={cat.id}
                    className={`w-full p-3 rounded-2xl border text-left text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                      isChecked
                        ? 'bg-primary/10 border-primary text-primary-950 shadow-2xs'
                        : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => handleCategoryToggle(cat.id)}
                        className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: catColor }}
                      />
                      <span>{cat.name}</span>
                    </div>

                    <span className="text-[11px] font-semibold text-gray-500 bg-gray-100 px-2.5 py-0.5 rounded-full border border-gray-200">
                      {count} cikk
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Modal Footer Actions */}
            <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
              <button
                onClick={() => {
                  setSelectedCategories([]);
                  updateUrlParams(selectedArticleType, [], searchQuery);
                }}
                className="px-4 py-2.5 text-xs font-bold text-gray-600 hover:text-gray-900 underline decoration-dotted"
              >
                Szűrők törlése
              </button>

              <button
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-6 py-2.5 bg-primary hover:bg-primary-700 text-white font-extrabold text-xs rounded-xl shadow-md transition-all"
              >
                Cikkek megjelenítése
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Auth Prompt Modal */}
      <AuthPromptModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onNavigate={onNavigate}
        contentType="article"
        returnPage="category"
      />
    </div>
  );
}
