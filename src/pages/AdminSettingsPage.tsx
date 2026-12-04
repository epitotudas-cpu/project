import { useState, type CSSProperties } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Palette,
  Compass,
  Megaphone,
  ShieldAlert,
  Save,
  CheckCircle2,
  Image as ImageIcon,
  RotateCcw,
  Building,
  Mail,
  Phone,
  MapPin,
  Globe,
  ShieldCheck,
  FileText,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Upload,
  Info,
  AlertCircle,
  Eye,
  EyeOff,
  Edit3,
  ChevronRight,
  ChevronDown,
  Calculator,
  Shield,
  Target,
  Share2,
  AlertTriangle,
  Smartphone,
  AppWindow,
  FileCode,
  Copy,
  Send,
  Check,
  ArrowLeft,
  Search,
  X,
  SlidersHorizontal,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  getSiteSettings,
  saveSiteSettings,
  applySiteSettings,
  adjustColorBrightness,
  getContrastTextColor,
  useSiteSettings,
  generateManifestJson,
  generateRobotsTxt,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_VISUAL_EFFECTS,
  VISUAL_EFFECT_BOUNDS,
  DEFAULT_ADMIN_DESIGN,
  ADMIN_DESIGN_BOUNDS,
  getAdminScopeCssVars,
  normalizeVisualEffects,
  normalizeAdminDesign,
  type SiteSettings,
  type SavedColorSwatch,
  type VisualEffectsSettings,
  type AdminDesignSettings,
} from '../services/siteSettingsService';
import {
  getImpressumData,
  saveImpressumData,
  DEFAULT_IMPRESSUM_DATA,
  type ImpressumData,
} from '../services/impressumService';
import {
  getHeroState,
  saveHeroState,
  type HeroState,
  type HeroImage,
  type HeroRotationMode,
  DEFAULT_HERO_IMAGES,
  DEFAULT_HERO_CONFIG,
} from '../services/heroImageService';
import {
  useNavigationItems,
  saveNavItems,
  DEFAULT_NAV_ITEMS,
  type MenuItem,
} from '../services/navigationService';
import {
  getCalculatorConfig,
  saveCalculatorConfig,
  DEFAULT_CALCULATOR_CONFIG,
  type CalculatorConfig,
} from '../services/calculatorConfigService';
import {
  getLegalDocs,
  saveLegalDocs,
  DEFAULT_LEGAL_DOCS,
  type LegalDocsData,
} from '../services/legalDocService';
import {
  getAboutSettings,
  saveAboutSettings,
  DEFAULT_ABOUT_SETTINGS,
  type AboutSettings,
} from '../services/aboutService';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';
import { copyTextToClipboard } from '../lib/clipboard';

interface AdminSettingsPageProps {
  onNavigate?: (page: string) => void;
}

const PRESET_PALETTES = [
  { name: 'Építkezős Klasszikus (Arany/Sárga)', primary: '#FFC400', previewBg: '#FFC400' },
  { name: 'Ipari Kék (Professional Blue)', primary: '#2563EB', previewBg: '#2563EB' },
  { name: 'Sötét Építész (Modern Architecture)', primary: '#0B0F19', previewBg: '#3B82F6' },
  { name: 'Munkavédelmi Smaragdzöld', primary: '#059669', previewBg: '#059669' },
];

const PRESET_ADMIN_ACCENTS = [
  { name: 'Építkezős Arany', color: '#FFC400' },
  { name: 'Elektromos Kék', color: '#3B82F6' },
  { name: 'Munkavédelmi Zöld', color: '#10B981' },
  { name: 'Ibolya Lila', color: '#8B5CF6' },
  { name: 'Korall Piros', color: '#EF4444' },
  { name: 'Szakmai Narancs', color: '#F97316' },
];

const PRESET_ADMIN_BACKGROUNDS = [
  { name: 'Sötét Fekete (Klasszikus)', color: '#0A0A0A' },
  { name: 'Éjféli Mélykék', color: '#0F172A' },
  { name: 'Grafitszürke', color: '#18181B' },
  { name: 'Sötét Smaragdzöld', color: '#064E3B' },
  { name: 'Csokoládé Barna', color: '#1C1917' },
];

const PRESET_ADMIN_CARD_BGS = [
  { name: 'Grafitsötét (Klasszikus)', color: '#111111' },
  { name: 'Sötét Fekete', color: '#0D0D0D' },
  { name: 'Éjféli Kék', color: '#1E293B' },
  { name: 'Sötét Szürke', color: '#1F2937' },
  { name: 'Mély Smaragdzöld', color: '#064E3B' },
  { name: 'Csokoládé Barna', color: '#262626' },
];

const PRESET_ADMIN_CARD_HIGHLIGHTS = [
  { name: 'Arany Sárga', color: '#FFC400' },
  { name: 'Elektromos Kék', color: '#3B82F6' },
  { name: 'Smaragdzöld', color: '#10B981' },
  { name: 'Ibolya Lila', color: '#8B5CF6' },
  { name: 'Korall Piros', color: '#EF4444' },
  { name: 'Szakmai Narancs', color: '#F97316' },
  { name: 'Neon Pink', color: '#EC4899' },
];

export type SettingsCategoryKey =
  | 'overview'
  | 'general'
  | 'seo_robots'
  | 'design'
  | 'hero'
  | 'navigation'
  | 'impressum'
  | 'about'
  | 'legal'
  | 'calculators'
  | 'ads'
  | 'icons_sharing'
  | 'smtp'
  | 'system';

export interface SettingsCardDef {
  key: SettingsCategoryKey;
  title: string;
  description: string;
  icon: LucideIcon;
}

const SETTINGS_CARDS: SettingsCardDef[] = [
  {
    key: 'general',
    title: 'Alapértelmezett',
    description: 'A webhely alapvető adatai, általános konfiguráció és globális működés.',
    icon: Globe,
  },
  {
    key: 'seo_robots',
    title: 'SEO & Robots.txt (AI Opt-out)',
    description: 'Robots.txt szabályok, Google-Extended automatizált lekérdezés és AI robotok ki/be kapcsolása.',
    icon: Search,
  },
  {
    key: 'design',
    title: 'Arculat & Színek',
    description: 'Logó, márkaszínek, betűtípusok és az oldal vizuális megjelenése.',
    icon: Palette,
  },
  {
    key: 'hero',
    title: 'Főoldali Hero Képek',
    description: 'A főoldali kiemelt képek, képváltás, időzítés és megjelenési opciók kezelése.',
    icon: ImageIcon,
  },
  {
    key: 'navigation',
    title: 'Navigáció & Menü',
    description: 'Főmenük, almenük, menüpontok, sorrend, aktív állapotok és megjelenő feliratok kezelése.',
    icon: Compass,
  },
  {
    key: 'impressum',
    title: 'Impresszum & Kapcsolat',
    description: 'Cégadatok, kapcsolati információk, impresszum és megjelenő elérhetőségek.',
    icon: Building,
  },
  {
    key: 'about',
    title: 'Rólunk Oldal',
    description: 'A küldetés, bemutatkozó szövegek, csapat- vagy céges információk kezelése.',
    icon: FileText,
  },
  {
    key: 'legal',
    title: 'Jogi Szövegek',
    description: 'Adatkezelés, ÁSZF, cookie tájékoztató és egyéb jogi oldalak tartalma.',
    icon: ShieldCheck,
  },
  {
    key: 'calculators',
    title: 'Kalkulátor Árak',
    description: 'A kalkulátorok árazása, csomagok, jogosultságok és kapcsolódó beállítások.',
    icon: Calculator,
  },
  {
    key: 'ads',
    title: 'Reklámok & Ajánlatok',
    description: 'Hirdetési helyek, bannerek, partneri ajánlatok, kampányok és megjelenési szabályok.',
    icon: Megaphone,
  },
  {
    key: 'icons_sharing',
    title: 'Webhely ikonok & Megosztás',
    description: 'Favicon, közösségi megosztási képek, Open Graph és böngészőikonok.',
    icon: Share2,
  },
  {
    key: 'smtp',
    title: 'E-mail & SMTP (Resend)',
    description: 'Feladó adatok, e-mail sablonok, értesítések és küldési konfiguráció.',
    icon: Mail,
  },
  {
    key: 'system',
    title: 'Rendszer & Biztonság',
    description: 'Karbantartási mód, rendszeradatok, biztonsági beállítások és audit információk.',
    icon: ShieldAlert,
  },
];

type DynamicColorTargetKey =
  | 'primaryColor'
  | 'adminAccentColor'
  | 'adminBgColor'
  | 'adminCardBgColor'
  | 'adminCardHighlightColor';

const DYNAMIC_COLOR_TARGETS: Array<{
  key: DynamicColorTargetKey;
  label: string;
  fallback: string;
}> = [
  { key: 'primaryColor', label: 'Elsődleges', fallback: '#F59E0B' },
  { key: 'adminAccentColor', label: 'Admin kiemelés', fallback: '#FFC400' },
  { key: 'adminBgColor', label: 'Admin háttér', fallback: '#0A0A0A' },
  { key: 'adminCardBgColor', label: 'Admin csempe', fallback: '#111111' },
  { key: 'adminCardHighlightColor', label: 'Kártya kiemelés', fallback: '#FFC400' },
];

const KNOB_MIN_LIGHTNESS = 5;
const KNOB_MAX_LIGHTNESS = 95;

