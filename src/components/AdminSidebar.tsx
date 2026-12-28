import { useState, useRef, useLayoutEffect, useEffect, useCallback, useMemo } from 'react';
import { LayoutDashboard, FileText, FolderTree, BookOpen, Library, Drill, Laptop, Construction, HardHat, Hammer, BrickWall, Settings, Home, Users, CheckSquare, Shield, Building2, Megaphone, Activity, X, Briefcase, GraduationCap, MessageSquare, ChevronDown, Calculator, SlidersHorizontal } from 'lucide-react';
import { useSiteSettings, adjustColorBrightness, getContrastTextColor, getDynamicImageUrl } from '../services/siteSettingsService';

export type AdminView =
  | 'dashboard'
  | 'articles'
  | 'utmutatok'
  | 'categories'
  | 'learning'
  | 'partner-learning'
  | 'glossary'
  | 'knowledge-hub'
  | 'materials'
  | 'trades'
  | 'books'
  | 'tools'
  | 'software'
  | 'calculators'
  | 'jobs'
  | 'courses'
  | 'users'
  | 'moderation'
  | 'roles'
  | 'partners'
  | 'ads'
  | 'support'
  | 'audit'
  | 'settings';

interface AdminSidebarProps {
  activeView: AdminView;
  onNavigateView: (view: AdminView) => void;
  onNavigateHome: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  visibleOrderedIds?: string[];
  tabletDesktopMode?: boolean;
  onOpenNavCustomizer?: () => void;
  navReady?: boolean;
}

interface NavItem {
  id: AdminView;
  label: string;
  icon: typeof LayoutDashboard;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: 'ADMIN',
    items: [
      { id: 'dashboard', label: 'Áttekintés', icon: LayoutDashboard },
      { id: 'moderation', label: 'Moderáció', icon: CheckSquare },
      { id: 'support', label: 'Editor Support', icon: MessageSquare },
    ],
  },
  {
    title: 'TARTALOM',
    items: [
      { id: 'articles', label: 'Hírek & Szakmai Cikkek', icon: FileText },
      { id: 'utmutatok', label: 'Kivitelezési útmutatók', icon: Construction },
      { id: 'learning', label: 'Tanulási Rendszer & Kvízek', icon: GraduationCap },
      { id: 'categories', label: 'Kategóriák', icon: FolderTree },
      { id: 'glossary', label: 'Szakmai Kislexikon', icon: BookOpen },
      { id: 'knowledge-hub', label: 'Munkavédelem & Szabványok', icon: HardHat },
      { id: 'tools', label: 'Eszközök & gépek enciklopédiája', icon: Drill },
      { id: 'software', label: 'Szoftverek', icon: Laptop },
      { id: 'books', label: 'Szakmai Könyvek', icon: Library },
      { id: 'calculators', label: 'Kalkulátorok', icon: Calculator },
    ],
  },
  {
    title: 'SZAKMÁK & KARRIER',
    items: [
      { id: 'trades', label: 'Építőipari Szakmák & Karrierútvonalak', icon: Hammer },
      { id: 'jobs', label: 'Állásajánlatok', icon: Briefcase },
    ],
  },
  {
    title: 'OKTATÁS',
    items: [
      { id: 'courses', label: 'Képzések & Tanfolyamok', icon: GraduationCap },
    ],
  },
  {
    title: 'PARTNEREK',
    items: [
      { id: 'partners', label: 'Partnerek & Jelentkezések', icon: Building2 },
      { id: 'partner-learning', label: 'Partneri Tananyagok', icon: BookOpen },
      { id: 'materials', label: 'Partneri termékek kezelése', icon: BrickWall },
    ],
  },
  {
    title: 'MARKETING',
    items: [
      { id: 'ads', label: 'Reklámok & Hirdetések', icon: Megaphone },
    ],
  },
  {
    title: 'FELHASZNÁLÓK',
    items: [
      { id: 'users', label: 'Felhasználók', icon: Users },
      { id: 'roles', label: 'Jogosultságok & Szerepkörök', icon: Shield },
    ],
  },
  {
    title: 'AUDIT',
    items: [
      { id: 'audit', label: 'Audit Napló', icon: Activity },
    ],
  },
  {
    title: 'BEÁLLÍTÁSOK',
    items: [
      { id: 'settings', label: 'Beállítások & Jogi Dokumentumok', icon: Settings },
    ],
  },
];

export const ADMIN_FLAT_NAV_ITEMS = NAV_GROUPS.flatMap((g) =>
  g.items.map((item) => ({ ...item, group: g.title }))
);

