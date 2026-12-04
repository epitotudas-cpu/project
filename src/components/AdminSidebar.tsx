import { LayoutDashboard, FileText, FolderTree, BookOpen, Library, Drill, Construction, HardHat, Hammer, BrickWall, Settings, Home, Users, CheckSquare, Shield, Building2, Megaphone, Activity, X, Briefcase, GraduationCap, MessageSquare } from 'lucide-react';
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

const NAV_GROUPS: NavGroup[] = [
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
      { id: 'articles', label: 'Hírek & Újdonságok', icon: FileText },
      { id: 'utmutatok', label: 'Kivitelezési útmutatók', icon: Construction },
      { id: 'learning', label: 'Tanulási Rendszer & Kvízek', icon: GraduationCap },
      { id: 'categories', label: 'Kategóriák', icon: FolderTree },
      { id: 'glossary', label: 'Szakmai Kislexikon', icon: BookOpen },
      { id: 'knowledge-hub', label: 'Munkavédelem & Szabványok', icon: HardHat },
      { id: 'tools', label: 'Eszközök & gépek enciklopédiája', icon: Drill },
      { id: 'books', label: 'Szakmai Könyvek', icon: Library },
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

export default function AdminSidebar({
  activeView,
  onNavigateView,
  onNavigateHome,
  mobileOpen,
  onCloseMobile,
}: AdminSidebarProps) {
  const siteSettings = useSiteSettings();
  const logoUrl = getDynamicImageUrl(siteSettings.logoUrl, '/logo.png', siteSettings.iconsUpdatedAt);
  const adminAccent = siteSettings.adminAccentColor || '#FFC400';
  const adminBg = siteSettings.adminBgColor || '#0A0A0A';

  const sidebarBg = adjustColorBrightness(adminBg, 2);
  const borderColor = adjustColorBrightness(adminBg, 12);
  const sidebarText = getContrastTextColor(sidebarBg);
  const sidebarMuted = `color-mix(in srgb, ${sidebarText} var(--et-muted-contrast, 62%), transparent)`;

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 lg:hidden"
          style={{ backdropFilter: 'blur(var(--et-glass-blur, 16px))' }}
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        style={{ backgroundColor: sidebarBg, borderColor }}
        className={`fixed lg:sticky top-0 left-0 z-50 lg:z-auto h-screen lg:h-screen w-72 lg:w-72 border-r flex flex-col flex-shrink-0 transition-all duration-200 lg:translate-x-0 ${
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

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto admin-scroll">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <h3 className="px-3 text-[10px] font-black tracking-widest uppercase opacity-75" style={{ color: sidebarMuted }}>
                {group.title}
              </h3>
              <div className="space-y-0.5">
                {group.items.map(({ id, label, icon: Icon }) => {
                  const active = activeView === id;
                  return (
                    <button
                      key={id}
                      onClick={() => {
                        onNavigateView(id);
                        onCloseMobile?.();
                      }}
                      style={
                        active
                          ? {
                              backgroundColor: `${adminAccent}1C`,
                              color: adminAccent,
                              borderLeftColor: adminAccent,
                              borderRadius: 'var(--et-radius-control, 12px)',
                            }
                          : {
                              color: sidebarMuted,
                              borderRadius: 'var(--et-radius-control, 12px)',
                            }
                      }
                      className={`et-focus-ring w-full flex items-center gap-3 px-3 py-2 text-xs font-semibold transition-all cursor-pointer text-left ${
                        active
                          ? 'font-bold border-l-2'
                          : 'hover:bg-white/5 hover:opacity-95'
                      }`}
                    >
                      <Icon size={15} style={active ? { color: adminAccent } : { color: sidebarMuted }} className="shrink-0" />
                      <span className="min-w-0 flex-1 text-left leading-snug break-words">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-3 py-4 border-t" style={{ borderColor }}>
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