function parseHexToHsl(rawHex: string, fallbackHex = '#3B82F6'): { h: number; s: number; l: number; hex: string } {
  const clean = rawHex.trim();
  const normalized = /^#[0-9a-fA-F]{6}$/.test(clean)
    ? clean.toUpperCase()
    : /^#[0-9a-fA-F]{3}$/.test(clean)
      ? `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`.toUpperCase()
      : fallbackHex.toUpperCase();

  const r = parseInt(normalized.slice(1, 3), 16) / 255;
  const g = parseInt(normalized.slice(3, 5), 16) / 255;
  const b = parseInt(normalized.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return {
    h: Math.round(h * 360),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
    hex: normalized,
  };
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const light = Math.max(0, Math.min(100, l)) / 100;

  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = light - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0');
  };

  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

export default function AdminSettingsPage({ onNavigate }: AdminSettingsPageProps) {
  const toast = useToast();
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [settings, setSettings] = useState<SiteSettings>(() => {
    const s = getSiteSettings();
    return { ...DEFAULT_SITE_SETTINGS, ...s };
  });
  const [impressumData, setImpressumData] = useState<ImpressumData>(() => {
    const i = getImpressumData();
    return { ...DEFAULT_IMPRESSUM_DATA, ...i };
  });
  const [heroState, setHeroState] = useState<HeroState>(() => {
    const h = getHeroState();
    return {
      config: { ...DEFAULT_HERO_CONFIG, ...(h?.config || {}) },
      images: Array.isArray(h?.images) && h.images.length > 0 ? h.images : DEFAULT_HERO_IMAGES,
    };
  });
  const [calcConfig, setCalcConfig] = useState<CalculatorConfig>(() => {
    const c = getCalculatorConfig();
    return { ...DEFAULT_CALCULATOR_CONFIG, ...c };
  });
  const [legalDocs, setLegalDocs] = useState<LegalDocsData>(() => {
    const l = getLegalDocs();
    return {
      privacyPolicy: {
        ...DEFAULT_LEGAL_DOCS.privacyPolicy,
        ...(l?.privacyPolicy || {}),
        sections: Array.isArray(l?.privacyPolicy?.sections) ? l.privacyPolicy.sections : DEFAULT_LEGAL_DOCS.privacyPolicy.sections,
      },
      terms: {
        ...DEFAULT_LEGAL_DOCS.terms,
        ...(l?.terms || {}),
        sections: Array.isArray(l?.terms?.sections) ? l.terms.sections : DEFAULT_LEGAL_DOCS.terms.sections,
      },
      cookiePolicy: {
        ...DEFAULT_LEGAL_DOCS.cookiePolicy,
        ...(l?.cookiePolicy || {}),
      },
    };
  });
  const [aboutSettings, setAboutSettings] = useState<AboutSettings>(() => {
    const a = getAboutSettings();
    return { ...DEFAULT_ABOUT_SETTINGS, ...a };
  });
  const navItems = useNavigationItems();

  const [activeTab, setActiveTab] = useState<SettingsCategoryKey>('overview');
  const [openDesignGroups, setOpenDesignGroups] = useState<Record<'glass' | 'shape' | 'typography' | 'motion', boolean>>({
    glass: true,
    shape: false,
    typography: false,
    motion: false,
  });
  const [isDynamicColorOpen, setIsDynamicColorOpen] = useState(false);
  const [dynamicColorTarget, setDynamicColorTarget] = useState<DynamicColorTargetKey>('adminAccentColor');
  const [isKnobDragging, setIsKnobDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);

  // SMTP Configuration & Diagnostic State
  const [copiedSmtpField, setCopiedSmtpField] = useState<string | null>(null);
  const [smtpTestEmail, setSmtpTestEmail] = useState('info@epitotudas.hu');
  const [smtpTestLoading, setSmtpTestLoading] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{ success: boolean; message: string; provider?: string } | null>(null);

  const handleCopySmtp = async (text: string, fieldName: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedSmtpField(fieldName);
      setTimeout(() => setCopiedSmtpField(null), 2000);
    } else {
      toast.error('A másolás nem sikerült. Kérjük, másold ki manuálisan.');
    }
  };

  const handleTestSmtpEmail = async () => {
    if (!smtpTestEmail) return;
    setSmtpTestLoading(true);
    setSmtpTestResult(null);
    const safeSmtpTestEmail = smtpTestEmail
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

    try {
      const invokeRes = await supabase.functions.invoke('send-invitation-email', {
        body: {
          to: smtpTestEmail,
          subject: 'ÉpítőTudás - Resend Teszt Üzenet',
          html: `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px; background-color: #ffffff; color: #111;">
            <h2 style="color: #d97706; margin-top: 0;">✓ Resend Teszt Sikeres!</h2>
            <p>Ez egy igazoló teszt e-mail az ÉpítőTudás platformról.</p>
            <p><strong>SMTP Szerver:</strong> smtp.resend.com</p>
            <p><strong>Feladó:</strong> ÉpítőTudás &lt;info@epitotudas.hu&gt;</p>
            <p><strong>Címzett:</strong> ${safeSmtpTestEmail}</p>
            <p><strong>Dátum:</strong> ${new Date().toLocaleString('hu-HU')}</p>
          </div>`,
        },
      });
      if (invokeRes.error) {
        setSmtpTestResult({
          success: false,
          message: invokeRes.error.message || 'Az Edge Function hívás meghiúsult.',
        });
      } else if (invokeRes.data?.error) {
        setSmtpTestResult({
          success: false,
          message: invokeRes.data.error,
        });
      } else {
        setSmtpTestResult({
          success: true,
          message: 'A teszt e-mail sikeresen kiküldésre került a Resend API / SMTP szerveren keresztül!',
          provider: invokeRes.data?.provider || 'Resend',
        });
      }
    } catch (err: unknown) {
      setSmtpTestResult({
        success: false,
        message: err instanceof Error ? err.message : 'Hiba történt a teszt e-mail küldése során.',
      });
    } finally {
      setSmtpTestLoading(false);
    }
  };

  // Icon & Sharing Diagnostic State
  const [iconStats, setIconStats] = useState<Record<string, { width?: number; height?: number; warning?: string | null }>>({});
  const [ogImageStats, setOgImageStats] = useState<{ width?: number; height?: number; warning?: string | null }>({});
  const [showIconAuditModal, setShowIconAuditModal] = useState(false);
  const [auditResults, setAuditResults] = useState<{
    passed: string[];
    warnings: string[];
    missing: string[];
  } | null>(null);

  // Dynamic Navigation Management Form State
  const [showNavModal, setShowNavModal] = useState(false);
  const [editingNavItem, setEditingNavItem] = useState<MenuItem | null>(null);
  const [navFormLabel, setNavFormLabel] = useState('');
  const [navFormPage, setNavFormPage] = useState('home');
  const [navFormParentId, setNavFormParentId] = useState<string | null>(null);
  const [navFormBadge, setNavFormBadge] = useState('');

  // Legal Doc Editor State
  const [activeLegalDocTab, setActiveLegalDocTab] = useState<'privacyPolicy' | 'terms' | 'cookiePolicy'>('privacyPolicy');

  const handleAddLegalSection = (docKey: 'privacyPolicy' | 'terms') => {
    const doc = legalDocs[docKey];
    const newSection = {
      title: `${doc.sections.length + 1}. Új Témakör / Szekció`,
      text: 'Ide írhatod a szekció részletes tartalmát és jogi tájékoztatóját...',
      list: [],
    };
    setLegalDocs({
      ...legalDocs,
      [docKey]: {
        ...doc,
        sections: [...doc.sections, newSection],
      },
    });
  };

  const handleUpdateLegalSection = (
    docKey: 'privacyPolicy' | 'terms',
    index: number,
    field: 'title' | 'text' | 'list',
    value: string | string[]
  ) => {
    const doc = legalDocs[docKey];
    const updatedSections = [...doc.sections];
    updatedSections[index] = {
      ...updatedSections[index],
      [field]: value,
    };
    setLegalDocs({
      ...legalDocs,
      [docKey]: {
        ...doc,
        sections: updatedSections,
      },
    });
  };

  const handleDeleteLegalSection = (docKey: 'privacyPolicy' | 'terms', index: number) => {
    setConfirmState({
      title: 'Szekció törlése',
      message: 'Biztosan törölni szeretnéd ezt a szekciót?',
      confirmLabel: 'Törlés',
      destructive: true,
      onConfirm: () => {
        const doc = legalDocs[docKey];
        const updatedSections = doc.sections.filter((_, i) => i !== index);
        setLegalDocs({
          ...legalDocs,
          [docKey]: {
            ...doc,
            sections: updatedSections,
          },
        });
      },
    });
  };

  const handleMoveLegalSection = (
    docKey: 'privacyPolicy' | 'terms',
    index: number,
    direction: 'up' | 'down'
  ) => {
    const doc = legalDocs[docKey];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= doc.sections.length) return;

    const updatedSections = [...doc.sections];
    const temp = updatedSections[index];
    updatedSections[index] = updatedSections[targetIdx];
    updatedSections[targetIdx] = temp;

    setLegalDocs({
      ...legalDocs,
      [docKey]: {
        ...doc,
        sections: updatedSections,
      },
    });
  };

  const handleToggleNavActive = (id: string) => {
    const updated = navItems.map((item) =>
      item.id === id ? { ...item, isActive: !item.isActive } : item
    );
    saveNavItems(updated);
  };

  const handleMoveNav = (id: string, direction: 'up' | 'down') => {
    const item = navItems.find((i) => i.id === id);
    if (!item) return;

    const siblings = navItems
      .filter((i) => i.parentId === item.parentId)
      .sort((a, b) => a.displayOrder - b.displayOrder);

    const idx = siblings.findIndex((i) => i.id === id);
    if (idx === -1) return;

    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= siblings.length) return;

    const otherItem = siblings[targetIdx];
    const updated = navItems.map((i) => {
      if (i.id === item.id) return { ...i, displayOrder: otherItem.displayOrder };
      if (i.id === otherItem.id) return { ...i, displayOrder: item.displayOrder };
      return i;
    });
    saveNavItems(updated);
  };

  const handleDeleteNav = (id: string) => {
    setConfirmState({
      title: 'Menüpont törlése',
      message: 'Biztosan törölni szeretnéd ezt a menüpontot? (Főmenü esetén az almenüi is törlődnek!)',
      confirmLabel: 'Törlés',
      destructive: true,
      onConfirm: () => {
        const updated = navItems.filter((i) => i.id !== id && i.parentId !== id);
        saveNavItems(updated);
      },
    });
  };

  const handleOpenAddNavModal = (parentId: string | null = null) => {
    setEditingNavItem(null);
    setNavFormLabel('');
    setNavFormPage('home');
    setNavFormParentId(parentId);
    setNavFormBadge('');
    setShowNavModal(true);
  };

  const handleOpenEditNavModal = (item: MenuItem) => {
    setEditingNavItem(item);
    setNavFormLabel(item.label);
    setNavFormPage(item.page);
    setNavFormParentId(item.parentId);
    setNavFormBadge(item.badge || '');
    setShowNavModal(true);
  };

  const handleSaveNavForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!navFormLabel.trim()) return;

    if (editingNavItem) {
      const updated = navItems.map((i) =>
        i.id === editingNavItem.id
          ? {
              ...i,
              label: navFormLabel.trim(),
              page: navFormPage.trim(),
              parentId: navFormParentId,
              badge: navFormBadge.trim() || undefined,
            }
          : i
      );
      saveNavItems(updated);
    } else {
      const siblings = navItems.filter((i) => i.parentId === navFormParentId);
      const maxOrder = siblings.reduce((max, i) => Math.max(max, i.displayOrder), 0);

      const newItem: MenuItem = {
        id: `nav-${Date.now()}`,
        label: navFormLabel.trim(),
        page: navFormPage.trim(),
        parentId: navFormParentId,
        isActive: true,
        displayOrder: maxOrder + 1,
        badge: navFormBadge.trim() || undefined,
      };
      saveNavItems([...navItems, newItem]);
    }

    setShowNavModal(false);
    setEditingNavItem(null);
  };

  const handleResetNavTree = () => {
    setConfirmState({
      title: 'Navigáció visszaállítása',
      message: 'Biztosan visszaállítod az alapszintű navigációt a gyári elrendezésre?',
      confirmLabel: 'Visszaállítás',
      destructive: true,
      onConfirm: () => {
        saveNavItems(DEFAULT_NAV_ITEMS);
      },
    });
  };

  // Form state for new hero image
  const [newImageUrl, setNewImageUrl] = useState('');
  const [newAltText, setNewAltText] = useState('');

  // Logo upload & optimization state
  const [logoProcessing, setLogoProcessing] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [showCustomUrlInput, setShowCustomUrlInput] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [logoStats, setLogoStats] = useState<{
    width: number;
    height: number;
    sizeKb: number;
    format: string;
  } | null>(null);

  const processLogoFile = (file: File) => {
    setLogoError(null);

    const validTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (!validTypes.includes(file.type)) {
      setLogoError('Nem támogatott fájlformátum. Kérjük PNG, WebP, SVG vagy JPG fájlt tölts fel!');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setLogoError('A megadott fájlméret meghaladja a 10 MB maximális korlátot.');
      return;
    }

    setLogoProcessing(true);

    if (file.type === 'image/svg+xml') {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        const updated = { ...settings, logoUrl: result, iconsUpdatedAt: Date.now() };
        setSettings(updated);
        saveSiteSettings(updated);
        setLogoStats({
          width: 240,
          height: 60,
          sizeKb: Math.round(file.size / 1024),
          format: 'SVG (Vektorigrafika)',
        });
        setLogoProcessing(false);
      };
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const MAX_WIDTH = 300;
        const MAX_HEIGHT = 90;
        let width = img.naturalWidth;
        let height = img.naturalHeight;

        if (width > MAX_WIDTH || height > MAX_HEIGHT) {
          const ratio = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');

        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const optimizedDataUrl = canvas.toDataURL('image/png', 0.85);
          const approxKb = Math.round((optimizedDataUrl.length * 0.75) / 1024);

          const updated = { ...settings, logoUrl: optimizedDataUrl, iconsUpdatedAt: Date.now() };
          setSettings(updated);
          saveSiteSettings(updated);

          setLogoStats({
            width,
            height,
            sizeKb: approxKb,
            format: file.type.replace('image/', '').toUpperCase(),
          });
        }
        setLogoProcessing(false);
      };
      img.onerror = () => {
        setLogoError('Nem sikerült beolvasni a képet. Kérjük próbáld újra egy másik fájllal!');
        setLogoProcessing(false);
      };
      img.src = e.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);

  const handleSave = async () => {
    if (saveStatus === 'saving') return;
    setSaveStatus('saving');
    setSaveErrorMsg(null);

    try {
      await saveSiteSettings(settings);
      await saveImpressumData(impressumData);
      await saveHeroState(heroState);
      await saveCalculatorConfig(calcConfig);
      await saveLegalDocs(legalDocs);
      await saveAboutSettings(aboutSettings);

      setSaveStatus('success');
      setSavedSuccess(true);
      toast.success('A beállítások sikeresen elmentve és alkalmazva!');

      setTimeout(() => {
        setSaveStatus((prev) => (prev === 'success' ? 'idle' : prev));
        setSavedSuccess(false);
      }, 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'A mentés nem sikerült. Próbáld újra.';
      setSaveStatus('error');
      setSaveErrorMsg(msg);
      toast.error(msg);
    }
  };

  const handleSaveDesign = async () => {
    if (saveStatus === 'saving') return;
    setSaveStatus('saving');
    setSaveErrorMsg(null);

    try {
      await saveSiteSettings(settings);
      setSaveStatus('success');
      setSavedSuccess(true);
      toast.success('Az arculat és a színek sikeresen elmentve!');

      setTimeout(() => {
        setSaveStatus((prev) => (prev === 'success' ? 'idle' : prev));
        setSavedSuccess(false);
      }, 3500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'A színek mentése nem sikerült. Próbáld újra.';
      setSaveStatus('error');
      setSaveErrorMsg(msg);
      toast.error(msg);
    }
  };

  const updateColorPreview = (patch: Partial<SiteSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...patch };
      applySiteSettings(updated);
      return updated;
    });
  };

  const applyAndSaveColorPreset = async (patch: Partial<SiteSettings>) => {
    const updated = { ...settings, ...patch };
    setSettings(updated);
    applySiteSettings(updated);
    try {
      await saveSiteSettings(updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'A szín mentése nem sikerült.';
      toast.error(msg);
    }
  };

  const saveElementColorSwatch = async (targetKey: string, label: string, rawColor: string) => {
    const clean = rawColor.trim();
    const normalized = /^#[0-9a-fA-F]{6}$/.test(clean)
      ? clean.toUpperCase()
      : /^#[0-9a-fA-F]{3}$/.test(clean)
        ? `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`.toUpperCase()
        : null;
    if (!normalized) {
      toast.error('Érvénytelen HEX színkód (pl. #1E3A8A).');
      return;
    }

    const existing = Array.isArray(settings.savedColorSwatches) ? settings.savedColorSwatches : [];
    const alreadyExists = existing.some((s) => s.targetKey === targetKey && s.color.toUpperCase() === normalized);
    if (alreadyExists) {
      toast.success(`Ez a szín (${normalized}) már el van mentve ehhez az elemhez.`);
      return;
    }

    const nextSwatch: SavedColorSwatch = {
      id: `${targetKey}-${normalized}-${Date.now()}`,
      targetKey,
      label,
      color: normalized,
    };
    const updated: SiteSettings = {
      ...settings,
      savedColorSwatches: [nextSwatch, ...existing],
    };
    setSettings(updated);
    try {
      await saveSiteSettings(updated);
      toast.success(`Szín elmentve (${label}: ${normalized})`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'A szín mentése nem sikerült.';
      toast.error(msg);
    }
  };

  const removeSavedColorSwatch = async (swatchId: string) => {
    const existing = Array.isArray(settings.savedColorSwatches) ? settings.savedColorSwatches : [];
    const updated: SiteSettings = {
      ...settings,
      savedColorSwatches: existing.filter((s) => s.id !== swatchId),
    };
    setSettings(updated);
    try {
      await saveSiteSettings(updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'A mentett szín törlése nem sikerült.';
      toast.error(msg);
    }
  };

  const handleResetDefaults = () => {
    setConfirmState({
      title: 'Beállítások visszaállítása',
      message: 'Biztosan visszaállítod az összes beállítást az alapértelmezett értékekre?',
      confirmLabel: 'Visszaállítás',
      destructive: true,
      onConfirm: () => {
        setSettings((prev) => ({
          ...DEFAULT_SITE_SETTINGS,
          savedColorSwatches: prev.savedColorSwatches,
        }));
        setImpressumData({ ...DEFAULT_IMPRESSUM_DATA });
        setCalcConfig({ ...DEFAULT_CALCULATOR_CONFIG });
        setLegalDocs({ ...DEFAULT_LEGAL_DOCS });
        const defaultHeroState: HeroState = { config: DEFAULT_HERO_CONFIG, images: DEFAULT_HERO_IMAGES };
        setHeroState(defaultHeroState);
        saveSiteSettings(DEFAULT_SITE_SETTINGS);
        saveImpressumData(DEFAULT_IMPRESSUM_DATA);
        saveHeroState(defaultHeroState);
        saveCalculatorConfig(DEFAULT_CALCULATOR_CONFIG);
        saveLegalDocs(DEFAULT_LEGAL_DOCS);
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 3000);
      },
    });
  };

  const handleAddHeroImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newImageUrl.trim()) return;

    const newImg: HeroImage = {
      id: `hero-${Date.now()}`,
      imageUrl: newImageUrl.trim(),
      altText: newAltText.trim() || 'Főoldali hero vizuális kép',
      isActive: true,
      displayOrder: heroState.images.length + 1,
      createdAt: new Date().toISOString(),
    };

    const updatedState: HeroState = {
      ...heroState,
      images: [...heroState.images, newImg],
    };

    setHeroState(updatedState);
    saveHeroState(updatedState);
    setNewImageUrl('');
    setNewAltText('');
  };

  const handleToggleHeroImageActive = (id: string) => {
    const updatedImages = heroState.images.map((img) =>
      img.id === id ? { ...img, isActive: !img.isActive } : img
    );
    const updatedState = { ...heroState, images: updatedImages };
    setHeroState(updatedState);
    saveHeroState(updatedState);
  };

  const handleDeleteHeroImage = (id: string) => {
    if (heroState.images.length <= 1) {
      toast.notify('Legalább egy hero képnek léteznie kell!', 'warning');
      return;
    }
    const updatedImages = heroState.images.filter((img) => img.id !== id);
    const updatedState = { ...heroState, images: updatedImages };
    setHeroState(updatedState);
    saveHeroState(updatedState);
  };

  const handleMoveHeroImage = (index: number, direction: 'up' | 'down') => {
    const newImages = [...heroState.images];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= newImages.length) return;

    const temp = newImages[index];
    newImages[index] = newImages[targetIdx];
    newImages[targetIdx] = temp;

    newImages.forEach((img, i) => {
      img.displayOrder = i + 1;
    });

    const updatedState = { ...heroState, images: newImages };
    setHeroState(updatedState);
    saveHeroState(updatedState);
};

  const handleUpdateHeroConfig = (updates: Partial<HeroState['config']>) => {
    const updatedState: HeroState = {
      ...heroState,
      config: { ...heroState.config, ...updates },
    };
    setHeroState(updatedState);
    saveHeroState(updatedState);
  };

  const processIconFile = (fieldKey: keyof SiteSettings, file: File, recW: number, recH: number) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (!dataUrl) return;

      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        let warning: string | null = null;
        const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

        if (recW > 0 && recH > 0 && (w !== recW || h !== recH) && !isSvg) {
          warning = `⚠️ Figyelmeztetés: A feltöltött kép mérete (${w}×${h} px) eltér az ajánlottól (${recW}×${recH} px). Ennek ellenére elmenthető.`;
        }

        setIconStats((prev) => ({
          ...prev,
          [fieldKey]: { width: w, height: h, warning },
        }));

        const updated = {
          ...settings,
          [fieldKey]: dataUrl,
          iconsUpdatedAt: Date.now(),
        };
        setSettings(updated);
        saveSiteSettings(updated);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const processOgImageFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target?.result as string;
      if (!dataUrl) return;

      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth;
        const h = img.naturalHeight;
        let warning: string | null = null;

        if (w < 1000 || h < 500) {
          warning = `⚠️ Figyelmeztetés: A megosztási kép mérete (${w}×${h} px) kisebb az ajánlott 1200×630 px felbontásnál. Megosztáskor elmosódott lehet.`;
        }

        setOgImageStats({ width: w, height: h, warning });

        const updated = {
          ...settings,
          ogImageUrl: dataUrl,
          iconsUpdatedAt: Date.now(),
        };
        setSettings(updated);
        saveSiteSettings(updated);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  };

  const runIconAudit = () => {
    const passed: string[] = [];
    const warnings: string[] = [];
    const missing: string[] = [];

    if (settings.faviconIcoUrl || settings.faviconPngUrl) {
      passed.push('Favicon (ICO / PNG): Rendben beállítva');
    } else {
      missing.push('Favicon: Hiányzik az ICO vagy PNG favicon');
    }

    if (settings.appleTouchIconUrl) {
      passed.push('Apple Touch Icon: Rendben (180×180 px iOS ikon aktív)');
    } else {
      missing.push('Apple Touch Icon: Hiányzik az Apple iOS kezdőképernyő ikon');
    }

    if (settings.pwaIcon192Url && settings.pwaIcon512Url) {
      passed.push('PWA Android Ikonok (192px & 512px): Mindkét PWA ikon méret beállítva');
    } else {
      warnings.push('PWA Ikonok: Hiányos – érdemes megadni a 192×192 px és 512×512 px PNG képeket is');
    }

    if (settings.ogImageUrl) {
      passed.push('Alapértelmezett Megosztási Kép (Open Graph): Rendben (1200×630 px)');
    } else {
      missing.push('Megosztási Kép: Nincs megadva globális Open Graph hirdetési/megosztási kép');
    }

    if (settings.ogTitle && settings.ogDescription) {
      passed.push('Open Graph Metaadatok: Cím és leírás megadva');
    } else {
      warnings.push('Open Graph Metaadatok: Cím vagy leírás hiányos');
    }

    if (settings.pwaAppName && settings.pwaShortName && settings.pwaThemeColor) {
      passed.push('Web App Manifest (/site.webmanifest): Dinamikus PWA JSON konfiguráció rendben');
    } else {
      missing.push('Web App Manifest: Hiányos név vagy téma szín beállítás');
    }

    setAuditResults({ passed, warnings, missing });
    setShowIconAuditModal(true);
  };

  const liveSiteSettings = useSiteSettings();
  const cardBg = settings.adminCardBgColor || liveSiteSettings.adminCardBgColor || '#111111';
  const cardHighlight = settings.adminCardHighlightColor || settings.adminAccentColor || liveSiteSettings.adminCardHighlightColor || '#FFC400';
  const cardBorder = settings.adminBorderColor || adjustColorBrightness(cardBg, 12);
  const headerBg = settings.adminSurfaceBgColor || adjustColorBrightness(cardBg, 4);
  const inputBg = settings.adminInputBgColor || adjustColorBrightness(cardBg, -4);
  const textColor = getContrastTextColor(cardBg);
  const inputTextColor = getContrastTextColor(inputBg);
  const mutedTextColor = `color-mix(in srgb, ${textColor} var(--et-muted-contrast, ${normalizeAdminDesign(settings.adminDesign).mutedContrast}%), transparent)`;

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const renderSaveColorBtn = (targetKey: keyof SiteSettings, label: string, currentColor: string) => (
    <button
      type="button"
      onClick={() => void saveElementColorSwatch(String(targetKey), label, currentColor)}
      title={`Aktuális szín mentése (${label})`}
      style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
      className="px-2.5 py-2 rounded-xl border text-[11px] font-bold hover:opacity-90 cursor-pointer shrink-0 flex items-center gap-1"
    >
      <Save size={12} style={{ color: cardHighlight }} />
      <span>Mentés</span>
    </button>
  );

  const renderSavedSwatches = (targetKey: keyof SiteSettings) => {
    const swatches = (settings.savedColorSwatches || []).filter((s) => s.targetKey === String(targetKey));
    if (swatches.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5 pt-1.5">
        <span className="text-[10px] font-bold" style={{ color: mutedTextColor }}>
          Mentett:
        </span>
        {swatches.map((swatch) => (
          <div
            key={swatch.id}
            style={{ backgroundColor: inputBg, borderColor: cardBorder }}
            className="inline-flex items-center rounded-lg border overflow-hidden"
          >
            <button
              type="button"
              onClick={() => {
                updateColorPreview({ [targetKey]: swatch.color } as Partial<SiteSettings>);
                toast.success(`Szín visszaállítva: ${swatch.color}`);
              }}
              title={`Visszaállítás: ${swatch.color}`}
              style={{ color: textColor }}
              className="px-2 py-1 text-[10px] font-mono font-bold flex items-center gap-1.5 hover:opacity-85 cursor-pointer"
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                style={{ backgroundColor: swatch.color }}
              />
              <span>{swatch.color}</span>
            </button>
            <button
              type="button"
              aria-label={`Mentett szín törlése: ${swatch.color}`}
              onClick={() => void removeSavedColorSwatch(swatch.id)}
              style={{ color: mutedTextColor }}
              className="px-1.5 py-1 hover:text-red-400 cursor-pointer"
            >
              <X size={10} />
            </button>
          </div>
        ))}
      </div>
    );
  };

  const filteredCards = SETTINGS_CARDS.filter((card) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return card.title.toLowerCase().includes(q) || card.description.toLowerCase().includes(q);
  });

  const currentCardDef = SETTINGS_CARDS.find((c) => c.key === activeTab);

  return (
    <div style={{ color: textColor }} className="space-y-6 pb-24">
      {savedSuccess && (
        <div className="p-4 bg-green-500/10 border border-green-500/30 text-green-400 rounded-2xl flex items-center gap-3 animate-fade-in text-sm font-bold shadow-lg">
          <CheckCircle2 size={20} />
          A beállítások sikeresen elmentve és alkalmazva a teljes weboldalon!
        </div>
      )}

      {/* OVERVIEW VIEW MODE: 12-Card Settings Hub Grid */}
      {activeTab === 'overview' && (
        <div className="space-y-8 animate-fadeIn w-full min-w-0">
          {/* Admin Page Header Block */}
          <div className="admin-page-header space-y-3 border-b border-white/10 pb-6 w-full min-w-0">
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <span className="font-semibold text-gray-400">Admin panel</span>
              <ChevronRight size={13} />
              <span className="text-gray-200 font-bold">Beállítások</span>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full">
              <div className="space-y-1 min-w-0">
                <h1 style={{ color: textColor }} className="text-2xl md:text-3xl font-black tracking-tight">
                  Beállítások
                </h1>
                <p className="text-xs md:text-sm text-gray-400 max-w-3xl leading-relaxed">
                  Kezeld egy helyen az ÉpítőTudás megjelenését, tartalmi elemeit, navigációját és technikai működését.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-start md:self-auto">
                <button
                  onClick={handleResetDefaults}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-4 py-2.5 border font-bold text-xs rounded-xl hover:opacity-90 transition-all flex items-center gap-2 cursor-pointer shadow-sm"
                >
                  <RotateCcw size={14} /> Alapértelmezés visszaállítása
                </button>
                <button
                  onClick={handleSave}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-6 py-2.5 font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer hover:opacity-90"
                >
                  <Save size={16} /> Mentés &amp; Alkalmazás
                </button>
              </div>
            </div>
          </div>

          {/* Settings Navigation: Search Bar & Category Navigation Chips */}
          <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter settings-navigation p-5 rounded-3xl border space-y-4 w-full min-w-0">
            <div className="relative w-full">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Keresés a beállítások között (pl. arculat, hero, navigáció, SMTP)..."
                style={fieldStyle}
                className="et-admin-input w-full pl-11 pr-10 py-3 text-xs md:text-sm font-semibold"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Quick Access Shortcuts (Max 4) */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-extrabold text-gray-400 uppercase tracking-wider mr-1 flex items-center gap-1">
                <Compass size={13} style={{ color: cardHighlight }} /> Gyors elérés:
              </span>
              {[
                { key: 'design', label: '🎨 Arculat & Színek' },
                { key: 'hero', label: '🖼️ Főoldali Hero Képek' },
                { key: 'navigation', label: '🧭 Navigáció & Menü' },
                { key: 'ads', label: '📢 Reklámok & Ajánlatok' },
              ].map((chip) => (
                <button
                  key={chip.key}
                  onClick={() => setActiveTab(chip.key as typeof activeTab)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-3.5 py-1.5 rounded-xl border text-xs font-bold hover:border-accent hover:opacity-90 transition-all flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span>{chip.label}</span>
                  <ChevronRight size={12} className="opacity-60" />
                </button>
              ))}
            </div>
          </div>

          {/* Admin Page Content */}
          <section className="admin-page-content w-full min-w-0">
          {filteredCards.length === 0 ? (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-12 text-center rounded-3xl border space-y-3 shadow-xl">
              <AlertCircle size={32} className="mx-auto text-gray-500" />
              <h3 style={{ color: textColor }} className="text-base font-bold">Nincs a keresési feltételnek megfelelő beállítási modul</h3>
              <p className="text-xs text-gray-400">Próbálj meg más keresőszót megadni, vagy töröld a keresőt.</p>
              <button
                onClick={() => setSearchQuery('')}
                style={{ backgroundColor: cardHighlight, color: '#000' }}
                className="px-4 py-2 text-xs font-extrabold rounded-xl hover:opacity-90 transition-all cursor-pointer"
              >
                Kereső törlése
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 md:gap-6">
              {filteredCards.map((card) => {
                const IconComp = card.icon;
                return (
                  <div
                    key={card.key}
                    onClick={() => setActiveTab(card.key)}
                    style={{
                      borderColor: cardBorder,
                      color: textColor,
                    }}
                    className="et-admin-glass et-admin-kpi-card et-dashboard-enter group relative p-6 rounded-3xl border flex flex-col justify-between h-full space-y-5 cursor-pointer overflow-hidden"
                  >
                    <div className="space-y-3.5">
                      <div
                        style={{ backgroundColor: `${cardHighlight}20`, color: cardHighlight }}
                        className="w-12 h-12 rounded-2xl flex items-center justify-center border border-accent/20 group-hover:scale-110 transition-transform duration-200 shrink-0"
                      >
                        <IconComp size={24} />
                      </div>

                      <div>
                        <h2 style={{ color: textColor }} className="text-base font-extrabold leading-snug group-hover:text-accent transition-colors">
                          {card.title}
                        </h2>
                        <p className="text-xs text-gray-400 mt-1.5 line-clamp-2 leading-relaxed">
                          {card.description}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs font-bold text-gray-400 group-hover:text-white transition-colors">
                      <span className="group-hover:translate-x-0.5 transition-transform">Megnyitás</span>
                      <ChevronRight size={16} style={{ color: cardHighlight }} className="group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          </section>
        </div>
      )}

      {/* DETAIL VIEW MODE: Section Header & Back Navigation */}
      {activeTab !== 'overview' && (
        <div className="space-y-6 animate-fadeIn min-w-0 w-full">
          {/* Section Header Bar - 3 Stacked Levels (Egymás alatt) */}
          <div style={{ borderColor: cardBorder }} className="et-admin-glass-hero sticky top-0 z-30 p-5 md:p-6 rounded-3xl border space-y-4 min-w-0 w-full">
            {/* LEVEL 1: Back button (Left) & Quick Action buttons (Right) */}
            <div className="flex items-center justify-between gap-4 w-full">
              <button
                onClick={() => setActiveTab('overview')}
                style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                className="px-4 py-2 border rounded-2xl text-xs font-extrabold hover:border-accent transition-all flex items-center gap-2 cursor-pointer shrink-0 shadow-sm whitespace-nowrap"
              >
                <ArrowLeft size={16} /> Vissza a Beállításokhoz
              </button>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  onClick={handleResetDefaults}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-3.5 py-2 border font-bold text-xs rounded-xl hover:opacity-90 transition-all flex items-center gap-2 cursor-pointer shadow-sm whitespace-nowrap"
                >
                  <RotateCcw size={14} /> Visszaállítás
                </button>
                <button
                  onClick={handleSave}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-5 py-2 font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer hover:opacity-90 whitespace-nowrap"
                >
                  <Save size={16} /> Mentés
                </button>
              </div>
            </div>

            {/* LEVEL 2: Module Title & Breadcrumbs - Fully Standalone on its own Row */}
            <div className="space-y-1 w-full pt-1 pb-1">
              <div className="flex items-center gap-1.5 text-xs text-gray-400">
                <span>Admin panel</span>
                <ChevronRight size={12} className="text-gray-500 shrink-0" />
                <span>Beállítások</span>
                <ChevronRight size={12} className="text-gray-500 shrink-0" />
                <span style={{ color: cardHighlight }} className="font-extrabold">
                  {currentCardDef?.title}
                </span>
              </div>
              <h1 style={{ color: textColor }} className="text-2xl md:text-3xl font-black tracking-tight leading-snug">
                {currentCardDef?.title}
              </h1>
              {currentCardDef?.description && (
                <p className="text-xs text-gray-400 max-w-3xl leading-relaxed">
                  {currentCardDef.description}
                </p>
              )}
            </div>

            {/* LEVEL 3: Category Switcher Dropdown Menu */}
            <div className="border-t border-white/10 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <label htmlFor="settings-category-select" className="text-xs font-extrabold text-gray-400 uppercase tracking-wider shrink-0 flex items-center gap-1.5">
                  <Compass size={14} style={{ color: cardHighlight }} /> Modul váltása:
                </label>
                <div className="relative flex-1 sm:w-80">
                  <select
                    id="settings-category-select"
                    value={activeTab}
                    onChange={(e) => setActiveTab(e.target.value as SettingsCategoryKey)}
                    style={{
                      backgroundColor: inputBg,
                      borderColor: cardHighlight,
                      color: textColor,
                    }}
                    className="w-full appearance-none px-4 py-2.5 pr-10 border-2 rounded-xl text-xs font-extrabold cursor-pointer focus:outline-none shadow-md transition-all hover:opacity-90"
                  >
                    {SETTINGS_CARDS.map((c) => (
                      <option key={c.key} value={c.key} style={{ backgroundColor: cardBg, color: textColor }}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>

              <span className="text-[11px] text-gray-400 font-semibold hidden md:inline-block">
                Modul 12/<strong>{SETTINGS_CARDS.findIndex((c) => c.key === activeTab) + 1}</strong>: <span style={{ color: cardHighlight }} className="font-extrabold">{currentCardDef?.title}</span>
              </span>
            </div>
          </div>

          {/* TAB: GENERAL SITE DEFAULTS */}
          {activeTab === 'general' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl max-w-4xl">
              <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
                <Globe size={20} style={{ color: cardHighlight }} /> Webhely Alapértelmezett Konfiguráció
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-2">Weboldal Címe (Site Title)</label>
                  <input
                    type="text"
                    value={settings.siteTitle}
                    onChange={(e) => setSettings({ ...settings, siteTitle: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                    placeholder="ÉpítőTudás"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-2">Weboldal Szlogenje (Tagline)</label>
                  <input
                    type="text"
                    value={settings.tagline}
                    onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                    placeholder="Magyarország Építőipari Tudásbázisa"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-2">Globális Kapcsolati E-mail</label>
                  <input
                    type="email"
                    value={impressumData.email}
                    onChange={(e) => setImpressumData({ ...impressumData, email: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                    placeholder="info@epitotudas.hu"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-2">Alapértelmezett Nyelv</label>
                  <input
                    type="text"
                    value="hu-HU (Magyar)"
                    disabled
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm opacity-60 cursor-not-allowed"
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB: SEO & ROBOTS.TXT (GOOGLE-EXTENDED OPT-OUT) */}
          {(activeTab === 'seo_robots' || activeTab === 'general') && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl max-w-4xl">
              <div className="border-b pb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <Search size={20} style={{ color: cardHighlight }} /> Keresőoptimalizálás (SEO) &amp; Robots.txt (Google-Extended Opt-out)
                </h2>
                <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  !settings.googleExtendedOptOut
                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                }`}>
                  {!settings.googleExtendedOptOut ? '✓ Google-Extended Opt-out Feloldva (Engedélyezve)' : '⛔ Google-Extended Opt-out Aktív (Tiltva)'}
                </span>
              </div>

              <p className="text-xs text-gray-400 leading-relaxed">
                Szabályozza a keresőmotorok és a mesterséges intelligencia (AI) gyűjtőrobotok (pl. Google Gemini/Extended, ChatGPT/GPTBot) automatizált lekérdezési jogosultságait a webhelyen.
              </p>

              {/* MAIN TOGGLE 1: GOOGLE-EXTENDED OPT-OUT */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-sm font-extrabold text-white flex items-center gap-2">
                      <span>🤖 Google-Extended AI Automatizált Lekérés (Opt-out)</span>
                    </span>
                    <p className="text-xs text-gray-400 leading-relaxed max-w-xl">
                      A <strong>Google-Extended</strong> user-agent határozza meg, hogy a Google AI modelljei (Gemini, Vertex AI) lekérdezhetik-e a weboldal nyilvános tartalmát.
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, googleExtendedOptOut: !settings.googleExtendedOptOut })}
                      className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        settings.googleExtendedOptOut ? 'bg-amber-500' : 'bg-emerald-600'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          settings.googleExtendedOptOut ? 'translate-x-7' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <span className="text-xs font-bold w-32">
                      {settings.googleExtendedOptOut ? (
                        <span className="text-amber-400">Tiltva (Disallow)</span>
                      ) : (
                        <span className="text-emerald-400">Feloldva (Allow)</span>
                      )}
                    </span>
                  </div>
                </div>

                <div className={`p-3.5 border rounded-xl text-xs flex items-start gap-2.5 ${
                  !settings.googleExtendedOptOut
                    ? 'bg-emerald-500/10 border-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/20 text-amber-300'
                }`}>
                  <Info size={16} className="shrink-0 mt-0.5" />
                  <div>
                    {!settings.googleExtendedOptOut ? (
                      <span><strong>Jelenlegi állapot (Opt-out Feloldva):</strong> A Google-Extended botok lekérdezhetik az oldalt (<code>User-agent: Google-Extended Allow: /</code>). A keresőoptimalizálás és az AI láthatóság maximális.</span>
                    ) : (
                      <span><strong>Jelenlegi állapot (Opt-out Aktív / Tiltva):</strong> A Google-Extended botok ki vannak zárva a lekérdezésből (<code>User-agent: Google-Extended Disallow: /</code>).</span>
                    )}
                  </div>
                </div>
              </div>

              {/* TOGGLE 2: EGYÉB AI ROBOTOK TILTÁSA */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-sm font-extrabold text-white">
                      🛡️ Egyéb AI Scraperek Tiltása (GPTBot, CCBot, Claude-Web, Anthropic, PerplexityBot)
                    </span>
                    <p className="text-xs text-gray-400 leading-relaxed max-w-xl">
                      Ha bekapcsolja, a robots.txt letiltja az OpenAI (GPTBot), Common Crawl (CCBot), Anthropic (Claude-Web) és Perplexity gyűjtőrobotjait.
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, blockAiCrawlers: !settings.blockAiCrawlers })}
                      className={`relative inline-flex h-7 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                        settings.blockAiCrawlers ? 'bg-amber-500' : 'bg-gray-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                          settings.blockAiCrawlers ? 'translate-x-7' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <span className="text-xs font-bold w-32">
                      {settings.blockAiCrawlers ? (
                        <span className="text-amber-400">AI botok tiltva</span>
                      ) : (
                        <span className="text-gray-400">Engedélyezve</span>
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* EGYEDI ROBOTS.TXT SZABÁLYOK */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-3">
                <label className="text-xs font-bold text-gray-300 block">
                  📝 Egyedi Robots.txt Szabályok (Opcionális)
                </label>
                <textarea
                  rows={3}
                  value={settings.customRobotsTxtRules || ''}
                  onChange={(e) => setSettings({ ...settings, customRobotsTxtRules: e.target.value })}
                  style={{ backgroundColor: adjustColorBrightness(inputBg, -5), borderColor: cardBorder, color: textColor }}
                  className="w-full border rounded-xl p-3 text-xs font-mono focus:outline-none"
                  placeholder="# További egyedi szabályok pl:\nDisallow: /admin/\nDisallow: /private/"
                />
              </div>

              {/* ÉLŐ ROBOTS.TXT ELŐNÉZET & MÁSOLÁS / LETÖLTÉS */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                    <FileCode size={16} /> Dinamikus Robots.txt Generált Előnézet (/robots.txt)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const content = generateRobotsTxt(settings);
                        const ok = await copyTextToClipboard(content);
                        if (ok) {
                          setCopiedSmtpField('robots');
                          setTimeout(() => setCopiedSmtpField(null), 2000);
                        } else {
                          toast.error('A robots.txt másolása nem sikerült.');
                        }
                      }}
                      className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedSmtpField === 'robots' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedSmtpField === 'robots' ? 'Másolva!' : 'Másolás'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const content = generateRobotsTxt(settings);
                        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = 'robots.txt';
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="px-3 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload size={14} className="rotate-180" /> Letöltés (.txt)
                    </button>
                  </div>
                </div>

                <pre style={{ backgroundColor: adjustColorBrightness(inputBg, -6) }} className="p-4 rounded-xl text-xs font-mono text-emerald-400 overflow-x-auto border border-white/10 select-all leading-relaxed">
                  {generateRobotsTxt(settings)}
                </pre>
              </div>
            </div>
          )}

      {/* TAB 1: BRANDING & DESIGN */}
      {activeTab === 'design' && (
        <div className="space-y-8">
          {/* Top Full-Width Card: Branding Inputs */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <ImageIcon size={20} style={{ color: cardHighlight }} /> Weboldal Arculati Adatok
            </h2>

            <div>
              <label className="text-xs font-bold text-gray-400 block mb-2">Weboldal Neve (Site Title)</label>
              <input
                type="text"
                value={settings.siteTitle}
                onChange={(e) => setSettings({ ...settings, siteTitle: e.target.value })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                placeholder="ÉpítőTudás"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-gray-400 block mb-2">Weboldal Szlogenje (Tagline)</label>
              <input
                type="text"
                value={settings.tagline}
                onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                placeholder="Építőipari Tudásbázis & Szakmai Enciklopédia"
              />
            </div>

            {/* Customizable Public Section Texts */}
            <div style={{ borderColor: cardBorder }} className="space-y-4 pt-4 border-t">
              <h3 style={{ color: cardHighlight }} className="text-xs font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                <FileText size={14} /> Főoldali &amp; Globális Szöveges Tartalmak
              </h3>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5">Főoldali Hero Főcím</label>
                <textarea
                  rows={2}
                  value={settings.heroMainTitle || ''}
                  onChange={(e) => setSettings({ ...settings, heroMainTitle: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                  placeholder="Magyarország építőipari tudásbázisa"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5">Főoldali Hero Alcím / Leírás</label>
                <textarea
                  rows={2}
                  value={settings.heroSubtitle || ''}
                  onChange={(e) => setSettings({ ...settings, heroSubtitle: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                  placeholder="Szakmai enciklopédia, megbízható útmutatók..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1.5">Hírlevél Blokkcím</label>
                  <input
                    type="text"
                    value={settings.newsletterTitle || ''}
                    onChange={(e) => setSettings({ ...settings, newsletterTitle: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                    placeholder="Szakmai hírlevél"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1.5">Hírlevél Leírás</label>
                  <input
                    type="text"
                    value={settings.newsletterDescription || ''}
                    onChange={(e) => setSettings({ ...settings, newsletterDescription: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                    placeholder="Heti frissítések..."
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5">Lábjegyzet (Footer) Leírás</label>
                <input
                  type="text"
                  value={settings.footerDescription || ''}
                  onChange={(e) => setSettings({ ...settings, footerDescription: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                  placeholder="Magyarország legátfogóbb online építőipari tudásbázisa."
                />
              </div>
            </div>

            {/* Advanced Logo Uploader & Management */}
            <div className="space-y-4 pt-2 border-t border-[#222]">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-gray-300 block flex items-center gap-1.5">
                  <Upload size={14} className="text-accent" /> Weboldal Logó Kezelése &amp; Feltöltése
                </label>
                <button
                  type="button"
                  onClick={() => setShowCustomUrlInput(!showCustomUrlInput)}
                  className="text-[11px] text-accent font-bold hover:underline cursor-pointer"
                >
                  {showCustomUrlInput ? '📁 Fájlfeltöltő használata' : '🔗 Haladó URL megadása'}
                </button>
              </div>

              {/* Help & Guidelines Card */}
              <div className="p-3.5 bg-[#141824] border border-blue-500/20 rounded-2xl space-y-1.5 text-xs text-gray-300">
                <div className="flex items-center gap-1.5 font-bold text-white text-xs">
                  <Info size={15} className="text-accent shrink-0" /> Ajánlott Logó Beállítások &amp; Fejléc Védelem
                </div>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-gray-400 pl-1 leading-relaxed">
                  <li><strong>Ajánlott formátum:</strong> PNG (átlátszó háttérrel), WebP vagy SVG.</li>
                  <li><strong>Ajánlott méret / arány:</strong> Vízszintes elrendezés (kb. <span className="text-white font-mono">240 × 60 px</span> vagy <span className="text-white font-mono">320 × 80 px</span>).</li>
                  <li><strong>Automatikus optimálás:</strong> A rendszer automatikusan átméretezi és tömöríti a fájlokat webes használatra.</li>
                  <li><strong>Fejléc védelem:</strong> A fejlécben a logó fix keretben (<span className="text-accent font-mono">max-h-10</span>) skálázódik, így a túl nagy képek sem tudják széttolni a menüt.</li>
                </ul>
              </div>

              {/* Dropzone or Custom URL Input */}
              {!showCustomUrlInput ? (
                <div
                  onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                      processLogoFile(e.dataTransfer.files[0]);
                    }
                  }}
                  className={`p-6 border-2 border-dashed rounded-2xl text-center transition-all flex flex-col items-center justify-center gap-3 cursor-pointer ${
                    dragActive
                      ? 'border-accent bg-accent/10'
                      : 'border-[#2E2E2E] bg-[#161616] hover:border-gray-500 hover:bg-[#1A1A1A]'
                  }`}
                >
                  <input
                    type="file"
                    id="logo-file-input"
                    accept="image/png,image/svg+xml,image/webp,image/jpeg"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        processLogoFile(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                  />

                  <div className="w-12 h-12 rounded-full bg-accent/10 border border-accent/30 flex items-center justify-center text-accent">
                    <Upload size={22} />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="logo-file-input" className="text-xs font-bold text-white cursor-pointer hover:text-accent underline block">
                      Kattints ide a logófájl kiválasztásához
                    </label>
                    <p className="text-[11px] text-gray-400">vagy húzd ide a fájlt (Drag &amp; Drop)</p>
                  </div>

                  <span className="text-[10px] uppercase tracking-wider font-extrabold px-2.5 py-1 rounded bg-[#222] text-gray-400 border border-[#333]">
                    PNG • SVG • WebP • JPG (max 10MB)
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-300 block">Közvetlen Logó Képhivatkozás (Logo URL)</label>
                  <input
                    type="text"
                    value={settings.logoUrl}
                    onChange={(e) => {
                      const updated = { ...settings, logoUrl: e.target.value };
                      setSettings(updated);
                      applySiteSettings(updated);
                    }}
                    className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-4 py-3 text-xs text-white font-mono focus:outline-none focus:border-accent"
                    placeholder="Hagyd üresen az alapértelmezett logóhoz (/logo.png)"
                  />
                  <p className="text-[11px] text-gray-500">Ha üresen hagyod, az alapértelmezett ÉpítőTudás logó jelenik meg.</p>
                </div>
              )}

              {logoProcessing && (
                <div className="p-3 bg-accent/10 border border-accent/30 rounded-xl text-accent text-xs font-bold flex items-center gap-2">
                  <div className="w-4 h-4 rounded-full border-2 border-accent border-r-transparent animate-spin" />
                  Logó feldolgozása, átméretezése és tömörítése folyamatban...
                </div>
              )}

              {logoError && (
                <div className="p-3 bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl text-xs font-bold flex items-center gap-2">
                  <AlertCircle size={16} />
                  {logoError}
                </div>
              )}

              {/* Current Logo Preview & Status */}
              <div className="p-4 bg-[#141414] border border-[#222] rounded-2xl flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-24 h-12 bg-[#0b1b33] border border-[#222] rounded-xl p-1.5 flex items-center justify-center shrink-0 overflow-hidden shadow">
                    <img
                      src={settings.logoUrl || '/logo.png'}
                      alt="Jelenlegi logó"
                      className="max-h-9 max-w-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = '/logo.png';
                      }}
                    />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-white block">
                      {settings.logoUrl ? 'Egyedi feltöltött logó aktív' : 'Alapértelmezett ÉpítőTudás logó'}
                    </span>
                    {logoStats ? (
                      <p className="text-[11px] font-mono text-emerald-400 mt-0.5">
                        {logoStats.width} × {logoStats.height} px • {logoStats.sizeKb} KB • {logoStats.format}
                      </p>
                    ) : (
                      <p className="text-[11px] text-gray-500 mt-0.5">Automatikus méretezés &amp; layout védelem bekapcsolva</p>
                    )}
                  </div>
                </div>

                {settings.logoUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const updated = { ...settings, logoUrl: '' };
                      setSettings(updated);
                      applySiteSettings(updated);
                      setLogoStats(null);
                      setLogoError(null);
                    }}
                    className="px-3 py-1.5 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Trash2 size={14} /> Törlés &amp; Alapértelmezett
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Full-Width Card: Theme (Left & Right) + Sticky Center Live Preview */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <Palette size={20} style={{ color: cardHighlight }} /> Színtéma &amp; Paletták
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Brand Colors, Dynamic Color Control & Central Design System */}
              <div className="lg:col-span-4 space-y-6 min-w-0">

            <div className="space-y-3">
              <label className="text-xs font-bold text-gray-400 block">Előre összeállított színpaletták</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PRESET_PALETTES.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => void applyAndSaveColorPreset({ primaryColor: preset.primary })}
                    style={
                      settings.primaryColor === preset.primary
                        ? { backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight }
                        : { backgroundColor: inputBg, borderColor: cardBorder }
                    }
                    className="p-3 rounded-2xl border text-left transition-all flex items-center gap-3 cursor-pointer hover:opacity-90"
                  >
                    <div className="w-6 h-6 rounded-full shrink-0 shadow" style={{ backgroundColor: preset.previewBg }} />
                    <span style={{ color: textColor }} className="text-xs font-bold">{preset.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-400 block mb-2">Egyedi Elsődleges Színkód (Primary Color Hex)</label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={settings.primaryColor}
                  onChange={(e) => updateColorPreview({ primaryColor: e.target.value })}
                  className="w-12 h-10 rounded-xl bg-transparent border-0 cursor-pointer"
                />
                <input
                  type="text"
                  value={settings.primaryColor}
                  onChange={(e) => updateColorPreview({ primaryColor: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                />
                {renderSaveColorBtn('primaryColor', 'Elsődleges szín', settings.primaryColor)}
              </div>
              {renderSavedSwatches('primaryColor')}
            </div>

              {/* Collapsible Dinamikus színvezérlés Panel */}
              <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="rounded-2xl border overflow-hidden">
                <button
                  type="button"
                  onClick={() => setIsDynamicColorOpen((prev) => !prev)}
                  aria-expanded={isDynamicColorOpen}
                  className="et-focus-ring w-full px-4 py-3 flex items-center justify-between text-left text-xs font-bold cursor-pointer"
                  style={{ color: textColor }}
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal size={14} style={{ color: cardHighlight }} />
                    <span>Dinamikus színvezérlés</span>
                  </span>
                  {isDynamicColorOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                </button>

                {isDynamicColorOpen && (() => {
                  const targetDef =
                    DYNAMIC_COLOR_TARGETS.find((item) => item.key === dynamicColorTarget) || DYNAMIC_COLOR_TARGETS[0];
                  const rawTargetHex = settings[targetDef.key] || targetDef.fallback;
                  const hsl = parseHexToHsl(rawTargetHex, targetDef.fallback);
                  const clampedLightness = Math.max(KNOB_MIN_LIGHTNESS, Math.min(KNOB_MAX_LIGHTNESS, hsl.l));
                  const ratio = (clampedLightness - KNOB_MIN_LIGHTNESS) / (KNOB_MAX_LIGHTNESS - KNOB_MIN_LIGHTNESS);
                  const knobAngleDeg = -135 + ratio * 270;

                  const setTargetLightness = (nextL: number) => {
                    const boundedL = Math.max(KNOB_MIN_LIGHTNESS, Math.min(KNOB_MAX_LIGHTNESS, Math.round(nextL)));
                    const nextHex = hslToHex(hsl.h, hsl.s, boundedL);
                    updateColorPreview({ [targetDef.key]: nextHex } as Partial<SiteSettings>);
                  };

                  const updateFromPointer = (clientX: number, clientY: number, rect: DOMRect) => {
                    const cx = rect.left + rect.width / 2;
                    const cy = rect.top + rect.height / 2;
                    const dx = clientX - cx;
                    const dy = clientY - cy;
                    // Angle in degrees where top (12 o'clock) = 0, right = 90, left = -90, bottom = ±180
                    let angleFromTop = (Math.atan2(dx, -dy) * 180) / Math.PI;
                    if (angleFromTop < -135) angleFromTop = -135;
                    if (angleFromTop > 135) angleFromTop = 135;
                    const nextRatio = (angleFromTop + 135) / 270;
                    const nextL = KNOB_MIN_LIGHTNESS + nextRatio * (KNOB_MAX_LIGHTNESS - KNOB_MIN_LIGHTNESS);
                    setTargetLightness(nextL);
                  };

                  const handleKnobKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
                    const step = e.shiftKey ? 5 : 1;
                    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      setTargetLightness(clampedLightness + step);
                    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      setTargetLightness(clampedLightness - step);
                    } else if (e.key === 'PageUp') {
                      e.preventDefault();
                      setTargetLightness(clampedLightness + 10);
                    } else if (e.key === 'PageDown') {
                      e.preventDefault();
                      setTargetLightness(clampedLightness - 10);
                    } else if (e.key === 'Home') {
                      e.preventDefault();
                      setTargetLightness(KNOB_MIN_LIGHTNESS);
                    } else if (e.key === 'End') {
                      e.preventDefault();
                      setTargetLightness(KNOB_MAX_LIGHTNESS);
                    }
                  };

                  // Arc helper for 270° rotary dial (radius = 40, center = 56,56)
                  const polarToCartesian = (cx: number, cy: number, r: number, angleDeg: number) => {
                    const rad = ((angleDeg - 90) * Math.PI) / 180;
                    return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
                  };
                  const describeArc = (cx: number, cy: number, r: number, startAngle: number, endAngle: number) => {
                    const start = polarToCartesian(cx, cy, r, endAngle);
                    const end = polarToCartesian(cx, cy, r, startAngle);
                    const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
                    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
                  };

                  const trackPath = describeArc(56, 56, 40, -135, 135);
                  const activeArcPath =
                    knobAngleDeg > -134.5 ? describeArc(56, 56, 40, -135, knobAngleDeg) : '';
                  const needleEnd = polarToCartesian(56, 56, 26, knobAngleDeg);

                  // Graph coordinates (viewBox 0 0 240 88)
                  const graphPadX = 14;
                  const graphW = 240 - graphPadX * 2;
                  const graphTop = 12;
                  const graphBottom = 74;
                  const graphH = graphBottom - graphTop;
                  const currentGraphX = graphPadX + ratio * graphW;
                  const currentGraphY = graphBottom - ratio * graphH;
                  const midLowHex = hslToHex(hsl.h, hsl.s, KNOB_MIN_LIGHTNESS);
                  const midHex = hslToHex(hsl.h, hsl.s, 50);
                  const midHighHex = hslToHex(hsl.h, hsl.s, KNOB_MAX_LIGHTNESS);

                  return (
                    <div className="px-4 pb-4 pt-1 space-y-3 border-t" style={{ borderColor: cardBorder }}>
                      {/* Target color selector (5 existing settings) */}
                      <div className="flex flex-wrap gap-1.5 pt-2" role="tablist" aria-label="Színbeállítás kiválasztása">
                        {DYNAMIC_COLOR_TARGETS.map((item) => {
                          const itemHex = settings[item.key] || item.fallback;
                          const isSelected = item.key === targetDef.key;
                          return (
                            <button
                              key={item.key}
                              type="button"
                              role="tab"
                              aria-selected={isSelected}
                              onClick={() => setDynamicColorTarget(item.key)}
                              style={
                                isSelected
                                  ? { backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight, color: textColor }
                                  : { backgroundColor: inputBg, borderColor: cardBorder, color: mutedTextColor }
                              }
                              className="px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all hover:opacity-90 min-h-[34px]"
                            >
                              <span
                                className="w-3 h-3 rounded-full shrink-0 border border-white/20"
                                style={{ backgroundColor: itemHex }}
                              />
                              <span>{item.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Compact Industrial Rotary Knob + Live Lightness Graph */}
                      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-3 items-center">
                        {/* Rotary Knob */}
                        <div className="flex flex-col items-center gap-1.5">
                          <div
                            role="slider"
                            tabIndex={0}
                            aria-label={`${targetDef.label} világosság`}
                            aria-valuemin={KNOB_MIN_LIGHTNESS}
                            aria-valuemax={KNOB_MAX_LIGHTNESS}
                            aria-valuenow={clampedLightness}
                            aria-valuetext={`${clampedLightness}% világosság (${hsl.hex})`}
                            onKeyDown={handleKnobKeyDown}
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              setIsKnobDragging(true);
                              updateFromPointer(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
                            }}
                            onPointerMove={(e) => {
                              if (!isKnobDragging) return;
                              updateFromPointer(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
                            }}
                            onPointerUp={(e) => {
                              if (!isKnobDragging) return;
                              setIsKnobDragging(false);
                              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                                e.currentTarget.releasePointerCapture(e.pointerId);
                              }
                            }}
                            onPointerCancel={() => setIsKnobDragging(false)}
                            className="et-focus-ring relative select-none touch-none cursor-grab active:cursor-grabbing rounded-full p-1"
                            style={{ width: 112, height: 112 }}
                          >
                            <svg viewBox="0 0 112 112" className="w-full h-full overflow-visible" aria-hidden="true">
                              {/* Outer subtle bezel */}
                              <circle
                                cx="56"
                                cy="56"
                                r="50"
                                fill={inputBg}
                                stroke={cardBorder}
                                strokeWidth="1"
                              />
                              {/* Background arc track */}
                              <path
                                d={trackPath}
                                fill="none"
                                stroke={cardBorder}
                                strokeWidth="5"
                                strokeLinecap="round"
                              />
                              {/* Active arc */}
                              {activeArcPath && (
                                <path
                                  d={activeArcPath}
                                  fill="none"
                                  stroke={hsl.hex}
                                  strokeWidth="5"
                                  strokeLinecap="round"
                                />
                              )}
                              {/* Inner metallic dial cap */}
                              <circle
                                cx="56"
                                cy="56"
                                r="30"
                                fill={headerBg}
                                stroke={cardBorder}
                                strokeWidth="1.25"
                              />
                              {/* Indicator line */}
                              <line
                                x1="56"
                                y1="56"
                                x2={needleEnd.x}
                                y2={needleEnd.y}
                                stroke={cardHighlight}
                                strokeWidth="2.5"
                                strokeLinecap="round"
                              />
                              <circle cx="56" cy="56" r="3.5" fill={cardHighlight} />
                            </svg>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label="Világosság csökkentése"
                              onClick={() => setTargetLightness(clampedLightness - 2)}
                              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                              className="w-8 h-8 rounded-lg border text-xs font-bold flex items-center justify-center cursor-pointer hover:opacity-90"
                            >
                              -
                            </button>
                            <span
                              className="px-2 py-1 rounded-lg text-[11px] font-mono font-bold tabular-nums border"
                              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: cardHighlight }}
                            >
                              {clampedLightness}%
                            </span>
                            <button
                              type="button"
                              aria-label="Világosság növelése"
                              onClick={() => setTargetLightness(clampedLightness + 2)}
                              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                              className="w-8 h-8 rounded-lg border text-xs font-bold flex items-center justify-center cursor-pointer hover:opacity-90"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* Real-time Lightness Graph + Readout */}
                        <div
                          style={{ backgroundColor: inputBg, borderColor: cardBorder }}
                          className="rounded-xl border p-3 space-y-2 min-w-0"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold flex items-center gap-1.5" style={{ color: textColor }}>
                              <span
                                className="w-3 h-3 rounded-sm border border-white/20 shrink-0"
                                style={{ backgroundColor: hsl.hex }}
                              />
                              {targetDef.label}
                            </span>
                            <span className="font-mono tabular-nums" style={{ color: mutedTextColor }}>
                              H:{hsl.h}° · S:{hsl.s}% · L:{clampedLightness}% · <strong style={{ color: textColor }}>{hsl.hex}</strong>
                            </span>
                          </div>

                          <svg
                            viewBox="0 0 240 88"
                            className="w-full h-22 block"
                            role="img"
                            aria-label={`${targetDef.label} világosság grafikon: ${clampedLightness}%`}
                          >
                            <defs>
                              <linearGradient id={`et-hsl-grad-${targetDef.key}`} x1="0%" y1="0%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor={midLowHex} />
                                <stop offset="50%" stopColor={midHex} />
                                <stop offset="100%" stopColor={midHighHex} />
                              </linearGradient>
                            </defs>
                            {/* Subtle horizontal grid */}
                            <line x1={graphPadX} y1={graphTop} x2={graphPadX + graphW} y2={graphTop} stroke={cardBorder} strokeDasharray="2 3" strokeWidth="1" />
                            <line x1={graphPadX} y1={graphTop + graphH / 2} x2={graphPadX + graphW} y2={graphTop + graphH / 2} stroke={cardBorder} strokeDasharray="2 3" strokeWidth="1" />
                            <line x1={graphPadX} y1={graphBottom} x2={graphPadX + graphW} y2={graphBottom} stroke={cardBorder} strokeWidth="1" />

                            {/* Tonal ramp area under curve */}
                            <polygon
                              points={`${graphPadX},${graphBottom} ${graphPadX + graphW},${graphTop} ${graphPadX + graphW},${graphBottom}`}
                              fill={`url(#et-hsl-grad-${targetDef.key})`}
                              fillOpacity="0.28"
                            />
                            {/* Lightness ramp line */}
                            <line
                              x1={graphPadX}
                              y1={graphBottom}
                              x2={graphPadX + graphW}
                              y2={graphTop}
                              stroke={`url(#et-hsl-grad-${targetDef.key})`}
                              strokeWidth="2.5"
                              strokeLinecap="round"
                            />
                            {/* Current position vertical hairline */}
                            <line
                              x1={currentGraphX}
                              y1={graphTop}
                              x2={currentGraphX}
                              y2={graphBottom}
                              stroke={cardHighlight}
                              strokeDasharray="3 2"
                              strokeWidth="1.25"
                            />
                            {/* Current position marker */}
                            <circle cx={currentGraphX} cy={currentGraphY} r="6" fill={hsl.hex} stroke={cardHighlight} strokeWidth="2" />
                            <text
                              x={graphPadX}
                              y="85"
                              fontSize="8"
                              fill={mutedTextColor}
                              fontFamily="monospace"
                            >
                              {KNOB_MIN_LIGHTNESS}%
                            </text>
                            <text
                              x={graphPadX + graphW / 2}
                              y="85"
                              fontSize="8"
                              fill={mutedTextColor}
                              textAnchor="middle"
                              fontFamily="monospace"
                            >
                              50%
                            </text>
                            <text
                              x={graphPadX + graphW}
                              y="85"
                              fontSize="8"
                              fill={mutedTextColor}
                              textAnchor="end"
                              fontFamily="monospace"
                            >
                              {KNOB_MAX_LIGHTNESS}%
                            </text>
                          </svg>
                        </div>
                      </div>
                    </div>
                  );
                })()}
              </div>

              {/* Central Admin Design System Controls (Local Preview until saved) */}
              <div style={{ borderColor: cardBorder }} className="pt-4 border-t space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal size={15} style={{ color: cardHighlight }} />
                    <span className="text-xs font-bold" style={{ color: textColor }}>
                      Központi Admin Design System (Üveg, Formák, Tipográfia, Animáció)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        visualEffects: { ...DEFAULT_VISUAL_EFFECTS },
                        adminDesign: { ...DEFAULT_ADMIN_DESIGN },
                      }))
                    }
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                    className="et-admin-btn-secondary et-focus-ring px-3 py-1.5 border text-[11px]"
                  >
                    <RotateCcw size={12} />
                    <span>Alaphelyzet</span>
                  </button>
                </div>

                {(() => {
                  const currentEffects = normalizeVisualEffects(settings.visualEffects);
                  const currentDesign = normalizeAdminDesign(settings.adminDesign);
                  const updateEffect = <K extends keyof VisualEffectsSettings>(key: K, value: number) => {
                    setSettings((prev) => ({
                      ...prev,
                      visualEffects: normalizeVisualEffects({
                        ...normalizeVisualEffects(prev.visualEffects),
                        [key]: value,
                      }),
                    }));
                  };
                  const updateDesign = <K extends keyof AdminDesignSettings>(key: K, value: AdminDesignSettings[K]) => {
                    setSettings((prev) => ({
                      ...prev,
                      adminDesign: normalizeAdminDesign({
                        ...normalizeAdminDesign(prev.adminDesign),
                        [key]: value,
                      }),
                    }));
                  };
                  const toggleGroup = (groupKey: 'glass' | 'shape' | 'typography' | 'motion') => {
                    setOpenDesignGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
                  };

                  const renderSlider = (
                    id: string,
                    label: string,
                    value: number,
                    unit: string,
                    bounds: { min: number; max: number; step: number },
                    onChange: (val: number) => void,
                    decimals = 0
                  ) => (
                    <label
                      key={id}
                      style={{ backgroundColor: inputBg, borderColor: cardBorder }}
                      className="p-3 rounded-xl border space-y-1.5 block"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold" style={{ color: textColor }}>
                          {label}
                        </span>
                        <span className="text-[11px] font-bold tabular-nums shrink-0" style={{ color: cardHighlight }}>
                          {decimals > 0 ? value.toFixed(decimals) : value}
                          {unit}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={bounds.min}
                        max={bounds.max}
                        step={bounds.step}
                        value={value}
                        aria-label={label}
                        onChange={(e) => onChange(Number(e.target.value))}
                        style={{ accentColor: cardHighlight }}
                        className="w-full cursor-pointer"
                      />
                    </label>
                  );

                  return (
                    <div className="space-y-3">
                      {/* Group 1: Üvegfelületek, kontraszt és mélység */}
                      <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="rounded-2xl border overflow-hidden">
                        <button
                          type="button"
                          onClick={() => toggleGroup('glass')}
                          className="et-focus-ring w-full px-4 py-3 flex items-center justify-between text-left text-xs font-bold cursor-pointer"
                          style={{ color: textColor }}
                        >
                          <span>Üvegfelületek, kontraszt és mélység (6 beállítás)</span>
                          {openDesignGroups.glass ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </button>
                        {openDesignGroups.glass && (
                          <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {renderSlider('glassOpacity', 'Üvegfelületek áttetszősége', currentEffects.glassOpacity, '%', VISUAL_EFFECT_BOUNDS.glassOpacity, (v) => updateEffect('glassOpacity', v))}
                            {renderSlider('glassBlur', 'Háttérelmosás (blur)', currentEffects.glassBlur, ' px', VISUAL_EFFECT_BOUNDS.glassBlur, (v) => updateEffect('glassBlur', v))}
                            {renderSlider('shadowIntensity', 'Árnyék intenzitása', currentEffects.shadowIntensity, '%', VISUAL_EFFECT_BOUNDS.shadowIntensity, (v) => updateEffect('shadowIntensity', v))}
                            {renderSlider('glowIntensity', 'Ragyogás intenzitása', currentEffects.glowIntensity, '%', VISUAL_EFFECT_BOUNDS.glowIntensity, (v) => updateEffect('glowIntensity', v))}
                            {renderSlider('borderIntensity', 'Keretek és elválasztók intenzitása', currentDesign.borderIntensity, '%', ADMIN_DESIGN_BOUNDS.borderIntensity, (v) => updateDesign('borderIntensity', v))}
                            {renderSlider('mutedContrast', 'Másodlagos szöveg kontraszt', currentDesign.mutedContrast, '%', ADMIN_DESIGN_BOUNDS.mutedContrast, (v) => updateDesign('mutedContrast', v))}
                          </div>
                        )}
                      </div>

                      {/* Group 2: Formák és térközök */}
                      <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="rounded-2xl border overflow-hidden">
                        <button
                          type="button"
                          onClick={() => toggleGroup('shape')}
                          className="et-focus-ring w-full px-4 py-3 flex items-center justify-between text-left text-xs font-bold cursor-pointer"
                          style={{ color: textColor }}
                        >
                          <span>Formák és térközök (6 beállítás)</span>
                          {openDesignGroups.shape ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </button>
                        {openDesignGroups.shape && (
                          <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {renderSlider('cardRadius', 'Kártyák lekerekítése', currentDesign.cardRadius, ' px', ADMIN_DESIGN_BOUNDS.cardRadius, (v) => updateDesign('cardRadius', v))}
                            {renderSlider('controlRadius', 'Gombok és inputok lekerekítése', currentDesign.controlRadius, ' px', ADMIN_DESIGN_BOUNDS.controlRadius, (v) => updateDesign('controlRadius', v))}
                            {renderSlider('modalRadius', 'Modálok lekerekítése', currentDesign.modalRadius, ' px', ADMIN_DESIGN_BOUNDS.modalRadius, (v) => updateDesign('modalRadius', v))}
                            {renderSlider('cardGap', 'Kártyák közötti távolság', currentDesign.cardGap, ' px', ADMIN_DESIGN_BOUNDS.cardGap, (v) => updateDesign('cardGap', v))}
                            {renderSlider('cardPadding', 'Belső kártyapadding', currentDesign.cardPadding, ' px', ADMIN_DESIGN_BOUNDS.cardPadding, (v) => updateDesign('cardPadding', v))}
                            {renderSlider('controlHeight', 'Vezérlőelemek magassága', currentDesign.controlHeight, ' px', ADMIN_DESIGN_BOUNDS.controlHeight, (v) => updateDesign('controlHeight', v))}
                          </div>
                        )}
                      </div>

                      {/* Group 3: Tipográfia */}
                      <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="rounded-2xl border overflow-hidden">
                        <button
                          type="button"
                          onClick={() => toggleGroup('typography')}
                          className="et-focus-ring w-full px-4 py-3 flex items-center justify-between text-left text-xs font-bold cursor-pointer"
                          style={{ color: textColor }}
                        >
                          <span>Tipográfia (4 beállítás)</span>
                          {openDesignGroups.typography ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </button>
                        {openDesignGroups.typography && (
                          <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {renderSlider('baseFontSize', 'Alap betűméret', currentDesign.baseFontSize, ' px', ADMIN_DESIGN_BOUNDS.baseFontSize, (v) => updateDesign('baseFontSize', v))}
                            {renderSlider('headingFontScale', 'Címsorok méretaránya', currentDesign.headingFontScale, '%', ADMIN_DESIGN_BOUNDS.headingFontScale, (v) => updateDesign('headingFontScale', v))}
                            {renderSlider('mutedFontScale', 'Másodlagos szövegek mérete', currentDesign.mutedFontScale, '%', ADMIN_DESIGN_BOUNDS.mutedFontScale, (v) => updateDesign('mutedFontScale', v))}
                            {renderSlider('headingWeight', 'Címsorok betűvastagsága', currentDesign.headingWeight, '', ADMIN_DESIGN_BOUNDS.headingWeight, (v) => updateDesign('headingWeight', v))}
                          </div>
                        )}
                      </div>

                      {/* Group 4: Animációk és interakciók */}
                      <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="rounded-2xl border overflow-hidden">
                        <button
                          type="button"
                          onClick={() => toggleGroup('motion')}
                          className="et-focus-ring w-full px-4 py-3 flex items-center justify-between text-left text-xs font-bold cursor-pointer"
                          style={{ color: textColor }}
                        >
                          <span>Animációk és interakciók (5 beállítás)</span>
                          {openDesignGroups.motion ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </button>
                        {openDesignGroups.motion && (
                          <div className="px-4 pb-4 space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              {renderSlider('motionIntensity', 'Animáció intenzitása', currentEffects.motionIntensity, '%', VISUAL_EFFECT_BOUNDS.motionIntensity, (v) => updateEffect('motionIntensity', v))}
                              {renderSlider('motionSpeed', 'Animáció sebessége', currentEffects.motionSpeed, '×', VISUAL_EFFECT_BOUNDS.motionSpeed, (v) => updateEffect('motionSpeed', v), 1)}
                              {renderSlider('hoverLift', 'Hover kiemelés', currentDesign.hoverLift, '%', ADMIN_DESIGN_BOUNDS.hoverLift, (v) => updateDesign('hoverLift', v))}
                              {renderSlider('focusRingWidth', 'Fókuszkeret vastagsága', currentDesign.focusRingWidth, ' px', ADMIN_DESIGN_BOUNDS.focusRingWidth, (v) => updateDesign('focusRingWidth', v))}
                            </div>
                            <label
                              style={{ backgroundColor: inputBg, borderColor: cardBorder }}
                              className="p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer"
                            >
                              <div>
                                <div className="text-[11px] font-semibold" style={{ color: textColor }}>
                                  Mozgások csökkentése / kikapcsolása
                                </div>
                                <div className="text-[10px]" style={{ color: mutedTextColor }}>
                                  Kikapcsolja a belépő és hover animációkat az Admin felületen.
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={currentDesign.reducedMotion}
                                onChange={(e) => updateDesign('reducedMotion', e.target.checked)}
                                style={{ accentColor: cardHighlight }}
                                className="w-4 h-4 cursor-pointer"
                              />
                            </label>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
              </div>

              {/* Center Column: Sticky Live Previews (Header + Admin Panel) */}
              <div className="lg:col-span-4 lg:sticky lg:top-[272px] self-start space-y-4 min-w-0">
                {/* Live Header Preview Card */}
                <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="p-4 rounded-2xl border space-y-2 shadow-sm">
                  <span className="text-xs font-bold text-gray-400 block">Fejléc Élő Előnézete</span>
                  <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl flex items-center justify-between shadow-sm">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={settings.logoUrl || '/logo.png'}
                        alt="Preview Logo"
                        className="h-8 w-auto object-contain shrink-0"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = '/logo.png';
                        }}
                      />
                      <span style={{ color: textColor }} className="text-base font-bold truncate">
                        {settings.siteTitle || 'ÉpítőTudás'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-3 py-1 rounded-lg text-xs font-extrabold text-black" style={{ backgroundColor: settings.primaryColor }}>
                        Kiemelés
                      </span>
                    </div>
                  </div>
                </div>

                {/* Live Admin Layout Preview */}
                <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="p-4 rounded-2xl border space-y-2 shadow-sm">
                <span className="text-xs font-bold block" style={{ color: mutedTextColor }}>
                  Admin Panel Élő Előnézete (Kártya, Gomb, Input, Táblázat, Modál)
                </span>
                <div
                  className="relative overflow-hidden p-4 rounded-2xl border transition-all space-y-3 shadow-md"
                  style={{
                    backgroundColor: settings.adminBgColor || '#0A0A0A',
                    borderColor: `${settings.adminAccentColor || '#FFC400'}40`,
                    ...(getAdminScopeCssVars(settings) as CSSProperties),
                    fontSize: 'var(--et-font-size-base, 14px)',
                  } as CSSProperties}
                >
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full blur-2xl"
                    style={{
                      opacity: 'calc(0.24 * var(--et-glow-intensity, 1))',
                      background: `radial-gradient(circle, ${settings.adminCardHighlightColor || '#FFC400'} 0%, transparent 70%)`,
                    }}
                  />
                  <div className="relative flex items-center justify-between border-b pb-2" style={{ borderColor: `${settings.adminAccentColor || '#FFC400'}30` }}>
                    <span className="et-admin-heading uppercase tracking-wider" style={{ color: settings.adminAccentColor || '#FFC400' }}>
                      ADMIN PANEL
                    </span>
                    <span
                      className="text-[10px] px-2 py-0.5 rounded font-bold"
                      style={{
                        backgroundColor: settings.adminAccentColor || '#FFC400',
                        color: getContrastTextColor(settings.adminAccentColor || '#FFC400'),
                      }}
                    >
                      Aktív Szín
                    </span>
                  </div>

                  {/* Card + Controls Preview */}
                  <div className="relative grid grid-cols-1 et-admin-grid text-xs">
                    <div
                      className="et-admin-glass et-admin-kpi-card border space-y-2.5"
                      style={{
                        borderColor: adjustColorBrightness(settings.adminCardBgColor || '#111111', 15),
                        color: getContrastTextColor(settings.adminCardBgColor || '#111111'),
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="et-admin-heading text-sm">Kártya &amp; Vezérlők</span>
                        <span
                          className="text-[10px] font-bold px-2 py-0.5 rounded border"
                          style={{
                            color: settings.adminCardHighlightColor || '#FFC400',
                            backgroundColor: `${settings.adminCardHighlightColor || '#FFC400'}1F`,
                            borderColor: `${settings.adminCardHighlightColor || '#FFC400'}40`,
                          }}
                        >
                          42 Cikk
                        </span>
                      </div>
                      <input
                        type="text"
                        readOnly
                        value="Keresőmező előnézet..."
                        aria-label="Előnézeti keresőmező"
                        style={{
                          backgroundColor: inputBg,
                          borderColor: cardBorder,
                          color: inputTextColor,
                        }}
                        className="et-admin-input w-full px-3 text-xs"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          style={{
                            backgroundColor: settings.adminCardHighlightColor || '#FFC400',
                            color: getContrastTextColor(settings.adminCardHighlightColor || '#FFC400'),
                          }}
                          className="et-admin-btn-primary et-focus-ring px-3"
                        >
                          Elsődleges
                        </button>
                        <button
                          type="button"
                          style={{
                            backgroundColor: headerBg,
                            borderColor: cardBorder,
                            color: getContrastTextColor(headerBg),
                          }}
                          className="et-admin-btn-secondary et-focus-ring border px-3"
                        >
                          Másodlagos
                        </button>
                      </div>
                    </div>

                    {/* Modal & Table Preview */}
                    <div className="space-y-2.5">
                      <div
                        className="et-admin-glass et-admin-modal border p-3 space-y-1.5"
                        style={{
                          borderColor: cardBorder,
                          color: getContrastTextColor(settings.adminCardBgColor || '#111111'),
                        }}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[11px]">Modál ablak minta</span>
                          <span className="et-admin-muted" style={{ color: `color-mix(in srgb, ${getContrastTextColor(settings.adminCardBgColor || '#111111')} var(--et-muted-contrast, 62%), transparent)` }}>
                            Esc
                          </span>
                        </div>
                        <p className="et-admin-muted" style={{ color: `color-mix(in srgb, ${getContrastTextColor(settings.adminCardBgColor || '#111111')} var(--et-muted-contrast, 62%), transparent)` }}>
                          Kerekítés, padding és másodlagos szöveg előnézete.
                        </p>
                      </div>

                      <div
                        className="et-admin-glass border overflow-hidden"
                        style={{
                          borderColor: cardBorder,
                          color: getContrastTextColor(settings.adminCardBgColor || '#111111'),
                        }}
                      >
                        <div className="et-admin-table-wrap">
                          <table className="et-admin-table">
                            <thead style={{ backgroundColor: headerBg }}>
                              <tr>
                                <th className="px-3 py-1.5 text-[10px]">Elem</th>
                                <th className="px-3 py-1.5 text-[10px]">Állapot</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td className="px-3 py-1.5 text-[11px]">Táblázat sor</td>
                                <td className="px-3 py-1.5 text-[11px]" style={{ color: settings.adminCardHighlightColor || '#FFC400' }}>Aktív</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                </div>
              </div>

              {/* Right Column: Admin Panel Color Settings */}
              <div className="lg:col-span-4 space-y-6 min-w-0">
                {/* ADMIN PANEL STYLING SECTION */}
                <div className="space-y-6">
                  <h3 style={{ color: textColor }} className="text-sm font-bold flex items-center gap-2">
                    <Shield size={18} style={{ color: cardHighlight }} /> Admin Panel Testreszabása (Kiemelés &amp; Háttér)
                  </h3>

                  {/* Admin Accent Color */}
                  <div className="space-y-3">
                    <label className="text-xs font-bold text-gray-400 block">Admin Panel Kiemelés Színe (Admin Accent Color)</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {PRESET_ADMIN_ACCENTS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => void applyAndSaveColorPreset({ adminAccentColor: preset.color })}
                          style={
                            (settings.adminAccentColor || '#FFC400') === preset.color
                              ? { backgroundColor: `${preset.color}20`, borderColor: preset.color }
                              : { backgroundColor: inputBg, borderColor: cardBorder }
                          }
                          className="p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer hover:opacity-90"
                        >
                          <div className="w-4 h-4 rounded-full shrink-0 shadow" style={{ backgroundColor: preset.color }} />
                          <span style={{ color: textColor }} className="text-[11px] font-bold truncate">{preset.name}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <input
                        type="color"
                        value={settings.adminAccentColor || '#FFC400'}
                        onChange={(e) => updateColorPreview({ adminAccentColor: e.target.value })}
                        className="w-12 h-10 rounded-xl bg-transparent border-0 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={settings.adminAccentColor || '#FFC400'}
                        onChange={(e) => updateColorPreview({ adminAccentColor: e.target.value })}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                      />
                      {renderSaveColorBtn('adminAccentColor', 'Admin kiemelés', settings.adminAccentColor || '#FFC400')}
                    </div>
                    {renderSavedSwatches('adminAccentColor')}
                  </div>

                  {/* Admin Background Color */}
                  <div style={{ borderColor: cardBorder }} className="space-y-3 pt-3 border-t">
                    <label className="text-xs font-bold text-gray-400 block">Admin Panel Háttér Színe (Admin Background Color)</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {PRESET_ADMIN_BACKGROUNDS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => void applyAndSaveColorPreset({ adminBgColor: preset.color })}
                          style={
                            (settings.adminBgColor || '#0A0A0A') === preset.color
                              ? { backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight }
                              : { backgroundColor: inputBg, borderColor: cardBorder }
                          }
                          className="p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer hover:opacity-90"
                        >
                          <div className="w-4 h-4 rounded-full shrink-0 border border-gray-600 shadow" style={{ backgroundColor: preset.color }} />
                          <span style={{ color: textColor }} className="text-[11px] font-bold truncate">{preset.name}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <input
                        type="color"
                        value={settings.adminBgColor || '#0A0A0A'}
                        onChange={(e) => updateColorPreview({ adminBgColor: e.target.value })}
                        className="w-12 h-10 rounded-xl bg-transparent border-0 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={settings.adminBgColor || '#0A0A0A'}
                        onChange={(e) => updateColorPreview({ adminBgColor: e.target.value })}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                      />
                      {renderSaveColorBtn('adminBgColor', 'Admin háttér', settings.adminBgColor || '#0A0A0A')}
                    </div>
                    {renderSavedSwatches('adminBgColor')}
                  </div>

                  {/* Admin Card Background Color */}
                  <div style={{ borderColor: cardBorder }} className="space-y-3 pt-3 border-t">
                    <label className="text-xs font-bold text-gray-400 block">Admin Csempék Háttérszíne (Admin Card/Tile Background)</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {PRESET_ADMIN_CARD_BGS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => void applyAndSaveColorPreset({ adminCardBgColor: preset.color })}
                          style={
                            (settings.adminCardBgColor || '#111111') === preset.color
                              ? { backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight }
                              : { backgroundColor: inputBg, borderColor: cardBorder }
                          }
                          className="p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer hover:opacity-90"
                        >
                          <div className="w-4 h-4 rounded-full shrink-0 border border-gray-600 shadow" style={{ backgroundColor: preset.color }} />
                          <span style={{ color: textColor }} className="text-[11px] font-bold truncate">{preset.name}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <input
                        type="color"
                        value={settings.adminCardBgColor || '#111111'}
                        onChange={(e) => updateColorPreview({ adminCardBgColor: e.target.value })}
                        className="w-12 h-10 rounded-xl bg-transparent border-0 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={settings.adminCardBgColor || '#111111'}
                        onChange={(e) => updateColorPreview({ adminCardBgColor: e.target.value })}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                      />
                      {renderSaveColorBtn('adminCardBgColor', 'Admin csempe', settings.adminCardBgColor || '#111111')}
                    </div>
                    {renderSavedSwatches('adminCardBgColor')}
                  </div>

                  {/* Admin Card Text & Badge Highlight Color */}
                  <div style={{ borderColor: cardBorder }} className="space-y-3 pt-3 border-t">
                    <label className="text-xs font-bold text-gray-400 block">Csempéken Szövegkiemelések Színe (Card Text &amp; Badge Highlight)</label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {PRESET_ADMIN_CARD_HIGHLIGHTS.map((preset) => (
                        <button
                          key={preset.name}
                          type="button"
                          onClick={() => void applyAndSaveColorPreset({ adminCardHighlightColor: preset.color })}
                          style={
                            (settings.adminCardHighlightColor || '#FFC400') === preset.color
                              ? { backgroundColor: `${preset.color}20`, borderColor: preset.color }
                              : { backgroundColor: inputBg, borderColor: cardBorder }
                          }
                          className="p-2.5 rounded-xl border text-left transition-all flex items-center gap-2.5 cursor-pointer hover:opacity-90"
                        >
                          <div className="w-4 h-4 rounded-full shrink-0 shadow" style={{ backgroundColor: preset.color }} />
                          <span style={{ color: textColor }} className="text-[11px] font-bold truncate">{preset.name}</span>
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 pt-1">
                      <input
                        type="color"
                        value={settings.adminCardHighlightColor || '#FFC400'}
                        onChange={(e) => updateColorPreview({ adminCardHighlightColor: e.target.value })}
                        className="w-12 h-10 rounded-xl bg-transparent border-0 cursor-pointer"
                      />
                      <input
                        type="text"
                        value={settings.adminCardHighlightColor || '#FFC400'}
                        onChange={(e) => updateColorPreview({ adminCardHighlightColor: e.target.value })}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                      />
                      {renderSaveColorBtn('adminCardHighlightColor', 'Kártya kiemelés', settings.adminCardHighlightColor || '#FFC400')}
                    </div>
                    {renderSavedSwatches('adminCardHighlightColor')}
                  </div>

                  {/* Separate Controls for Search/Inputs, Surface Headers, and Borders */}
                  {[
                    {
                      key: 'adminInputBgColor' as const,
                      label: 'Keresőmezők & Inputok Háttérszíne',
                      hint: 'Keresők, szövegmezők, legördülők háttere (üresen hagyva a csempéből számolja).',
                      effectiveColor: inputBg,
                    },
                    {
                      key: 'adminSurfaceBgColor' as const,
                      label: 'Belső Panelek & Táblázat Fejlécek Színe',
                      hint: 'Táblázat fejlécek, másodlagos gombok, belső panelek háttere.',
                      effectiveColor: headerBg,
                    },
                    {
                      key: 'adminBorderColor' as const,
                      label: 'Keretek & Elválasztók Színe',
                      hint: 'Kártyák, inputok és táblázatok körvonalainak színe.',
                      effectiveColor: cardBorder,
                    },
                  ].map((ctrl) => {
                    const customVal = settings[ctrl.key];
                    const pickerVal = /^#[0-9a-fA-F]{6}$/.test((ctrl.effectiveColor || '').trim())
                      ? ctrl.effectiveColor
                      : '#1F2937';
                    return (
                      <div key={ctrl.key} style={{ borderColor: cardBorder }} className="space-y-2 pt-3 border-t">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-bold text-gray-400 block">{ctrl.label}</label>
                          {customVal && (
                            <button
                              type="button"
                              onClick={() => updateColorPreview({ [ctrl.key]: undefined })}
                              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: mutedTextColor }}
                              className="px-2 py-0.5 rounded-lg border text-[10px] font-bold hover:opacity-90 cursor-pointer shrink-0"
                            >
                              Auto
                            </button>
                          )}
                        </div>
                        <p className="text-[11px]" style={{ color: mutedTextColor }}>
                          {ctrl.hint}
                        </p>
                        <div className="flex items-center gap-3">
                          <input
                            type="color"
                            value={pickerVal}
                            aria-label={ctrl.label}
                            onChange={(e) => updateColorPreview({ [ctrl.key]: e.target.value })}
                            className="w-12 h-10 rounded-xl bg-transparent border-0 cursor-pointer"
                          />
                          <input
                            type="text"
                            value={customVal ?? ''}
                            placeholder={`Auto (${ctrl.effectiveColor})`}
                            aria-label={`${ctrl.label} HEX`}
                            onChange={(e) => {
                              const val = e.target.value.trim();
                              updateColorPreview({ [ctrl.key]: val ? e.target.value : undefined });
                            }}
                            style={fieldStyle}
                            className="w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                          />
                          {renderSaveColorBtn(ctrl.key, ctrl.label, pickerVal)}
                        </div>
                        {renderSavedSwatches(ctrl.key)}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

              {/* Explicit Arculat Mentése Button */}
              <div style={{ borderColor: cardBorder }} className="pt-6 border-t flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs" style={{ color: mutedTextColor }}>
                    A kiválasztott arculati és admin színek az alábbi gombbal menthetők el véglegesen.
                  </p>
                  {saveStatus === 'success' && (
                    <p className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> Az arculat és a színek sikeresen elmentve!
                    </p>
                  )}
                  {saveStatus === 'error' && (
                    <p className="text-xs font-bold text-red-400 flex items-center gap-1.5">
                      <AlertCircle size={14} /> {saveErrorMsg || 'A mentés nem sikerült. Próbáld újra.'}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleSaveDesign}
                  disabled={saveStatus === 'saving'}
                  style={{ backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }}
                  className="et-admin-btn-primary et-focus-ring px-6 py-2.5 shadow-lg shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saveStatus === 'saving' ? (
                    <>
                      <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                      Mentés...
                    </>
                  ) : (
                    <>
                      <Save size={16} /> Arculat &amp; Színek Mentése
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
      )}

      {/* TAB: HERO IMAGES & ROTATION */}
      {activeTab === 'hero' && (
        <div className="space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Rotation Mode & Interval Settings */}
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="lg:col-span-1 border rounded-3xl p-6 space-y-6 shadow-xl h-fit">
              <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
                <ImageIcon size={20} style={{ color: cardHighlight }} /> Hero Működési Mód &amp; Időzítés
              </h2>

              <div className="space-y-3">
                <label className="text-xs font-bold text-gray-400 block">Váltási Mód (Rotation Mode)</label>
                <div className="space-y-2">
                  {[
                    {
                      mode: 'slideshow',
                      title: '🔄 Automatikus Slideshow',
                      desc: 'A képek automatikusan váltsák egymást N másodpercenként.',
                    },
                    {
                      mode: 'random',
                      title: '🎲 Random Kép Frissítéskor',
                      desc: 'Minden új oldalbetöltéskor/frissítéskor véletlenszerű képet sorsol.',
                    },
                    {
                      mode: 'static',
                      title: '📌 Statikus Egy Kép',
                      desc: 'Egyetlen rögzített kiemelt kép megjelenítése mindig.',
                    },
                  ].map((item) => (
                    <button
                      key={item.mode}
                      onClick={() => handleUpdateHeroConfig({ rotationMode: item.mode as HeroRotationMode })}
                      style={
                        heroState.config.rotationMode === item.mode
                          ? { backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight, color: textColor }
                          : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
                      }
                      className="w-full p-4 rounded-2xl border text-left transition-all cursor-pointer hover:opacity-90"
                    >
                      <div className="text-sm font-bold flex items-center justify-between">
                        <span>{item.title}</span>
                        {heroState.config.rotationMode === item.mode && (
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cardHighlight }} />
                        )}
                      </div>
                      <p className="text-xs text-gray-400 mt-1 leading-relaxed">{item.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {heroState.config.rotationMode === 'slideshow' && (
                <div style={{ borderColor: cardBorder }} className="pt-2 border-t">
                  <label className="text-xs font-bold text-gray-400 block mb-2">
                    Váltási Időköz (Másodperc)
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="number"
                      min={2}
                      max={60}
                      value={heroState.config.rotationIntervalSeconds}
                      onChange={(e) =>
                        handleUpdateHeroConfig({
                          rotationIntervalSeconds: Math.max(2, parseInt(e.target.value) || 5),
                        })
                      }
                      style={fieldStyle}
                      className="w-24 border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                    />
                    <span className="text-xs text-gray-400 font-semibold">másodperc képenként</span>
                  </div>
                </div>
              )}

              {/* Indicator Dots Toggle */}
              <div style={{ borderColor: cardBorder }} className="pt-3 border-t space-y-2">
                <label className="text-xs font-bold text-gray-400 block">
                  Navigációs Indikátor Pöttyök
                </label>
                <button
                  type="button"
                  onClick={() =>
                    handleUpdateHeroConfig({
                      showIndicators: !(heroState.config.showIndicators !== false),
                    })
                  }
                  style={
                    heroState.config.showIndicators !== false
                      ? { backgroundColor: 'rgba(16, 185, 129, 0.1)', borderColor: 'rgba(16, 185, 129, 0.3)', color: textColor }
                      : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
                  }
                  className="w-full p-3 rounded-2xl border text-left transition-all flex items-center justify-between cursor-pointer"
                >
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold block">
                      {heroState.config.showIndicators !== false
                        ? '🟢 Indikátor pöttyök láthatók'
                        : '⚪ Indikátor pöttyök rejtve'}
                    </span>
                    <p className="text-[11px] text-gray-400">
                      Alsó léptető pöttyök a kártya alján
                    </p>
                  </div>
                  <span
                    className={`w-3.5 h-3.5 rounded-full border ${
                      heroState.config.showIndicators !== false
                        ? 'bg-emerald-400 border-emerald-300'
                        : 'bg-gray-700 border-gray-600'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* Hero Images Management & Upload */}
            <div className="lg:col-span-2 space-y-6">
              {/* Add New Hero Image Card */}
              <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-4 shadow-xl">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <Plus size={20} style={{ color: cardHighlight }} /> Új Hero Kép Hozzáadása
                </h2>
                <form onSubmit={handleAddHeroImage} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-gray-400 block mb-1.5">
                        Kép URL Hivatkozás (Image URL)
                      </label>
                      <input
                        type="url"
                        required
                        value={newImageUrl}
                        onChange={(e) => setNewImageUrl(e.target.value)}
                        placeholder="https://images.unsplash.com/... vagy /hero-bg.jpg"
                        style={fieldStyle}
                        className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-gray-400 block mb-1.5">
                        Kép Leírása / Alt Szöveg
                      </label>
                      <input
                        type="text"
                        value={newAltText}
                        onChange={(e) => setNewAltText(e.target.value)}
                        placeholder="pl. Építőipari gépek munkában"
                        style={fieldStyle}
                        className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    style={{ backgroundColor: cardHighlight, color: '#000000' }}
                    className="px-5 py-2.5 font-extrabold text-xs rounded-xl transition-all cursor-pointer inline-flex items-center gap-2 shadow-md hover:opacity-90"
                  >
                    <Plus size={16} /> Kép Hozzáadása a Rendszerhez
                  </button>
                </form>
              </div>

              {/* Images List */}
              <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-4 shadow-xl">
                <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-3">
                  <h3 style={{ color: textColor }} className="text-base font-bold flex items-center gap-2">
                    <ImageIcon size={18} style={{ color: cardHighlight }} /> Aktív Hero Képek Listája ({heroState.images.length})
                  </h3>
                  <span className="text-xs text-gray-400">
                    {heroState.images.filter((i) => i.isActive).length} aktív megjelenítésben
                  </span>
                </div>

                <div className="space-y-3">
                  {heroState.images.map((img, index) => (
                    <div
                      key={img.id}
                      style={{
                        backgroundColor: img.isActive ? inputBg : cardBg,
                        borderColor: cardBorder,
                      }}
                      className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                        img.isActive ? '' : 'opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-4 min-w-0 flex-1">
                        <img
                          src={img.imageUrl}
                          alt={img.altText}
                          style={{ borderColor: cardBorder }}
                          className="w-24 h-16 rounded-xl object-cover border shrink-0 bg-black/40"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src = '/hero-construction.jpg';
                          }}
                        />
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span style={{ color: cardHighlight }} className="text-xs font-bold">#{img.displayOrder}</span>
                            <span style={{ color: textColor }} className="text-sm font-bold truncate max-w-[220px]">
                              {img.altText || 'Hero Kép'}
                            </span>
                            {img.isActive ? (
                              <span className="text-[10px] uppercase font-extrabold px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                Aktív
                              </span>
                            ) : (
                              <span className="text-[10px] uppercase font-extrabold px-2 py-0.5 rounded bg-gray-500/10 text-gray-400 border border-gray-500/20">
                                Inaktív
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono text-gray-400 truncate max-w-[300px]">
                            {img.imageUrl}
                          </p>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 self-end sm:self-center">
                        <button
                          onClick={() => handleMoveHeroImage(index, 'up')}
                          disabled={index === 0}
                          title="Mozgatás felfelé"
                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                          className="p-2 border disabled:opacity-30 rounded-lg transition-colors cursor-pointer hover:opacity-80"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          onClick={() => handleMoveHeroImage(index, 'down')}
                          disabled={index === heroState.images.length - 1}
                          title="Mozgatás lefelé"
                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                          className="p-2 border disabled:opacity-30 rounded-lg transition-colors cursor-pointer hover:opacity-80"
                        >
                          <ArrowDown size={14} />
                        </button>
                        <button
                          onClick={() => handleToggleHeroImageActive(img.id)}
                          className={`px-3 py-1.5 text-xs font-bold rounded-lg border transition-colors cursor-pointer ${
                            img.isActive
                              ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                              : 'bg-gray-800 text-gray-400 border-gray-700 hover:text-white'
                          }`}
                        >
                          {img.isActive ? 'Kikapcsolás' : 'Bekapcsolás'}
                        </button>
                        <button
                          onClick={() => handleDeleteHeroImage(img.id)}
                          title="Kép törlése"
                          className="p-2 bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: IMPRESSUM & CONTACT EDITING */}
      {activeTab === 'impressum' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Left Column: Szolgáltatói & Kapcsolati Adatok */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <ShieldCheck size={20} style={{ color: cardHighlight }} /> 1. Szolgáltató Cégadatai &amp; Kapcsolat
            </h2>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5 flex items-center gap-1.5">
                  <Building size={14} style={{ color: cardHighlight }} /> Hivatalos Cégnév
                </label>
                <input
                  type="text"
                  value={impressumData.companyName}
                  onChange={(e) => setImpressumData({ ...impressumData, companyName: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1.5">Cégjegyzékszám</label>
                  <input
                    type="text"
                    value={impressumData.regNumber}
                    onChange={(e) => setImpressumData({ ...impressumData, regNumber: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1.5">Adószám</label>
                  <input
                    type="text"
                    value={impressumData.taxNumber}
                    onChange={(e) => setImpressumData({ ...impressumData, taxNumber: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5 flex items-center gap-1.5">
                  <MapPin size={14} style={{ color: cardHighlight }} /> Székhely Címe
                </label>
                <input
                  type="text"
                  value={impressumData.address}
                  onChange={(e) => setImpressumData({ ...impressumData, address: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1.5 flex items-center gap-1.5">
                    <Mail size={14} style={{ color: cardHighlight }} /> Központi Email Cím
                  </label>
                  <input
                    type="email"
                    value={impressumData.email}
                    onChange={(e) => setImpressumData({ ...impressumData, email: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1.5 flex items-center gap-1.5">
                    <Phone size={14} style={{ color: cardHighlight }} /> Telefonszám
                  </label>
                  <input
                    type="text"
                    value={impressumData.phone}
                    onChange={(e) => setImpressumData({ ...impressumData, phone: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-3 text-sm focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Tárhelyszolgáltató, Dokumentum metaadatok & Szerzői jogok */}
          <div className="space-y-6">
            {/* Tárhelyszolgáltató */}
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-4 shadow-xl">
              <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
                <Globe size={20} style={{ color: cardHighlight }} /> 2. Tárhelyszolgáltató Adatai
              </h2>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1">Szolgáltató Neve</label>
                  <input
                    type="text"
                    value={impressumData.hostingName}
                    onChange={(e) => setImpressumData({ ...impressumData, hostingName: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1">Cím / Székhely</label>
                  <input
                    type="text"
                    value={impressumData.hostingAddress}
                    onChange={(e) => setImpressumData({ ...impressumData, hostingAddress: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1">Weboldal URL</label>
                  <input
                    type="text"
                    value={impressumData.hostingWebsite}
                    onChange={(e) => setImpressumData({ ...impressumData, hostingWebsite: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Dokumentum Verzió & Szerzői jogok */}
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-4 shadow-xl">
              <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
                <FileText size={20} style={{ color: cardHighlight }} /> 3. Jogi Nyilatkozat &amp; Verzió
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1">Hatálybalépés Kelte</label>
                  <input
                    type="text"
                    value={impressumData.effectiveDate}
                    onChange={(e) => setImpressumData({ ...impressumData, effectiveDate: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-400 block mb-1">Verziószám</label>
                  <input
                    type="text"
                    value={impressumData.version}
                    onChange={(e) => setImpressumData({ ...impressumData, version: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-sm font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Szerzői Jogok Nyilatkozata</label>
                <textarea
                  rows={4}
                  value={impressumData.copyrightContent}
                  onChange={(e) => setImpressumData({ ...impressumData, copyrightContent: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl p-3 text-xs focus:outline-none leading-relaxed"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: NAVIGATION & MENU ITEMS */}
      {activeTab === 'navigation' && (
        <div className="space-y-6">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 shadow-xl space-y-6">
            <div style={{ borderColor: cardBorder }} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
              <div>
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <Compass size={20} style={{ color: cardHighlight }} /> Dinamikus Menü- és Almenüszerkesztő Modul
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  Kezeld a weboldalon megjelenő összes főmenüt és almenüt: adj hozzá új elemeket, szerkeszd, töröld, mozgasd vagy tedd inaktívvá őket egyetlen kattintással.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={handleResetNavTree}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-3.5 py-2 border font-bold text-xs rounded-xl hover:opacity-90 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <RotateCcw size={14} /> Alaphelyzet
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenAddNavModal(null)}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 font-extrabold text-xs rounded-xl transition-all flex items-center gap-1.5 shadow-lg cursor-pointer hover:opacity-90"
                >
                  <Plus size={16} /> Új Főmenü Hozzáadása
                </button>
              </div>
            </div>

            {/* Information Guidance Banner */}
            <div style={{ backgroundColor: `${cardHighlight}15`, borderColor: `${cardHighlight}30` }} className="p-4 border rounded-2xl flex items-start gap-3 text-xs">
              <Info size={18} style={{ color: cardHighlight }} className="shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p style={{ color: textColor }} className="font-bold">Szerkesztési útmutató &amp; Élő Jelzések:</p>
                <ul className="list-disc list-inside text-gray-400 space-y-0.5 text-[11px] leading-relaxed">
                  <li><strong>Főmenük:</strong> A legfelső szinten megjelenő fülek a fejlécben.</li>
                  <li><strong>Almenük:</strong> A főmenü alá behúzott elemek, melyek a legördülő menüben és mobil harmonikában jelennek meg.</li>
                  <li><strong>Inaktívvá tétel:</strong> A szem ikonra (<Eye size={12} style={{ color: cardHighlight }} className="inline mx-0.5" /> / <EyeOff size={12} className="inline mx-0.5 text-gray-500" />) kattintva elrejtheted az elemet a látogatók elől anélkül, hogy törölnéd az adatbázisból.</li>
                  <li><strong>Sorrendezése:</strong> A nyilakkal (<ArrowUp size={12} className="inline" /> / <ArrowDown size={12} className="inline" />) megváltoztathatod a menüpontok sorrendjét.</li>
                </ul>
              </div>
            </div>

            {/* Tree Structure Listing */}
            <div className="space-y-4 pt-2">
              {navItems.filter((item) => item.parentId === null).sort((a, b) => a.displayOrder - b.displayOrder).map((mainItem, mainIdx, mainArr) => {
                const subItems = navItems.filter((sub) => sub.parentId === mainItem.id).sort((a, b) => a.displayOrder - b.displayOrder);

                return (
                  <div key={mainItem.id} style={{ borderColor: cardBorder, backgroundColor: inputBg }} className="border rounded-2xl overflow-hidden shadow-sm">
                    {/* Main Item Row */}
                    <div
                      style={{ backgroundColor: mainItem.isActive ? headerBg : cardBg }}
                      className={`p-4 flex flex-wrap items-center justify-between gap-3 ${mainItem.isActive ? '' : 'opacity-60'}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }}
                          className="w-6 h-6 rounded-lg border font-extrabold text-xs flex items-center justify-center shrink-0"
                        >
                          {mainItem.displayOrder}
                        </span>

                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span style={{ color: textColor }} className="text-sm font-extrabold truncate">{mainItem.label}</span>
                            {mainItem.badge && (
                              <span style={{ backgroundColor: `${cardHighlight}30`, color: cardHighlight }} className="text-[10px] px-2 py-0.5 rounded-full font-bold">
                                {mainItem.badge}
                              </span>
                            )}
                            {!mainItem.isActive && (
                              <span className="text-[10px] bg-red-500/20 text-red-400 px-2 py-0.5 rounded font-bold">
                                Rejtett (Inaktív)
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-mono text-gray-400">Útvonal: #{mainItem.page}</span>
                        </div>
                      </div>

                      {/* Main Item Actions */}
                      <div className="flex items-center gap-1 sm:gap-2">
                        {/* Toggle Active */}
                        <button
                          type="button"
                          onClick={() => handleToggleNavActive(mainItem.id)}
                          className={`p-2 rounded-xl border text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                            mainItem.isActive
                              ? 'bg-green-500/10 border-green-500/30 text-green-400 hover:bg-green-500/20'
                              : 'bg-gray-800/40 border-gray-700 text-gray-400 hover:bg-gray-800'
                          }`}
                          title={mainItem.isActive ? 'Megjelenítve a látogatóknak (Kattints az elrejtéshez)' : 'Elrejtve (Kattints a megjelenítéshez)'}
                        >
                          {mainItem.isActive ? <Eye size={15} /> : <EyeOff size={15} />}
                        </button>

                        {/* Reorder Up/Down */}
                        <button
                          type="button"
                          disabled={mainIdx === 0}
                          onClick={() => handleMoveNav(mainItem.id, 'up')}
                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                          className="p-2 border rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition-colors hover:opacity-80"
                          title="Mozgatás felfelé"
                        >
                          <ArrowUp size={14} />
                        </button>
                        <button
                          type="button"
                          disabled={mainIdx === mainArr.length - 1}
                          onClick={() => handleMoveNav(mainItem.id, 'down')}
                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                          className="p-2 border rounded-xl disabled:opacity-30 disabled:cursor-not-allowed transition-colors hover:opacity-80"
                          title="Mozgatás lefelé"
                        >
                          <ArrowDown size={14} />
                        </button>

                        {/* Add Subitem */}
                        <button
                          type="button"
                          onClick={() => handleOpenAddNavModal(mainItem.id)}
                          className="px-2.5 py-1.5 rounded-xl bg-blue-500/10 border border-blue-500/30 text-blue-400 hover:bg-blue-500/20 text-xs font-bold transition-colors flex items-center gap-1"
                        >
                          <Plus size={13} /> Almenü
                        </button>

                        {/* Edit */}
                        <button
                          type="button"
                          onClick={() => handleOpenEditNavModal(mainItem)}
                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                          className="p-2 border rounded-xl hover:opacity-80 transition-colors"
                          title="Szerkesztés"
                        >
                          <Edit3 size={14} />
                        </button>

                        {/* Delete */}
                        <button
                          type="button"
                          onClick={() => handleDeleteNav(mainItem.id)}
                          className="p-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                          title="Törlés"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>

                    {/* Child Submenu Tree */}
                    {subItems.length > 0 && (
                      <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="px-4 py-3 border-t space-y-2">
                        <div className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1">
                          <ChevronRight size={12} style={{ color: cardHighlight }} /> Almenü Pontok ({subItems.length} db)
                        </div>

                        {subItems.map((subItem, subIdx) => (
                          <div
                            key={subItem.id}
                            style={{
                              borderColor: cardBorder,
                              borderLeftColor: cardHighlight,
                              backgroundColor: subItem.isActive ? inputBg : cardBg,
                            }}
                            className={`ml-4 pl-4 border-l-2 py-2 px-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 transition-all ${
                              subItem.isActive ? '' : 'opacity-50'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: cardHighlight }} />
                              <div className="min-w-0">
                                <span style={{ color: textColor }} className="text-xs font-bold">{subItem.label}</span>
                                <span className="text-[11px] font-mono text-gray-400 ml-2">#{subItem.page}</span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5">
                              {/* Active Toggle */}
                              <button
                                type="button"
                                onClick={() => handleToggleNavActive(subItem.id)}
                                className={`p-1.5 rounded-lg border text-xs font-bold transition-all ${
                                  subItem.isActive
                                    ? 'bg-green-500/10 border-green-500/30 text-green-400'
                                    : 'bg-gray-800/40 border-gray-700 text-gray-400'
                                }`}
                              >
                                {subItem.isActive ? <Eye size={13} /> : <EyeOff size={13} />}
                              </button>

                              {/* Up/Down */}
                              <button
                                type="button"
                                disabled={subIdx === 0}
                                onClick={() => handleMoveNav(subItem.id, 'up')}
                                style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                                className="p-1.5 border rounded-lg disabled:opacity-30 transition-colors hover:opacity-80"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                disabled={subIdx === subItems.length - 1}
                                onClick={() => handleMoveNav(subItem.id, 'down')}
                                style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                                className="p-1.5 border rounded-lg disabled:opacity-30 transition-colors hover:opacity-80"
                              >
                                <ArrowDown size={12} />
                              </button>

                              {/* Edit */}
                              <button
                                type="button"
                                onClick={() => handleOpenEditNavModal(subItem)}
                                style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                                className="p-1.5 border rounded-lg hover:opacity-80 transition-colors"
                              >
                                <Edit3 size={13} />
                              </button>

                              {/* Delete */}
                              <button
                                type="button"
                                onClick={() => handleDeleteNav(subItem.id)}
                                className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-colors"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB: CALCULATOR PRICING CONFIGURATOR */}
      {activeTab === 'calculators' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl max-w-4xl">
          <div>
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <Calculator size={20} style={{ color: cardHighlight }} /> Kalkulátor Anyag- és Munkadíj Egységárak
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Az itt megadott alapértelmezett egységárak és szorzók alapján számítja ki a rendszer az anyagköltségeket a Számítások &amp; Kalkulátorok oldalon.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">C20/25 Transzportbeton Egységár (Ft / m³)</label>
              <input
                type="number"
                value={calcConfig.concretePricePerM3}
                onChange={(e) => setCalcConfig({ ...calcConfig, concretePricePerM3: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">Alapértelmezett: 32,000 Ft / m³</span>
            </div>

            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">Falazóhabarcs Egységár (Ft / m²)</label>
              <input
                type="number"
                value={calcConfig.masonryMortarPricePerM2}
                onChange={(e) => setCalcConfig({ ...calcConfig, masonryMortarPricePerM2: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">Alapértelmezett: 4,500 Ft / m²</span>
            </div>

            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">Homlokzati Hőszigetelés Egységár (Ft / m²)</label>
              <input
                type="number"
                value={calcConfig.insulationPricePerM2}
                onChange={(e) => setCalcConfig({ ...calcConfig, insulationPricePerM2: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">Alapértelmezett: 6,800 Ft / m²</span>
            </div>

            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">Csemperagasztó Egységár (Ft / kg)</label>
              <input
                type="number"
                value={calcConfig.tilingAdhesivePricePerKg}
                onChange={(e) => setCalcConfig({ ...calcConfig, tilingAdhesivePricePerKg: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">Alapértelmezett: 350 Ft / kg</span>
            </div>

            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">Gipszkarton Tábla Egységár (Ft / m²)</label>
              <input
                type="number"
                value={calcConfig.drywallBoardPricePerM2}
                onChange={(e) => setCalcConfig({ ...calcConfig, drywallBoardPricePerM2: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">Alapértelmezett: 2,200 Ft / m²</span>
            </div>

            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">Tetőcserép Egységár (Ft / m²)</label>
              <input
                type="number"
                value={calcConfig.roofingTilePricePerM2}
                onChange={(e) => setCalcConfig({ ...calcConfig, roofingTilePricePerM2: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">Alapértelmezett: 5,400 Ft / m²</span>
            </div>

            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">Munkadíj Becslési Szorzó</label>
              <input
                type="number"
                step="0.05"
                value={calcConfig.laborCostMultiplier}
                onChange={(e) => setCalcConfig({ ...calcConfig, laborCostMultiplier: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">pl. 1.25 = anyagköltség + 25% munkadíj</span>
            </div>

            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
              <label className="text-xs font-bold text-gray-400 block">ÁFA Kulcs (%)</label>
              <input
                type="number"
                value={calcConfig.vatRatePercent}
                onChange={(e) => setCalcConfig({ ...calcConfig, vatRatePercent: Number(e.target.value) })}
                style={fieldStyle}
                className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
              />
              <span className="text-[11px] text-gray-400">Alapértelmezett: 27 %</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB: LEGAL DOCUMENTS WYSIWYG SECTION EDITOR */}
      {activeTab === 'legal' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl max-w-4xl">
          <div style={{ borderColor: cardBorder }} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b pb-4">
            <div>
              <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                <Shield size={20} style={{ color: cardHighlight }} /> Jogi Szövegek &amp; Szabályzatok Szerkesztője
              </h2>
              <p className="text-xs text-gray-400 mt-1">
                Szerkeszd élőben az Adatvédelmi Tájékoztató (GDPR), az ÁSZF és a Süti Szabályzat szekcióit, törzsszövegeit és felsorolási pontjait.
              </p>
            </div>
          </div>

          {/* Subtab Selector */}
          <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="flex items-center gap-2 p-1.5 rounded-2xl border overflow-x-auto">
            {[
              { key: 'privacyPolicy', label: '🔒 Adatvédelem (GDPR)' },
              { key: 'terms', label: '📄 ÁSZF Szerződési Feltételek' },
              { key: 'cookiePolicy', label: '🍪 Süti (Cookie) Szabályzat' },
            ].map((sub) => (
              <button
                key={sub.key}
                type="button"
                onClick={() => setActiveLegalDocTab(sub.key as typeof activeLegalDocTab)}
                style={
                  activeLegalDocTab === sub.key
                    ? { backgroundColor: cardHighlight, color: '#000000' }
                    : { backgroundColor: cardBg, color: textColor }
                }
                className="px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer hover:opacity-90"
              >
                {sub.label}
              </button>
            ))}
          </div>

          {/* DOCUMENT HEADER METADATA */}
          <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 rounded-2xl border space-y-4 shadow-sm">
            <h3 style={{ color: cardHighlight }} className="text-xs font-bold uppercase tracking-wider">
              Dokumentum Fejléc Adatok ({activeLegalDocTab})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="font-bold text-gray-400 block mb-1">Címsor *</label>
                <input
                  type="text"
                  value={legalDocs[activeLegalDocTab].title}
                  onChange={(e) =>
                    setLegalDocs({
                      ...legalDocs,
                      [activeLegalDocTab]: { ...legalDocs[activeLegalDocTab], title: e.target.value },
                    })
                  }
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2 focus:outline-none"
                />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Verziószám *</label>
                <input
                  type="text"
                  value={legalDocs[activeLegalDocTab].version}
                  onChange={(e) =>
                    setLegalDocs({
                      ...legalDocs,
                      [activeLegalDocTab]: { ...legalDocs[activeLegalDocTab], version: e.target.value },
                    })
                  }
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2 font-mono focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* SECTIONS EDITOR FOR PRIVACY POLICY & TERMS */}
          {(activeLegalDocTab === 'privacyPolicy' || activeLegalDocTab === 'terms') && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <h3 style={{ color: textColor }} className="text-sm font-bold flex items-center gap-2">
                  <FileText size={16} style={{ color: cardHighlight }} /> Szekciók &amp; Törzsszövegek ({legalDocs[activeLegalDocTab].sections.length} db szekció)
                </h3>
                <button
                  type="button"
                  onClick={() => handleAddLegalSection(activeLegalDocTab)}
                  style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }}
                  className="px-3.5 py-1.5 border text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                >
                  <Plus size={14} /> Új Szekció Hozzáadása
                </button>
              </div>

              <div className="space-y-4">
                {legalDocs[activeLegalDocTab].sections.map((sec, idx) => (
                  <div key={idx} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="border rounded-2xl p-5 space-y-4 shadow-sm hover:opacity-95 transition-colors">
                    <div style={{ borderColor: cardBorder }} className="flex items-center justify-between gap-3 border-b pb-3">
                      <span style={{ color: cardHighlight }} className="text-xs font-mono font-bold">#{idx + 1}. Szekció</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleMoveLegalSection(activeLegalDocTab, idx, 'up')}
                          disabled={idx === 0}
                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                          className="p-1.5 border disabled:opacity-40 rounded-lg text-xs hover:opacity-80"
                          title="Mozgatás Fel"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveLegalSection(activeLegalDocTab, idx, 'down')}
                          disabled={idx === legalDocs[activeLegalDocTab].sections.length - 1}
                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                          className="p-1.5 border disabled:opacity-40 rounded-lg text-xs hover:opacity-80"
                          title="Mozgatás Le"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLegalSection(activeLegalDocTab, idx)}
                          className="p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-lg text-xs ml-2 cursor-pointer"
                          title="Szekció Törlése"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3 text-xs">
                      <div>
                        <label className="font-bold text-gray-400 block mb-1">Szekció Címsor (Alcím)</label>
                        <input
                          type="text"
                          value={sec.title}
                          onChange={(e) => handleUpdateLegalSection(activeLegalDocTab, idx, 'title', e.target.value)}
                          style={fieldStyle}
                          className="w-full border rounded-xl px-4 py-2 font-bold focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="font-bold text-gray-400 block mb-1">Szekció Törzsszövege (RichText / Bekezdések)</label>
                        <textarea
                          rows={4}
                          value={sec.text}
                          onChange={(e) => handleUpdateLegalSection(activeLegalDocTab, idx, 'text', e.target.value)}
                          style={fieldStyle}
                          className="w-full border rounded-xl p-3 focus:outline-none leading-relaxed"
                        />
                      </div>

                      <div>
                        <label className="font-bold text-gray-400 block mb-1">Felsorolási Pontok (Soronként 1 elem, opcionális)</label>
                        <textarea
                          rows={3}
                          value={(sec as { list?: string[] }).list ? (sec as { list?: string[] }).list!.join('\n') : ''}
                          onChange={(e) =>
                            handleUpdateLegalSection(
                              activeLegalDocTab,
                              idx,
                              'list',
                              e.target.value.split('\n').map((s) => s.trim()).filter(Boolean)
                            )
                          }
                          placeholder="pl. 1. Pontos név és címtárolás&#10;2. Email cím titkosított hash formátumban"
                          style={fieldStyle}
                          className="w-full border rounded-xl p-3 font-mono text-[11px] focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: ABOUT PAGE SETTINGS */}
      {activeTab === 'about' && (
        <div className="space-y-8 max-w-4xl">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <Info size={20} style={{ color: cardHighlight }} /> 1. Rólunk Fejléc &amp; Hero Szövegek
            </h2>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Hero Kiemelt Címke (Tagline)</label>
                <input
                  type="text"
                  value={aboutSettings.heroTagline}
                  onChange={(e) => setAboutSettings({ ...aboutSettings, heroTagline: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-sm focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Hero Főcím</label>
                <input
                  type="text"
                  value={aboutSettings.heroTitle}
                  onChange={(e) => setAboutSettings({ ...aboutSettings, heroTitle: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-sm font-bold focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Hero Alcím / Bevezető Szöveg</label>
                <textarea
                  rows={3}
                  value={aboutSettings.heroDescription}
                  onChange={(e) => setAboutSettings({ ...aboutSettings, heroDescription: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl p-3 text-sm focus:outline-none leading-relaxed"
                />
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <Building size={20} style={{ color: cardHighlight }} /> 2. Bemutatkozás Szövegek
            </h2>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Bemutatkozás Címsor</label>
                <input
                  type="text"
                  value={aboutSettings.introTitle}
                  onChange={(e) => setAboutSettings({ ...aboutSettings, introTitle: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-sm font-bold focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Bemutatkozás Leírása</label>
                <textarea
                  rows={3}
                  value={aboutSettings.introDescription}
                  onChange={(e) => setAboutSettings({ ...aboutSettings, introDescription: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl p-3 text-sm focus:outline-none leading-relaxed"
                />
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <Target size={20} style={{ color: cardHighlight }} /> 3. Küldetés &amp; Vízió (Jövőkép)
            </h2>

            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 block">Küldetés Címsor</label>
                  <input
                    type="text"
                    value={aboutSettings.missionTitle}
                    onChange={(e) => setAboutSettings({ ...aboutSettings, missionTitle: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2 text-sm font-bold"
                  />
                  <label className="text-xs font-bold text-gray-400 block pt-1">Küldetés Leírása</label>
                  <textarea
                    rows={4}
                    value={aboutSettings.missionDescription}
                    onChange={(e) => setAboutSettings({ ...aboutSettings, missionDescription: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl p-3 text-sm leading-relaxed"
                  />
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 block">Vízió (Jövőkép) Címsor</label>
                  <input
                    type="text"
                    value={aboutSettings.visionTitle}
                    onChange={(e) => setAboutSettings({ ...aboutSettings, visionTitle: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2 text-sm font-bold"
                  />
                  <label className="text-xs font-bold text-gray-400 block pt-1">Vízió Leírása</label>
                  <textarea
                    rows={4}
                    value={aboutSettings.visionDescription}
                    onChange={(e) => setAboutSettings({ ...aboutSettings, visionDescription: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl p-3 text-sm leading-relaxed"
                  />
                </div>
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <ShieldCheck size={20} style={{ color: cardHighlight }} /> 4. Alapértékek &amp; Pillérek
            </h2>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Értékek Címsor</label>
                <input
                  type="text"
                  value={aboutSettings.valuesTitle}
                  onChange={(e) => setAboutSettings({ ...aboutSettings, valuesTitle: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-sm font-bold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1">Értékek Bevezető Leírása</label>
                <textarea
                  rows={2}
                  value={aboutSettings.valuesDescription}
                  onChange={(e) => setAboutSettings({ ...aboutSettings, valuesDescription: e.target.value })}
                  style={fieldStyle}
                  className="w-full border rounded-xl p-3 text-sm leading-relaxed"
                />
              </div>

              <div style={{ borderColor: cardBorder }} className="pt-4 border-t space-y-4">
                <h3 style={{ color: cardHighlight }} className="text-sm font-extrabold">Három Fő Pillér</h3>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                    <label style={{ color: textColor }} className="text-xs font-bold block">1. Pillér Címe</label>
                    <input
                      type="text"
                      value={aboutSettings.pillar1Title}
                      onChange={(e) => setAboutSettings({ ...aboutSettings, pillar1Title: e.target.value })}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-1.5 text-xs font-bold"
                    />
                    <label className="text-xs font-bold text-gray-400 block pt-1">1. Pillér Leírása</label>
                    <textarea
                      rows={3}
                      value={aboutSettings.pillar1Desc}
                      onChange={(e) => setAboutSettings({ ...aboutSettings, pillar1Desc: e.target.value })}
                      style={fieldStyle}
                      className="w-full border rounded-xl p-2 text-xs leading-relaxed"
                    />
                  </div>

                  <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                    <label style={{ color: textColor }} className="text-xs font-bold block">2. Pillér Címe</label>
                    <input
                      type="text"
                      value={aboutSettings.pillar2Title}
                      onChange={(e) => setAboutSettings({ ...aboutSettings, pillar2Title: e.target.value })}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-1.5 text-xs font-bold"
                    />
                    <label className="text-xs font-bold text-gray-400 block pt-1">2. Pillér Leírása</label>
                    <textarea
                      rows={3}
                      value={aboutSettings.pillar2Desc}
                      onChange={(e) => setAboutSettings({ ...aboutSettings, pillar2Desc: e.target.value })}
                      style={fieldStyle}
                      className="w-full border rounded-xl p-2 text-xs leading-relaxed"
                    />
                  </div>

                  <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                    <label style={{ color: textColor }} className="text-xs font-bold block">3. Pillér Címe</label>
                    <input
                      type="text"
                      value={aboutSettings.pillar3Title}
                      onChange={(e) => setAboutSettings({ ...aboutSettings, pillar3Title: e.target.value })}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-1.5 text-xs font-bold"
                    />
                    <label className="text-xs font-bold text-gray-400 block pt-1">3. Pillér Leírása</label>
                    <textarea
                      rows={3}
                      value={aboutSettings.pillar3Desc}
                      onChange={(e) => setAboutSettings({ ...aboutSettings, pillar3Desc: e.target.value })}
                      style={fieldStyle}
                      className="w-full border rounded-xl p-2 text-xs leading-relaxed"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ADS & MONETIZATION */}
      {activeTab === 'ads' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl max-w-4xl">
          <div>
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <Megaphone size={20} style={{ color: cardHighlight }} /> Reklámok &amp; Partneri Ajánlatok Globális Kapcsolói
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Engedélyezd vagy tiltsd le a weboldalon megjelenő reklám- és affiliate felületeket.
            </p>
          </div>

          <div className="space-y-4">
            {[
              {
                key: 'showTopBanners',
                title: 'Felső Kiemelt Reklámsáv (Top Banner)',
                desc: 'A főoldal tetején megjelenő széles partneri reklámsáv engedélyezése.',
                value: settings.showTopBanners,
              },
              {
                key: 'showSidebarAds',
                title: 'Oldalsávos Hirdetések (Sidebar Ads)',
                desc: 'A cikkek és kategóriák oldalsávjában megjelenő szponzori kártyák.',
                value: settings.showSidebarAds,
              },
              {
                key: 'showAffiliateOffers',
                title: 'Partneri & Affiliate Ajánlatok az Eszközök alatt',
                desc: 'Az Eszközök adatlapjának alján található vásárlási hivatkozások.',
                value: settings.showAffiliateOffers,
              },
            ].map((adOption) => (
              <div
                key={adOption.key}
                style={{ backgroundColor: inputBg, borderColor: cardBorder }}
                className="p-5 border rounded-2xl flex items-center justify-between"
              >
                <div className="space-y-1">
                  <h4 style={{ color: textColor }} className="text-sm font-bold">{adOption.title}</h4>
                  <p className="text-xs text-gray-400">{adOption.desc}</p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setSettings((prev) => ({
                      ...prev,
                      [adOption.key]: !prev[adOption.key as keyof SiteSettings],
                    }))
                  }
                  style={adOption.value ? { backgroundColor: cardHighlight } : { backgroundColor: '#374151' }}
                  className="w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer"
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-black absolute top-0.5 transition-transform ${
                      adOption.value ? 'right-0.5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>
            ))}
          </div>

          {onNavigate && (
            <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex items-center justify-between">
              <span className="text-xs text-gray-400">Egyedi reklámkampányok kezelése az Admin Ads menüben</span>
              <button
                type="button"
                onClick={() => onNavigate('ads')}
                style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }}
                className="px-4 py-2 border font-bold text-xs rounded-xl hover:opacity-90 transition-all cursor-pointer"
              >
                Ugrás a Reklámkezelőbe
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SYSTEM & SECURITY */}
      {activeTab === 'system' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl max-w-4xl">
          <div>
            <h2 style={{ color: textColor, borderColor: cardBorder }} className="text-lg font-bold border-b pb-3 flex items-center gap-2">
              <ShieldAlert size={20} style={{ color: cardHighlight }} /> Rendszer &amp; Biztonsági Beállítások
            </h2>
            <p className="text-xs text-gray-400 mt-1">
              Karbantartási mód, látogatói korlátozások és regisztráció kezelése.
            </p>
          </div>

          <div className="space-y-6">
            {/* Maintenance mode */}
            <div className="p-5 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-bold text-amber-400">Karbantartási Mód (Maintenance Mode)</h4>
                  <p className="text-xs text-amber-200/80">Ha be van kapcsolva, a látogatóknak karbantartási üzenet jelenik meg.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSettings({ ...settings, maintenanceMode: !settings.maintenanceMode })}
                  className={`w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                    settings.maintenanceMode ? 'bg-amber-500' : 'bg-gray-700'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-black absolute top-0.5 transition-transform ${
                      settings.maintenanceMode ? 'right-0.5' : 'left-0.5'
                    }`}
                  />
                </button>
              </div>

              {settings.maintenanceMode && (
                <div>
                  <label className="text-xs font-bold text-gray-300 block mb-1">Karbantartási Üzenet</label>
                  <textarea
                    rows={2}
                    value={settings.maintenanceMessage}
                    onChange={(e) => setSettings({ ...settings, maintenanceMessage: e.target.value })}
                    style={fieldStyle}
                    className="w-full border rounded-xl p-3 text-xs focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Registration toggle */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl flex items-center justify-between">
              <div>
                <h4 style={{ color: textColor }} className="text-sm font-bold">Új Felhasználók Regisztrációjának Engedélyezése</h4>
                <p className="text-xs text-gray-400">Ha kikapcsolod, az új regisztrációk ideiglenesen fel vannak függesztve.</p>
              </div>
              <button
                type="button"
                onClick={() => setSettings({ ...settings, allowRegistration: !settings.allowRegistration })}
                style={settings.allowRegistration ? { backgroundColor: cardHighlight } : { backgroundColor: '#374151' }}
                className="w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-black absolute top-0.5 transition-transform ${
                    settings.allowRegistration ? 'right-0.5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Auth requirement for detailed glossary */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl flex items-center justify-between">
              <div>
                <h4 style={{ color: textColor }} className="text-sm font-bold">Részletes Fogalomtár Regisztrációhoz Kötése</h4>
                <p className="text-xs text-gray-400">A fogalmak részletes videói, leírásai és diáit csak a bejelentkezett userek láthatják.</p>
              </div>
              <button
                type="button"
                onClick={() => setSettings({ ...settings, requireAuthForDetailedGlossary: !settings.requireAuthForDetailedGlossary })}
                style={settings.requireAuthForDetailedGlossary ? { backgroundColor: cardHighlight } : { backgroundColor: '#374151' }}
                className="w-12 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer"
              >
                <div
                  className={`w-5 h-5 rounded-full bg-black absolute top-0.5 transition-transform ${
                    settings.requireAuthForDetailedGlossary ? 'right-0.5' : 'left-0.5'
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: ICONS, PWA & SOCIAL SHARING */}
      {activeTab === 'icons_sharing' && (
        <div className="space-y-8">
          {/* Header Card & Audit Action */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <Share2 size={22} style={{ color: cardHighlight }} /> Webhely ikonok, gyorshívó és megosztási beállítások
                </h2>
                <p className="text-xs text-gray-400 mt-1">
                  Favicon (.ico, SVG, PNG), Apple Touch Icon, Android/PWA ikonok, Open Graph megosztási kép és metaadatok, valamint a PWA manifest központi testreszabása.
                </p>
              </div>
              <button
                type="button"
                onClick={runIconAudit}
                style={{ backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight, color: cardHighlight }}
                className="px-4 py-2.5 border rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all hover:opacity-90 cursor-pointer shadow-sm"
              >
                <ShieldCheck size={16} /> Ikonok és megosztási beállítások ellenőrizése
              </button>
            </div>
          </div>

          {/* SZEKCIÓ 1: BÖNGÉSZŐ- ÉS GYORSHÍVÓIKONOK */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h3 style={{ color: cardHighlight, borderColor: cardBorder }} className="text-base font-extrabold border-b pb-3 flex items-center gap-2">
              <AppWindow size={20} /> 1. Böngésző- és gyorshívóikonok (Favicon &amp; PWA Icons)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                {
                  key: 'faviconIcoUrl' as const,
                  label: 'Favicon (.ico)',
                  recommended: '16×16 és 32×32 px ICO fájl',
                  accept: '.ico,image/x-icon,image/vnd.microsoft.icon',
                  recW: 32,
                  recH: 32,
                  fallback: '/favicon.ico',
                },
                {
                  key: 'faviconSvgUrl' as const,
                  label: 'PNG Favicon (.png)',
                  recommended: '32×32 px PNG (vagy .svg)',
                  accept: '.png,.svg,image/png,image/svg+xml',
                  recW: 32,
                  recH: 32,
                  fallback: '/favicon-32x32.png',
                },
                {
                  key: 'faviconPngUrl' as const,
                  label: 'PNG Favicon (.png)',
                  recommended: '32×32 px PNG',
                  accept: '.png,image/png',
                  recW: 32,
                  recH: 32,
                  fallback: '/favicon-32x32.png',
                },
                {
                  key: 'pwaIcon192Url' as const,
                  label: 'Android / PWA ikon',
                  recommended: '192×192 px PNG',
                  accept: '.png,image/png',
                  recW: 192,
                  recH: 192,
                  fallback: '/android-chrome-192x192.png',
                },
                {
                  key: 'pwaIcon512Url' as const,
                  label: 'Nagy PWA ikon',
                  recommended: '512×512 px PNG',
                  accept: '.png,image/png',
                  recW: 512,
                  recH: 512,
                  fallback: '/android-chrome-512x512.png',
                },
                {
                  key: 'appleTouchIconUrl' as const,
                  label: 'Apple Touch Icon',
                  recommended: '180×180 px PNG',
                  accept: '.png,image/png',
                  recW: 180,
                  recH: 180,
                  fallback: '/apple-touch-icon.png',
                },
              ].map((item) => {
                const currentUrl = settings[item.key] || item.fallback;
                const stats = iconStats[item.key];
                return (
                  <div
                    key={item.key}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder }}
                    className="p-5 border rounded-2xl space-y-4 shadow-sm flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide">
                          {item.label}
                        </label>
                        <span className="text-[10px] font-mono opacity-60 bg-black/30 px-2 py-0.5 rounded border border-white/10">
                          {item.recommended}
                        </span>
                      </div>

                      {/* Image Dropzone & File Input */}
                      <label
                        style={{ borderColor: cardBorder, backgroundColor: adjustColorBrightness(inputBg, -4) }}
                        className="p-4 border-2 border-dashed rounded-xl text-center flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-gray-400 transition-all"
                      >
                        <input
                          type="file"
                          accept={item.accept}
                          className="hidden"
                          onChange={(e) => {
                            if (e.target.files && e.target.files[0]) {
                              processIconFile(item.key, e.target.files[0], item.recW, item.recH);
                            }
                          }}
                        />
                        <Upload size={18} style={{ color: cardHighlight }} />
                        <span className="text-[11px] font-bold text-gray-300">Fájl kiválasztása vagy drag &amp; drop</span>
                        <span className="text-[10px] text-gray-500">Kattints ide a feltöltéshez</span>
                      </label>

                      {/* Manual URL Text Field */}
                      <div>
                        <input
                          type="text"
                          value={settings[item.key] || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            const updated = { ...settings, [item.key]: val, iconsUpdatedAt: Date.now() };
                            setSettings(updated);
                            applySiteSettings(updated);
                          }}
                          placeholder={`URL vagy elérési út (${item.fallback || 'opcionális'})`}
                          style={{ backgroundColor: adjustColorBrightness(inputBg, -6), borderColor: cardBorder, color: inputTextColor }}
                          className="w-full border rounded-xl px-3 py-2 text-xs font-mono focus:outline-none"
                        />
                      </div>

                      {/* Dimension Warning Banner */}
                      {stats?.warning && (
                        <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl text-[11px] font-bold flex items-center gap-1.5 leading-tight">
                          <AlertTriangle size={14} className="shrink-0" />
                          <span>{stats.warning}</span>
                        </div>
                      )}
                    </div>

                    {/* Preview & Status */}
                    <div style={{ borderColor: cardBorder }} className="pt-3 border-t flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-black/40 border rounded-lg p-1 flex items-center justify-center shrink-0 overflow-hidden shadow" style={{ borderColor: cardBorder }}>
                          {currentUrl ? (
                            <img
                              src={currentUrl}
                              alt={item.label}
                              className="max-h-full max-w-full object-contain"
                              onLoad={(e) => {
                                const img = e.currentTarget;
                                if (img.naturalWidth && img.naturalHeight) {
                                  const w = img.naturalWidth;
                                  const h = img.naturalHeight;
                                  let warning: string | null = null;
                                  const isSvg = currentUrl.toLowerCase().includes('.svg') || currentUrl.startsWith('data:image/svg+xml');
                                  if (item.recW > 0 && item.recH > 0 && (w !== item.recW || h !== item.recH) && !isSvg) {
                                    warning = `⚠️ Figyelmeztetés: A feltöltött kép mérete (${w}×${h} px) eltér az ajánlottól (${item.recW}×${item.recH} px). Ennek ellenére elmenthető.`;
                                  }
                                  if (
                                    !iconStats[item.key] ||
                                    iconStats[item.key]?.width !== w ||
                                    iconStats[item.key]?.height !== h ||
                                    iconStats[item.key]?.warning !== warning
                                  ) {
                                    setIconStats((prev) => ({
                                      ...prev,
                                      [item.key]: { width: w, height: h, warning },
                                    }));
                                  }
                                }
                              }}
                              onError={(e) => { (e.target as HTMLImageElement).src = '/site-tile.png'; }}
                            />
                          ) : (
                            <ImageIcon size={18} className="text-gray-600" />
                          )}
                        </div>
                        <div>
                          <span className="text-[11px] font-bold block" style={{ color: textColor }}>
                            {settings[item.key] ? 'Egyedi ikon aktív' : 'Alapértelmezett'}
                          </span>
                          {stats?.width && stats?.height ? (
                            <span className="text-[10px] font-mono text-emerald-400 block">
                              {stats.width} × {stats.height} px
                            </span>
                          ) : (
                            <span className="text-[10px] text-gray-500 block">Formátum: {item.accept.split(',')[0]}</span>
                          )}
                        </div>
                      </div>

                      {settings[item.key] && (
                        <button
                          type="button"
                          onClick={() => {
                            const updated = { ...settings, [item.key]: '', iconsUpdatedAt: Date.now() };
                            setSettings(updated);
                            applySiteSettings(updated);
                            setIconStats((prev) => {
                              const next = { ...prev };
                              delete next[item.key];
                              return next;
                            });
                          }}
                          className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                          title="Törlés & Alapértelmezett"
                        >
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SZEKCIÓ 2: KÖZÖSSÉGI MEGOSZTÁSI KÉP (OPEN GRAPH) */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h3 style={{ color: cardHighlight, borderColor: cardBorder }} className="text-base font-extrabold border-b pb-3 flex items-center gap-2">
              <Share2 size={20} /> 2. Közösségi megosztási kép &amp; Open Graph Metaadatok
            </h3>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* OG Image Uploader & Preview */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide">
                    Alapértelmezett Megosztási Kép (Global OG Image)
                  </label>
                  <span className="text-[10px] font-mono opacity-60 bg-black/30 px-2 py-0.5 rounded border border-white/10">
                    Ajánlott: 1200×630 px (JPG, PNG, WEBP)
                  </span>
                </div>

                <label
                  style={{ borderColor: cardBorder, backgroundColor: adjustColorBrightness(inputBg, -4) }}
                  className="p-5 border-2 border-dashed rounded-xl text-center flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-gray-400 transition-all"
                >
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        processOgImageFile(e.target.files[0]);
                      }
                    }}
                  />
                  <Upload size={22} style={{ color: cardHighlight }} />
                  <span className="text-xs font-bold text-gray-300">Megosztási kép kiválasztása vagy drag &amp; drop</span>
                  <span className="text-[11px] text-gray-500">Ez a kép jelenik meg Facebook, LinkedIn és Viber megosztáskor</span>
                </label>

                <div>
                  <input
                    type="text"
                    value={settings.ogImageUrl || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const updated = { ...settings, ogImageUrl: val, iconsUpdatedAt: Date.now() };
                      setSettings(updated);
                      applySiteSettings(updated);
                    }}
                    placeholder="URL vagy hivatkozás megadása (/logo.png)"
                    style={{ backgroundColor: adjustColorBrightness(inputBg, -6), borderColor: cardBorder, color: inputTextColor }}
                    className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
                  />
                </div>

                {ogImageStats?.warning && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 text-amber-400 rounded-xl text-xs font-bold flex items-center gap-2">
                    <AlertTriangle size={16} className="shrink-0" />
                    <span>{ogImageStats.warning}</span>
                  </div>
                )}

                {/* Large Preview */}
                <div style={{ borderColor: cardBorder }} className="pt-3 border-t space-y-2">
                  <span className="text-[11px] font-bold block" style={{ color: textColor }}>
                    Élő Open Graph Kép Előnézet:
                  </span>
                  <div className="w-full h-44 bg-black/50 border rounded-xl overflow-hidden relative flex items-center justify-center" style={{ borderColor: cardBorder }}>
                    <img
                      src={settings.ogImageUrl || settings.logoUrl || '/logo.png'}
                      alt="Open Graph Előnézet"
                      className="w-full h-full object-cover"
                      onError={(e) => { (e.target as HTMLImageElement).src = '/logo.png'; }}
                    />
                    {settings.ogImageUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = { ...settings, ogImageUrl: '', iconsUpdatedAt: Date.now() };
                          setSettings(updated);
                          applySiteSettings(updated);
                          setOgImageStats({});
                        }}
                        className="absolute top-2 right-2 p-2 bg-black/80 hover:bg-red-500/80 text-white rounded-lg text-xs font-bold transition-all shadow-md flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 size={14} /> Törlés
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* OG Text Inputs */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4 shadow-sm flex flex-col justify-between">
                <div className="space-y-4">
                  <div>
                    <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide block mb-1.5">
                      Open Graph Cím (og:title)
                    </label>
                    <input
                      type="text"
                      value={settings.ogTitle ?? 'ÉpítőTudás'}
                      onChange={(e) => {
                        const val = e.target.value;
                        const updated = { ...settings, ogTitle: val };
                        setSettings(updated);
                        applySiteSettings(updated);
                      }}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-4 py-3 text-xs focus:outline-none"
                      placeholder="ÉpítőTudás"
                    />
                    <p className="text-[11px] text-gray-500 mt-1">Alapértelmezett érték: „ÉpítőTudás”</p>
                  </div>

                  <div>
                    <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide block mb-1.5">
                      Open Graph Leírás (og:description)
                    </label>
                    <textarea
                      rows={4}
                      value={settings.ogDescription ?? 'Építőipari tudásbázis szakembereknek, tanulóknak és kivitelezőknek.'}
                      onChange={(e) => {
                        const val = e.target.value;
                        const updated = { ...settings, ogDescription: val };
                        setSettings(updated);
                        applySiteSettings(updated);
                      }}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-4 py-3 text-xs focus:outline-none resize-none"
                      placeholder="Építőipari tudásbázis szakembereknek, tanulóknak és kivitelezőknek."
                    />
                    <p className="text-[11px] text-gray-500 mt-1">Ez a rövid leírás jelenik meg a közösségi oldalakra beillesztett linkek alatt.</p>
                  </div>
                </div>

                <div className="p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl text-[11px] text-blue-300 space-y-1">
                  <span className="font-bold block">💡 Információ:</span>
                  <p className="leading-relaxed opacity-90">
                    Ezek a beállítások érvényesülnek globális tartalmaknál és főoldali megosztáskor, amennyiben egy egyedi cikkhez vagy témakörhöz nincs külön borítókép megadva.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* SZEKCIÓ 3: PWA-MEGJELENÉS */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h3 style={{ color: cardHighlight, borderColor: cardBorder }} className="text-base font-extrabold border-b pb-3 flex items-center gap-2">
              <Smartphone size={20} /> 3. PWA-megjelenés (Progressive Web App Manifest)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide block mb-1.5">
                  Webhely neve
                </label>
                <input
                  type="text"
                  value={settings.pwaAppName ?? 'ÉpítőTudás'}
                  onChange={(e) => {
                    const updated = { ...settings, pwaAppName: e.target.value };
                    setSettings(updated);
                    applySiteSettings(updated);
                  }}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                  placeholder="ÉpítőTudás"
                />
              </div>

              <div>
                <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide block mb-1.5">
                  Rövid név (Kezdőképernyő)
                </label>
                <input
                  type="text"
                  value={settings.pwaShortName ?? 'ÉpítőTudás'}
                  onChange={(e) => {
                    const updated = { ...settings, pwaShortName: e.target.value };
                    setSettings(updated);
                    applySiteSettings(updated);
                  }}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                  placeholder="ÉpítőTudás"
                />
              </div>

              <div>
                <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide block mb-1.5">
                  Téma színe (Theme Color)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.pwaThemeColor || '#f59e0b'}
                    onChange={(e) => {
                      const updated = { ...settings, pwaThemeColor: e.target.value };
                      setSettings(updated);
                      applySiteSettings(updated);
                    }}
                    className="w-10 h-10 rounded-xl cursor-pointer border-0 bg-transparent shrink-0"
                  />
                  <input
                    type="text"
                    value={settings.pwaThemeColor || '#f59e0b'}
                    onChange={(e) => {
                      const updated = { ...settings, pwaThemeColor: e.target.value };
                      setSettings(updated);
                      applySiteSettings(updated);
                    }}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3 py-2 text-xs font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label style={{ color: textColor }} className="text-xs font-extrabold uppercase tracking-wide block mb-1.5">
                  Háttérszín (Background Color)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.pwaBackgroundColor || '#ffffff'}
                    onChange={(e) => {
                      const updated = { ...settings, pwaBackgroundColor: e.target.value };
                      setSettings(updated);
                      applySiteSettings(updated);
                    }}
                    className="w-10 h-10 rounded-xl cursor-pointer border-0 bg-transparent shrink-0"
                  />
                  <input
                    type="text"
                    value={settings.pwaBackgroundColor || '#ffffff'}
                    onChange={(e) => {
                      const updated = { ...settings, pwaBackgroundColor: e.target.value };
                      setSettings(updated);
                      applySiteSettings(updated);
                    }}
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3 py-2 text-xs font-mono focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SZEKCIÓ 4: MENTÉS ÉS ÁLLAPOT (STATUS CHECKLIST) */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h3 style={{ color: cardHighlight, borderColor: cardBorder }} className="text-base font-extrabold border-b pb-3 flex items-center gap-2">
              <ShieldCheck size={20} /> 4. Konfigurációs Állapot ellenőrzése
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {/* Status 1: Favicon */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2 text-center">
                <span className="text-[11px] font-bold uppercase text-gray-400 block">Favicon</span>
                {settings.faviconIcoUrl || settings.faviconPngUrl ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded-full text-xs font-extrabold">
                    <CheckCircle2 size={13} /> Beállítva
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-full text-xs font-extrabold">
                    <AlertTriangle size={13} /> Hiányzik
                  </span>
                )}
              </div>

              {/* Status 2: Apple Icon */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2 text-center">
                <span className="text-[11px] font-bold uppercase text-gray-400 block">Apple Ikon</span>
                {settings.appleTouchIconUrl ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded-full text-xs font-extrabold">
                    <CheckCircle2 size={13} /> Beállítva
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-full text-xs font-extrabold">
                    <AlertTriangle size={13} /> Hiányzik
                  </span>
                )}
              </div>

              {/* Status 3: PWA Icons */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2 text-center">
                <span className="text-[11px] font-bold uppercase text-gray-400 block">PWA Ikonok</span>
                {settings.pwaIcon192Url && settings.pwaIcon512Url ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded-full text-xs font-extrabold">
                    <CheckCircle2 size={13} /> Rendben
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-full text-xs font-extrabold">
                    <AlertTriangle size={13} /> Hiányos
                  </span>
                )}
              </div>

              {/* Status 4: OG Image */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2 text-center">
                <span className="text-[11px] font-bold uppercase text-gray-400 block">Megosztási Kép</span>
                {settings.ogImageUrl ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded-full text-xs font-extrabold">
                    <CheckCircle2 size={13} /> Beállítva
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-full text-xs font-extrabold">
                    <AlertTriangle size={13} /> Hiányzik
                  </span>
                )}
              </div>

              {/* Status 5: Manifest */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2 text-center">
                <span className="text-[11px] font-bold uppercase text-gray-400 block">Web App Manifest</span>
                {settings.pwaAppName && settings.pwaShortName && settings.pwaThemeColor ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 rounded-full text-xs font-extrabold">
                    <CheckCircle2 size={13} /> Rendben
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded-full text-xs font-extrabold">
                    <AlertTriangle size={13} /> Hibás / Hiányos
                  </span>
                )}
              </div>
            </div>

            <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex flex-wrap items-center justify-between gap-4">
              <button
                type="button"
                onClick={runIconAudit}
                style={{ backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight, color: cardHighlight }}
                className="px-6 py-3 border rounded-xl text-xs font-extrabold flex items-center gap-2 hover:opacity-90 transition-all cursor-pointer shadow-sm"
              >
                <ShieldCheck size={16} /> Ikonok és megosztási beállítások ellenőrizése
              </button>

              <button
                type="button"
                onClick={handleSave}
                style={{ backgroundColor: cardHighlight, color: '#000000' }}
                className="px-8 py-3 font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer hover:opacity-90 shrink-0"
              >
                <Save size={18} /> Mentés &amp; Alkalmazás
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Navigation Item Modal */}
      {showNavModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl max-w-lg w-full p-6 space-y-6 shadow-2xl animate-fade-in">
            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-4">
              <h3 style={{ color: textColor }} className="text-base font-extrabold flex items-center gap-2">
                <Compass size={18} style={{ color: cardHighlight }} />
                {editingNavItem ? 'Menüpont Szerkesztése' : 'Új Menü- vagy Almenüpont Hozzáadása'}
              </h3>
              <button
                type="button"
                onClick={() => setShowNavModal(false)}
                style={{ backgroundColor: inputBg, color: textColor }}
                className="text-xs font-bold px-2 py-1 rounded-lg hover:opacity-80"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveNavForm} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5">
                  Menüpont Megnevezése (Megjelenő Felirat) *
                </label>
                <input
                  type="text"
                  required
                  value={navFormLabel}
                  onChange={(e) => setNavFormLabel(e.target.value)}
                  placeholder="pl. Blog cikkek, Szakmai szótár..."
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5">
                  Szülő Menüpont (Helyzet a Menüfa Struktúrában)
                </label>
                <select
                  value={navFormParentId || ''}
                  onChange={(e) => setNavFormParentId(e.target.value === '' ? null : e.target.value)}
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                >
                  <option value="">-- Gyökér Szintű Főmenü (Felső menüsor) --</option>
                  {navItems
                    .filter((item) => item.parentId === null && item.id !== editingNavItem?.id)
                    .map((main) => (
                      <option key={main.id} value={main.id}>
                        📌 {main.label} almenüje
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5">
                  Cél Oldal / Útvonal Identifikátor (#page) *
                </label>
                <div className="space-y-2">
                  <input
                    type="text"
                    required
                    value={navFormPage}
                    onChange={(e) => setNavFormPage(e.target.value)}
                    placeholder="home, category, glossary, tool, paths, courses..."
                    style={fieldStyle}
                    className="w-full border rounded-xl px-4 py-2.5 text-xs font-mono focus:outline-none"
                  />

                  {/* Quick Preset Selector */}
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {[
                      'home',
                      'tudastar',
                      'category',
                      'glossary',
                      'calculations',
                      'books',
                      'tool',
                      'software',
                      'valaszto',
                      'paths',
                      'courses',
                      'careers',
                      'about',
                      'partners',
                      'impressum',
                      'jogi',
                    ].map((p) => (
                      <button
                        type="button"
                        key={p}
                        onClick={() => setNavFormPage(p)}
                        style={
                          navFormPage === p
                            ? { backgroundColor: cardHighlight, color: '#000000', borderColor: cardHighlight }
                            : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
                        }
                        className="text-[10px] font-mono px-2 py-1 rounded-md border transition-all hover:opacity-90 font-bold"
                      >
                        #{p}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-bold text-gray-400 block mb-1.5">
                  Kiemelt Jelvény / Badge Szöveg (Opcionális)
                </label>
                <input
                  type="text"
                  value={navFormBadge}
                  onChange={(e) => setNavFormBadge(e.target.value)}
                  placeholder="pl. Új, Hot, Béta..."
                  style={fieldStyle}
                  className="w-full border rounded-xl px-4 py-2.5 text-xs focus:outline-none"
                />
              </div>

              <div style={{ borderColor: cardBorder }} className="flex items-center justify-end gap-3 pt-4 border-t">
                <button
                  type="button"
                  onClick={() => setShowNavModal(false)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: cardHighlight, color: getContrastTextColor(cardHighlight) }}
                  className="et-admin-btn-primary et-focus-ring px-5 py-2 shadow-lg"
                >
                  {editingNavItem ? 'Módosítások Mentése' : 'Menüpont Létrehozása'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB: E-MAIL & SMTP SETTINGS (RESEND) */}
      {activeTab === 'smtp' && (
        <div className="space-y-8 max-w-5xl">
          {/* Header Banner */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 shadow-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h2 style={{ color: textColor }} className="text-xl font-bold flex items-center gap-2">
                  <Mail size={22} style={{ color: cardHighlight }} /> E-mail Szolgáltató &amp; SMTP Beállítások (Resend)
                </h2>
                <p className="text-xs text-gray-400">
                  Az ÉpítőTudás platform hivatalos e-mail küldő szolgáltatójának (Resend) beállításai, Supabase Edge Function státusza és DNS domén hitelesítési rekordjai (SPF, DKIM, DMARC).
                </p>
              </div>
              <div className="px-4 py-2 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl flex items-center gap-2 text-xs font-extrabold text-emerald-400">
                <ShieldCheck size={16} /> Resend API &amp; SMTP Aktív (smtp.resend.com)
              </div>
            </div>
          </div>

          {/* SZEKCIÓ 1: SMTP PARAMÉTEREK (RESEND) */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <h3 style={{ color: cardHighlight, borderColor: cardBorder }} className="text-base font-extrabold border-b pb-3 flex items-center gap-2">
              <Building size={18} /> 1. Resend Kapcsolati Adatok (SMTP &amp; API)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* SMTP Szerver Host */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                <label className="text-xs font-bold text-gray-400 block">SMTP Server Host</label>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-amber-400">smtp.resend.com</span>
                  <button
                    type="button"
                    onClick={() => handleCopySmtp('smtp.resend.com', 'server')}
                    className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedSmtpField === 'server' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedSmtpField === 'server' ? 'Másolva!' : 'Másolás'}
                  </button>
                </div>
              </div>

              {/* SMTP Autentikáció */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                <label className="text-xs font-bold text-gray-400 block">SMTP Authentication</label>
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
                  <CheckCircle2 size={18} /> Engedélyezve (Enabled)
                </div>
              </div>

              {/* SMTP Username */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                <label className="text-xs font-bold text-gray-400 block">SMTP Username</label>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-white bg-black/40 px-3 py-1.5 rounded-xl border border-white/10 select-all">
                    resend
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopySmtp('resend', 'key')}
                    className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedSmtpField === 'key' ? <Check size={14} /> : <Copy size={14} />}
                    {copiedSmtpField === 'key' ? 'Másolva!' : 'Másolás'}
                  </button>
                </div>
              </div>

              {/* SMTP Password / API Key */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                <label className="text-xs font-bold text-gray-400 block">SMTP Password / RESEND_API_KEY</label>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-white bg-black/40 px-3 py-1.5 rounded-xl border border-white/10 select-all">
                    RESEND_API_KEY (re_...)
                  </span>
                </div>
              </div>
            </div>

            {/* Biztonsági megjegyzés */}
            <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl text-xs text-amber-200 flex items-start gap-2.5">
              <AlertTriangle size={16} className="shrink-0 text-amber-400 mt-0.5" />
              <div>
                <strong>Fontos:</strong> A <code className="bg-black/40 px-1 py-0.5 rounded text-amber-300 font-mono">RESEND_API_KEY</code> kulcsot a Supabase Dashboard-on a <strong>Settings ➔ Edge Functions ➔ Secrets</strong> menüpontban kell beállítani!
              </div>
            </div>

            {/* SMTP Portok kartya */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
              <h4 className="text-xs font-extrabold text-gray-300 uppercase tracking-wider">Támogatott SMTP Portok</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3 bg-black/30 border border-white/10 rounded-xl space-y-1">
                  <span className="text-xs font-bold text-emerald-400 block">SSL Portok (Ajánlott)</span>
                  <div className="flex gap-2">
                    <span className="px-2.5 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-mono text-xs font-bold rounded-lg">465</span>
                  </div>
                </div>
                <div className="p-3 bg-black/30 border border-white/10 rounded-xl space-y-1">
                  <span className="text-xs font-bold text-amber-400 block">TLS / Standard Portok</span>
                  <div className="flex gap-2">
                    <span className="px-2.5 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/30 font-mono text-xs font-bold rounded-lg">587</span>
                    <span className="px-2.5 py-1 bg-gray-700/50 text-gray-300 border border-gray-600 font-mono text-xs font-bold rounded-lg">25</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Teszt e-mail küldő felület */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
              <h4 className="text-sm font-bold flex items-center gap-2 text-amber-400">
                <Send size={16} /> Resend Integrációs Teszt E-mail Küldése
              </h4>
              <p className="text-xs text-gray-400">
                Tesztelje le a Supabase Edge Function és Resend API kapcsolatot egy valós teszt e-mail kiküldésével.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="email"
                  value={smtpTestEmail}
                  onChange={(e) => setSmtpTestEmail(e.target.value)}
                  placeholder="Címzett e-mail cím..."
                  style={{ backgroundColor: adjustColorBrightness(inputBg, -5), borderColor: cardBorder, color: textColor }}
                  className="flex-1 min-w-[260px] border rounded-xl px-3.5 py-2 text-xs focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleTestSmtpEmail}
                  disabled={smtpTestLoading || !smtpTestEmail}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-5 py-2 font-extrabold text-xs rounded-xl shadow transition-all flex items-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-50"
                >
                  <Send size={14} className={smtpTestLoading ? 'animate-pulse' : ''} />
                  {smtpTestLoading ? 'Küldés folyamatban...' : 'Teszt E-mail Küldése'}
                </button>
              </div>

              {smtpTestResult && (
                <div className={`p-4 border rounded-xl text-xs font-bold flex items-center gap-3 ${
                  smtpTestResult.success ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-red-500/10 border-red-500/30 text-red-300'
                }`}>
                  {smtpTestResult.success ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                  <div>
                    <p>{smtpTestResult.message}</p>
                    {smtpTestResult.provider && (
                      <span className="text-[10px] opacity-75 font-mono">Szolgáltató: {smtpTestResult.provider}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* SZEKCIÓ 2: DOMÉN VERIFIKÁCIÓ & DNS REKORDOK (SPF, DKIM, DMARC) */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 space-y-6 shadow-xl">
            <div className="border-b pb-3 flex flex-wrap items-center justify-between gap-3">
              <h3 style={{ color: cardHighlight }} className="text-base font-extrabold flex items-center gap-2">
                <Globe size={18} /> 2. Resend Domén Hitelesítés &amp; DNS Rekordok (SPF, DKIM, DMARC)
              </h3>
              <span className="text-xs bg-amber-500/10 text-amber-300 border border-amber-500/30 px-3 py-1 rounded-full font-bold">
                Kötelező a kézbesíthetőséghez
              </span>
            </div>

            <p className="text-xs text-gray-300 leading-relaxed">
              Ahhoz, hogy a Resend szolgáltatón keresztül kiküldött e-mailek megbízhatóan célba érjenek, ellenőrizze a domén hitelesítést a <a href="https://resend.com/domains" target="_blank" rel="noreferrer" className="text-amber-400 underline font-bold">Resend Domains felületén</a>.
            </p>

            {/* 1. SPF Rekord Card */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                  <FileText size={16} /> 1. SPF Rekord (Sender Policy Framework)
                </h4>
                <span className="px-2.5 py-0.5 bg-black/40 text-gray-300 border border-white/10 font-mono text-[11px] rounded-lg">TXT Rekord</span>
              </div>

              <div className="space-y-3 text-xs">
                {/* Opció A: Meglévő SPF módosítása */}
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-2">
                  <span className="font-extrabold text-amber-300 block">⚡ Ha már LÉTEZIK SPF rekord a DNS beállításokban:</span>
                  <p className="text-amber-200/90 leading-relaxed">
                    Szúrja be az <code className="bg-black/50 px-1.5 py-0.5 rounded text-amber-300 font-mono">include:amazonses.com</code> szegmenst közvetlenül a <code className="bg-black/50 px-1.5 py-0.5 rounded text-amber-300 font-mono">v=spf1</code> tag után (szóközzel elválasztva).
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <code className="bg-black/60 px-3 py-1.5 rounded-lg border border-amber-500/40 text-amber-300 font-mono text-xs font-bold select-all">
                      include:amazonses.com
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopySmtp('include:amazonses.com', 'spf_existing')}
                      className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {copiedSmtpField === 'spf_existing' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedSmtpField === 'spf_existing' ? 'Másolva!' : 'Másolás'}
                    </button>
                  </div>
                </div>

                {/* Opció B: Új SPF rekord */}
                <div className="p-3 bg-black/40 border border-white/10 rounded-xl space-y-2">
                  <span className="font-extrabold text-gray-200 block">➕ Ha NINCS még SPF rekord (Új TXT rekord létrehozása):</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div>
                      <span className="text-[11px] text-gray-400 block font-bold">DNS Rekord Név / Host:</span>
                      <code className="bg-black/50 px-2 py-1 rounded text-emerald-400 font-mono block mt-1 font-bold">@ (vagy feladó domén)</code>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-[11px] text-gray-400 block font-bold">Rekord Értéke (TXT Value):</span>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <code className="bg-black/60 px-3 py-1.5 rounded-lg border border-white/10 text-emerald-300 font-mono text-xs font-bold select-all flex-1">
                          v=spf1 include:amazonses.com ~all
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopySmtp('v=spf1 include:amazonses.com ~all', 'spf_new')}
                          className="px-3 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          {copiedSmtpField === 'spf_new' ? <Check size={14} /> : <Copy size={14} />}
                          {copiedSmtpField === 'spf_new' ? 'Másolva!' : 'Másolás'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. DKIM Rekord Card */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                  <ShieldCheck size={16} /> 2. DKIM &amp; MX Rekordok (Resend Dashboard)
                </h4>
                <span className="px-2.5 py-0.5 bg-black/40 text-gray-300 border border-white/10 font-mono text-[11px] rounded-lg">CNAME / MX</span>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-black/40 border border-white/10 rounded-xl space-y-2">
                  <p className="text-gray-300 leading-relaxed">
                    A Resend esetében a pontos DKIM CNAME és MX rekordokat a <a href="https://resend.com/domains" target="_blank" rel="noreferrer" className="text-amber-400 font-bold underline">https://resend.com/domains</a> felületen a saját doménje hozzáadása után generálja le a rendszer.
                  </p>
                </div>
              </div>
            </div>

            {/* 3. DMARC Rekord Card */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 border rounded-2xl space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                  <ShieldAlert size={16} /> 3. DMARC Rekord
                </h4>
                <span className="px-2.5 py-0.5 bg-black/40 text-gray-300 border border-white/10 font-mono text-[11px] rounded-lg">TXT Rekord</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="p-3 bg-black/40 border border-white/10 rounded-xl space-y-1">
                  <span className="text-[11px] text-gray-400 block font-bold">DMARC Host Név:</span>
                  <div className="flex items-center justify-between gap-2">
                    <code className="bg-black/60 px-3 py-1.5 rounded-lg border border-white/10 text-amber-300 font-mono text-xs font-bold select-all">
                      _dmarc
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopySmtp('_dmarc', 'dmarc_domain')}
                      className="px-3 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {copiedSmtpField === 'dmarc_domain' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedSmtpField === 'dmarc_domain' ? 'Másolva!' : 'Másolás'}
                    </button>
                  </div>
                </div>

                <div className="p-3 bg-black/40 border border-white/10 rounded-xl space-y-1">
                  <span className="text-[11px] text-gray-400 block font-bold">DMARC Érték:</span>
                  <div className="flex items-center justify-between gap-2">
                    <code className="bg-black/60 px-3 py-1.5 rounded-lg border border-white/10 text-emerald-300 font-mono text-xs font-bold select-all">
                      v=DMARC1; p=none;
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopySmtp('v=DMARC1; p=none;', 'dmarc_value')}
                      className="px-3 py-1 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {copiedSmtpField === 'dmarc_value' ? <Check size={14} /> : <Copy size={14} />}
                      {copiedSmtpField === 'dmarc_value' ? 'Másolva!' : 'Másolás'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
        </div>
      )}

      {/* Sticky Global Action Bar (Mentés & Alkalmazás) for detail settings views */}
      {activeTab !== 'overview' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="fixed bottom-4 left-4 right-4 md:left-72 md:right-8 z-40 p-4 rounded-2xl border shadow-2xl flex flex-wrap items-center justify-between gap-4 backdrop-blur-md bg-opacity-95">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-accent animate-pulse" />
            <span className="text-xs font-bold text-gray-300">
              Szerkesztési mód: <strong style={{ color: cardHighlight }}>{currentCardDef?.title}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 ml-auto">
            {/* Inline 3-State Save Status Feedback */}
            {saveStatus === 'saving' && (
              <span className="flex items-center gap-2 px-3.5 py-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold rounded-xl animate-pulse">
                <span className="w-3.5 h-3.5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin shrink-0" />
                Mentés folyamatban...
              </span>
            )}

            {saveStatus === 'success' && (
              <span className="flex items-center gap-2 px-3.5 py-1.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold rounded-xl animate-fadeIn shadow-sm">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                A módosítások sikeresen mentve.
              </span>
            )}

            {saveStatus === 'error' && (
              <span className="flex items-center gap-2 px-3.5 py-1.5 bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold rounded-xl animate-fadeIn shadow-sm">
                <AlertCircle size={16} className="text-red-400 shrink-0" />
                {saveErrorMsg || 'A mentés nem sikerült. Próbáld újra.'}
              </span>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              disabled={saveStatus === 'saving'}
              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
              className="px-4 py-2 border font-bold text-xs rounded-xl hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <ArrowLeft size={14} /> Vissza a csempékhez
            </button>
            <button
              type="button"
              onClick={handleResetDefaults}
              disabled={saveStatus === 'saving'}
              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
              className="px-4 py-2 border font-bold text-xs rounded-xl hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2 cursor-pointer shadow-sm"
            >
              <RotateCcw size={14} /> Elvetés
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saveStatus === 'saving'}
              style={{ backgroundColor: cardHighlight, color: '#000000' }}
              className="px-6 py-2 font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {saveStatus === 'saving' ? (
                <>
                  <span className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin shrink-0" />
                  Mentés...
                </>
              ) : (
                <>
                  <Save size={16} /> Mentés &amp; Alkalmazás
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Icon Audit & Diagnostic Modal */}
      {showIconAuditModal && auditResults && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl max-w-2xl w-full p-6 space-y-6 shadow-2xl animate-fade-in max-h-[90vh] overflow-y-auto">
            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-4">
              <h3 style={{ color: textColor }} className="text-base font-extrabold flex items-center gap-2">
                <ShieldCheck size={20} style={{ color: cardHighlight }} />
                Ikonok és Megosztási Beállítások Diagnosztikája
              </h3>
              <button
                type="button"
                onClick={() => setShowIconAuditModal(false)}
                style={{ backgroundColor: inputBg, color: textColor }}
                className="text-xs font-bold px-2.5 py-1 rounded-lg hover:opacity-80 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Passed checks */}
              {auditResults.passed.length > 0 && (
                <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl space-y-2">
                  <h4 className="font-extrabold text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 size={16} /> Megfelelően Beállított Elemek ({auditResults.passed.length} db):
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-emerald-200">
                    {auditResults.passed.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Warnings */}
              {auditResults.warnings.length > 0 && (
                <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-2xl space-y-2">
                  <h4 className="font-extrabold text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle size={16} /> Figyelmeztetések &amp; Nem Ajánlott Méretek ({auditResults.warnings.length} db):
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-amber-200">
                    {auditResults.warnings.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Missing items */}
              {auditResults.missing.length > 0 && (
                <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl space-y-2">
                  <h4 className="font-extrabold text-red-400 flex items-center gap-1.5">
                    <AlertCircle size={16} /> Hiányzó Elemek ({auditResults.missing.length} db):
                  </h4>
                  <ul className="list-disc list-inside space-y-1 text-red-200">
                    {auditResults.missing.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Dynamic Manifest JSON Preview */}
              <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold flex items-center gap-1.5" style={{ color: cardHighlight }}>
                    <FileCode size={16} /> Generált Dinamikus Manifest (/site.webmanifest)
                  </span>
                  <span className="text-[10px] font-mono text-gray-400">JSON kimenet</span>
                </div>
                <pre style={{ backgroundColor: adjustColorBrightness(inputBg, -6) }} className="p-3 rounded-xl text-[11px] font-mono text-emerald-400 overflow-x-auto border border-white/10">
                  {JSON.stringify(generateManifestJson(settings), null, 2)}
                </pre>
              </div>
            </div>

            <div style={{ borderColor: cardBorder }} className="flex items-center justify-end pt-4 border-t">
              <button
                type="button"
                onClick={() => setShowIconAuditModal(false)}
                style={{ backgroundColor: cardHighlight, color: '#000000' }}
                className="px-6 py-2 text-xs font-extrabold rounded-xl cursor-pointer hover:opacity-90 shadow"
              >
                Rendben
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        destructive={confirmState?.destructive}
        onConfirm={async () => {
          if (!confirmState) return;
          try {
            await confirmState.onConfirm();
          } finally {
            setConfirmState(null);
          }
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}

