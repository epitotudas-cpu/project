import { useState, useEffect, useMemo, Suspense, type ReactNode, type CSSProperties } from 'react';
import { onAuthStateChange } from '../lib/authClient';
import { getAuthDebugInfo, signOutAdmin, type AuthDebugInfo } from '../lib/authService';
import { useSiteSettings, getAdminScopeCssVars } from '../services/siteSettingsService';
import AdminSidebar, { ADMIN_FLAT_NAV_ITEMS, type AdminView } from './AdminSidebar';
import AdminHeader from './AdminHeader';
import AdminLogin from './AdminLogin';
import AccessDeniedPage from '../pages/AccessDeniedPage';
import { useAdminTheme } from './admin/adminTheme';
import ResponsivePanelBottomNav, { usePanelNavPreferences } from './ResponsivePanelBottomNav';

function AdminContentFallback() {
  const { cardBorder, skeletonBg } = useAdminTheme();
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-label="Oldal betöltése">
      <div style={{ borderColor: cardBorder }} className="et-admin-glass-hero border rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-3.5">
          <div style={{ backgroundColor: skeletonBg }} className="w-11 h-11 rounded-xl animate-pulse shrink-0" />
          <div className="space-y-2 flex-1 max-w-md">
            <div style={{ backgroundColor: skeletonBg }} className="h-5 w-48 rounded-lg animate-pulse" />
            <div style={{ backgroundColor: skeletonBg }} className="h-3.5 w-72 max-w-full rounded-lg animate-pulse" />
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ borderColor: cardBorder }} className="et-admin-glass border rounded-2xl p-5 space-y-3">
            <div style={{ backgroundColor: skeletonBg }} className="h-4 w-28 rounded animate-pulse" />
            <div style={{ backgroundColor: skeletonBg }} className="h-8 w-20 rounded animate-pulse" />
            <div style={{ backgroundColor: skeletonBg }} className="h-3 w-full rounded animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}

interface AdminLayoutProps {
  onNavigate: (page: string) => void;
  children: (
    view: AdminView,
    userEmail: string | null,
    onNavigateView: (view: AdminView, searchQuery?: string) => void,
    searchQuery?: string
  ) => ReactNode;
}

export default function AdminLayout({ onNavigate, children }: AdminLayoutProps) {
  const [authInfo, setAuthInfo] = useState<AuthDebugInfo | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [view, setView] = useState<AdminView>('dashboard');
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [navCustomizerOpen, setNavCustomizerOpen] = useState(false);
  const siteSettings = useSiteSettings();
  const navPrefs = usePanelNavPreferences(
    authInfo?.userId ?? null,
    'panel_nav_admin_v1',
    ADMIN_FLAT_NAV_ITEMS
  );

  const adminBg = siteSettings.adminBgColor || '#0A0A0A';
  const adminAccent = siteSettings.adminAccentColor || '#FFC400';
  const adminScopeVars = useMemo(
    () => getAdminScopeCssVars(siteSettings) as CSSProperties,
    [siteSettings]
  );

  const handleNavigateView = (nextView: AdminView, searchQuery?: string) => {
    setView(nextView);
    setActiveSearchQuery(searchQuery || '');
  };

  useEffect(() => {
    checkAuth();
    const { data: { subscription } } = onAuthStateChange(() => {
      checkAuth();
    });
    return () => subscription.unsubscribe();
  }, []);

  async function checkAuth() {
    const info = await getAuthDebugInfo();
    setAuthInfo(info);
    setAuthChecked(true);
  }

  async function handleSignOut() {
    await signOutAdmin();
    setAuthInfo(null);
  }

  if (!authChecked) {
    return (
      <div
        data-et-admin-scope="true"
        className="min-h-screen flex items-center justify-center"
        style={{ backgroundColor: adminBg, ...adminScopeVars }}
      >
        <div className="text-center">
          <div
            className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-r-transparent"
            style={{ borderColor: adminAccent, borderRightColor: 'transparent' }}
          />
          <p className="mt-4 text-gray-500 text-sm">Hitelesítés ellenőrzése...</p>
        </div>
      </div>
    );
  }

  if (!authInfo?.isAuthenticated) {
    return (
      <div
        data-et-admin-scope="true"
        style={{ backgroundColor: adminBg, ...adminScopeVars }}
        className="min-h-screen"
      >
        <AdminLogin onLoginSuccess={checkAuth} />
        <div className="text-center mt-4 px-4">
          <button
            onClick={() => onNavigate('home')}
            className="text-sm text-gray-500 hover:text-gray-400"
          >
            Vissza a főoldalra
          </button>
        </div>
      </div>
    );
  }

  if (!authInfo?.hasAdminRole) {
    return (
      <AccessDeniedPage
        userEmail={authInfo.userEmail}
        role={authInfo.role}
        onNavigateHome={() => onNavigate('home')}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div
      data-et-admin-scope="true"
      className={`min-h-screen ${navPrefs.preferences.tabletMode === 'desktop' ? 'md:flex' : 'lg:flex'} transition-colors duration-200`}
      style={{ backgroundColor: adminBg, ...adminScopeVars }}
    >
      <AdminSidebar
        activeView={view}
        onNavigateView={handleNavigateView}
        onNavigateHome={() => onNavigate('home')}
        mobileOpen={sidebarOpen}
        onCloseMobile={() => setSidebarOpen(false)}
        visibleOrderedIds={navPrefs.visibleItems.map((i) => i.id)}
        tabletDesktopMode={navPrefs.preferences.tabletMode === 'desktop'}
        onOpenNavCustomizer={() => setNavCustomizerOpen(true)}
        navReady={navPrefs.ready}
      />
      <div className="flex-1 flex flex-col min-w-0 min-h-screen overflow-x-clip">
        <AdminHeader
          userEmail={authInfo.userEmail}
          role={authInfo.role || 'user'}
          onSignOut={handleSignOut}
          onNavigateView={handleNavigateView}
          onOpenSidebar={() => setSidebarOpen(true)}
        />
        <main
          className={`flex-1 min-w-0 overflow-x-clip admin-scroll p-4 md:p-8 ${
            navPrefs.preferences.tabletMode === 'desktop' ? 'pb-24 md:pb-8' : 'pb-24 lg:pb-8'
          }`}
        >
          <Suspense fallback={<AdminContentFallback />}>
            <div key={view} className="et-admin-page-enter">
              {children(view, authInfo.userEmail, handleNavigateView, activeSearchQuery)}
            </div>
          </Suspense>
        </main>
      </div>
      <ResponsivePanelBottomNav
        panelTitle="Admin Panel"
        activeView={view}
        allOrderedItems={navPrefs.allOrderedItems}
        pinnedBottomItems={navPrefs.pinnedBottomItems}
        overflowItems={navPrefs.overflowItems}
        preferences={navPrefs.preferences}
        ready={navPrefs.ready}
        saving={navPrefs.saving}
        saveError={navPrefs.saveError}
        onSelectView={(id) => handleNavigateView(id as AdminView)}
        onNavigateHome={() => onNavigate('home')}
        onSignOut={handleSignOut}
        onSavePreferences={navPrefs.savePreferences}
        onResetPreferences={navPrefs.resetPreferences}
        customizerOpen={navCustomizerOpen}
        onCustomizerOpenChange={setNavCustomizerOpen}
      />
    </div>
  );
}
