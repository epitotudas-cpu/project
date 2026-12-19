import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import AccessDeniedPage from '../pages/AccessDeniedPage';
import { canAccessPartnerPanel } from '../lib/permissions';
import { canRoleAccessModule } from '../services/permissionService';
import ResponsivePanelBottomNav, { usePanelNavPreferences } from './ResponsivePanelBottomNav';
import {
  LayoutDashboard,
  Building2,
  Tag,
  Drill,
  BrickWall,
  BarChart3,
  Home,
  LogOut,
  Briefcase,
  X,
  CheckCircle2,
  GraduationCap,
  Users,
  BookOpen,
  Layers,
  CheckSquare,
  FileCheck,
  TrendingUp,
  User,
  FileText,
  FolderTree,
  SlidersHorizontal,
} from 'lucide-react';

export type PartnerView =
  | 'dashboard'
  | 'classes'
  | 'students'
  | 'materials'
  | 'package_builder'
  | 'assigned_materials'
  | 'tests'
  | 'progress'
  | 'settings'
  | 'partner_profile'
  | 'partner_offers'
  | 'partner_products'
  | 'partner_articles'
  | 'partner_learning'
  | 'categories'
  | 'catalog'
  | 'partner_stats';

import type { LucideIcon } from 'lucide-react';

interface PartnerLayoutProps {
  onNavigate: (page: string) => void;
  activeView: PartnerView;
  onNavigateView: (view: PartnerView) => void;
  memberRole?: string | null;
  isSchoolCategory?: boolean;
  children: React.ReactNode;
}

const PARTNER_NAV_ITEMS: Array<{ id: PartnerView; moduleId: string; label: string; icon: LucideIcon }> = [
  { id: 'dashboard', moduleId: 'partner_profile', label: 'Partner Áttekintés', icon: LayoutDashboard },
  { id: 'partner_profile', moduleId: 'partner_profile', label: 'Saját Partnerprofil', icon: Building2 },
  { id: 'partner_offers', moduleId: 'partner_offers', label: 'Saját Ajánlatok & Akciók', icon: Tag },
  { id: 'partner_products', moduleId: 'partner_products', label: 'Termékek & Anyagok', icon: BrickWall },
  { id: 'partner_articles', moduleId: 'articles', label: 'Szakmai Cikkek & Útmutatók', icon: FileText },
  { id: 'partner_learning', moduleId: 'learning', label: 'Oktatási Anyagok & Tesztek', icon: GraduationCap },
  { id: 'categories', moduleId: 'categories', label: 'Kategóriák', icon: FolderTree },
  { id: 'catalog', moduleId: 'catalog', label: 'Eszközök & gépek enciklopédiája', icon: Drill },
  { id: 'partner_stats', moduleId: 'partner_stats', label: 'Statisztikák & Teljesítmény', icon: BarChart3 },
];

