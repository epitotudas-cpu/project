import { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import {
  Search,
  Menu,
  X,
  User,
  ChevronDown,
  Loader2,
  FileText,
  BookOpen,
  Drill,
  BrickWall,
  BookMarked,
  FolderTree,
  ArrowRight,
  Calculator,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { useSiteSettings, getDynamicImageUrl } from '../services/siteSettingsService';
import { useNavigationItems, getStructuredNav } from '../services/navigationService';
import { searchAll, type GlobalSearchAllResult } from '../services/searchService';
import { getArticleBySlug } from '../services/articleService';
import { resolveRedirect } from '../services/articleRedirectsService';
import { isStudentDashboardUser } from '../lib/permissions';
import { checkIsActiveSafetyExpert } from '../services/safetyStudioService';

interface HeaderProps {
  onNavigate: (page: string, params?: { articleSlug?: string; partnerSlug?: string; slug?: string; quizId?: string }) => void;
  currentPage: string;
}

function useLocation() {
  const [location, setLocation] = useState(() => ({
    pathname: typeof window !== 'undefined' ? window.location.pathname : '',
    search: typeof window !== 'undefined' ? window.location.search : '',
    hash: typeof window !== 'undefined' ? window.location.hash : '',
  }));

  useEffect(() => {
    const handleSync = () => {
      setLocation({
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
      });
    };
    window.addEventListener('popstate', handleSync);
    window.addEventListener('hashchange', handleSync);
    return () => {
      window.removeEventListener('popstate', handleSync);
      window.removeEventListener('hashchange', handleSync);
    };
  }, []);

  return location;
}

export default function Header({ onNavigate, currentPage }: HeaderProps) {
  const { user, profile, signOut } = useAuth();
  const rawNavItems = useNavigationItems();
  const navStructure = useMemo(() => getStructuredNav(rawNavItems, false), [rawNavItems]);
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalSearchAllResult | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null);
  const [expandedMobileSection, setExpandedMobileSection] = useState<string | null>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const mobileItemRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [mobileIndicator, setMobileIndicator] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
    visible: boolean;
  }>({ top: 0, left: 0, width: 0, height: 0, visible: false });
  const siteSettings = useSiteSettings();

  useEffect(() => {
    if (!searchOpen) {
      setSearchQuery('');
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }
    let active = true;
    setSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchAll(trimmed, 8);
        if (active) setSearchResults(res);
      } catch (err) {
        console.warn('Search query error in Header:', err);
        if (active) setSearchResults(null);
      } finally {
        if (active) setSearchLoading(false);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, searchOpen]);

  useEffect(() => {
    const handleGlobalSearchRequest = (event: Event) => {
      const customEvent = event as CustomEvent<{ query?: string }>;
      setSearchQuery(customEvent.detail?.query?.trim() ?? '');
      setSearchOpen(true);
    };
    window.addEventListener('epitotudas:open-global-search', handleGlobalSearchRequest);
    return () => window.removeEventListener('epitotudas:open-global-search', handleGlobalSearchRequest);
  }, []);

  const handleMouseEnter = (pageKey: string) => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    setActiveDropdown(pageKey);
  };

  const handleMouseLeave = () => {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
    }
    closeTimeoutRef.current = setTimeout(() => {
      setActiveDropdown(null);
    }, 200);
  };

  useEffect(() => {
    return () => {
      if (closeTimeoutRef.current) {
        clearTimeout(closeTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
        setActiveDropdown(null);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setUserMenuOpen(false);
        setActiveDropdown(null);
        setSearchOpen(false);
        setMobileOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSignOut = async () => {
    setUserMenuOpen(false);
    setMobileOpen(false);
    await signOut();
    onNavigate('home');
  };

  const [partnerMemberRole, setPartnerMemberRole] = useState<string | null>(null);
  const [isActiveSafetyExpert, setIsActiveSafetyExpert] = useState(false);
  const [checkingSafetyExpert, setCheckingSafetyExpert] = useState(() => Boolean(user?.id));

  useEffect(() => {
    const uid = user?.id;
    if (!uid) {
      setIsActiveSafetyExpert(false);
      setCheckingSafetyExpert(false);
      return;
    }
    let active = true;
    setCheckingSafetyExpert(true);
    checkIsActiveSafetyExpert()
      .then((allowed) => {
        if (active) setIsActiveSafetyExpert(allowed === true);
      })
      .catch(() => {
        if (active) setIsActiveSafetyExpert(false);
      })
      .finally(() => {
        if (active) setCheckingSafetyExpert(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user) {
      setPartnerMemberRole(null);
      return;
    }
    let active = true;
    async function checkPartnerRole() {
      try {
        const { data } = await supabase
          .from('partner_users')
          .select('member_role')
          .eq('user_id', user!.id)
          .limit(1)
          .maybeSingle();
        if (active) {
          setPartnerMemberRole(data?.member_role ?? null);
        }
      } catch {
        // ignore
      }
    }
    void checkPartnerRole();
    const handleMembershipUpdated = () => {
      void checkPartnerRole();
    };
    window.addEventListener('partner-membership-updated', handleMembershipUpdated);
    return () => {
      active = false;
      window.removeEventListener('partner-membership-updated', handleMembershipUpdated);
    };
  }, [user]);

  const displayName = profile?.full_name || user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Fiók';
  const isAdmin = profile?.role === 'admin';
  const isEditor = profile?.role === 'editor';
  const userType = user?.user_metadata?.user_type;
  const rawRole = (profile?.role || user?.user_metadata?.role) as string | undefined;
  const profileRecord = profile as (typeof profile & { userType?: string; user_type?: string }) | null;
  const rawUserType = (userType || profileRecord?.userType || profileRecord?.user_type) as string | undefined;

  const isInstructorRole =
    partnerMemberRole === 'instructor' ||
    rawUserType === 'oktato' ||
    rawUserType === 'teacher' ||
    rawUserType === 'instructor' ||
    rawRole === 'teacher' ||
    rawRole === 'instructor' ||
    rawRole === 'oktato';

  const isSimpleMember = partnerMemberRole === 'member' && !isInstructorRole;

  const isPartnerMember =
    !isSimpleMember &&
    (Boolean(partnerMemberRole) ||
      profile?.role === 'partner' ||
      profile?.role === 'school' ||
      profile?.role === 'teacher' ||
      profile?.role === 'contact' ||
      rawRole === 'contact' ||
      rawUserType === 'partner' ||
      rawUserType === 'iskola' ||
      rawUserType === 'oktato' ||
      rawUserType === 'teacher' ||
      rawUserType === 'instructor');

  const isTeacher = isInstructorRole;

  const isStudent = isStudentDashboardUser({
    hasUser: Boolean(user),
    role: profile?.role,
    rawRole,
    userType: rawUserType,
    partnerMemberRole,
    isPartnerMember,
    isInstructor: isInstructorRole,
    requireExplicitStudentMarker: true,
  });

  const canOpenEditorPanel = isEditor || (!checkingSafetyExpert && isActiveSafetyExpert);

  const isPartner = Boolean(user) && isPartnerMember && !isAdmin;
  const hasVerifiedSimpleMemberAccess =
    Boolean(user) && isSimpleMember && !isAdmin && !isPartner;

  const currentArticleSlug = useMemo(() => {
    if (currentPage !== 'article') return null;
    const hash = location.hash || '';
    const fullSearch = location.search || (hash.includes('?') ? '?' + hash.split('?')[1] : '');
    const params = new URLSearchParams(fullSearch);
    const slugParam = params.get('slug');
    if (slugParam) {
      try {
        return decodeURIComponent(slugParam);
      } catch {
        return slugParam;
      }
    }
    try {
      return sessionStorage.getItem('epitotudas_article_slug') || 'gipszkarton-valaszfal-keszitese-lepesrol-lepesre';
    } catch {
      return 'gipszkarton-valaszfal-keszitese-lepesrol-lepesre';
    }
  }, [currentPage, location]);

  const [resolvedArticle, setResolvedArticle] = useState<{
    slug: string | null;
    type: string | null;
    loading: boolean;
  }>({ slug: null, type: null, loading: false });

  useEffect(() => {
    if (currentPage !== 'article' || !currentArticleSlug) {
      setResolvedArticle({ slug: null, type: null, loading: false });
      return;
    }

    let cancelled = false;
    setResolvedArticle({ slug: currentArticleSlug, type: null, loading: true });

    async function resolveArticleType() {
      try {
        const redirected = resolveRedirect(currentArticleSlug!);
        const slugToFetch = redirected && redirected !== currentArticleSlug ? redirected : currentArticleSlug!;
        const articleData = await getArticleBySlug(slugToFetch);
        if (!cancelled) {
          setResolvedArticle({
            slug: currentArticleSlug,
            type: articleData ? articleData.article_type || 'hirek' : null,
            loading: false,
          });
        }
      } catch {
        if (!cancelled) {
          setResolvedArticle({
            slug: currentArticleSlug,
            type: null,
            loading: false,
          });
        }
      }
    }

    resolveArticleType();
    return () => {
      cancelled = true;
    };
  }, [currentPage, currentArticleSlug]);

  const getActiveArticleType = useCallback(
    (pageState: string, loc: { pathname: string; search: string; hash: string }): string | null => {
      const hash = loc.hash || '';
      const fullSearch = loc.search || (hash.includes('?') ? '?' + hash.split('?')[1] : '');
      const queryParams = new URLSearchParams(fullSearch);
      const cleanHash = hash.replace(/^#\/?/, '').split('?')[0];

      const explicitType = queryParams.get('type') || queryParams.get('tab');
      if (explicitType) return explicitType;

      if (pageState === 'article' || cleanHash === 'article') {
        if (resolvedArticle.loading || resolvedArticle.slug !== currentArticleSlug) {
          return null;
        }
        return resolvedArticle.type;
      }

      if (cleanHash === 'ujdonsagok' || cleanHash === 'utmutatok') {
        return cleanHash;
      }
      return 'hirek';
    },
    [resolvedArticle, currentArticleSlug]
  );

  const isSubItemActive = useCallback((subPage: string, pageState: string, loc: { pathname: string; search: string; hash: string }): boolean => {
    const { pathname, search, hash } = loc;
    const fullSearch = search || (hash.includes('?') ? '?' + hash.split('?')[1] : '');
    const queryParams = new URLSearchParams(fullSearch);

    const learningTab = queryParams.get('tab');

    const cleanHash = hash.replace(/^#\/?/, '').split('?')[0];
    const cleanPathname = pathname.replace(/^\//, '');

    const [subBase, subQueryStr] = subPage.split('?');
    const subBasePage = subBase.split('#')[0];
    const subParams = new URLSearchParams(subQueryStr || '');

    // 1. Cikkek / Category Subitems
    if (subBasePage === 'category' || subBasePage === 'cikkek') {
      const isCategoryPage =
        pageState === 'category' ||
        pageState === 'article' ||
        cleanPathname === 'category' ||
        cleanPathname === 'cikkek' ||
        cleanPathname === 'article' ||
        cleanHash === 'category' ||
        cleanHash === 'cikkek' ||
        cleanHash === 'article';

      if (!isCategoryPage) return false;

      const activeType = getActiveArticleType(pageState, loc);
      if (!activeType) return false;

      const targetType = subParams.get('type') || subParams.get('tab') || 'hirek';
      return targetType === activeType;
    }

    // 2. Tanulás / Learning Subitems
    if (subBasePage === 'learning' || subBasePage === 'tanulas') {
      const isLearningPage =
        pageState === 'learning' ||
        pageState === 'course-detail' ||
        pageState === 'quiz-player' ||
        cleanPathname === 'learning' ||
        cleanPathname === 'tanulas' ||
        cleanHash === 'learning' ||
        cleanHash === 'tanulas';

      if (!isLearningPage) return false;

      if (pageState === 'course-detail') {
        return subParams.get('tab') === 'courses';
      }
      if (pageState === 'quiz-player') {
        return subParams.get('tab') === 'quizzes';
      }

      const targetTab = subParams.get('tab') || 'courses';
      const activeTab = learningTab || 'courses';

      return targetTab === activeTab;
    }

    // 3. Standalone Pages (Tudástár: tool?view=gepek, glossary, calculations, safety, standards; Eszközök: tool, materials, software, valaszto, books; Pályák: paths, learning-paths, courses, careers)
    const isPageMatch =
      pageState === subBasePage ||
      cleanPathname === subBasePage ||
      cleanHash === subBasePage;

    if (subBasePage === 'tool') {
      if (!isPageMatch) return false;
      const targetView = subParams.get('view') === 'gepek' ? 'gepek' : 'catalog';
      const fullSearchLoc = loc.search || (loc.hash.includes('?') ? '?' + loc.hash.split('?')[1] : '');
      const currentView = new URLSearchParams(fullSearchLoc).get('view') === 'gepek' ? 'gepek' : 'catalog';
      return targetView === currentView;
    }

    return isPageMatch;
  }, [getActiveArticleType]);

  const isMachinesKnowledgeRoute = useCallback((loc: { search: string; hash: string }) => {
    const hash = loc.hash || '';
    const fullSearch = loc.search || (hash.includes('?') ? '?' + hash.split('?')[1] : '');
    return new URLSearchParams(fullSearch).get('view') === 'gepek';
  }, []);

  const isNavItemActive = useCallback((itemPage: string, subItems?: Array<{ page: string }>) => {
    const mainItemPage = itemPage.split('?')[0].split('#')[0];
    if (currentPage === mainItemPage) {
      if (mainItemPage === 'category') {
        const fullSearch = location.search || (location.hash.includes('?') ? '?' + location.hash.split('?')[1] : '');
        const searchParams = new URLSearchParams(fullSearch);
        if (searchParams.has('q') || searchParams.get('search') === '1') return false;
        const activeType = getActiveArticleType(currentPage, location);
        if (!activeType || activeType === 'utmutatok') return false;
      }
      if (mainItemPage === 'tool' && isMachinesKnowledgeRoute(location)) {
        return false;
      }
      return true;
    }
    if (mainItemPage === 'learning' && (currentPage === 'learning' || currentPage === 'course-detail' || currentPage === 'quiz-player')) return true;
    if (mainItemPage === 'category' && (currentPage === 'category' || currentPage === 'article')) {
      const fullSearch = location.search || (location.hash.includes('?') ? '?' + location.hash.split('?')[1] : '');
      const searchParams = new URLSearchParams(fullSearch);
      if (searchParams.has('q') || searchParams.get('search') === '1') return false;
      const activeType = getActiveArticleType(currentPage, location);
      if (!activeType || activeType === 'utmutatok') return false;
      return true;
    }
    if (
      ['tudastar', 'glossary'].includes(mainItemPage) &&
      (['glossary', 'calculations', 'safety', 'standards'].includes(currentPage) ||
        (currentPage === 'tool' && isMachinesKnowledgeRoute(location)) ||
        ((currentPage === 'category' || currentPage === 'article') &&
          getActiveArticleType(currentPage, location) === 'utmutatok'))
    ) {
      return true;
    }
    if (mainItemPage === 'tool' && ['software', 'valaszto', 'materials', 'books'].includes(currentPage)) return true;
    if (mainItemPage === 'paths' && ['courses', 'careers', 'learning-paths'].includes(currentPage)) return true;
    if (subItems?.some((sub) => isSubItemActive(sub.page, currentPage, location))) return true;
    return false;
  }, [currentPage, location, getActiveArticleType, isSubItemActive, isMachinesKnowledgeRoute]);

  useEffect(() => {
    if (mobileOpen) {
      const activeNav = navStructure.find((item) => isNavItemActive(item.page, item.subItems));
      if (activeNav && activeNav.subItems?.length) {
        setExpandedMobileSection(activeNav.page);
      } else {
        setExpandedMobileSection(null);
      }
    } else if (
      typeof document !== 'undefined' &&
      mobileNavRef.current?.contains(document.activeElement) &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
  }, [mobileOpen, currentPage, navStructure, isNavItemActive]);

  const activeMobileKey = useMemo(() => {
    if (expandedMobileSection) {
      const expandedItem = navStructure.find((item) => item.page === expandedMobileSection);
      if (expandedItem?.subItems?.length) {
        const activeSub = expandedItem.subItems.find((sub) => isSubItemActive(sub.page, currentPage, location));
        if (activeSub) return `sub:${expandedItem.page}:${activeSub.label}`;
        if (currentPage === expandedItem.page) return `hub:${expandedItem.page}`;
      }
      return `main:${expandedMobileSection}`;
    }
    for (const item of navStructure) {
      if (isNavItemActive(item.page, item.subItems)) {
        return `main:${item.page}`;
      }
    }
    return null;
  }, [navStructure, expandedMobileSection, currentPage, location, isNavItemActive, isSubItemActive]);

  const measureMobileIndicator = useCallback(() => {
    const container = mobileNavRef.current;
    if (!container || !activeMobileKey || !mobileOpen) {
      setMobileIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const target = mobileItemRefs.current.get(activeMobileKey);
    if (!target) {
      setMobileIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    if (tRect.height === 0) return;
    setMobileIndicator({
      top: tRect.top - cRect.top,
      left: tRect.left - cRect.left,
      width: tRect.width,
      height: tRect.height,
      visible: true,
    });
  }, [activeMobileKey, mobileOpen]);

  useLayoutEffect(() => {
    measureMobileIndicator();
  }, [measureMobileIndicator, expandedMobileSection]);

  useEffect(() => {
    const container = mobileNavRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureMobileIndicator());
    ro.observe(container);
    return () => ro.disconnect();
  }, [measureMobileIndicator]);

  return (
    <header className="bg-primary border-b border-primary-700 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-4 md:flex-nowrap">
        {/* Logo */}
        <button
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2 shrink-0 group"
        >
          <img
            src={getDynamicImageUrl(siteSettings.logoUrl, '/logo.png', siteSettings.iconsUpdatedAt)}
            alt={`${siteSettings.siteTitle} logó`}
            width={200}
            height={40}
            decoding="async"
            className="h-8 md:h-10 max-h-10 max-w-[220px] w-auto object-contain transition-transform group-hover:scale-105 shrink-0"
            onError={(e) => {
              (e.target as HTMLImageElement).src = '/logo.png';
            }}
          />
          <span className="text-lg font-bold tracking-tight md:text-xl flex items-center">
            {siteSettings.siteTitle === 'ÉpítőTudás' ? (
              <>
                <span className="text-white">Építő</span>
                <span className="text-accent">Tudás</span>
              </>
            ) : (
              <span className="text-white">{siteSettings.siteTitle}</span>
            )}
          </span>
        </button>

        {/* Right side: nav + actions */}
        <div className="flex items-center gap-3 md:gap-6 min-w-0 grow justify-end">
          {/* Desktop Nav */}
          <nav className="hidden xl:flex items-center gap-1 min-w-0 relative" ref={dropdownRef}>
            {navStructure.map((item) => {
              const active = isNavItemActive(item.page, item.subItems);
              const hasSub = item.subItems && item.subItems.length > 0;
              const isOpen = activeDropdown === item.page;

              return (
                <div
                  key={item.page}
                  className="relative group py-1"
                  onMouseEnter={() => hasSub && handleMouseEnter(item.page)}
                  onMouseLeave={() => hasSub && handleMouseLeave()}
                >
                  <button
                    onClick={() => {
                      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
                      onNavigate(item.page);
                      setActiveDropdown(null);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs lg:text-sm font-semibold transition-colors duration-150 whitespace-nowrap flex items-center gap-1 ${active
                        ? 'text-white bg-white/15 font-bold'
                        : 'text-gray-300 group-hover:text-white group-hover:bg-white/10'
                      }`}
                  >
                    <span>{item.label}</span>
                    {hasSub && (
                      <ChevronDown
                        size={13}
                        className={`transition-transform duration-200 opacity-70 group-hover:rotate-180 group-hover:text-accent ${isOpen ? 'rotate-180 text-accent' : ''
                          }`}
                      />
                    )}
                  </button>

                  {/* Dropdown Menu Wrapper (Always rendered for smooth CSS transition & unbroken hover zone) */}
                  {hasSub && (
                    <div
                      className={`absolute left-0 top-full pt-1.5 z-50 transition-all duration-150 ease-out ${isOpen
                          ? 'opacity-100 pointer-events-auto translate-y-0'
                          : 'opacity-0 pointer-events-none -translate-y-1 group-hover:opacity-100 group-hover:pointer-events-auto group-hover:translate-y-0'
                        }`}
                      onMouseEnter={() => handleMouseEnter(item.page)}
                      onMouseLeave={handleMouseLeave}
                    >
                      {/* Invisible Hover Bridge spanning gap to trigger button */}
                      <div className="absolute -top-3 left-0 right-0 h-4 bg-transparent" />

                      <div className="w-max min-w-[9rem] max-w-[16rem] rounded-xl border border-white/15 bg-primary-900/80 py-1.5 shadow-[0_14px_32px_-12px_rgba(2,8,20,0.75),inset_0_1px_0_rgba(255,255,255,0.12)] backdrop-blur-xl overflow-hidden">
                        {item.subItems.map((sub) => {
                          const isSubActive = isSubItemActive(sub.page, currentPage, location);
                          return (
                            <button
                              key={sub.label}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
                                setActiveDropdown(null);
                                onNavigate(sub.page);
                              }}
                              className={`w-full px-3.5 py-2 text-left text-xs font-semibold leading-5 whitespace-nowrap flex items-center justify-between transition-colors ${isSubActive
                                  ? 'text-accent bg-accent/10 font-bold'
                                  : 'text-gray-300 hover:text-white hover:bg-white/5'
                                }`}
                            >
                              <span>{sub.label}</span>
                              {isSubActive && <span className="w-1.5 h-1.5 rounded-full bg-accent" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>

          {/* Right actions */}
          <div className="flex items-center gap-2 md:gap-3 shrink-0">
            <button
              onClick={() => {
                setSearchOpen(false);
                onNavigate('category?search=1');
              }}
              className={`p-2 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-all ${currentPage === 'category' && (() => {
                const fullSearch = location.search || (location.hash.includes('?') ? '?' + location.hash.split('?')[1] : '');
                const params = new URLSearchParams(fullSearch);
                return params.has('q') || params.get('search') === '1';
              })() ? 'bg-accent/20 text-accent border border-accent/30' : ''}`}
              title="Kereső megnyitása"
              aria-label="Kereső megnyitása"
            >
              <Search size={18} />
            </button>

            {isAdmin && (
              <button
                onClick={() => onNavigate('admin')}
                className="hidden lg:flex items-center px-3 py-1.5 bg-accent hover:bg-accent-hover text-white text-xs lg:text-sm font-extrabold rounded-xl transition-colors whitespace-nowrap shadow-sm"
              >
                Admin panel
              </button>
            )}

            {canOpenEditorPanel && (
              <button
                onClick={() => onNavigate('szerkeszto')}
                className="hidden lg:flex items-center px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white text-xs lg:text-sm font-extrabold rounded-xl transition-colors whitespace-nowrap shadow-sm"
              >
                Szerkesztői panel
              </button>
            )}

            {isStudent && (
              <button
                onClick={() => onNavigate('profile?tab=overview')}
                className="hidden lg:flex items-center px-3 py-1.5 bg-[#4165b4] hover:bg-[#325296] text-white text-xs lg:text-sm font-extrabold rounded-xl transition-colors whitespace-nowrap shadow-sm cursor-pointer"
              >
                Tanuló panel
              </button>
            )}

            {isPartner && (
              <button
                onClick={() => onNavigate(isTeacher ? 'teacher' : 'partner')}
                className="hidden lg:flex items-center px-3 py-1.5 bg-blue-500 hover:bg-blue-400 text-white text-xs lg:text-sm font-extrabold rounded-xl transition-colors whitespace-nowrap shadow-sm"
              >
                {isTeacher ? 'Tanár panel' : 'Partner panel'}
              </button>
            )}

            {hasVerifiedSimpleMemberAccess && (
              <button
                onClick={() => onNavigate('partner')}
                className="hidden lg:flex items-center px-3 py-1.5 bg-blue-500 hover:bg-blue-400 text-white text-xs lg:text-sm font-extrabold rounded-xl transition-colors whitespace-nowrap shadow-sm"
              >
                Oktatási Anyagok & Tesztek
              </button>
            )}

            {user ? (
              /* Logged-in: user dropdown */
              <div className="relative hidden md:block" ref={userMenuRef}>
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/10 text-gray-200 text-sm font-medium hover:bg-white/15 transition-colors"
                >
                  <div className="w-6 h-6 rounded-full bg-accent/20 flex items-center justify-center flex-shrink-0">
                    <User size={12} className="text-accent" />
                  </div>
                  <span className="max-w-[110px] truncate">{displayName}</span>
                  <ChevronDown
                    size={14}
                    className={`text-gray-400 transition-transform duration-200 ${userMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-primary-900 rounded-2xl shadow-lg overflow-hidden z-50 divide-y divide-white/10 text-xs">
                    <div className="px-4 py-3 bg-primary-800/70">
                      <p className="text-white text-xs font-bold truncate">{displayName}</p>
                      <p className="text-gray-400 text-[11px] truncate mt-0.5">{user.email}</p>
                    </div>

                    <div className="py-1">
                      <button
                        onClick={() => { setUserMenuOpen(false); onNavigate('profile?tab=overview'); }}
                        className="w-full px-4 py-2 text-left text-gray-300 hover:bg-white/10 hover:text-white transition-colors font-medium"
                      >
                        {isStudent ? 'Tanuló panel' : 'Fiókom'}
                      </button>

                      {isStudent && (
                        <button
                          onClick={() => { setUserMenuOpen(false); onNavigate('profile?tab=learning'); }}
                          className="w-full px-4 py-2 text-left text-gray-300 hover:bg-white/10 hover:text-white transition-colors font-medium"
                        >
                          Tanulásom
                        </button>
                      )}

                      <button
                        onClick={() => { setUserMenuOpen(false); onNavigate('profile?tab=saved'); }}
                        className="w-full px-4 py-2 text-left text-gray-300 hover:bg-white/10 hover:text-white transition-colors font-medium"
                      >
                        Mentéseim
                      </button>

                      <button
                        onClick={() => { setUserMenuOpen(false); onNavigate('profile?tab=history'); }}
                        className="w-full px-4 py-2 text-left text-gray-300 hover:bg-white/10 hover:text-white transition-colors font-medium"
                      >
                        Előzményeim
                      </button>

                      <button
                        onClick={() => { setUserMenuOpen(false); onNavigate('profile?tab=settings'); }}
                        className="w-full px-4 py-2 text-left text-gray-300 hover:bg-white/10 hover:text-white transition-colors font-medium"
                      >
                        Beállítások
                      </button>

                      <button
                        onClick={() => { setUserMenuOpen(false); onNavigate('profile?tab=help'); }}
                        className="w-full px-4 py-2 text-left text-gray-300 hover:bg-white/10 hover:text-white transition-colors font-medium"
                      >
                        Segítség
                      </button>
                    </div>

                    {isAdmin && (
                      <div className="py-1 space-y-1">
                        <button
                          onClick={() => { setUserMenuOpen(false); onNavigate('admin'); }}
                          className="w-full px-4 py-2 text-left text-amber-400 hover:bg-white/10 transition-colors font-bold"
                        >
                          Admin panel
                        </button>
                        <button
                          onClick={() => { setUserMenuOpen(false); onNavigate('szerkeszto'); }}
                          className="w-full px-4 py-2 text-left text-amber-300 hover:bg-white/10 transition-colors font-bold"
                        >
                          Szerkesztői panel
                        </button>
                        <button
                          onClick={() => { setUserMenuOpen(false); onNavigate('partner'); }}
                          className="w-full px-4 py-2 text-left text-blue-400 hover:bg-white/10 transition-colors font-bold"
                        >
                          Partner panel
                        </button>
                      </div>
                    )}

                    {canOpenEditorPanel && !isAdmin && (
                      <div className="py-1">
                        <button
                          onClick={() => { setUserMenuOpen(false); onNavigate('szerkeszto'); }}
                          className="w-full px-4 py-2 text-left text-purple-400 hover:bg-white/10 transition-colors font-bold"
                        >
                          Szerkesztői panel
                        </button>
                      </div>
                    )}

                    {isPartner && !isAdmin && (
                      <div className="py-1 space-y-1">
                        {!isTeacher && (
                          <button
                            onClick={() => { setUserMenuOpen(false); onNavigate('partner'); }}
                            className="w-full px-4 py-2 text-left text-blue-400 hover:bg-white/10 transition-colors font-bold"
                          >
                            Szervezeti Vezérlőpult
                          </button>
                        )}
                        {isTeacher && (
                          <button
                            onClick={() => { setUserMenuOpen(false); onNavigate('teacher'); }}
                            className="w-full px-4 py-2 text-left text-amber-400 hover:bg-white/10 transition-colors font-bold"
                          >
                            Tanári Vezérlőpult
                          </button>
                        )}
                      </div>
                    )}

                    {hasVerifiedSimpleMemberAccess && (
                      <div className="py-1">
                        <button
                          onClick={() => { setUserMenuOpen(false); onNavigate('partner'); }}
                          className="w-full px-4 py-2 text-left text-blue-400 hover:bg-white/10 transition-colors font-bold"
                        >
                          Oktatási Anyagok & Tesztek
                        </button>
                      </div>
                    )}

                    <div className="py-1">
                      <button
                        onClick={handleSignOut}
                        className="w-full px-4 py-2 text-left text-red-400 hover:bg-red-500/10 transition-colors font-bold"
                      >
                        Kijelentkezés
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Logged-out: login/register buttons */
              <>
                <button
                  onClick={() => onNavigate('login')}
                  className="hidden md:flex px-3.5 py-1.5 bg-white/10 text-gray-200 text-xs lg:text-sm font-medium rounded-xl hover:bg-white/15 transition-colors whitespace-nowrap"
                >
                  Bejelentkezés
                </button>
                <button
                  onClick={() => onNavigate('register')}
                  className="hidden md:flex px-3.5 py-1.5 bg-accent hover:bg-accent-hover text-white text-xs lg:text-sm font-extrabold rounded-xl transition-colors whitespace-nowrap shadow-sm"
                >
                  Regisztráció
                </button>
              </>
            )}

            <button
              className="xl:hidden p-2 text-gray-300 hover:text-white"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? "Navigációs menü bezárása" : "Navigációs menü megnyitása"}
              title={mobileOpen ? "Menü bezárása" : "Menü megnyitása"}
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
      </div>

      {/* Search bar dropdown */}
      {searchOpen && (
        <div className="bg-[#0B0F19] border-t border-b border-accent/20 px-4 sm:px-6 lg:px-8 py-3.5 shadow-2xl animate-fadeIn">
          <div className="relative max-w-7xl mx-auto flex flex-col gap-3">
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                {searchLoading ? (
                  <Loader2
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-accent animate-spin"
                  />
                ) : (
                  <Search
                    size={16}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-accent"
                  />
                )}
                <input
                  ref={searchInputRef}
                  autoFocus
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Keress cikket, szakkifejezést, szerszámot vagy könyvet..."
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchOpen(false);
                    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                      if (searchResults?.glossary?.length) {
                        onNavigate('glossary');
                        setSearchOpen(false);
                      } else if (searchResults?.knowledge?.length) {
                        const item = searchResults.knowledge[0];
                        const page = item.hub_type === 'safety' ? 'safety' : item.hub_type === 'standards' ? 'standards' : 'tudastar';
                        onNavigate(page, { slug: item.slug });
                        setSearchOpen(false);
                      } else if (searchResults?.articles?.length) {
                        const art = searchResults.articles[0];
                        onNavigate('article', { articleSlug: art.slug || art.id });
                        setSearchOpen(false);
                      } else if (searchResults?.tools?.length) {
                        const tool = searchResults.tools[0];
                        onNavigate(tool.slug ? 'tool?slug=' + encodeURIComponent(tool.slug) : 'tool');
                        setSearchOpen(false);
                      } else if (searchResults?.materials?.length) {
                        onNavigate('materials');
                        setSearchOpen(false);
                      } else if (searchResults?.calculators?.length) {
                        const calc = searchResults.calculators[0];
                        onNavigate('calculations?mode=interactive&tab=' + calc.tab);
                        setSearchOpen(false);
                      } else {
                        onNavigate('category');
                        setSearchOpen(false);
                      }
                    }
                  }}
                  className="w-full bg-[#141A29] border border-[#222E45] rounded-xl pl-10 pr-10 py-2.5 text-sm text-white placeholder-gray-400 focus:outline-none focus:border-accent transition-colors"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    aria-label="Keresési mező törlése"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <button
                onClick={() => setSearchOpen(false)}
                className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
                title="Kereső bezárása"
                aria-label="Kereső bezárása"
              >
                <X size={18} />
              </button>
            </div>

            {/* Live Search Results Dropdown */}
            {searchQuery.trim().length >= 2 && (
              <div className="bg-[#101625] border border-slate-700/80 rounded-2xl p-3 shadow-2xl max-h-[70vh] overflow-y-auto space-y-3">
                {searchLoading && !searchResults && (
                  <div className="py-6 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                    <Loader2 size={16} className="animate-spin text-accent" />
                    Keresés az ÉpítőTudás adatbázisában...
                  </div>
                )}

                {searchResults && (
                  <>
                    {/* Glossary Terms */}
                    {searchResults.glossary.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-teal-400 px-2 py-1 flex items-center gap-1.5">
                          <BookOpen size={13} /> Szakmai Fogalmak ({searchResults.glossary.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                          {searchResults.glossary.map((gloss) => (
                            <button key={gloss.id} onClick={() => { onNavigate('glossary'); setSearchOpen(false); }}
                              className="text-left px-3 py-2 rounded-xl bg-slate-900/60 hover:bg-teal-500/10 hover:border-teal-500/30 border border-slate-800 transition-all group">
                              <span className="text-xs font-semibold text-gray-200 group-hover:text-teal-300 block truncate">{gloss.term}</span>
                              {gloss.definition && <span className="text-[10px] text-gray-400 block line-clamp-2">{gloss.definition}</span>}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Knowledge Hub, Standards and Safety */}
                    {searchResults.knowledge.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 px-2 py-1 flex items-center gap-1.5">
                          <BookOpen size={13} /> Tudástár, szabványok és munkavédelem ({searchResults.knowledge.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                          {searchResults.knowledge.map((item) => {
                            const page = item.hub_type === 'safety' ? 'safety' : item.hub_type === 'standards' ? 'standards' : 'tudastar';
                            return (
                              <button key={item.id} onClick={() => { onNavigate(page, { slug: item.slug }); setSearchOpen(false); }}
                                className="text-left px-3 py-2 rounded-xl bg-slate-900/60 hover:bg-cyan-500/10 hover:border-cyan-500/30 border border-slate-800 transition-all group">
                                <span className="text-xs font-semibold text-gray-200 group-hover:text-cyan-300 block truncate">{item.title}</span>
                                <span className="text-[10px] text-gray-400 block line-clamp-2">{item.summary}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Articles */}
                    {searchResults.articles.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-400 px-2 py-1 flex items-center gap-1.5">
                          <FileText size={13} /> Cikkek & Útmutatók ({searchResults.articles.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                          {searchResults.articles.map((art) => (
                            <button
                              key={art.id}
                              onClick={() => {
                                onNavigate('article', { articleSlug: art.slug || art.id });
                                setSearchOpen(false);
                              }}
                              className="text-left px-3 py-2 rounded-xl bg-slate-900/60 hover:bg-amber-500/10 hover:border-amber-500/30 border border-slate-800 transition-all group flex items-center justify-between gap-2"
                            >
                              <span className="text-xs font-semibold text-gray-200 group-hover:text-amber-300 truncate">
                                {art.title}
                              </span>
                              <ArrowRight size={13} className="text-gray-500 group-hover:text-amber-400 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Categories */}
                    {searchResults.categories.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-400 px-2 py-1 flex items-center gap-1.5">
                          <FolderTree size={13} /> Kategóriák ({searchResults.categories.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {searchResults.categories.map((cat) => (
                            <button
                              key={cat.id}
                              onClick={() => {
                                onNavigate('category');
                                setSearchOpen(false);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-slate-900/60 hover:bg-blue-500/10 hover:border-blue-500/30 border border-slate-800 text-xs font-medium text-gray-300 hover:text-blue-300 transition-all"
                            >
                              {cat.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Calculators */}
                    {searchResults.calculators && searchResults.calculators.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 px-2 py-1 flex items-center gap-1.5">
                          <Calculator size={13} /> Építőipari Kalkulátorok ({searchResults.calculators.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                          {searchResults.calculators.map((calc) => (
                            <button
                              key={calc.id}
                              onClick={() => {
                                onNavigate(`calculations?mode=interactive&tab=${calc.tab}`);
                                setSearchOpen(false);
                              }}
                              className="text-left px-3 py-2 rounded-xl bg-slate-900/60 hover:bg-emerald-500/10 hover:border-emerald-500/30 border border-slate-800 transition-all group flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="truncate">
                                <span className="text-xs font-semibold text-gray-200 group-hover:text-emerald-300 block truncate">
                                  {calc.name}
                                </span>
                                <span className="text-[10px] text-gray-400 block truncate">
                                  {calc.description}
                                </span>
                              </div>
                              <ArrowRight size={13} className="text-gray-500 group-hover:text-emerald-400 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Tools */}
                    {searchResults.tools.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-orange-400 px-2 py-1 flex items-center gap-1.5">
                          <Drill size={13} /> Szerszámok & Gépek ({searchResults.tools.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {searchResults.tools.map((tool) => (
                            <button
                              key={tool.id}
                              onClick={() => {
                                onNavigate(tool.slug ? `tool?slug=${tool.slug}` : 'tool');
                                setSearchOpen(false);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-slate-900/60 hover:bg-orange-500/10 hover:border-orange-500/30 border border-slate-800 text-xs font-medium text-gray-300 hover:text-orange-300 transition-all cursor-pointer"
                            >
                              {tool.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Materials */}
                    {searchResults.materials && searchResults.materials.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-400 px-2 py-1 flex items-center gap-1.5">
                          <BrickWall size={13} /> Építőanyagok ({searchResults.materials.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {searchResults.materials.map((mat) => (
                            <button
                              key={mat.id}
                              onClick={() => {
                                onNavigate('materials');
                                setSearchOpen(false);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-slate-900/60 hover:bg-cyan-500/10 hover:border-cyan-500/30 border border-slate-800 text-xs font-medium text-gray-300 hover:text-cyan-300 transition-all cursor-pointer flex items-center gap-1.5"
                            >
                              <span>{mat.name}</span>
                              {mat.brand && <span className="text-[10px] text-gray-500">({mat.brand})</span>}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Books */}
                    {searchResults.books.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-400 px-2 py-1 flex items-center gap-1.5">
                          <BookMarked size={13} /> Szakkönyvtár ({searchResults.books.length})
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {searchResults.books.map((book) => (
                            <button
                              key={book.id}
                              onClick={() => {
                                onNavigate('books');
                                setSearchOpen(false);
                              }}
                              className="px-3 py-1.5 rounded-xl bg-slate-900/60 hover:bg-indigo-500/10 hover:border-indigo-500/30 border border-slate-800 text-xs font-medium text-gray-300 hover:text-indigo-300 transition-all cursor-pointer"
                            >
                              {book.title}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* No results in any category */}
                    {searchResults.articles.length === 0 &&
                      searchResults.glossary.length === 0 &&
                      searchResults.knowledge.length === 0 &&
                      searchResults.categories.length === 0 &&
                      searchResults.tools.length === 0 &&
                      searchResults.books.length === 0 &&
                      (!searchResults.calculators || searchResults.calculators.length === 0) &&
                      (!searchResults.materials || searchResults.materials.length === 0) && (
                        <div className="py-4 text-center text-xs text-gray-400">
                          Nincs közvetlen találat erre: <span className="text-white font-bold">„{searchQuery}”</span>.
                          <div className="mt-2">
                            <button
                              onClick={() => {
                                onNavigate('category');
                                setSearchOpen(false);
                              }}
                              className="px-3 py-1.5 bg-accent/20 hover:bg-accent/30 text-accent font-bold rounded-lg text-xs transition-colors"
                            >
                              Keresés a cikkek között &rarr;
                            </button>
                          </div>
                        </div>
                      )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile menu (Layered Glassmorphism Drawer + Scrollable Nav + Pinned Footer) */}
      <div
        aria-hidden={!mobileOpen}
        className={`xl:hidden absolute top-full inset-x-0 h-[calc(100dvh-100%)] z-40 transition-[visibility] duration-300 ${
          mobileOpen ? 'visible pointer-events-auto delay-0' : 'invisible pointer-events-none delay-300'
        }`}
      >
        {/* Translucent blurred backdrop (lets underlying page softly show through) */}
        <div
          onClick={() => setMobileOpen(false)}
          className={`et-nav-reduced-off absolute inset-0 bg-black/45 backdrop-blur-sm transition-opacity duration-300 ${
            mobileOpen ? 'opacity-100' : 'opacity-0'
          }`}
          aria-hidden="true"
        />

        {/* Floating Frosted Glass Panel */}
        <div
          style={{
            backgroundColor: 'rgba(10, 22, 42, 0.72)',
            backgroundImage:
              'linear-gradient(155deg, rgba(255, 255, 255, 0.10) 0%, rgba(255, 255, 255, 0.03) 42%, rgba(8, 21, 40, 0.42) 100%)',
            backdropFilter: 'blur(22px) saturate(150%)',
            WebkitBackdropFilter: 'blur(22px) saturate(150%)',
          }}
          className={`et-nav-reduced-off relative mx-2.5 sm:mx-4 mt-2 rounded-2xl border border-white/15 max-h-[calc(100vh-84px)] max-h-[calc(100dvh-84px)] flex flex-col overflow-hidden shadow-[0_24px_56px_-14px_rgba(2,8,20,0.78),0_8px_20px_-6px_rgba(8,27,53,0.5),inset_0_1px_0_rgba(255,255,255,0.18)] transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] origin-top ${
            mobileOpen ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 -translate-y-3 scale-[0.98]'
          }`}
        >
          {/* Specular top hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
          />

          {/* Independently Scrollable Navigation List */}
          <div className="flex-1 min-h-0 overflow-y-auto -webkit-overflow-scrolling-touch px-2 py-2">
            <div ref={mobileNavRef} className="relative space-y-1">
              {/* Shared sliding glass highlight layer */}
              <div
                aria-hidden="true"
                className="et-mobile-nav-indicator pointer-events-none absolute top-0 left-0 rounded-xl bg-white/[0.12] border border-white/20 shadow-[0_6px_18px_-6px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.22)]"
                style={{
                  transform: `translate3d(${mobileIndicator.left}px, ${mobileIndicator.top}px, 0)`,
                  width: `${mobileIndicator.width}px`,
                  height: `${mobileIndicator.height}px`,
                  opacity: mobileIndicator.visible ? 1 : 0,
                  borderLeftWidth: '3px',
                  borderLeftColor: 'var(--color-accent, #4165b4)',
                }}
              />

              {navStructure.map((item, itemIdx) => {
                const active = isNavItemActive(item.page, item.subItems);
                const hasSub = item.subItems && item.subItems.length > 0;
                const isExpanded = expandedMobileSection === item.page;

                return (
                  <div
                    key={item.page}
                    style={{ transitionDelay: mobileOpen ? `${Math.min(itemIdx * 20, 120)}ms` : '0ms' }}
                    className={`et-nav-reduced-off relative z-10 transition-all duration-200 ${
                      mobileOpen ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
                    }`}
                  >
                    {/* Main Row */}
                    <button
                      ref={(el) => {
                        const key = `main:${item.page}`;
                        if (el) mobileItemRefs.current.set(key, el);
                        else mobileItemRefs.current.delete(key);
                      }}
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => {
                        if (hasSub) {
                          setExpandedMobileSection(isExpanded ? null : item.page);
                        } else {
                          onNavigate(item.page);
                          setMobileOpen(false);
                        }
                      }}
                      className={`w-full text-left px-3.5 py-2.5 text-sm font-bold flex items-center justify-between min-h-[44px] rounded-xl border border-transparent transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 active:scale-[0.99] active:bg-white/[0.14] ${
                        active
                          ? 'text-accent'
                          : 'text-white/95 bg-white/[0.02] hover:bg-white/[0.08] hover:border-white/10'
                      }`}
                    >
                      <span className="transition-colors duration-200">{item.label}</span>
                      {hasSub && (
                        <span className="p-1 flex items-center justify-center rounded-lg bg-white/[0.04]">
                          <ChevronDown
                            size={16}
                            className={`et-nav-reduced-off transition-transform duration-300 ease-out ${
                              isExpanded ? 'rotate-180 text-accent' : active ? 'text-accent' : 'text-gray-300'
                            }`}
                          />
                        </span>
                      )}
                    </button>

                    {/* Accordion Submenu (Recessed Glass Card Surface, No Vertical White Divider) */}
                    {hasSub && (
                      <div
                        className="et-nav-accordion"
                        data-open={isExpanded ? 'true' : 'false'}
                        onTransitionEnd={measureMobileIndicator}
                      >
                        <div className="et-nav-accordion-inner">
                          <div className="mx-1.5 mt-1 mb-1.5 p-1.5 rounded-xl bg-black/25 border border-white/[0.08] shadow-[inset_0_1px_3px_rgba(0,0,0,0.3)] space-y-0.5">
                            {/* Hub Overview Page Link */}
                            <button
                              ref={(el) => {
                                const key = `hub:${item.page}`;
                                if (el) mobileItemRefs.current.set(key, el);
                                else mobileItemRefs.current.delete(key);
                              }}
                              tabIndex={mobileOpen && isExpanded ? 0 : -1}
                              onClick={() => {
                                onNavigate(item.page);
                                setMobileOpen(false);
                              }}
                              style={{ transitionDelay: isExpanded ? '18ms' : '0ms' }}
                              className={`et-nav-reduced-off w-full text-left py-2 px-3 rounded-lg text-xs font-bold min-h-[38px] flex items-center transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 active:bg-white/[0.12] ${
                                isExpanded ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
                              } ${
                                currentPage === item.page
                                  ? 'text-accent font-bold'
                                  : 'text-gray-100 hover:text-white hover:bg-white/[0.07]'
                              }`}
                            >
                              <span>Összes {item.label.toLowerCase()} megtekintése</span>
                            </button>

                            {/* Subnav items */}
                            {item.subItems!.map((sub, subIdx) => {
                              const isSubActive = isSubItemActive(sub.page, currentPage, location);
                              return (
                                <button
                                  key={sub.label}
                                  ref={(el) => {
                                    const key = `sub:${item.page}:${sub.label}`;
                                    if (el) mobileItemRefs.current.set(key, el);
                                    else mobileItemRefs.current.delete(key);
                                  }}
                                  tabIndex={mobileOpen && isExpanded ? 0 : -1}
                                  onClick={() => {
                                    onNavigate(sub.page);
                                    setMobileOpen(false);
                                  }}
                                  style={{ transitionDelay: isExpanded ? `${Math.min((subIdx + 1) * 20, 120)}ms` : '0ms' }}
                                  className={`et-nav-reduced-off w-full text-left py-2 px-3 rounded-lg text-xs font-semibold min-h-[38px] flex items-center gap-2 transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 active:bg-white/[0.12] ${
                                    isExpanded ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
                                  } ${
                                    isSubActive
                                      ? 'text-accent font-bold'
                                      : 'text-gray-300 hover:text-white hover:bg-white/[0.07]'
                                  }`}
                                >
                                  <span
                                    className={`w-1.5 h-1.5 rounded-full shrink-0 transition-colors duration-200 ${
                                      isSubActive ? 'bg-accent shadow-[0_0_6px_var(--color-accent,#4165b4)]' : 'bg-white/30'
                                    }`}
                                  />
                                  <span className="truncate">{sub.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pinned Bottom Auth & Role Actions Footer */}
          <div className="shrink-0 border-t border-white/10 bg-black/25 backdrop-blur-md px-3 py-3 space-y-2 max-h-[42%] overflow-y-auto">
            {user ? (
              <>
                <div className="px-3 py-2 bg-white/[0.05] border border-white/10 rounded-xl flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-white text-xs font-bold truncate">{displayName}</p>
                    <p className="text-gray-400 text-[11px] truncate">{user.email}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    tabIndex={mobileOpen ? 0 : -1}
                    onClick={() => { onNavigate('profile?tab=overview'); setMobileOpen(false); }}
                    className="py-2 px-2.5 bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-gray-100 text-xs font-bold rounded-xl flex items-center justify-center min-h-[40px] active:bg-white/15 transition-colors cursor-pointer"
                  >
                    Fiókom
                  </button>
                  {isStudent && (
                    <button
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => { onNavigate('profile?tab=learning'); setMobileOpen(false); }}
                      className="py-2 px-2.5 bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-gray-100 text-xs font-bold rounded-xl flex items-center justify-center min-h-[40px] active:bg-white/15 transition-colors cursor-pointer"
                    >
                      Tanulásom
                    </button>
                  )}
                  <button
                    tabIndex={mobileOpen ? 0 : -1}
                    onClick={() => { onNavigate('profile?tab=saved'); setMobileOpen(false); }}
                    className="py-2 px-2.5 bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-gray-100 text-xs font-bold rounded-xl flex items-center justify-center min-h-[40px] active:bg-white/15 transition-colors cursor-pointer"
                  >
                    Mentéseim
                  </button>
                  <button
                    tabIndex={mobileOpen ? 0 : -1}
                    onClick={() => { onNavigate('profile?tab=settings'); setMobileOpen(false); }}
                    className="py-2 px-2.5 bg-white/[0.07] hover:bg-white/[0.12] border border-white/10 text-gray-100 text-xs font-bold rounded-xl flex items-center justify-center min-h-[40px] active:bg-white/15 transition-colors cursor-pointer"
                  >
                    Beállítások
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {isAdmin && (
                    <button
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => { onNavigate('admin'); setMobileOpen(false); }}
                      className="flex-1 min-w-[120px] py-2.5 px-3 bg-accent/20 hover:bg-accent/30 border border-accent/40 text-accent font-bold text-xs rounded-xl min-h-[42px] active:bg-accent/35 transition-colors cursor-pointer"
                    >
                      Admin panel
                    </button>
                  )}
                  {canOpenEditorPanel && (
                    <button
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => { onNavigate('szerkeszto'); setMobileOpen(false); }}
                      className="flex-1 min-w-[120px] py-2.5 px-3 bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/30 text-purple-200 font-bold text-xs rounded-xl min-h-[42px] active:bg-purple-500/35 transition-colors cursor-pointer"
                    >
                      Szerkesztői panel
                    </button>
                  )}
                  {isStudent && (
                    <button
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => { onNavigate('profile?tab=overview'); setMobileOpen(false); }}
                      className="flex-1 min-w-[120px] py-2.5 px-3 bg-[#4165b4]/25 hover:bg-[#4165b4]/35 border border-[#4165b4]/40 text-blue-200 font-bold text-xs rounded-xl min-h-[42px] active:bg-[#4165b4]/40 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      Tanuló panel
                    </button>
                  )}
                  {isPartner && (
                    <button
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => { onNavigate(isTeacher ? 'teacher' : 'partner'); setMobileOpen(false); }}
                      className="flex-1 min-w-[120px] py-2.5 px-3 bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/30 text-blue-200 font-bold text-xs rounded-xl min-h-[42px] active:bg-blue-500/35 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {isTeacher ? 'Tanár panel' : 'Partner panel'}
                    </button>
                  )}
                  {hasVerifiedSimpleMemberAccess && (
                    <button
                      tabIndex={mobileOpen ? 0 : -1}
                      onClick={() => { onNavigate('partner'); setMobileOpen(false); }}
                      className="flex-1 min-w-[120px] py-2.5 px-3 bg-blue-500/20 hover:bg-blue-500/30 border border-blue-400/30 text-blue-200 font-bold text-xs rounded-xl min-h-[42px] active:bg-blue-500/35 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      Oktatási Anyagok & Tesztek
                    </button>
                  )}
                  <button
                    tabIndex={mobileOpen ? 0 : -1}
                    onClick={handleSignOut}
                    className="flex-1 min-w-[120px] py-2.5 px-3 bg-red-500/15 hover:bg-red-500/25 border border-red-400/25 text-red-300 font-semibold text-xs rounded-xl min-h-[42px] active:bg-red-500/30 transition-colors cursor-pointer"
                  >
                    Kijelentkezés
                  </button>
                </div>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  tabIndex={mobileOpen ? 0 : -1}
                  onClick={() => { onNavigate('login'); setMobileOpen(false); }}
                  className="w-full py-2.5 bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-gray-100 text-xs sm:text-sm font-bold rounded-xl text-center min-h-[44px] active:bg-white/15 transition-colors cursor-pointer"
                >
                  Bejelentkezés
                </button>
                <button
                  tabIndex={mobileOpen ? 0 : -1}
                  onClick={() => { onNavigate('register'); setMobileOpen(false); }}
                  className="w-full py-2.5 bg-accent hover:bg-accent-hover text-white text-xs sm:text-sm font-extrabold rounded-xl text-center min-h-[44px] shadow-[0_8px_20px_-6px_var(--color-accent,#4165b4)] active:scale-[0.98] transition-all cursor-pointer"
                >
                  Regisztráció
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
