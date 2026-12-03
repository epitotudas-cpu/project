import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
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
    setSearchLoading(true);
    const timer = setTimeout(async () => {
      try {
        const res = await searchAll(trimmed, 4);
        setSearchResults(res);
      } catch (err) {
        console.warn('Search query error in Header:', err);
      } finally {
        setSearchLoading(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, searchOpen]);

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
  });

  const isPartner = Boolean(user) && isPartnerMember && !isAdmin;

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
    }
  }, [mobileOpen, currentPage, navStructure, isNavItemActive]);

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

                      <div className="w-56 bg-primary-900 rounded-2xl shadow-lg overflow-hidden py-1.5">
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
                              className={`w-full px-4 py-2 text-left text-xs font-semibold flex items-center justify-between transition-colors ${isSubActive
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
              onClick={() => setSearchOpen(!searchOpen)}
              className={`p-2 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-all ${searchOpen ? 'bg-accent/20 text-accent border border-accent/30' : ''
                }`}
              title="Kereső megnyitása"
              aria-label={searchOpen ? 'Kereső bezárása' : 'Kereső megnyitása'}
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

            {isEditor && (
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

                      {!isTeacher && (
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

                    {isEditor && !isAdmin && (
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
                      if (searchResults?.articles?.length) {
                        const art = searchResults.articles[0];
                        onNavigate('article', { articleSlug: art.slug || art.id });
                        setSearchOpen(false);
                      } else if (searchResults?.glossary?.length) {
                        onNavigate('glossary');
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

                    {/* Glossary Terms */}
                    {searchResults.glossary.length > 0 && (
                      <div>
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-teal-400 px-2 py-1 flex items-center gap-1.5">
                          <BookOpen size={13} /> Szakmai Fogalmak ({searchResults.glossary.length})
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1">
                          {searchResults.glossary.map((gloss) => (
                            <button
                              key={gloss.id}
                              onClick={() => {
                                onNavigate('glossary');
                                setSearchOpen(false);
                              }}
                              className="text-left px-3 py-2 rounded-xl bg-slate-900/60 hover:bg-teal-500/10 hover:border-teal-500/30 border border-slate-800 transition-all group flex items-center justify-between gap-2"
                            >
                              <div className="truncate">
                                <span className="text-xs font-semibold text-gray-200 group-hover:text-teal-300 block truncate">
                                  {gloss.term}
                                </span>
                                {gloss.category && (
                                  <span className="text-[10px] text-gray-400 block truncate">
                                    {gloss.category}
                                  </span>
                                )}
                              </div>
                              <ArrowRight size={13} className="text-gray-500 group-hover:text-teal-400 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" />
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

      {/* Mobile menu (100% Touch Compatible Scrollable Container + Accordion) */}
      {mobileOpen && (
        <div className="xl:hidden bg-primary-800 border-t border-primary-700 max-h-[calc(100vh-64px)] max-h-[calc(100dvh-64px)] overflow-y-auto divide-y divide-primary-700/60 shadow-2xl -webkit-overflow-scrolling-touch pb-12 animate-fadeIn">
          {navStructure.map((item) => {
            const active = isNavItemActive(item.page, item.subItems);
            const hasSub = item.subItems && item.subItems.length > 0;
            const isExpanded = expandedMobileSection === item.page;

            return (
              <div key={item.page} className="py-1">
                {/* Main Row: Tapping row toggles accordion if subitems exist, or navigates if no subitems */}
                <button
                  onClick={() => {
                    if (hasSub) {
                      setExpandedMobileSection(isExpanded ? null : item.page);
                    } else {
                      onNavigate(item.page);
                      setMobileOpen(false);
                    }
                  }}
                  className={`w-full text-left px-6 py-3.5 text-sm font-bold flex items-center justify-between min-h-[48px] active:bg-white/10 ${active ? 'text-accent bg-accent/10' : 'text-white hover:bg-white/5'
                    } transition-all cursor-pointer`}
                >
                  <span>{item.label}</span>
                  {hasSub && (
                    <div className="p-1 min-w-[36px] min-h-[36px] flex items-center justify-center">
                      <ChevronDown
                        size={18}
                        className={`transition-transform duration-300 ${isExpanded ? 'rotate-180 text-accent' : 'text-gray-400'
                          }`}
                      />
                    </div>
                  )}
                </button>

                {/* Accordion Submenu (Seamless Indented Tree List) */}
                {hasSub && (
                  <div
                    className={`transition-all duration-300 ease-in-out overflow-hidden ${isExpanded ? 'max-h-[500px] opacity-100' : 'max-h-0 opacity-0'
                      }`}
                  >
                    <div className="ml-7 my-1 pl-4 pr-4 border-l-2 border-accent/40 space-y-0.5 py-1">
                      {/* Hub Overview Page Link */}
                      <button
                        onClick={() => {
                          onNavigate(item.page);
                          setMobileOpen(false);
                        }}
                        className={`w-full text-left py-2.5 px-3 rounded-lg text-xs font-bold min-h-[44px] flex items-center active:bg-white/10 ${currentPage === item.page
                            ? 'text-accent font-bold bg-accent/15'
                            : 'text-gray-200 hover:text-white hover:bg-white/5'
                          } transition-colors`}
                      >
                        <span>Összes {item.label.toLowerCase()} megtekintése</span>
                      </button>

                      {/* Subnav items */}
                      {item.subItems!.map((sub) => {
                        const isSubActive = isSubItemActive(sub.page, currentPage, location);
                        return (
                          <button
                            key={sub.label}
                            onClick={() => {
                              onNavigate(sub.page);
                              setMobileOpen(false);
                            }}
                            className={`w-full text-left py-2.5 px-3 rounded-lg text-xs font-semibold min-h-[44px] flex items-center gap-2.5 active:bg-white/10 ${isSubActive
                                ? 'text-accent font-bold bg-accent/15'
                                : 'text-gray-300 hover:text-white hover:bg-white/5'
                              } transition-colors`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${isSubActive ? 'bg-accent' : 'bg-gray-500'}`} />
                            <span>{sub.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Auth & Account Quick Actions */}
          <div className="px-6 py-5 space-y-3">
            {user ? (
              <>
                <div className="px-4 py-3 bg-primary-700/60 rounded-xl">
                  <p className="text-white text-sm font-semibold truncate">{displayName}</p>
                  <p className="text-gray-400 text-xs truncate mt-0.5">{user.email}</p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => { onNavigate('profile?tab=overview'); setMobileOpen(false); }}
                    className="py-2.5 px-3 bg-white/10 text-gray-200 text-xs font-bold rounded-xl flex items-center justify-center min-h-[44px] active:bg-white/15 cursor-pointer"
                  >
                    Fiókom
                  </button>
                  {!isTeacher && (
                    <button
                      onClick={() => { onNavigate('profile?tab=learning'); setMobileOpen(false); }}
                      className="py-2.5 px-3 bg-white/10 text-gray-200 text-xs font-bold rounded-xl flex items-center justify-center min-h-[44px] active:bg-white/15 cursor-pointer"
                    >
                      Tanulásom
                    </button>
                  )}
                  <button
                    onClick={() => { onNavigate('profile?tab=saved'); setMobileOpen(false); }}
                    className="py-2.5 px-3 bg-white/10 text-gray-200 text-xs font-bold rounded-xl flex items-center justify-center min-h-[44px] active:bg-white/15 cursor-pointer"
                  >
                    Mentéseim
                  </button>
                  <button
                    onClick={() => { onNavigate('profile?tab=settings'); setMobileOpen(false); }}
                    className="py-2.5 px-3 bg-white/10 text-gray-200 text-xs font-bold rounded-xl flex items-center justify-center min-h-[44px] active:bg-white/15 cursor-pointer"
                  >
                    Beállítások
                  </button>
                </div>
                {isAdmin && (
                  <button
                    onClick={() => { onNavigate('admin'); setMobileOpen(false); }}
                    className="w-full py-3 bg-accent/15 text-accent font-bold text-sm rounded-xl min-h-[48px] active:bg-accent/25"
                  >
                    Admin panel
                  </button>
                )}
                {isEditor && (
                  <button
                    onClick={() => { onNavigate('szerkeszto'); setMobileOpen(false); }}
                    className="w-full py-3 bg-purple-500/15 text-purple-300 font-bold text-sm rounded-xl min-h-[48px] active:bg-purple-500/25"
                  >
                    Szerkesztői panel
                  </button>
                )}
                {isStudent && (
                  <button
                    onClick={() => { onNavigate('profile?tab=overview'); setMobileOpen(false); }}
                    className="w-full py-3 bg-[#4165b4]/20 text-[#60a5fa] font-bold text-sm rounded-xl min-h-[48px] active:bg-[#4165b4]/30 flex items-center justify-center"
                  >
                    Tanuló panel
                  </button>
                )}
                {isPartner && (
                  <button
                    onClick={() => { onNavigate(isTeacher ? 'teacher' : 'partner'); setMobileOpen(false); }}
                    className="w-full py-3 bg-blue-500/15 text-blue-300 font-bold text-sm rounded-xl min-h-[48px] active:bg-blue-500/25 flex items-center justify-center"
                  >
                    {isTeacher ? 'Tanár panel' : 'Partner panel'}
                  </button>
                )}
                <button
                  onClick={handleSignOut}
                  className="w-full py-3 bg-red-500/15 text-red-300 font-medium text-sm rounded-xl min-h-[48px] active:bg-red-500/25"
                >
                  Kijelentkezés
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  onClick={() => { onNavigate('login'); setMobileOpen(false); }}
                  className="w-full py-3 border border-gray-500 text-gray-200 text-sm font-bold rounded-xl text-center min-h-[48px] active:bg-white/10"
                >
                  Bejelentkezés
                </button>
                <button
                  onClick={() => { onNavigate('register'); setMobileOpen(false); }}
                  className="w-full py-3 bg-accent hover:bg-accent-hover text-white text-sm font-extrabold rounded-xl text-center min-h-[48px] active:scale-95 transition-transform"
                >
                  Regisztráció
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
