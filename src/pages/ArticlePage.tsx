import { useState, useEffect, useMemo } from 'react';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  Home,
  ChevronRight,
  ArrowRight,
  Clock,
  TrendingUp,
  Star,
  AlertCircle,
  UserCheck,
  Tag,
  BookOpen,
  Calculator,
  Bookmark,
  BookmarkCheck,
  ShieldCheck,
  Construction,
  HardHat,
  Scale,
  Drill,
  Sparkles,
  ExternalLink,
  Calendar,
  FileText,
  Video,
} from 'lucide-react';
import SectionSubNav from '../components/SectionSubNav';
import { ArticleContentRenderer, renderFormattedInlineText, renderFormattedTextBlock } from '../components/ArticleContentRenderer';
export { renderFormattedInlineText, renderFormattedTextBlock } from '../components/ArticleContentRenderer';
import { getArticleBySlug, getCategories } from '../lib/api';
import { incrementArticleViews } from '../services/articleService';
import { useArticleSettings } from '../services/articleSettingsService';
import { resolveRedirect } from '../services/articleRedirectsService';
import { getCuratedRelatedArticles } from '../services/articleRecommendationsService';
import CommunityCommentsSection from '../components/CommunityCommentsSection';
import {
  getContentRatingSummary,
  computeRatingSummary,
  isFollowingAuthor,
  toggleFollowAuthor,
  type RatingSummary,
} from '../services/communityService';
import { parseBlocksFromContent, parseAndSanitizeVideoInput, SOURCE_TYPE_MAP } from '../components/EditArticleModal';
import type { Article, Category } from '../lib/supabase';
import { TopAdBanner, InFeedAdBanner, SidebarAdBanner } from '../components/ModernAdBanner';
import { useAuth } from '../contexts/AuthContext';
import { isItemSaved, toggleSaveItem } from '../services/bookmarkService';
import SocialShareButton from '../components/SocialShareButton';
import { updateArticleMetaTags } from '../lib/seoMeta';

interface ArticlePageProps {
  onNavigate: (page: string, params?: { articleSlug?: string }) => void;
  articleSlug?: string | null;
}

export function formatImageSourceLabel(rawSource: string): string {
  const trimmed = rawSource.trim();
  if (!trimmed) return '';
  return /^(forrás|fotó)\s*:/i.test(trimmed) ? trimmed : `Forrás: ${trimmed}`;
}

export function renderImageSourceLine(source?: string, sourceUrl?: string, compact = false) {
  const label = source ? formatImageSourceLabel(source) : '';
  const safeUrl = sourceUrl ? sanitizeExternalUrl(sourceUrl, { allowAutoHttps: true }) : null;
  if (!label && !safeUrl) return null;

  const displayText = label || 'Forrás';

  return (
    <small
      className={`block text-gray-500 font-medium ${
        compact ? 'text-[10px] mt-0.5 truncate' : 'text-[11px] mt-1'
      }`}
    >
      {safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-teal-700 hover:text-teal-800 underline underline-offset-2 transition-colors"
        >
          {displayText}
        </a>
      ) : (
        <span>{displayText}</span>
      )}
    </small>
  );
}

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

interface RelevantCalculator {
  tab: string;
  name: string;
  desc: string;
}