export default function PartnerLayout({
  onNavigate,
  activeView,
  onNavigateView,
  memberRole,
  isSchoolCategory = false,
  children,
}: PartnerLayoutProps) {
  const { user, profile, loading, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navCustomizerOpen, setNavCustomizerOpen] = useState(false);
  const [checkingMembership, setCheckingMembership] = useState(false);
  const [hasPartnerMembership, setHasPartnerMembership] = useState(false);

  const isSimpleMemberRole = memberRole === 'member';
  const isRestrictedPartnerMember = isSimpleMemberRole && hasPartnerMembership;

  const role = profile?.role || 'partner';
  const isTeacher = memberRole === 'instructor' || profile?.role === 'teacher';
  const isSchoolAdmin =
    Boolean(isSchoolCategory) &&
    ['owner', 'admin', 'school_admin', 'partner_admin'].includes(memberRole || '');

  const availableNavItems = useMemo(() => {
    const teacherNavItems: Array<{ id: PartnerView; moduleId: string; label: string; icon: LucideIcon }> = [
      { id: 'dashboard', moduleId: 'partner_profile', label: 'Áttekintés', icon: LayoutDashboard },
      { id: 'classes', moduleId: 'partner_profile', label: 'Osztályaim', icon: GraduationCap },
      { id: 'students', moduleId: 'partner_profile', label: 'Tanulóim', icon: Users },
      { id: 'materials', moduleId: 'learning', label: 'Tananyagok', icon: BookOpen },
      { id: 'categories', moduleId: 'categories', label: 'Kategóriák', icon: FolderTree },
      { id: 'package_builder', moduleId: 'learning', label: 'Tananyag összeállítása', icon: Layers },
      { id: 'assigned_materials', moduleId: 'learning', label: 'Kiosztott tananyagok', icon: CheckSquare },
      { id: 'tests', moduleId: 'learning', label: 'Tesztek', icon: FileCheck },
      { id: 'partner_learning', moduleId: 'learning', label: 'Oktatási Anyagok & Tesztek', icon: GraduationCap },
      { id: 'progress', moduleId: 'partner_stats', label: 'Előrehaladás', icon: TrendingUp },
      { id: 'settings', moduleId: 'partner_profile', label: 'Saját beállítások', icon: User },
    ];
    const teacherPermissionRole = profile?.role === 'admin' ? 'admin' : 'teacher';
    const schoolPermissionRole = profile?.role === 'admin' ? 'admin' : 'school';

    if (isRestrictedPartnerMember) {
      return PARTNER_NAV_ITEMS.filter((item) => item.id === 'partner_learning');
    }
    if (isTeacher) {
      return teacherNavItems.filter((item) =>
        item.id === 'dashboard' || item.id === 'partner_learning'
          ? true
          : canRoleAccessModule(teacherPermissionRole, item.moduleId)
      );
    }
    return PARTNER_NAV_ITEMS.map((item) => {
      if (item.id === 'dashboard') {
        return {
          ...item,
          label: isSchoolAdmin ? 'Iskolai Áttekintés' : 'Partner Áttekintés',
          icon: isSchoolAdmin ? LayoutDashboard : Building2,
        };
      }
      if (item.id === 'partner_profile' && isSchoolAdmin) {
        return {
          ...item,
          label: 'Iskola Adatai & Tanárok',
        };
      }
      return item;
    }).filter((item) => {
      if (isSchoolAdmin) {
        return (
          item.id === 'dashboard' ||
          item.id === 'partner_profile' ||
          item.id === 'partner_learning' ||
          (item.id === 'categories' && canRoleAccessModule(schoolPermissionRole, item.moduleId))
        );
      }
      if (item.id === 'dashboard' || item.id === 'partner_learning') return true;
      return canRoleAccessModule(role, item.moduleId);
    });
  }, [isRestrictedPartnerMember, isTeacher, isSchoolAdmin, profile?.role, role]);

  const navPrefs = usePanelNavPreferences(
    user?.id ?? null,
    'panel_nav_partner_v1',
    availableNavItems
  );
  const tabletDesktopMode = navPrefs.preferences.tabletMode === 'desktop';

  useEffect(() => {
    if (!isSimpleMemberRole || !user?.id) {
      setCheckingMembership(false);
      setHasPartnerMembership(false);
      return;
    }

    let active = true;
    setCheckingMembership(true);

    void supabase
      .from('partner_users')
      .select('partner_id')
      .eq('user_id', user.id)
      .limit(1)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        setHasPartnerMembership(Boolean(!error && data?.partner_id));
        setCheckingMembership(false);
      });

    return () => {
      active = false;
    };
  }, [isSimpleMemberRole, user?.id]);

  useEffect(() => {
    if (isRestrictedPartnerMember && activeView === 'dashboard') {
      onNavigateView('partner_learning');
    }
  }, [isRestrictedPartnerMember, activeView, onNavigateView]);

  if (loading || (isSimpleMemberRole && checkingMembership)) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-blue-500 border-r-transparent" />
      </div>
    );
  }

  // Security guard check
  if (!user && !profile) {
    return (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 text-center">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 max-w-md w-full shadow-2xl space-y-4">
          <div className="w-12 h-12 bg-blue-500/10 border border-blue-500/30 rounded-full flex items-center justify-center mx-auto text-blue-400">
            <Briefcase className="w-6 h-6" />
          </div>
          <h2 className="text-xl font-bold text-white">Partneri Bejelentkezés Szükséges</h2>
          <p className="text-slate-400 text-xs leading-relaxed">
            A partneri panel megtekintéséhez kérjük, jelentkezzen be partneri fiókjával.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => onNavigate('login')}
              className="flex-1 py-2.5 px-4 bg-blue-500 hover:bg-blue-400 text-white font-bold rounded-xl text-xs transition-colors"
            >
              Bejelentkezés
            </button>
            <button
              onClick={() => onNavigate('home')}
              className="flex-1 py-2.5 px-4 bg-slate-800 hover:bg-slate-700 text-slate-300 font-medium rounded-xl text-xs transition-colors border border-slate-700"
            >
              Főoldal
            </button>
          </div>
        </div>
      </div>
    );
  }

  const hasStandardPanelAccess = canAccessPartnerPanel(profile, memberRole, user?.user_metadata);

  if (isRestrictedPartnerMember && activeView === 'dashboard') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-blue-500 border-r-transparent" />
      </div>
    );
  }

  const isRestrictedMemberLearningView =
    isRestrictedPartnerMember && activeView === 'partner_learning';

  if (!hasStandardPanelAccess && !isRestrictedMemberLearningView) {
    return (
      <AccessDeniedPage
        userEmail={profile?.email || user?.email || null}
        role={profile?.role || null}
        onNavigateHome={() => onNavigate('home')}
        onSignOut={signOut}
      />
    );
  }

  const sidebarTitle = isTeacher
    ? 'Tanár panel'
    : isSchoolAdmin
    ? 'Iskola panel'
    : 'Partner panel';

  const userBadgeRole = profile?.role === 'admin'
    ? 'Adminisztrátor'
    : isTeacher
    ? 'Oktató / Tanár'
    : isSchoolAdmin
    ? 'Iskolai Adminisztrátor'
    : 'Partner';

  const handleSelectView = (viewId: PartnerView) => {
    if (viewId === 'settings') {
      onNavigate('profile');
    } else {
      onNavigateView(viewId);
    }
  };

  return (
    <div className={`min-h-screen bg-slate-950 text-slate-100 flex flex-col ${tabletDesktopMode ? 'md:flex-row' : 'lg:flex-row'}`}>
      {/* Mobile / Tablet-Desktop Backdrop */}
      {mobileOpen && (
        <div
          className={`fixed inset-0 bg-black/75 z-40 ${tabletDesktopMode ? 'md:hidden' : 'lg:hidden'} backdrop-blur-sm transition-opacity`}
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed ${tabletDesktopMode ? 'md:sticky md:translate-x-0' : 'lg:sticky lg:translate-x-0'} top-0 left-0 z-50 h-screen w-72 max-w-[85vw] bg-slate-900 border-r border-blue-500/20 flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand */}
        <div className="p-4 sm:p-6 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-400">
              <Briefcase className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-bold text-white text-base tracking-tight">{sidebarTitle}</h1>
              <p className="text-xs text-blue-400 font-medium">ÉpítőTudás Szervezeti Rendszer</p>
            </div>
          </div>

          <button
            onClick={() => setMobileOpen(false)}
            className="md:hidden p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Nav Items */}
        <nav className="flex-1 p-3 sm:p-4 space-y-1.5 overflow-y-auto">
          <div className="px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {isTeacher ? 'Tanári Funkciók' : isSchoolAdmin ? 'Intézményi Funkciók' : 'Partner Funkciók'}
          </div>

          {!navPrefs.ready ? (
            <div className="space-y-2 px-1">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-10 rounded-xl bg-slate-800/70 animate-pulse" />
              ))}
            </div>
          ) : (
            navPrefs.visibleItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    handleSelectView(item.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-xs font-semibold transition-all ${
                    isActive
                      ? 'bg-blue-500/15 border border-blue-500/40 text-blue-400 shadow-md'
                      : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })
          )}
        </nav>

        {/* User Info & Footer */}
        <div className="p-3 sm:p-4 border-t border-slate-800 space-y-3 bg-slate-900/60">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              setNavCustomizerOpen(true);
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-slate-800/80 hover:bg-slate-800 text-slate-300 text-xs font-semibold rounded-xl border border-slate-700/70 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#5CE1E6]" />
            Navigáció testreszabása
          </button>
          <div className="px-3 py-2 bg-slate-950/60 rounded-xl border border-slate-800/80 text-xs">
            <span className="text-slate-400 block truncate">{profile?.email}</span>
            <div className="flex items-center gap-1.5 mt-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-blue-400 font-bold uppercase text-[10px] tracking-wider">
                {userBadgeRole}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onNavigate('home')}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-xl transition-colors"
            >
              <Home className="w-3.5 h-3.5" />
              Főoldal
            </button>
            <button
              onClick={() => signOut()}
              className="p-2 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 text-xs rounded-xl transition-colors shrink-0"
              title="Kijelentkezés"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-x-hidden">
        {/* Mobile Header */}
        <header className={`${tabletDesktopMode ? 'md:hidden' : 'lg:hidden'} sticky top-0 z-30 bg-slate-900/95 border-b border-slate-800 p-3 sm:p-4 flex items-center justify-between backdrop-blur-md`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="min-w-0">
              <span className="font-extrabold text-white text-xs sm:text-sm block truncate">{sidebarTitle}</span>
              <span className="text-[10px] text-blue-400 font-bold block truncate">
                {availableNavItems.find((i) => i.id === activeView)?.label || 'Vezérlőpult'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => onNavigate('home')}
              className="p-2 text-slate-300 hover:text-white bg-slate-800/80 rounded-xl border border-slate-700/80 transition-colors text-xs font-medium flex items-center gap-1"
              title="Főoldal"
            >
              <Home className="w-4 h-4" />
            </button>
            <button
              onClick={() => signOut()}
              className="p-2 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/40 rounded-xl text-xs transition-colors"
              title="Kijelentkezés"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Top Navbar */}
        <header className={`hidden ${tabletDesktopMode ? 'md:flex' : 'lg:flex'} bg-slate-900/80 border-b border-slate-800 px-8 py-4 items-center justify-between backdrop-blur-md`}>
          <div className="flex items-center gap-3">
            <Briefcase className="w-5 h-5 text-blue-400" />
            <h2 className="text-sm font-bold text-white tracking-tight">{sidebarTitle}</h2>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-400">
            <span>Aktív fiók: <strong className="text-blue-400">{profile?.role}</strong></span>
          </div>
        </header>

        {/* Main Body */}
        <main className={`flex-1 p-3 sm:p-6 md:p-8 max-w-7xl w-full mx-auto space-y-6 sm:space-y-8 min-w-0 overflow-x-hidden ${tabletDesktopMode ? 'pb-24 md:pb-8' : 'pb-24 lg:pb-8'}`}>
          {children}
        </main>
      </div>
      <ResponsivePanelBottomNav
        panelTitle={sidebarTitle}
        activeView={activeView}
        allOrderedItems={navPrefs.allOrderedItems}
        pinnedBottomItems={navPrefs.pinnedBottomItems}
        overflowItems={navPrefs.overflowItems}
        preferences={navPrefs.preferences}
        ready={navPrefs.ready}
        saving={navPrefs.saving}
        saveError={navPrefs.saveError}
        onSelectView={(id) => handleSelectView(id as PartnerView)}
        onNavigateHome={() => onNavigate('home')}
        onSignOut={signOut}
        onSavePreferences={navPrefs.savePreferences}
        onResetPreferences={navPrefs.resetPreferences}
        customizerOpen={navCustomizerOpen}
        onCustomizerOpenChange={setNavCustomizerOpen}
      />
    </div>
  );
}