export default function AdminSidebar({
  activeView,
  onNavigateView,
  onNavigateHome,
  mobileOpen,
  onCloseMobile,
  visibleOrderedIds,
  tabletDesktopMode = false,
  onOpenNavCustomizer,
  navReady = true,
}: AdminSidebarProps) {
  const siteSettings = useSiteSettings();
  const logoUrl = getDynamicImageUrl(siteSettings.logoUrl, '/logo.png', siteSettings.iconsUpdatedAt);
  const adminAccent = siteSettings.adminAccentColor || '#FFC400';
  const adminBg = siteSettings.adminBgColor || '#0A0A0A';

  const sidebarBg = adjustColorBrightness(adminBg, 2);
  const borderColor = adjustColorBrightness(adminBg, 12);
  const sidebarText = getContrastTextColor(sidebarBg);
  const sidebarMuted = `color-mix(in srgb, ${sidebarText} var(--et-muted-contrast, 62%), transparent)`;
  const isLightSidebar = sidebarText === '#000000';
  const hoverItemBg = isLightSidebar ? 'hover:bg-black/[0.06]' : 'hover:bg-white/[0.06]';

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const navRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Map<AdminView, HTMLButtonElement>>(new Map());
  const [indicator, setIndicator] = useState<{ top: number; left: number; width: number; height: number; visible: boolean }>({
    top: 0,
    left: 0,
    width: 0,
    height: 0,
    visible: false,
  });

  // Ensure group containing activeView stays expanded
  useEffect(() => {
    const activeGroup = NAV_GROUPS.find((g) => g.items.some((item) => item.id === activeView));
    if (activeGroup) {
      setCollapsedGroups((prev) => (prev[activeGroup.title] ? { ...prev, [activeGroup.title]: false } : prev));
    }
  }, [activeView]);

  const measureIndicator = useCallback(() => {
    const navEl = navRef.current;
    const activeBtn = itemRefs.current.get(activeView);
    if (!navEl || !activeBtn) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const activeGroup = NAV_GROUPS.find((g) => g.items.some((item) => item.id === activeView));
    if (activeGroup && collapsedGroups[activeGroup.title]) {
      setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }
    const navRect = navEl.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (btnRect.height === 0) return;
    setIndicator({
      top: btnRect.top - navRect.top + navEl.scrollTop,
      left: btnRect.left - navRect.left,
      width: btnRect.width,
      height: btnRect.height,
      visible: true,
    });
  }, [activeView, collapsedGroups]);

  const orderedPersonalizedItems = useMemo(() => {
    if (!visibleOrderedIds) return null;
    const byId = new Map(ADMIN_FLAT_NAV_ITEMS.map((item) => [item.id as string, item]));
    return visibleOrderedIds
      .map((id) => byId.get(id))
      .filter((item): item is (typeof ADMIN_FLAT_NAV_ITEMS)[number] => Boolean(item));
  }, [visibleOrderedIds]);

  useLayoutEffect(() => {
    measureIndicator();
  }, [measureIndicator, mobileOpen, orderedPersonalizedItems, navReady]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureIndicator());
    ro.observe(navEl);
    return () => ro.disconnect();
  }, [measureIndicator]);

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className={`fixed inset-0 z-40 bg-black/70 ${tabletDesktopMode ? 'md:hidden' : 'lg:hidden'}`}
          style={{ backdropFilter: 'blur(var(--et-glass-blur, 16px))' }}
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        style={{ backgroundColor: sidebarBg, borderColor }}
        className={`fixed ${tabletDesktopMode ? 'md:sticky md:translate-x-0' : 'lg:sticky lg:translate-x-0'} top-0 left-0 z-50 ${tabletDesktopMode ? 'md:z-auto' : 'lg:z-auto'} h-screen w-72 border-r flex flex-col flex-shrink-0 transition-all duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor }}>
          <div className="flex items-center gap-2.5 overflow-hidden">
            <img
              src={logoUrl}
              alt={`${siteSettings.siteTitle || 'ÉpítőTudás'} logó`}
              className="h-8 max-h-8 max-w-[140px] w-auto object-contain shrink-0"
              onError={(e) => {
                (e.target as HTMLImageElement).src = '/logo.png';
              }}
            />
            <div className="min-w-0">
              <h2 className="text-xs font-black uppercase tracking-wider truncate" style={{ color: adminAccent }}>
                Admin
              </h2>
              <p className="text-[10px] truncate" style={{ color: sidebarMuted }}>Panel</p>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            style={{ color: sidebarMuted }}
            className="et-focus-ring lg:hidden p-1.5 hover:bg-white/10 rounded-md transition-colors shrink-0"
            aria-label="Menü bezárása"
          >
            <X size={18} />
          </button>
        </div>

        <nav ref={navRef} className="relative flex-1 px-3 py-4 space-y-4 overflow-y-auto admin-scroll">
          {/* Shared sliding active highlight + curved left accent border */}
          <div
            aria-hidden="true"
            className="et-admin-nav-indicator pointer-events-none absolute top-0 left-0 border-l-2"
            style={{
              transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
              width: `${indicator.width}px`,
              height: `${indicator.height}px`,
              opacity: indicator.visible ? 1 : 0,
              backgroundColor: `${adminAccent}1C`,
              borderLeftColor: adminAccent,
              borderRadius: 'var(--et-radius-control, 12px)',
            }}
          />

          {!navReady ? (
            <div className="relative z-10 space-y-2 px-1">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div key={idx} className="h-9 rounded-xl bg-white/[0.06] animate-pulse" />
              ))}
            </div>
          ) : orderedPersonalizedItems ? (
            <div className="relative z-10 space-y-0.5">
              {orderedPersonalizedItems.map(({ id, label, icon: Icon }) => {
                const active = activeView === id;
                return (
                  <button
                    key={id}
                    ref={(el) => {
                      if (el) itemRefs.current.set(id, el);
                      else itemRefs.current.delete(id);
                    }}
                    type="button"
                    onClick={() => {
                      onNavigateView(id);
                      onCloseMobile?.();
                    }}
                    style={{
                      color: active ? adminAccent : sidebarMuted,
                      borderRadius: 'var(--et-radius-control, 12px)',
                    }}
                    className={`et-focus-ring w-full flex items-center gap-3 px-3 py-2 text-xs transition-colors duration-150 motion-reduce:transition-none cursor-pointer text-left ${
                      active
                        ? 'font-bold'
                        : `font-semibold ${hoverItemBg} hover:opacity-95`
                    }`}
                  >
                    <Icon
                      size={15}
                      style={{ color: active ? adminAccent : sidebarMuted }}
                      className="shrink-0 transition-colors duration-150 motion-reduce:transition-none"
                    />
                    <span className="min-w-0 flex-1 text-left leading-snug break-words">{label}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            NAV_GROUPS.map((group) => {
            const isCollapsed = !!collapsedGroups[group.title];
            const hasActive = group.items.some((item) => item.id === activeView);
            return (
              <div key={group.title} className="relative z-10 space-y-1">
                <button
                  type="button"
                  onClick={() => setCollapsedGroups((prev) => ({ ...prev, [group.title]: !isCollapsed }))}
                  aria-expanded={!isCollapsed}
                  className="et-focus-ring w-full px-3 py-1 flex items-center justify-between text-left rounded-md transition-colors hover:opacity-100 cursor-pointer group"
                >
                  <span
                    className="text-[10px] font-black tracking-widest uppercase transition-colors"
                    style={{ color: hasActive ? sidebarText : sidebarMuted, opacity: hasActive ? 0.9 : 0.72 }}
                  >
                    {group.title}
                  </span>
                  <ChevronDown
                    size={12}
                    style={{ color: sidebarMuted }}
                    className={`transition-transform duration-200 motion-reduce:transition-none opacity-70 group-hover:opacity-100 ${
                      isCollapsed ? '-rotate-90' : 'rotate-0'
                    }`}
                  />
                </button>
                <div
                  className="et-nav-accordion"
                  data-open={isCollapsed ? 'false' : 'true'}
                  onTransitionEnd={measureIndicator}
                >
                  <div className="et-nav-accordion-inner space-y-0.5">
                    {group.items.map(({ id, label, icon: Icon }) => {
                      const active = activeView === id;
                      return (
                        <button
                          key={id}
                          ref={(el) => {
                            if (el) itemRefs.current.set(id, el);
                            else itemRefs.current.delete(id);
                          }}
                          type="button"
                          onClick={() => {
                            onNavigateView(id);
                            onCloseMobile?.();
                          }}
                          style={{
                            color: active ? adminAccent : sidebarMuted,
                            borderRadius: 'var(--et-radius-control, 12px)',
                          }}
                          className={`et-focus-ring w-full flex items-center gap-3 px-3 py-2 text-xs transition-colors duration-150 motion-reduce:transition-none cursor-pointer text-left ${
                            active
                              ? 'font-bold'
                              : `font-semibold ${hoverItemBg} hover:opacity-95`
                          }`}
                        >
                          <Icon
                            size={15}
                            style={{ color: active ? adminAccent : sidebarMuted }}
                            className="shrink-0 transition-colors duration-150 motion-reduce:transition-none"
                          />
                          <span className="min-w-0 flex-1 text-left leading-snug break-words">{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
            })
          )}
        </nav>

        <div className="px-3 py-4 border-t space-y-1.5" style={{ borderColor }}>
          {onOpenNavCustomizer && (
            <button
              type="button"
              onClick={() => {
                onCloseMobile?.();
                onOpenNavCustomizer();
              }}
              style={{ color: sidebarMuted, borderRadius: 'var(--et-radius-control, 12px)' }}
              className="et-focus-ring w-full flex items-center gap-3 px-3 py-2 text-xs font-semibold hover:bg-white/5 transition-colors cursor-pointer"
            >
              <SlidersHorizontal size={15} style={{ color: sidebarMuted }} />
              Navigáció testreszabása
            </button>
          )}
          <button
            onClick={onNavigateHome}
            style={{ color: sidebarMuted, borderRadius: 'var(--et-radius-control, 12px)' }}
            className="et-focus-ring w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium hover:bg-white/5 transition-colors"
          >
            <Home size={16} style={{ color: sidebarMuted }} />
            Vissza a főoldalra
          </button>
        </div>
      </aside>
    </>
  );
}