function getRelevantCalculator(art: Article): RelevantCalculator | null {
  const text = `${art.title} ${art.slug} ${art.excerpt || ''} ${art.content || ''}`.toLowerCase();
  if (text.includes('gipszkarton') || text.includes('szárazépítés')) {
    return {
      tab: 'drywall',
      name: 'Gipszkarton Fal- és Mennyezet Kalkulátor',
      desc: 'Számold ki a szükséges gipszkarton lapok, CW/UW profilok, csavarok és hézagoló anyagok pontos mennyiségét!',
    };
  }
  if (text.includes('beton') || text.includes('alapozás') || text.includes('szerkezetépítés')) {
    return {
      tab: 'concrete',
      name: 'Beton és Alapozási Anyagszükséglet Kalkulátor',
      desc: 'Számold ki a köbméterben szükséges készbetont vagy a sóder, cement és víz pontos arányait.',
    };
  }
  if (text.includes('burkol') || text.includes('csempe') || text.includes('fuga') || text.includes('járólap')) {
    return {
      tab: 'tiling',
      name: 'Hidegburkolat és Csemperagasztó Kalkulátor',
      desc: 'Lapmennyiség, vágási ráhagyás, csemperagasztó és fugázóanyag igény gyors kalkulációja.',
    };
  }
  if (text.includes('szigetel') || text.includes('hőszigetel') || text.includes('kőzetgyapot') || text.includes('hungarocell')) {
    return {
      tab: 'insulation',
      name: 'Homlokzati és Födém Hőszigetelés Kalkulátor',
      desc: 'Szigetelőanyag felület, ragasztótapasz, üvegszövet háló és dűbel darabszám számítás.',
    };
  }
  if (text.includes('tető') || text.includes('cserép') || text.includes('bádog')) {
    return {
      tab: 'roofing',
      name: 'Tetőfedés és Cserépszükséglet Kalkulátor',
      desc: 'Tetőfelület, cserépdarabszám, tetőléc és fólia anyagszükséglet pontos felmérése.',
    };
  }
  if (text.includes('falaz') || text.includes('tégla') || text.includes('habarcs')) {
    return {
      tab: 'masonry',
      name: 'Falazat és Téglamennyiség Kalkulátor',
      desc: 'Számold ki a szükséges tégla vagy zsalukő darabszámot és falazóhabarcs igényt.',
    };
  }
  return null;
}

export default function ArticlePage({ onNavigate, articleSlug }: ArticlePageProps) {
  const { user } = useAuth();
  const articleSettings = useArticleSettings();
  const [article, setArticle] = useState<Article | null>(null);
  const [relatedArticles, setRelatedArticles] = useState<Article[]>([]);
  const [categoryObj, setCategoryObj] = useState<Category | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [followingAuthor, setFollowingAuthor] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);
  const [ratingSummary, setRatingSummary] = useState<RatingSummary>({ average: 0, count: 0 });

  const authorId = article?.created_by ?? null;
  const canFollowAuthor = Boolean(
    user?.id &&
    authorId &&
    !article?.partner_id &&
    authorId !== user.id
  );

  const relevantCalc = useMemo(() => (article ? getRelevantCalculator(article) : null), [article]);

  useEffect(() => {
    if (article) {
      setSaved(isItemSaved(user?.id, article.id, 'article'));
    } else {
      setSaved(false);
    }
  }, [article, user]);

  useEffect(() => {
    let cancelled = false;
    if (!canFollowAuthor || !user?.id || !authorId) {
      setFollowingAuthor(false);
      setFollowLoading(false);
      setFollowError(null);
      return;
    }

    setFollowLoading(true);
    setFollowError(null);
    isFollowingAuthor(user.id, authorId)
      .then((res) => {
        if (!cancelled) {
          setFollowingAuthor(res);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFollowError('A követési állapot betöltése nem sikerült.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setFollowLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [canFollowAuthor, user?.id, authorId]);

  const handleToggleFollowAuthor = async () => {
    if (!canFollowAuthor || !user?.id || !authorId || followLoading) return;
    setFollowLoading(true);
    setFollowError(null);
    try {
      const next = await toggleFollowAuthor(user.id, authorId);
      setFollowingAuthor(next);
    } catch {
      setFollowError('A követési művelet sikertelen volt.');
    } finally {
      setFollowLoading(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!article) return;
    try {
      const res = await toggleSaveItem(user?.id, {
        itemId: article.id,
        itemType: 'article',
        title: article.title,
        subtitle: categoryObj?.name || article.author || 'ÉpítőTudás',
        description: article.excerpt || undefined,
        slug: article.slug,
        imageUrl: article.featured_image || undefined,
        readTime: article.read_time,
      });
      setSaved(res.isSaved);
    } catch (err) {
      console.warn('A könyvjelző mentése sikertelen volt:', err);
    }
  };

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        let slugToFetch = articleSlug || 'gipszkarton-valaszfal-keszitese-lepesrol-lepesre';

        // Check if slug has a registered redirect
        const redirectSlug = resolveRedirect(slugToFetch);
        if (redirectSlug && redirectSlug !== slugToFetch) {
          slugToFetch = redirectSlug;
        }

        const [articleData, categoriesData] = await Promise.all([
          getArticleBySlug(slugToFetch),
          getCategories(),
        ]);
        setArticle(articleData);
        if (articleData) {
          updateArticleMetaTags(
            articleData.title,
            articleData.excerpt || 'ÉpítőTudás szakmai cikk és útmutató',
            articleData.featured_image || undefined
          );

          const cat = categoriesData.find((c) => c.id === articleData.category_id || c.slug === articleData.category_id);
          setCategoryObj(cat || null);

          try {
            sessionStorage.setItem('epitotudas_article_type', articleData.article_type || 'hirek');
          } catch {
            // ignore
          }

          const related = getCuratedRelatedArticles(articleData.id, articleData.category_id, articleData.tags || [], 3);
          setRelatedArticles(related);

          // Increment view count in Supabase / DB
          incrementArticleViews(articleData.id).then((newViews) => {
            if (newViews > 0) {
              setArticle((prev) => (prev ? { ...prev, views: newViews } : prev));
            }
          });

          getContentRatingSummary('article', articleData.id, articleData.slug).then(setRatingSummary);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Hiba történt');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [articleSlug]);

  const formatViews = (views: number) => {
    if (views >= 1000) return `${(views / 1000).toFixed(1)}K`;
    return views.toString();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-accent border-r-transparent" />
          <p className="mt-4 text-gray-500 text-sm">Betöltés...</p>
        </div>
      </div>
    );
  }

  if (error || !article) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center max-w-md mx-auto px-4">
          <AlertCircle size={48} className="mx-auto text-red-500 mb-4" />
          <h2 className="text-lg font-bold text-gray-900 mb-2">Hiba történt</h2>
          <p className="text-gray-600 text-sm mb-4">{error || 'Cikk nem található'}</p>
          <button onClick={() => onNavigate('category?type=hirek')} className="px-4 py-2 bg-accent text-white font-semibold rounded-lg">
            Vissza a cikkekhez
          </button>
        </div>
      </div>
    );
  }

  const { seo } = parseBlocksFromContent(article.content || '');
  const articleTags = seo.primaryKeyword
    ? [seo.primaryKeyword, ...(seo.relatedKeywords?.split(',').map((k) => k.trim()) || [])]
    : article.tags && article.tags.length > 0
    ? article.tags
    : ['Gipszkarton', 'Szárazépítés', 'Anyagismeret', 'Kivitelezés'];

  const articleTypeKey = article.article_type || 'hirek';
  const isUtmutato = articleTypeKey === 'utmutatok';
  const articleTypeLabel =
    articleTypeKey === 'hirek'
      ? 'Hírek'
      : articleTypeKey === 'ujdonsagok'
      ? 'Újdonságok'
      : 'Kivitelezési útmutatók';

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#1e293b]">
      {/* 1. Header Breadcrumb Bar */}
      <div className="bg-primary border-b border-primary-700">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-gray-400">
            <button onClick={() => onNavigate('home')} className="flex items-center gap-1 hover:text-white transition-colors">
              <Home size={13} /> Főoldal
            </button>
            {isUtmutato ? (
              <>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('tudastar')} className="hover:text-white transition-colors">
                  Tudástár
                </button>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('category?type=utmutatok')} className="hover:text-white transition-colors">
                  Kivitelezési útmutatók
                </button>
                {(categoryObj || article.subcategory_name) && (
                  <>
                    <ChevronRight size={13} />
                    <button
                      onClick={() =>
                        onNavigate(`category?type=utmutatok&cat=${categoryObj?.slug || categoryObj?.id || article.category_id || ''}`)
                      }
                      className="hover:text-white transition-colors"
                    >
                      {categoryObj?.name || article.subcategory_name}
                    </button>
                  </>
                )}
                <ChevronRight size={13} />
                <span className="text-gray-300 font-medium truncate max-w-xs md:max-w-md">{article.title}</span>
              </>
            ) : (
              <>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('category?type=hirek')} className="hover:text-white transition-colors">
                  Cikkek
                </button>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate(`category?type=${articleTypeKey}`)} className="hover:text-white transition-colors">
                  {articleTypeLabel}
                </button>
                <ChevronRight size={13} />
                <span className="text-gray-300 font-medium truncate max-w-xs md:max-w-md">{article.title}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. Sub-navigation Ribbon */}
      <SectionSubNav
        ariaLabel={isUtmutato ? 'Tudástár almenü navigáció' : 'Cikkek almenü navigáció'}
        onNavigate={onNavigate}
        items={
          isUtmutato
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
                  active: articleTypeKey === 'hirek',
                },
                {
                  label: 'Újdonságok',
                  page: 'category?type=ujdonsagok',
                  icon: <Calendar size={14} className="text-accent" />,
                  active: articleTypeKey === 'ujdonsagok',
                },
              ]
        }
      />

      <TopAdBanner />

      {/* 3. MAIN FULL-WIDTH ARTICLE CONTAINER */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
        
        {/* HERO AREA: Full-width Header Banner */}
        <div className="space-y-6 border-b border-gray-200 pb-8">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-gray-900 tracking-tight leading-[1.15]">
            {article.title}
          </h1>

          {article.excerpt && (
            <p className="text-lg md:text-xl text-gray-600 font-medium leading-relaxed max-w-4xl">
              {article.excerpt}
            </p>
          )}

          {/* META BAR: Author, Date, Read time, Views, Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-gray-100 text-xs md:text-sm text-gray-600">
            {articleSettings.showAuthor && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold">
                  <UserCheck size={20} />
                </div>
                <div>
                  <div className="font-bold text-gray-900 text-sm md:text-base">{article.author || 'ÉpítőTudás Szerkesztőség'}</div>
                  <div className="text-xs text-gray-500">Minősített Szakmai Szerző</div>
                </div>
                {canFollowAuthor && (
                  <div className="flex flex-col items-start gap-1">
                    <button
                      type="button"
                      onClick={handleToggleFollowAuthor}
                      disabled={followLoading}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-extrabold transition-all flex items-center gap-1.5 ${
                        followLoading ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                      } ${
                        followingAuthor
                          ? 'bg-amber-400 border-amber-500 text-gray-950 hover:bg-amber-300'
                          : 'bg-gray-900 border-gray-900 text-white hover:bg-gray-800'
                      }`}
                    >
                      {followingAuthor ? (
                        <>
                          <Check size={14} />
                          <span>Követed</span>
                        </>
                      ) : (
                        <>
                          <UserCheck size={14} />
                          <span>Követés</span>
                        </>
                      )}
                    </button>
                    {followError && (
                      <span className="text-[11px] text-red-600 font-medium">{followError}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-4 flex-wrap">
              {articleSettings.showDate && (
                <span className="flex items-center gap-1.5 font-medium"><Calendar size={14} className="text-gray-400" /> {formatDateHu(article.created_at)}</span>
              )}
              {articleSettings.showReadTime && (
                <span className="flex items-center gap-1.5 font-medium"><Clock size={14} className="text-gray-400" /> {article.read_time || 5} perc olvasás</span>
              )}
              <span className="flex items-center gap-1.5 font-medium"><TrendingUp size={14} className="text-gray-400" /> {formatViews(article.views)} megtekintés</span>
              {ratingSummary.count > 0 && (
                <span className="flex items-center gap-1 font-bold text-amber-500"><Star size={14} fill="currentColor" /> {ratingSummary.average.toFixed(1)} ({ratingSummary.count})</span>
              )}
            </div>

            {/* Quick Share & Save */}
            <div className="flex items-center gap-2">
              {articleSettings.showShareButtons && (
                <SocialShareButton
                  title={article.title}
                  excerpt={article.excerpt || ''}
                  imageUrl={article.featured_image || undefined}
                />
              )}
              <button
                onClick={handleToggleBookmark}
                className={`px-4 py-2 rounded-xl border transition-all flex items-center gap-2 text-xs font-extrabold cursor-pointer ${
                  saved
                    ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200'
                    : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                {saved ? (
                  <>
                    <BookmarkCheck size={16} className="text-amber-700 fill-amber-500" />
                    <span>Elmentve</span>
                  </>
                ) : (
                  <>
                    <Bookmark size={16} />
                    <span>Mentés</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* MAIN ARTICLE CONTENT GRID & SIDEBAR WRAPPER */}
        {(() => {
          const { blocks } = parseBlocksFromContent(article.content || '');
          const headings = blocks?.filter((b) => b.type === 'heading') || [];

          return (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-8 items-start">
              
              {/* MAIN ARTICLE BODY */}
              <div className="space-y-8 w-full min-w-0">
                
                {/* Featured Image */}
                {articleSettings.showFeaturedImage && article.featured_image && (() => {
                  const { seo: coverSeo } = parseBlocksFromContent(article.content || '');
                  const coverSourceLine = renderImageSourceLine(
                    coverSeo.coverImageSource,
                    coverSeo.coverImageSourceUrl
                  );
                  return (
                    <figure className="space-y-2">
                      <div className="rounded-3xl overflow-hidden shadow-md border border-gray-200 bg-gray-100 aspect-[16/9] w-full">
                        <img
                          src={article.featured_image}
                          alt={article.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      {coverSourceLine && (
                        <figcaption className="px-2 text-center">
                          {coverSourceLine}
                        </figcaption>
                      )}
                    </figure>
                  );
                })()}

                {/* Main Article Content Card */}
                <div className="bg-white rounded-3xl p-6 sm:p-8 md:p-10 border border-gray-200/90 shadow-xs space-y-8">
                  
                  <ArticleContentRenderer content={article.content || ''} />

                  {/* Forrás és Hitelesség Section */}
                  {(() => {
                    const { sources } = parseBlocksFromContent(article.content || '');
                    if (!sources || sources.length === 0) return null;
                    return (
                      <div className="border-t border-gray-100 pt-8 space-y-4">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                          <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
                            <ShieldCheck size={20} className="text-accent shrink-0" />
                            <span>Forrás és Hitelesség</span>
                          </h3>
                          <span className="text-xs font-bold text-gray-400">
                            {sources.length} ellenőrzött forrás
                          </span>
                        </div>

                        <div className="space-y-3">
                          {sources.map((src, idx) => {
                            const info = SOURCE_TYPE_MAP[src.sourceType] || { label: 'Szakmai forrás', icon: '📚' };
                            const safeSourceUrl = sanitizeExternalUrl(src.url, { allowAutoHttps: true, allowRelative: true });
                            return (
                              <div
                                key={src.id || idx}
                                className="p-4 rounded-2xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs hover:border-gray-300 transition-colors"
                              >
                                <div className="space-y-1.5 flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap text-xs">
                                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-primary/10 text-primary-950 border border-primary/20 flex items-center gap-1">
                                      <span>{info.icon}</span>
                                      <span>{info.label}</span>
                                    </span>
                                    {src.status && (
                                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300">
                                        Állapot: {src.status}
                                      </span>
                                    )}
                                    {src.checkDate && (
                                      <span className="text-[11px] text-gray-500 font-semibold">
                                        Ellenőrizve: {src.checkDate}
                                      </span>
                                    )}
                                  </div>

                                  <h4 className="text-sm font-bold text-gray-900 leading-snug">
                                    {src.sourceName}
                                  </h4>
                                </div>

                                {safeSourceUrl && (
                                  <a
                                    href={safeSourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-4 py-2 bg-primary hover:bg-primary-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                                  >
                                    <span>Eredeti megnyitása</span>
                                    <ExternalLink size={13} />
                                  </a>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Csatolt Szakmai Dokumentumok & Mellékletek */}
                  {article.documents && article.documents.length > 0 && (
                    <div className="border-t border-gray-100 pt-8 space-y-4">
                      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
                          <FileText size={20} className="text-accent shrink-0" />
                          <span>Csatolt Dokumentumok &amp; Segédletek</span>
                        </h3>
                        <span className="text-xs font-bold text-gray-400">
                          {article.documents.length} letölthető fájl
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {article.documents.map((doc: { id?: string; title: string; file_url: string; file_size?: string }, idx: number) => (
                          <a
                            key={doc.id || idx}
                            href={sanitizeExternalUrl(doc.file_url, { allowRelative: true }) || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-4 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-between gap-3 hover:border-accent hover:bg-amber-50/50 transition-all group cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/20 flex items-center justify-center text-accent shrink-0 font-black text-xs">
                                PDF
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-gray-900 truncate group-hover:text-primary transition-colors">
                                  {doc.title}
                                </div>
                                <div className="text-[11px] text-gray-500 font-medium">
                                  {doc.file_size || 'Letölthető dokumentum'}
                                </div>
                              </div>
                            </div>
                            <ExternalLink size={14} className="text-gray-400 group-hover:text-accent shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Csatolt Oktató Videó */}
                  {article.video_url && (() => {
                    const parsed = parseAndSanitizeVideoInput(article.video_url);
                    if (!parsed.isValid || !parsed.embedUrl) return null;
                    return (
                      <div className="border-t border-gray-100 pt-8 space-y-4">
                        <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-3">
                          <Video size={20} className="text-accent shrink-0" />
                          <span>Oktató &amp; Kivitelezési Videó</span>
                        </h3>
                        <div className="aspect-video w-full rounded-3xl overflow-hidden border border-gray-200 shadow-lg bg-black">
                          <iframe
                            src={parsed.embedUrl}
                            title={article.title}
                            loading="lazy"
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Contextual Embedded Calculator Widget (P2 Tartalomháló) */}
                  {relevantCalc && (
                    <div className="border-t border-gray-100 pt-8">
                      <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-slate-900/40 border border-amber-500/30 shadow-lg space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1.5">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-accent text-primary-950 shadow-sm">
                              <Calculator size={13} /> Kapcsolódó Szakmai Kalkulátor
                            </span>
                            <h3 className="text-xl font-extrabold text-gray-900">
                              {relevantCalc.name}
                            </h3>
                            <p className="text-xs sm:text-sm text-gray-600 max-w-xl leading-relaxed font-medium">
                              {relevantCalc.desc}
                            </p>
                          </div>
                          <button
                            onClick={() => onNavigate(`calculations?mode=interactive&tab=${relevantCalc.tab}`)}
                            className="px-6 py-3.5 bg-accent hover:bg-yellow-400 text-primary-950 font-black text-xs sm:text-sm rounded-2xl shadow-md transition-all flex items-center gap-2 shrink-0 cursor-pointer"
                          >
                            <span>Számítás Indítása</span>
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Partner Attribution Card */}
                  {articleSettings.showPartnerBlock && article.partner_name && (
                    <div className="border-t border-gray-100 pt-8">
                      <div className="bg-primary/5 border border-primary/15 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <span className="text-[10px] font-black uppercase tracking-wider text-accent bg-primary px-2.5 py-1 rounded-md inline-block">
                            Hivatalos Építőipari Partner
                          </span>
                          <h4 className="font-extrabold text-gray-900 text-base">{article.partner_name}</h4>
                          <p className="text-xs text-gray-600 leading-relaxed">
                            Ez a szakmai cikk a {article.partner_name} szakmai közreműködésével és jóváhagyásával készült.
                          </p>
                        </div>
                        <button
                          onClick={() => onNavigate('partners')}
                          className="px-4 py-2.5 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-hover transition-colors shrink-0 cursor-pointer shadow-xs"
                        >
                          Partner Profilja
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tags & Keywords */}
                  {articleSettings.showTags && (
                    <div className="border-t border-gray-100 pt-6 space-y-3">
                      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Tag size={14} /> Szakmai Kulcsszavak &amp; Témakörök
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {articleTags.map((tag, i) => (
                          <span key={i} className="px-3.5 py-1.5 bg-gray-100 text-gray-700 text-xs font-semibold rounded-full border border-gray-200 hover:bg-gray-200 transition-colors">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Community Comments & Ratings Section */}
                {articleSettings.showComments && article && (
                  <CommunityCommentsSection
                    contentType="article"
                    contentId={article.id}
                    altContentId={article.slug}
                    title={article.title}
                    onCommentsChange={(list) => setRatingSummary(computeRatingSummary(list))}
                  />
                )}
              </div>

              {/* RIGHT SIDEBAR COLUMN */}
              <aside className="w-full space-y-6 lg:sticky lg:top-24">
                {/* Table of Contents Widget (if article has headings) */}
                {headings.length > 0 && (
                  <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-xs space-y-3">
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-2.5">
                      <BookOpen size={15} className="text-accent" />
                      <span>Tartalomjegyzék</span>
                    </h3>
                    <nav className="space-y-1.5 text-xs">
                      {headings.map((h, hIdx) => (
                        <a
                          key={h.id || hIdx}
                          href={`#heading-${hIdx}`}
                          className="block text-gray-700 hover:text-primary font-medium transition-colors py-1 line-clamp-1 border-l-2 border-transparent hover:border-accent pl-2"
                        >
                          {h.content}
                        </a>
                      ))}
                    </nav>
                  </div>
                )}

                {/* Single Sidebar Ad Banner */}
                <SidebarAdBanner />

                {/* Related Articles Widget */}
                {relatedArticles.length > 0 && (
                  <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-xs space-y-4">
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-2.5">
                      <TrendingUp size={15} className="text-accent" />
                      <span>Ajánlott Szakcikkek</span>
                    </h3>
                    <div className="space-y-3">
                      {relatedArticles.slice(0, 3).map((rel) => (
                        <div
                          key={rel.id}
                          onClick={() => onNavigate('article', { articleSlug: rel.slug })}
                          className="group cursor-pointer p-2 rounded-2xl hover:bg-gray-50 transition-colors space-y-1"
                        >
                          <h4 className="text-xs font-bold text-gray-900 group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                            {rel.title}
                          </h4>
                          <span className="text-[11px] text-gray-500 font-medium flex items-center gap-1.5">
                            <Clock size={11} /> {rel.read_time || 5} perc olvasás
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Calculators Shortcut Widget */}
                <div className="bg-gradient-to-br from-primary via-primary-900 to-primary-950 text-white rounded-3xl p-5 shadow-sm space-y-3 border border-primary-800">
                  <div className="flex items-center gap-2 text-xs font-bold text-accent uppercase tracking-wider">
                    <Calculator size={15} /> Szakmai Számítások
                  </div>
                  <h4 className="text-sm font-extrabold leading-snug">
                    {relevantCalc ? relevantCalc.name : 'Építőipari Kalkulátorok'}
                  </h4>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    {relevantCalc ? relevantCalc.desc : 'Pontos anyagszükséglet és költségbecslés pár kattintással!'}
                  </p>
                  <button
                    onClick={() => {
                      if (relevantCalc) {
                        onNavigate(`calculations?mode=interactive&tab=${relevantCalc.tab}`);
                      } else {
                        onNavigate('calculations');
                      }
                    }}
                    className="w-full py-2.5 bg-accent hover:bg-yellow-400 text-primary-950 font-extrabold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>{relevantCalc ? 'Kalkulátor megnyitása' : 'Összes kalkulátor'}</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </aside>
            </div>
          );
        })()}

        {/* In-Feed Ad Banner */}
        <InFeedAdBanner onNavigate={onNavigate} />

        {/* BOTTOM SECTION: Full Width Related Articles Grid */}
        {articleSettings.showRelatedArticles && relatedArticles.length > 0 && (
          <div className="pt-10 border-t border-gray-200 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-black text-gray-900 flex items-center gap-2">
                <BookOpen size={24} className="text-accent" />
                <span>További Kapcsolódó Szakcikkek</span>
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {relatedArticles.map((rel) => (
                <article
                  key={rel.id}
                  onClick={() => onNavigate('article', { articleSlug: rel.slug })}
                  className="bg-white border border-gray-200 hover:border-primary/40 hover:shadow-xl rounded-3xl p-6 transition-all duration-300 group cursor-pointer flex flex-col justify-between space-y-4 shadow-xs"
                >
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-accent bg-accent/10 px-2.5 py-1 rounded-md inline-block">
                      Kapcsolódó tartalom
                    </span>
                    <h3 className="font-extrabold text-gray-900 text-base group-hover:text-primary transition-colors line-clamp-2">
                      {rel.title}
                    </h3>
                    <p className="text-xs text-gray-600 line-clamp-3 leading-relaxed">
                      {rel.excerpt}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-gray-100 text-xs">
                    <span className="text-gray-500 font-medium">{rel.read_time || 5} perc olvasás</span>
                    <span className="text-primary font-black group-hover:underline flex items-center gap-1">
                      Cikk megnyitása <ChevronRight size={14} />
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* BOTTOM BACK BUTTON */}
        <div className="pt-6 flex items-center justify-center">
          <button
            onClick={() => onNavigate(`category?type=${articleTypeKey}`)}
            className="px-8 py-4 bg-primary hover:bg-primary-700 text-white font-extrabold text-sm rounded-2xl shadow-md transition-all flex items-center gap-3 hover:gap-4 cursor-pointer"
          >
            <span>← Vissza a {articleTypeLabel} kategóriához</span>
          </button>
        </div>

      </div>
    </div>
  );
}
