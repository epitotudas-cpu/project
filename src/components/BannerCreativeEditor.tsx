import { useState, useEffect, useRef } from 'react';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  Sparkles,
  ShieldCheck,
  ExternalLink,
  Monitor,
  Smartphone,
  Save,
  RotateCcw,
  CheckCircle2,
  Image as ImageIcon,
  Layout,
  Eye,
  Building2,
  Clock,
  RefreshCw,
  Plus,
  ArrowLeft,
  Edit3,
  Trash2,
  Check,
  Layers,
  Film,
  AlertTriangle,
  Upload,
  Loader2,
  Copy,
  Search,
  FolderOpen,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import {
  getStoredCreatives,
  listBannerCreatives,
  saveBannerCreative,
  saveStoredCreatives,
  resetCreativeToDefaults,
  getFallbackVideoSettings,
  saveFallbackVideoSettings,
  listFallbackVideoSettings,
  type FallbackVideoSettings,
} from '../services/bannerCreativeService';
import ConfirmDialog from './ConfirmDialog';
import { useSiteSettings, adjustColorBrightness, getContrastTextColor } from '../services/siteSettingsService';
import {
  supabase,
  type AdCreative,
  type BackgroundStyle,
  type ButtonStyle,
  type TextAlign,
  type AnimationType,
  type TransitionEffect,
} from '../lib/supabase';

const MAX_AD_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_AD_VIDEO_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB
const DEFAULT_SUPABASE_URL = 'https://olmavxcmkvvcebgqxohe.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9sbWF2eGNta3Z2Y2ViZ3F4b2hlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODAyNjAzNzksImV4cCI6MjA5NTgzNjM3OX0.uwz9kRkODHafloihBfDauFTAGk4dTb2X9TJrnF_vwHw';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);
const ALLOWED_IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif']);
const ALLOWED_VIDEO_MIME_TYPES = new Set(['video/mp4', 'video/webm']);
const ALLOWED_VIDEO_EXTENSIONS = new Set(['mp4', 'webm']);

export type AdMediaFieldKey = 'image_url' | 'mobile_image_url' | 'video_url' | 'mobile_video_url';
export type AdMediaTargetKind = 'image' | 'video';

export function getAdMediaEdgeConfig(): { url: string; anonKey: string } {
  const rawUrl = typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_URL : undefined;
  const rawKey =
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_ANON_KEY : undefined;
  const baseUrl =
    rawUrl && typeof rawUrl === 'string' && rawUrl.trim()
      ? rawUrl.trim().replace(/\/+$/, '')
      : DEFAULT_SUPABASE_URL;
  const anonKey =
    rawKey && typeof rawKey === 'string' && rawKey.trim()
      ? rawKey.trim()
      : DEFAULT_SUPABASE_ANON_KEY;
  return { url: `${baseUrl}/functions/v1/ad-media`, anonKey };
}

export function validateAdMediaFile(
  file: File,
  targetKind: AdMediaTargetKind,
  creativeMediaType: AdCreative['media_type'] = 'image'
): string | null {
  if (!file || file.size <= 0) {
    return 'Üres fájl nem tölthető fel.';
  }

  const lowerName = (file.name || '').toLowerCase();
  const ext = lowerName.includes('.') ? lowerName.split('.').pop() || '' : '';
  const mime = (file.type || '').toLowerCase().trim();

  if (mime === 'image/svg+xml' || ext === 'svg') {
    return 'Az SVG formátum nem engedélyezett. Csak JPEG, PNG, WebP, GIF, MP4 vagy WebM tölthető fel.';
  }

  if (targetKind === 'video') {
    const mimeOk = !mime || mime === 'application/octet-stream' || ALLOWED_VIDEO_MIME_TYPES.has(mime);
    const extOk = !ext || ALLOWED_VIDEO_EXTENSIONS.has(ext);
    if (!mimeOk || !extOk || (!mime && !ext)) {
      return 'Videó mezőhöz csak MP4 vagy WebM fájl tölthető fel.';
    }
    if (file.size > MAX_AD_VIDEO_SIZE_BYTES) {
      return 'A videófájl mérete legfeljebb 20 MB lehet.';
    }
    return null;
  }

  if (creativeMediaType === 'gif') {
    const mimeOk = !mime || mime === 'application/octet-stream' || mime === 'image/gif';
    const extOk = !ext || ext === 'gif';
    if (!mimeOk || !extOk || (!mime && !ext)) {
      return 'GIF média típushoz csak .gif fájl tölthető fel.';
    }
  } else {
    const mimeOk =
      !mime || mime === 'application/octet-stream' || ALLOWED_IMAGE_MIME_TYPES.has(mime);
    const extOk = !ext || ALLOWED_IMAGE_EXTENSIONS.has(ext);
    if (!mimeOk || !extOk || (!mime && !ext)) {
      return 'Kép mezőhöz csak JPEG, PNG, WebP vagy GIF fájl tölthető fel.';
    }
  }

  if (file.size > MAX_AD_IMAGE_SIZE_BYTES) {
    return 'A kép vagy GIF mérete legfeljebb 5 MB lehet.';
  }

  return null;
}

export async function uploadAdMediaFile(
  file: File,
  placementKey: AdCreative['placement_key']
): Promise<{ url: string; key: string; mime: string; size: number }> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionError || !accessToken) {
    throw new Error('A fájlfeltöltéshez érvényes adminisztrátori bejelentkezés szükséges.');
  }

  const { url, anonKey } = getAdMediaEdgeConfig();
  const form = new FormData();
  form.append('placementKey', placementKey);
  form.append('file', file);

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: anonKey,
    },
    body: form,
  });

  const body = await resp.json().catch(() => ({} as Record<string, unknown>));

  if (!resp.ok || body.success !== true || typeof body.url !== 'string' || !body.url.trim()) {
    if (resp.status === 401) {
      throw new Error('A munkamenet lejárt vagy érvénytelen. Jelentkezz be újra.');
    }
    if (resp.status === 403) {
      throw new Error('Nincs adminisztrátori jogosultság a reklámmédia feltöltéséhez.');
    }
    const serverMessage =
      typeof body.error === 'string' && body.error.trim()
        ? body.error
        : `Szerveroldali feltöltési hiba (HTTP ${resp.status}).`;
    throw new Error(serverMessage);
  }

  return {
    url: body.url,
    key: typeof body.key === 'string' ? body.key : '',
    mime: typeof body.mime === 'string' ? body.mime : file.type || '',
    size: typeof body.size === 'number' ? body.size : file.size,
  };
}

export interface AdMediaLibraryItem {
  key: string;
  url: string;
  mime: string;
  size: number;
  lastModified: string;
}

export interface AdMediaListResponse {
  items: AdMediaLibraryItem[];
  isTruncated: boolean;
  nextContinuationToken: string | null;
}

export function extractR2MediaKeyFromUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host.endsWith('.r2.dev') && !host.includes('r2.cloudflarestorage.com')) {
      return null;
    }
    let path = parsed.pathname.replace(/^\/+/, '');
    if (host.includes('r2.cloudflarestorage.com') && path.startsWith('media/')) {
      path = path.slice('media/'.length);
    }
    if (!path) return null;
    try {
      return decodeURIComponent(path);
    } catch {
      return path;
    }
  } catch {
    return null;
  }
}

export function findCreativeMediaUsages(
  creatives: AdCreative[],
  fallback: FallbackVideoSettings,
  activeCreative?: AdCreative | null
): Record<string, string[]> {
  const usageMap: Record<string, string[]> = {};
  const addUsage = (url: string | null | undefined, label: string) => {
    const key = extractR2MediaKeyFromUrl(url);
    if (!key) return;
    if (!usageMap[key]) usageMap[key] = [];
    if (!usageMap[key].includes(label)) {
      usageMap[key].push(label);
    }
  };

  const mergedCreatives = activeCreative
    ? [
        ...creatives.filter((c) => c.id !== activeCreative.id),
        activeCreative,
      ]
    : creatives;

  for (const c of mergedCreatives) {
    const prefix = `${c.partner_name || c.id} (${c.placement_key})`;
    addUsage(c.image_url, `${prefix} · desktop kép`);
    addUsage(c.mobile_image_url, `${prefix} · mobil kép`);
    addUsage(c.video_url, `${prefix} · desktop videó`);
    addUsage(c.mobile_video_url, `${prefix} · mobil videó`);
  }

  addUsage(fallback.video_url, 'Fallback videó');
  addUsage(fallback.poster_url, 'Fallback poster');

  return usageMap;
}

export async function listAdMediaLibrary(opts?: {
  prefix?: string;
  continuationToken?: string | null;
  maxKeys?: number;
}): Promise<AdMediaListResponse> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionError || !accessToken) {
    throw new Error('A médiatár megtekintéséhez érvényes adminisztrátori bejelentkezés szükséges.');
  }

  const { url, anonKey } = getAdMediaEdgeConfig();
  const resp = await fetch(`${url}?action=list`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      action: 'list',
      prefix: opts?.prefix || '',
      continuationToken: opts?.continuationToken || undefined,
      maxKeys: opts?.maxKeys || 50,
    }),
  });

  const body = await resp.json().catch(() => ({} as Record<string, unknown>));
  if (!resp.ok || body.success !== true || !Array.isArray(body.items)) {
    if (resp.status === 401) {
      throw new Error('A munkamenet lejárt vagy érvénytelen. Jelentkezz be újra.');
    }
    if (resp.status === 403) {
      throw new Error('Nincs adminisztrátori jogosultság a médiatár eléréséhez.');
    }
    throw new Error(
      typeof body.error === 'string' && body.error.trim()
        ? body.error
        : `Médiatár betöltési hiba (HTTP ${resp.status}).`
    );
  }

  return {
    items: body.items as AdMediaLibraryItem[],
    isTruncated: Boolean(body.isTruncated),
    nextContinuationToken:
      typeof body.nextContinuationToken === 'string' && body.nextContinuationToken.trim()
        ? body.nextContinuationToken
        : null,
  };
}

export async function deleteAdMediaObject(key: string): Promise<{ deletedKey: string }> {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionError || !accessToken) {
    throw new Error('A média törléséhez érvényes adminisztrátori bejelentkezés szükséges.');
  }

  const { url, anonKey } = getAdMediaEdgeConfig();
  const resp = await fetch(`${url}?action=delete`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      apikey: anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'delete', key }),
  });

  const body = await resp.json().catch(() => ({} as Record<string, unknown>));
  if (!resp.ok || body.success !== true) {
    if (resp.status === 401) {
      throw new Error('A munkamenet lejárt vagy érvénytelen. Jelentkezz be újra.');
    }
    if (resp.status === 403) {
      throw new Error('Nincs adminisztrátori jogosultság a média törléséhez.');
    }
    throw new Error(
      typeof body.error === 'string' && body.error.trim()
        ? body.error
        : `Médiatár törlési hiba (HTTP ${resp.status}).`
    );
  }

  return { deletedKey: typeof body.deletedKey === 'string' ? body.deletedKey : key };
}

export function BannerCreativeEditor() {
  const [storedCreatives, setStoredCreatives] = useState<AdCreative[]>([]);
  const [deleteCreativeId, setDeleteCreativeId] = useState<string | null>(null);
  const [fallbackSettings, setFallbackSettings] = useState<FallbackVideoSettings>(() => getFallbackVideoSettings());
  const [showFallbackPanel, setShowFallbackPanel] = useState(false);
  
  // Navigation & View State: 'selector' (dashboard list of creatives) or 'editing' (form + live preview)
  const [editorView, setEditorView] = useState<'selector' | 'editing'>('selector');
  const [filterPlacement, setFilterPlacement] = useState<'all' | AdCreative['placement_key']>('all');

  // Currently editing creative
  const [activeCreative, setActiveCreative] = useState<AdCreative | null>(null);

  // Preview options in editor mode
  const [viewMode, setViewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [simulateReducedMotion, setSimulateReducedMotion] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<{ type: 'success' | 'error' | 'loading'; message: string } | null>(null);
  const [uploadStates, setUploadStates] = useState<
    Partial<Record<AdMediaFieldKey, { status: 'idle' | 'uploading' | 'success' | 'error'; message?: string }>>
  >({});
  const uploadingFieldsRef = useRef<Partial<Record<AdMediaFieldKey, number>>>({});
  const uploadLockSeqRef = useRef(0);
  const activeCreativeIdRef = useRef<string | null>(null);
  activeCreativeIdRef.current = activeCreative?.id ?? null;

  // R2 Media Library state
  const [showMediaLibrary, setShowMediaLibrary] = useState(false);
  const [mediaLibraryItems, setMediaLibraryItems] = useState<AdMediaLibraryItem[]>([]);
  const [mediaLibraryLoading, setMediaLibraryLoading] = useState(false);
  const [mediaLibraryError, setMediaLibraryError] = useState<string | null>(null);
  const [mediaLibraryNextToken, setMediaLibraryNextToken] = useState<string | null>(null);
  const [mediaLibrarySearch, setMediaLibrarySearch] = useState('');
  const [mediaLibraryFilter, setMediaLibraryFilter] = useState<'all' | 'image' | 'video'>('all');
  const [referencesVerified, setReferencesVerified] = useState(false);
  const [pendingDeleteMediaKey, setPendingDeleteMediaKey] = useState<string | null>(null);
  const [deletingMediaKey, setDeletingMediaKey] = useState<string | null>(null);
  const deletingMediaKeyRef = useRef<string | null>(null);
  const [copiedMediaKey, setCopiedMediaKey] = useState<string | null>(null);
  const [mediaLibraryNotice, setMediaLibraryNotice] = useState<string | null>(null);

  const siteSettings = useSiteSettings();
  const cardBg = siteSettings.adminCardBgColor || '#111111';
  const cardHighlight = siteSettings.adminCardHighlightColor || '#FFC400';
  const cardBorder = adjustColorBrightness(cardBg, 12);
  const inputBg = adjustColorBrightness(cardBg, -4);
  const textColor = getContrastTextColor(cardBg);

  useEffect(() => {
    refreshCreativesList();
    async function loadInitialData() {
      try {
        const [{ error: cloudCheckError }, cloudCreatives, cloudFallback] = await Promise.all([
          supabase
            .from('app_configs')
            .select('key')
            .in('key', ['__SYSTEM_CONFIG_AD_CREATIVES__', '__SYSTEM_CONFIG_AD_FALLBACK_VIDEO__']),
          listBannerCreatives(),
          listFallbackVideoSettings(),
        ]);
        setStoredCreatives([...cloudCreatives]);
        setFallbackSettings(cloudFallback);
        setReferencesVerified(!cloudCheckError);
      } catch {
        setReferencesVerified(false);
      }
    }
    loadInitialData();
  }, []);

  async function verifyReferencesReliable(): Promise<{
    verified: boolean;
    creatives: AdCreative[];
    fallback: FallbackVideoSettings;
  }> {
    try {
      const [{ error: cloudCheckError }, cloudCreatives, cloudFallback] = await Promise.all([
        supabase
          .from('app_configs')
          .select('key')
          .in('key', ['__SYSTEM_CONFIG_AD_CREATIVES__', '__SYSTEM_CONFIG_AD_FALLBACK_VIDEO__']),
        listBannerCreatives(),
        listFallbackVideoSettings(),
      ]);
      const verified = !cloudCheckError;
      setStoredCreatives([...cloudCreatives]);
      setFallbackSettings(cloudFallback);
      setReferencesVerified(verified);
      return { verified, creatives: cloudCreatives, fallback: cloudFallback };
    } catch {
      setReferencesVerified(false);
      return { verified: false, creatives: storedCreatives, fallback: fallbackSettings };
    }
  }

  async function loadMediaLibrary(append = false) {
    setMediaLibraryLoading(true);
    setMediaLibraryError(null);
    if (!append) setMediaLibraryNotice(null);

    try {
      const [, listRes] = await Promise.all([
        verifyReferencesReliable(),
        listAdMediaLibrary({
          continuationToken: append ? mediaLibraryNextToken : null,
          maxKeys: 30,
        }),
      ]);
      setMediaLibraryItems((prev) => {
        if (!append) return listRes.items;
        const existing = new Set(prev.map((i) => i.key));
        return [...prev, ...listRes.items.filter((i) => !existing.has(i.key))];
      });
      setMediaLibraryNextToken(listRes.nextContinuationToken);
    } catch (err: unknown) {
      setMediaLibraryError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a médiatárat.'
      );
    } finally {
      setMediaLibraryLoading(false);
    }
  }

  function handleSelectMediaForField(fieldKey: AdMediaFieldKey, url: string) {
    if (!activeCreative) return;
    setActiveCreative((prev) => (prev ? { ...prev, [fieldKey]: url } : null));
    setSaveStatus(null);
    setMediaLibraryNotice(
      `✓ Kiválasztva (${fieldKey}). A véglegesítéshez kattints a Mentés gombra.`
    );
  }

  async function handleConfirmDeleteMedia() {
    const key = pendingDeleteMediaKey;
    if (!key) return;
    if (deletingMediaKeyRef.current === key) return;

    deletingMediaKeyRef.current = key;
    setDeletingMediaKey(key);
    setMediaLibraryError(null);
    setMediaLibraryNotice(null);

    try {
      const refCheck = await verifyReferencesReliable();
      if (!refCheck.verified) {
        setMediaLibraryError(
          'A hivatkozás-ellenőrzés nem végezhető el megbízhatóan, ezért a törlés le van tiltva.'
        );
        setPendingDeleteMediaKey(null);
        return;
      }

      const usages = findCreativeMediaUsages(
        refCheck.creatives,
        refCheck.fallback,
        activeCreative
      );
      if (usages[key]?.length) {
        setMediaLibraryError(
          `A fájl használatban van (${usages[key].join(', ')}). Előbb szüntesd meg a hozzárendelést.`
        );
        setPendingDeleteMediaKey(null);
        return;
      }

      await deleteAdMediaObject(key);
      setMediaLibraryItems((prev) => prev.filter((item) => item.key !== key));
      setMediaLibraryNotice(`✓ Médiaobjektum törölve: ${key}`);
      setPendingDeleteMediaKey(null);
    } catch (err: unknown) {
      setMediaLibraryError(
        err instanceof Error ? err.message : 'Sikertelen törlés az R2 tárhelyről.'
      );
      setPendingDeleteMediaKey(null);
    } finally {
      if (deletingMediaKeyRef.current === key) {
        deletingMediaKeyRef.current = null;
      }
      setDeletingMediaKey(null);
    }
  }

  async function handleToggleFallbackEnabled() {
    const updated = { ...fallbackSettings, enabled: !fallbackSettings.enabled };
    try {
      await saveFallbackVideoSettings(updated);
      setFallbackSettings(updated);
    } catch (err: unknown) {
      setSaveStatus({
        type: 'error',
        message: `⚠️ Hiba a mentés során: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`,
      });
    }
  }

  async function handleSaveFallbackSettings() {
    try {
      setSaveStatus({ type: 'loading', message: 'Mentés folyamatban...' });
      await saveFallbackVideoSettings(fallbackSettings);
      setSaveStatus({ type: 'success', message: '✓ Videó beállítások sikeresen mentve!' });
      setSaveSuccessMessage('🎬 Videó fallback beállítások mentve!');
      setTimeout(() => setSaveStatus(null), 3500);
      setTimeout(() => setSaveSuccessMessage(null), 3500);
    } catch (err: unknown) {
      setSaveStatus({ type: 'error', message: `⚠️ Hiba a mentés során: ${err instanceof Error ? err.message : 'Sikertelen mentés'}` });
    }
  }

  function refreshCreativesList() {
    const creatives = getStoredCreatives();
    setStoredCreatives(creatives ? [...creatives] : []);
  }

  // Open editor for a specific creative
  function handleEditCreative(creative: AdCreative) {
    activeCreativeIdRef.current = creative.id;
    setActiveCreative({ ...creative });
    setEditorView('editing');
    setSaveSuccessMessage(null);
    setSaveStatus(null);
    setUploadStates({});
    uploadingFieldsRef.current = {};
  }

  // Create a brand new creative for a placement
  function handleCreateNewCreative(placementKey: AdCreative['placement_key'] = 'top_banner') {
    const newId = `creative-${placementKey}-${Date.now()}`;
    const newCreative: AdCreative = {
      id: newId,
      placement_key: placementKey,
      partner_name: 'Új Hirdető Partner',
      badge_text: 'Hivatalos Ajánlat',
      headline: 'Új Szakmai Hirdetési Főcím 2026',
      description: 'Fedezd fel a legújabb ipari szerszámokat és akciókat.',
      cta_text: 'Ajánlat Megtekintése',
      cta_url: 'https://example.com',
      image_url: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
      mobile_image_url: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
      background_style: 'light_neutral',
      overlay_style: 'none',
      button_style: 'petrol_teal',
      text_align: 'left',
      animation_type: 'pulse',
      transition_effect: 'slide_left',
      rotation_seconds: 6,
      is_active: true,
      sort_order: storedCreatives.filter((c) => c.placement_key === placementKey).length + 1,
      created_by: 'Admin',
      updated_at: new Date().toISOString(),
    };

    activeCreativeIdRef.current = newCreative.id;
    setActiveCreative(newCreative);
    setEditorView('editing');
    setSaveSuccessMessage(null);
    setSaveStatus(null);
    setUploadStates({});
    uploadingFieldsRef.current = {};
  }

  // Toggle active status directly from selector card
  async function handleToggleActive(creative: AdCreative, e: React.MouseEvent) {
    e.stopPropagation();
    const updated = { ...creative, is_active: !creative.is_active, updated_at: new Date().toISOString() };
    try {
      await saveBannerCreative(updated);
      refreshCreativesList();
    } catch (err: unknown) {
      setSaveStatus({
        type: 'error',
        message: `⚠️ Hiba az állapot mentésekor: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`,
      });
    }
  }

  // Delete creative record
  function handleDeleteCreative(creativeId: string, e: React.MouseEvent) {
    e.stopPropagation();
    setDeleteCreativeId(creativeId);
  }

  // Return from editor to selector dashboard
  function handleBackToSelector() {
    refreshCreativesList();
    activeCreativeIdRef.current = null;
    setEditorView('selector');
    setActiveCreative(null);
    setSaveStatus(null);
    setUploadStates({});
    uploadingFieldsRef.current = {};
  }

  async function handleMediaFileSelect(
    fieldKey: AdMediaFieldKey,
    targetKind: AdMediaTargetKind,
    file: File | null
  ) {
    if (!file || !activeCreative) return;
    if (uploadingFieldsRef.current[fieldKey] !== undefined) return;

    const targetCreativeId = activeCreative.id;
    const targetPlacementKey = activeCreative.placement_key;

    const validationError = validateAdMediaFile(file, targetKind, activeCreative.media_type);
    if (validationError) {
      if (activeCreativeIdRef.current === targetCreativeId) {
        setUploadStates((prev) => ({
          ...prev,
          [fieldKey]: { status: 'error', message: validationError },
        }));
      }
      return;
    }

    uploadLockSeqRef.current += 1;
    const uploadLockToken = uploadLockSeqRef.current;
    uploadingFieldsRef.current[fieldKey] = uploadLockToken;
    setUploadStates((prev) => ({
      ...prev,
      [fieldKey]: { status: 'uploading', message: 'Feltöltés folyamatban...' },
    }));

    try {
      const result = await uploadAdMediaFile(file, targetPlacementKey);
      if (activeCreativeIdRef.current !== targetCreativeId) {
        return;
      }
      setActiveCreative((prev) =>
        prev && prev.id === targetCreativeId ? { ...prev, [fieldKey]: result.url } : prev
      );
      setSaveStatus(null);
      setUploadStates((prev) =>
        activeCreativeIdRef.current === targetCreativeId
          ? {
              ...prev,
              [fieldKey]: {
                status: 'success',
                message: 'Feltöltve az R2 tárhelyre. A véglegesítéshez kattints a Mentés gombra.',
              },
            }
          : prev
      );
    } catch (err: unknown) {
      if (activeCreativeIdRef.current !== targetCreativeId) {
        return;
      }
      setUploadStates((prev) =>
        activeCreativeIdRef.current === targetCreativeId
          ? {
              ...prev,
              [fieldKey]: {
                status: 'error',
                message: err instanceof Error ? err.message : 'Sikertelen feltöltés.',
              },
            }
          : prev
      );
    } finally {
      if (uploadingFieldsRef.current[fieldKey] === uploadLockToken) {
        delete uploadingFieldsRef.current[fieldKey];
      }
    }
  }

  function renderMediaUploadControls(
    fieldKey: AdMediaFieldKey,
    targetKind: AdMediaTargetKind,
    accept: string
  ) {
    const state = uploadStates[fieldKey];
    const isUploading = state?.status === 'uploading';
    const limitHint = targetKind === 'video' ? 'MP4, WebM · max. 20 MB' : 'JPEG, PNG, WebP, GIF · max. 5 MB';

    return (
      <div className="mt-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
              isUploading
                ? 'bg-[#222] border-[#333] text-gray-400 cursor-not-allowed'
                : 'bg-[#1F1F1F] hover:bg-[#2A2A2A] border-[#333] text-gray-200 cursor-pointer'
            }`}
          >
            {isUploading ? (
              <Loader2 size={12} className="animate-spin text-accent" />
            ) : (
              <Upload size={12} className="text-accent" />
            )}
            <span>{isUploading ? 'Feltöltés...' : 'Fájl feltöltése (R2)'}</span>
            <input
              type="file"
              accept={accept}
              disabled={isUploading}
              className="sr-only"
              onChange={(e) => {
                const selectedFile = e.target.files?.[0] ?? null;
                e.target.value = '';
                void handleMediaFileSelect(fieldKey, targetKind, selectedFile);
              }}
            />
          </label>
          <span className="text-[10px] text-gray-500">{limitHint}</span>
        </div>

        {state && state.status !== 'idle' && state.message && (
          <p
            className={`text-[11px] leading-snug ${
              state.status === 'error'
                ? 'text-rose-400'
                : state.status === 'success'
                ? 'text-emerald-400'
                : 'text-amber-300'
            }`}
          >
            {state.message}
          </p>
        )}
      </div>
    );
  }

  function formatMediaBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function renderMediaLibraryPanel() {
    const usagesMap = findCreativeMediaUsages(storedCreatives, fallbackSettings, activeCreative);
    const searchLower = mediaLibrarySearch.trim().toLowerCase();
    const filteredItems = mediaLibraryItems.filter((item) => {
      const isVideo = item.mime.startsWith('video/');
      if (mediaLibraryFilter === 'image' && isVideo) return false;
      if (mediaLibraryFilter === 'video' && !isVideo) return false;
      if (searchLower) {
        const fileName = item.key.split('/').pop() || item.key;
        if (
          !item.key.toLowerCase().includes(searchLower) &&
          !fileName.toLowerCase().includes(searchLower)
        ) {
          return false;
        }
      }
      return true;
    });

    return (
      <div
        style={{ backgroundColor: cardBg, borderColor: cardBorder }}
        className="border rounded-2xl p-5 shadow-lg space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FolderOpen size={18} className="text-accent" />
              <h3 style={{ color: textColor }} className="text-base font-extrabold">
                Központi Reklámmédiatár (R2 media bucket)
              </h3>
            </div>
            <p className="text-xs text-gray-400">
              Korábban feltöltött reklámképek, GIF-ek és videók böngészése, előnézete, kiválasztása és biztonságos törlése.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {showMediaLibrary && (
              <button
                type="button"
                onClick={() => void loadMediaLibrary(false)}
                disabled={mediaLibraryLoading}
                style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                className="px-3 py-2 border rounded-xl text-xs font-bold hover:opacity-85 transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={mediaLibraryLoading ? 'animate-spin' : ''} />
                <span>Frissítés</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const next = !showMediaLibrary;
                setShowMediaLibrary(next);
                if (next && mediaLibraryItems.length === 0 && !mediaLibraryLoading) {
                  void loadMediaLibrary(false);
                }
              }}
              style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
              className="px-3.5 py-2 border rounded-xl text-xs font-bold hover:opacity-85 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              {showMediaLibrary ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span>{showMediaLibrary ? 'Médiatár bezárása' : 'Médiatár megnyitása'}</span>
            </button>
          </div>
        </div>

        {showMediaLibrary && (
          <div className="space-y-4 pt-2 border-t border-[#222]">
            {!referencesVerified && (
              <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs rounded-xl p-3 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>
                  A kreatív hivatkozások ellenőrzése nem erősíthető meg megbízhatóan, ezért a törlés biztonsági okból le van tiltva.
                </span>
              </div>
            )}

            {mediaLibraryError && (
              <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs rounded-xl p-3 flex items-center gap-2">
                <AlertTriangle size={14} className="shrink-0" />
                <span>{mediaLibraryError}</span>
              </div>
            )}

            {mediaLibraryNotice && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs rounded-xl p-3 flex items-center gap-2">
                <CheckCircle2 size={14} className="shrink-0" />
                <span>{mediaLibraryNotice}</span>
              </div>
            )}

            {/* Filter & Search Toolbar */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
                />
                <input
                  type="text"
                  value={mediaLibrarySearch}
                  onChange={(e) => setMediaLibrarySearch(e.target.value)}
                  placeholder="Keresés fájlnév vagy kulcs alapján (pl. top_banner, logó)..."
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-accent"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {(['all', 'image', 'video'] as const).map((filterKey) => (
                  <button
                    key={filterKey}
                    type="button"
                    onClick={() => setMediaLibraryFilter(filterKey)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      mediaLibraryFilter === filterKey
                        ? 'bg-accent text-black border-accent'
                        : 'bg-[#1A1A1A] text-gray-300 border-[#2A2A2A] hover:border-[#444]'
                    }`}
                  >
                    {filterKey === 'all'
                      ? 'Összes'
                      : filterKey === 'image'
                      ? 'Képek / GIF'
                      : 'Videók'}
                  </button>
                ))}
              </div>
            </div>

            {/* Loading / Error / Empty / Grid */}
            {mediaLibraryLoading && mediaLibraryItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <Loader2 size={16} className="animate-spin text-accent" />
                <span>Médiatár betöltése az R2 tárhelyről...</span>
              </div>
            ) : !mediaLibraryError && filteredItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-gray-400 bg-[#141414] border border-[#222] rounded-xl">
                Nincs a szűrési feltételeknek megfelelő médiafájl a médiatárban.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredItems.map((item) => {
                  const isVideo = item.mime.startsWith('video/');
                  const usages = usagesMap[item.key] || [];
                  const isInUse = usages.length > 0;
                  const isDeleting = deletingMediaKey === item.key;
                  const deleteDisabled = isInUse || !referencesVerified || isDeleting;
                  const isGif = item.mime === 'image/gif';

                  return (
                    <div
                      key={item.key}
                      className="bg-[#141414] border border-[#262626] rounded-2xl p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2.5">
                        {/* Preview */}
                        <div className="w-full h-36 rounded-xl overflow-hidden bg-black/50 border border-[#222] flex items-center justify-center">
                          {isVideo ? (
                            <video
                              src={item.url}
                              controls
                              preload="metadata"
                              muted
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <img
                              src={item.url}
                              alt={item.key}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                          )}
                        </div>

                        {/* Key & Metadata */}
                        <div className="space-y-1">
                          <p
                            title={item.key}
                            className="text-[11px] font-mono text-white font-semibold truncate"
                          >
                            {item.key}
                          </p>
                          <div className="flex items-center justify-between text-[10px] text-gray-400 font-mono">
                            <span>{item.mime}</span>
                            <span>{formatMediaBytes(item.size)}</span>
                          </div>
                          {item.lastModified && (
                            <p className="text-[10px] text-gray-500">
                              Feltöltve: {new Date(item.lastModified).toLocaleString('hu-HU')}
                            </p>
                          )}
                        </div>

                        {/* Usage badge */}
                        <div>
                          {isInUse ? (
                            <div
                              title={usages.join(' | ')}
                              className="text-[10px] bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-lg px-2 py-1 leading-snug"
                            >
                              <span className="font-bold">Használatban ({usages.length}):</span>{' '}
                              <span className="line-clamp-2">{usages.join(', ')}</span>
                            </div>
                          ) : (
                            <span className="inline-block text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 rounded-lg px-2 py-0.5 font-bold">
                              Nem használt (törölhető)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Selection & Actions */}
                      <div className="space-y-2 pt-2 border-t border-[#1F1F1F]">
                        {activeCreative && (
                          <div className="flex flex-wrap gap-1.5">
                            {isVideo ? (
                              activeCreative.media_type === 'video' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleSelectMediaForField('video_url', item.url)}
                                    className="px-2 py-1 rounded-lg bg-accent/15 hover:bg-accent text-accent hover:text-black border border-accent/30 text-[10px] font-bold cursor-pointer transition-colors"
                                  >
                                    Desktop videó
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectMediaForField('mobile_video_url', item.url)
                                    }
                                    className="px-2 py-1 rounded-lg bg-accent/15 hover:bg-accent text-accent hover:text-black border border-accent/30 text-[10px] font-bold cursor-pointer transition-colors"
                                  >
                                    Mobil videó
                                  </button>
                                </>
                              ) : (
                                <span className="text-[10px] text-gray-500">
                                  Videó kiválasztásához válassz „Videó” médiatípust.
                                </span>
                              )
                            ) : activeCreative.media_type === 'gif' && !isGif ? (
                              <span className="text-[10px] text-gray-500">
                                GIF médiatípushoz csak .gif fájl választható.
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleSelectMediaForField('image_url', item.url)}
                                  className="px-2 py-1 rounded-lg bg-accent/15 hover:bg-accent text-accent hover:text-black border border-accent/30 text-[10px] font-bold cursor-pointer transition-colors"
                                >
                                  {activeCreative.media_type === 'video'
                                    ? 'Desktop poster'
                                    : 'Desktop kép'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleSelectMediaForField('mobile_image_url', item.url)
                                  }
                                  className="px-2 py-1 rounded-lg bg-accent/15 hover:bg-accent text-accent hover:text-black border border-accent/30 text-[10px] font-bold cursor-pointer transition-colors"
                                >
                                  {activeCreative.media_type === 'video'
                                    ? 'Mobil poster'
                                    : 'Mobil kép'}
                                </button>
                              </>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(item.url);
                              setCopiedMediaKey(item.key);
                              setTimeout(() => setCopiedMediaKey((cur) => (cur === item.key ? null : cur)), 2000);
                            }}
                            className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#1F1F1F] hover:bg-[#2A2A2A] border border-[#333] text-gray-200 text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Copy size={11} />
                            <span>{copiedMediaKey === item.key ? 'Másolva!' : 'URL másolása'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={deleteDisabled}
                            title={
                              !referencesVerified
                                ? 'Hivatkozás-ellenőrzés sikertelen'
                                : isInUse
                                ? 'Használatban lévő média nem törölhető'
                                : 'Média törlése az R2-ből'
                            }
                            onClick={() => setPendingDeleteMediaKey(item.key)}
                            className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition-colors ${
                              deleteDisabled
                                ? 'bg-[#1A1A1A] border-[#262626] text-gray-600 cursor-not-allowed'
                                : 'bg-red-500/10 hover:bg-red-500 border-red-500/30 text-red-400 hover:text-white cursor-pointer'
                            }`}
                          >
                            {isDeleting ? (
                              <Loader2 size={11} className="animate-spin" />
                            ) : (
                              <Trash2 size={11} />
                            )}
                            <span>Törlés</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pagination */}
            {mediaLibraryNextToken && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  onClick={() => void loadMediaLibrary(true)}
                  disabled={mediaLibraryLoading}
                  className="px-4 py-2 rounded-xl bg-[#1F1F1F] hover:bg-[#2A2A2A] border border-[#333] text-xs font-bold text-white flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {mediaLibraryLoading && <Loader2 size={13} className="animate-spin" />}
                  <span>További fájlok betöltése</span>
                </button>
              </div>
            )}
          </div>
        )}

        <ConfirmDialog
          open={Boolean(pendingDeleteMediaKey)}
          title="Médiafájl végleges törlése"
          message={`Biztosan törölni szeretnéd ezt a fájlt az R2 tárhelyről? (${pendingDeleteMediaKey || ''})`}
          confirmLabel="Törlés"
          destructive
          onConfirm={() => void handleConfirmDeleteMedia()}
          onCancel={() => {
            if (!deletingMediaKey) setPendingDeleteMediaKey(null);
          }}
        />
      </div>
    );
  }

  // Editor form input change handler
  function handleInputChange<K extends keyof AdCreative>(key: K, value: AdCreative[K]) {
    if (!activeCreative) return;
    setActiveCreative((prev) => (prev ? { ...prev, [key]: value } : null));
    if (saveStatus) setSaveStatus(null);
  }

  // Save changes
  async function handleSave(isDraft = false) {
    if (!activeCreative) return;

    if (!activeCreative.partner_name || !activeCreative.partner_name.trim()) {
      setSaveStatus({ type: 'error', message: '⚠️ Kérjük, add meg a hirdető partner nevét!' });
      return;
    }

    if (!activeCreative.headline || !activeCreative.headline.trim()) {
      setSaveStatus({ type: 'error', message: '⚠️ Kérjük, add meg a hirdetés főcímét!' });
      return;
    }

    try {
      setSaveStatus({ type: 'loading', message: 'Mentés folyamatban...' });
      const toSave: AdCreative = {
        ...activeCreative,
        is_active: isDraft ? false : activeCreative.is_active,
        updated_at: new Date().toISOString(),
      };

      const saved = await saveBannerCreative(toSave);
      setActiveCreative({ ...saved });
      refreshCreativesList();

      const successMsg = isDraft
        ? '✓ Vázlatként sikeresen elmentve!'
        : '✓ Hirdetés sikeresen mentve és élesítve!';

      setSaveStatus({ type: 'success', message: successMsg });
      setSaveSuccessMessage(successMsg);

      setTimeout(() => setSaveStatus(null), 4000);
      setTimeout(() => setSaveSuccessMessage(null), 4000);
    } catch (err: unknown) {
      console.error('Hiba a hirdetés mentésekor:', err);
      setSaveStatus({
        type: 'error',
        message: `⚠️ Hiba a mentés során: ${err instanceof Error ? err.message : 'Ismeretlen hiba történt.'}`,
      });
    }
  }

  // Reset current creative to default settings
  async function handleReset() {
    if (!activeCreative) return;
    try {
      setSaveStatus({ type: 'loading', message: 'Visszaállítás folyamatban...' });
      const resetItem = await resetCreativeToDefaults(activeCreative.placement_key);
      setActiveCreative({ ...resetItem });
      refreshCreativesList();
      setSaveStatus({ type: 'success', message: '🔄 Alaphelyzet sikeresen visszaállítva!' });
      setSaveSuccessMessage('🔄 Alaphelyzet sikeresen visszaállítva!');
      setTimeout(() => setSaveStatus(null), 3000);
      setTimeout(() => setSaveSuccessMessage(null), 3000);
    } catch (err: unknown) {
      setSaveStatus({
        type: 'error',
        message: `⚠️ Hiba az alaphelyzet visszaállításakor: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`,
      });
    }
  }

  // Visual style helpers for live preview & selector
  const getBackgroundClasses = (bg: BackgroundStyle) => {
    switch (bg) {
      case 'light_neutral':
        return 'bg-slate-50 text-slate-900 border border-slate-200 shadow-sm';
      case 'dark_slate':
        return 'bg-slate-950 text-white border border-slate-800 shadow-md';
      case 'petrol_teal':
        return 'bg-[#0F766E] text-white border border-teal-600 shadow-md';
      case 'glassmorphism':
        return 'bg-slate-900/90 backdrop-blur-xl text-white border border-white/20 shadow-md';
      case 'soft_gradient':
        return 'bg-gradient-to-r from-teal-900 via-slate-900 to-emerald-950 text-white border border-teal-500/40 shadow-md';
      default:
        return 'bg-slate-50 text-slate-900';
    }
  };

  const getButtonClasses = (btn: ButtonStyle) => {
    switch (btn) {
      case 'petrol_teal':
        return 'bg-[#0F766E] hover:bg-[#115E59] text-white border border-teal-500/40';
      case 'amber_gold':
        return 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black border border-emerald-400/50';
      case 'dark_slate':
        return 'bg-slate-900 hover:bg-slate-800 text-white border border-slate-700/50';
      case 'outline':
        return 'bg-transparent border-2 border-[#0F766E] text-[#0F766E] hover:bg-[#0F766E] hover:text-white font-black';
      default:
        return 'bg-[#0F766E] text-white';
    }
  };

  const getAnimationClass = (anim: AnimationType) => {
    if (simulateReducedMotion) return '';
    switch (anim) {
      case 'fade_in':
        return 'animate-banner-fade-in';
      case 'float':
        return 'animate-banner-float';
      case 'pulse':
        return 'animate-banner-pulse';
      case 'marquee':
        return 'animate-banner-marquee';
      default:
        return '';
    }
  };

  // Filtered creatives list for selector
  const filteredCreatives = storedCreatives.filter(
    (c) => filterPlacement === 'all' || c.placement_key === filterPlacement
  );

  const topBannerCreatives = storedCreatives.filter((c) => c.placement_key === 'top_banner');
  const inFeedCreatives = storedCreatives.filter((c) => c.placement_key === 'in_feed');
  const sidebarCreatives = storedCreatives.filter((c) => c.placement_key === 'sidebar');
  const footerCreatives = storedCreatives.filter((c) => c.placement_key === 'footer_banner');
  const tileAdCreatives = storedCreatives.filter((c) => c.placement_key === 'tile_ad');

  // =========================================================================
  // VIEW 1: CREATIVE SELECTOR DASHBOARD (Directory of Advertisers/Banners)
  // =========================================================================
  if (editorView === 'selector') {
    return (
      <div className="space-y-8 animate-fade-in" style={{ color: textColor }}>
        {/* Header Bar */}
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-2xl">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/10 border border-teal-500/30 text-teal-400 text-xs font-bold uppercase tracking-wider">
              <Sparkles size={13} /> Kreatív Vizuális Kezelő Központ
            </div>
            <h2 style={{ color: textColor }} className="text-2xl md:text-3xl font-extrabold tracking-tight">
              Hirdetések &amp; Reklám Kreatívok Kiválasztása
            </h2>
            <p className="text-sm text-gray-400 max-w-2xl leading-relaxed">
              Válaszd ki a szerkeszteni kívánt hirdetőt vagy hozz létre új vizuális banner kreatívot a kezdőlaphoz, cikkekhez vagy az aloldalakhoz.
            </p>
          </div>

          <button
            onClick={() => handleCreateNewCreative(filterPlacement === 'all' ? 'top_banner' : filterPlacement)}
            style={{ backgroundColor: cardHighlight, color: '#000000' }}
            className="shrink-0 px-6 py-3.5 font-extrabold text-sm rounded-2xl shadow-lg transition-all duration-300 flex items-center gap-2.5 cursor-pointer hover:opacity-90 hover:scale-[1.02]"
          >
            <Plus size={18} />
            <span>Új Hirdetés Hozzáadása</span>
          </button>
        </div>

        {/* Filter Bar & Summary Statistics */}
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-md">
          {/* Placement Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-2 sm:pb-0">
            <button
              onClick={() => setFilterPlacement('all')}
              style={
                filterPlacement === 'all'
                  ? { backgroundColor: cardHighlight, color: '#000000' }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`px-4 py-2 border rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                filterPlacement === 'all' ? 'shadow-sm font-extrabold' : 'hover:opacity-90'
              }`}
            >
              <Layers size={14} /> Összes ({storedCreatives.length})
            </button>

            <button
              onClick={() => setFilterPlacement('top_banner')}
              style={
                filterPlacement === 'top_banner'
                  ? { backgroundColor: cardHighlight, color: '#000000' }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`px-4 py-2 border rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                filterPlacement === 'top_banner' ? 'shadow-sm font-extrabold' : 'hover:opacity-90'
              }`}
            >
              📍 Fejléc Banner ({topBannerCreatives.length})
            </button>

            <button
              onClick={() => setFilterPlacement('in_feed')}
              style={
                filterPlacement === 'in_feed'
                  ? { backgroundColor: cardHighlight, color: '#000000' }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`px-4 py-2 border rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                filterPlacement === 'in_feed' ? 'shadow-sm font-extrabold' : 'hover:opacity-90'
              }`}
            >
              📍 In-Feed ({inFeedCreatives.length})
            </button>

            <button
              onClick={() => setFilterPlacement('sidebar')}
              style={
                filterPlacement === 'sidebar'
                  ? { backgroundColor: cardHighlight, color: '#000000' }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`px-4 py-2 border rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                filterPlacement === 'sidebar' ? 'shadow-sm font-extrabold' : 'hover:opacity-90'
              }`}
            >
              📍 Oldalsáv ({sidebarCreatives.length})
            </button>

            <button
              onClick={() => setFilterPlacement('footer_banner')}
              style={
                filterPlacement === 'footer_banner'
                  ? { backgroundColor: cardHighlight, color: '#000000' }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`px-4 py-2 border rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                filterPlacement === 'footer_banner' ? 'shadow-sm font-extrabold' : 'hover:opacity-90'
              }`}
            >
              📍 Lábléc Banner ({footerCreatives.length})
            </button>

            <button
              onClick={() => setFilterPlacement('tile_ad')}
              style={
                filterPlacement === 'tile_ad'
                  ? { backgroundColor: cardHighlight, color: '#000000' }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`px-4 py-2 border rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
                filterPlacement === 'tile_ad' ? 'shadow-sm font-extrabold' : 'hover:opacity-90'
              }`}
            >
              📍 Csempe Hirdetés ({tileAdCreatives.length})
            </button>
          </div>

          {/* Stats Pills */}
          <div className="flex items-center gap-3 text-xs font-mono">
            <span className="bg-green-500/10 border border-green-500/30 text-green-400 px-3 py-1 rounded-xl">
              🟢 {storedCreatives.filter((c) => c.is_active).length} Aktív
            </span>
            <span className="bg-gray-500/10 border border-gray-500/30 text-gray-400 px-3 py-1 rounded-xl">
              ⚪ {storedCreatives.filter((c) => !c.is_active).length} Inaktív / Vázlat
            </span>
          </div>
        </div>

        {/* Fallback Video Control Section */}
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Film size={18} className="text-emerald-400" />
                <h3 style={{ color: textColor }} className="text-base font-extrabold">
                  Főoldali Videó Banner Fallback (Ha 0 hirdetés van)
                </h3>
              </div>
              <p className="text-xs text-gray-400">
                Ha az admin panelen nincs egyetlen aktív hirdető vagy kreatív sem, itt engedélyezheted vagy tilthatod le a bemutató WebM videó lejátszását.
              </p>
            </div>

            <div className="flex items-center gap-3">
              {/* Toggle Button */}
              <button
                type="button"
                onClick={handleToggleFallbackEnabled}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer border ${
                  fallbackSettings.enabled
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm'
                    : 'bg-red-500/20 text-red-300 border-red-500/40'
                }`}
              >
                <span className={`w-2.5 h-2.5 rounded-full ${fallbackSettings.enabled ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
                <span>{fallbackSettings.enabled ? 'BEKAPCSOLVA (Videó fut 0 hirdetésnél)' : 'KIKAPCSOLVA (Nincs sáv 0 hirdetésnél)'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFallbackPanel(!showFallbackPanel)}
                style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                className="px-3 py-2 border rounded-xl text-xs font-bold hover:opacity-80 transition-all cursor-pointer"
              >
                {showFallbackPanel ? 'Részletek elrejtése' : 'Szerkesztés ⚙️'}
              </button>
            </div>
          </div>

          {/* Expanded Edit Form for Fallback Video */}
          {showFallbackPanel && (
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="border rounded-xl p-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Videó URL (WebM / MP4)</label>
                  <input
                    type="text"
                    value={fallbackSettings.video_url}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, video_url: e.target.value })}
                    style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                    className="w-full border rounded-lg p-2 font-mono text-xs"
                    placeholder="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/logó.webm"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-400 block mb-1">Jelvény / Szponzor Neve</label>
                  <input
                    type="text"
                    value={fallbackSettings.sponsor_name}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, sponsor_name: e.target.value })}
                    style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                    className="w-full border rounded-lg p-2 text-xs"
                    placeholder="ÉpítőTudás • Hirdetési Hely"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-400 block mb-1">Banner Főcím</label>
                  <input
                    type="text"
                    value={fallbackSettings.title}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, title: e.target.value })}
                    style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                    className="w-full border rounded-lg p-2 text-xs"
                    placeholder="Szakmai Ajánlatok és Kiemelt Építőipari Partneri Megoldások"
                  />
                </div>

                <div>
                  <label className="font-bold text-gray-400 block mb-1">Kattintási Cél URL</label>
                  <input
                    type="text"
                    value={fallbackSettings.target_url}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, target_url: e.target.value })}
                    style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                    className="w-full border rounded-lg p-2 font-mono text-xs"
                    placeholder="#"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-1">
                {saveStatus && (
                  <span className={`text-xs font-bold ${saveStatus.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                    {saveStatus.message}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleSaveFallbackSettings}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 font-extrabold text-xs rounded-xl shadow-md cursor-pointer flex items-center gap-1.5 hover:opacity-90"
                >
                  <Save size={14} />
                  <span>Videó Beállítások Mentése</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* R2 Media Library Panel */}
        {renderMediaLibraryPanel()}

        {/* CREATIVE CARDS GRID GROUPED BY PLACEMENT */}
        {filteredCreatives.length === 0 ? (
          <div className="bg-[#111111] border border-[#222] rounded-3xl p-12 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400 mx-auto">
              <Layout size={32} />
            </div>
            <h3 className="text-xl font-extrabold text-white">Nincs megjeleníthető hirdetés ebben a kategóriában</h3>
            <p className="text-gray-400 text-sm max-w-md mx-auto">
              Hozz létre egy új hirdetést a fenti gombra kattintva, vagy válts az "Összes" nézetre.
            </p>
            <button
              onClick={() => handleCreateNewCreative(filterPlacement === 'all' ? 'top_banner' : filterPlacement)}
              className="px-6 py-3 bg-accent text-black font-extrabold text-xs rounded-xl shadow-md cursor-pointer inline-flex items-center gap-2"
            >
              <Plus size={16} /> Új Hirdetés Létrehozása
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {/* 1. TOP BANNER GROUP */}
            {(filterPlacement === 'all' || filterPlacement === 'top_banner') && topBannerCreatives.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#222] pb-3">
                  <h3 className="text-base font-extrabold text-white flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-teal-500 animate-pulse" />
                    📍 Kezdőlapi Fejléc Hirdetési Sáv (Top Banner Rotator)
                  </h3>
                  <span className="text-xs text-gray-400 font-mono">
                    {topBannerCreatives.length} Hirdetés a Rotátorban
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {topBannerCreatives.map((creative) => (
                    <CreativeCard
                      key={creative.id}
                      creative={creative}
                      onEdit={() => handleEditCreative(creative)}
                      onToggleActive={(e) => handleToggleActive(creative, e)}
                      onDelete={(e) => handleDeleteCreative(creative.id, e)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* 2. IN-FEED GROUP */}
            {(filterPlacement === 'all' || filterPlacement === 'in_feed') && inFeedCreatives.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#222] pb-3">
                  <h3 className="text-base font-extrabold text-white flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
                    📍 Tartalmak Közötti Hirdetési Sáv (In-Feed Rotator)
                  </h3>
                  <span className="text-xs text-gray-400 font-mono">
                    {inFeedCreatives.length} Hirdetés a Rotátorban
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {inFeedCreatives.map((creative) => (
                    <CreativeCard
                      key={creative.id}
                      creative={creative}
                      onEdit={() => handleEditCreative(creative)}
                      onToggleActive={(e) => handleToggleActive(creative, e)}
                      onDelete={(e) => handleDeleteCreative(creative.id, e)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* 3. SIDEBAR GROUP */}
            {(filterPlacement === 'all' || filterPlacement === 'sidebar') && sidebarCreatives.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#222] pb-3">
                  <h3 className="text-base font-extrabold text-white flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-purple-500 animate-pulse" />
                    📍 Oldalsáv Banner Hirdetések (Sidebar)
                  </h3>
                  <span className="text-xs text-gray-400 font-mono">
                    {sidebarCreatives.length} Hirdetés
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {sidebarCreatives.map((creative) => (
                    <CreativeCard
                      key={creative.id}
                      creative={creative}
                      onEdit={() => handleEditCreative(creative)}
                      onToggleActive={(e) => handleToggleActive(creative, e)}
                      onDelete={(e) => handleDeleteCreative(creative.id, e)}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* 4. FOOTER BANNER GROUP */}
            {(filterPlacement === 'all' || filterPlacement === 'footer_banner') && footerCreatives.length > 0 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-[#222] pb-3">
                  <h3 className="text-base font-extrabold text-white flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-blue-500 animate-pulse" />
                    📍 Lábléc Feletti Kiemelt Banner (Footer Banner)
                  </h3>
                  <span className="text-xs text-gray-400 font-mono">
                    {footerCreatives.length} Hirdetés
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {footerCreatives.map((creative) => (
                    <CreativeCard
                      key={creative.id}
                      creative={creative}
                      onEdit={() => handleEditCreative(creative)}
                      onToggleActive={(e) => handleToggleActive(creative, e)}
                      onDelete={(e) => handleDeleteCreative(creative.id, e)}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: VISUAL EDITOR & LIVE PREVIEW WORKSPACE
  // =========================================================================
  if (!activeCreative) return null;

  return (
    <div className="space-y-8 animate-fade-in">
      {/* Top Header Bar with Back Button & Quick Switcher */}
      <div className="bg-[#111111] border border-[#222] rounded-3xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 shadow-2xl">
        <div className="flex items-center gap-4 flex-wrap">
          <button
            onClick={handleBackToSelector}
            className="px-4 py-2.5 bg-[#1A1A1A] hover:bg-[#2B2B2B] text-white font-bold text-xs rounded-xl border border-[#333] transition-all flex items-center gap-2 cursor-pointer shadow-sm"
          >
            <ArrowLeft size={16} />
            <span>Vissza a Hirdetések Listájához</span>
          </button>

          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-accent uppercase font-bold">
                {activeCreative.placement_key}
              </span>
              <span className="text-gray-500">•</span>
              <span className="text-xs text-gray-400">ID: {activeCreative.id}</span>
            </div>
            <h2 className="text-xl md:text-2xl font-extrabold text-white">
              Szerkesztés: {activeCreative.partner_name}
            </h2>
          </div>
        </div>

        {/* Quick Record Switcher */}
        <div className="flex items-center gap-3 w-full md:w-auto justify-end">
          <label className="text-xs text-gray-400 font-semibold hidden sm:inline-block">Másik Hirdetés:</label>
          <select
            value={activeCreative.id}
            onChange={(e) => {
              const target = storedCreatives.find((c) => c.id === e.target.value);
              if (target) handleEditCreative(target);
            }}
            className="bg-[#1A1A1A] border border-[#333] rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-accent cursor-pointer"
          >
            {storedCreatives.map((c) => (
              <option key={c.id} value={c.id}>
                {c.partner_name} ({c.placement_key} - Prioritás: #{c.sort_order})
              </option>
            ))}
          </select>

          <button
            onClick={() => handleCreateNewCreative(activeCreative.placement_key)}
            className="px-3.5 py-2 bg-teal-500/10 border border-teal-500/30 hover:bg-teal-500/20 text-teal-300 font-extrabold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={15} />
            <span className="hidden sm:inline">Új</span>
          </button>
        </div>
      </div>

      {/* Save Success Alert Banner */}
      {saveSuccessMessage && (
        <div className="bg-teal-500/10 border border-teal-500/40 text-teal-300 p-4 rounded-2xl flex items-center gap-3 font-bold text-xs animate-banner-fade-in shadow-md">
          <CheckCircle2 size={18} className="text-teal-400 shrink-0" />
          <span>{saveSuccessMessage}</span>
        </div>
      )}

      {/* Main Split-Pane Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: Controls Form (6 Cols) */}
        <div className="lg:col-span-6 bg-[#111111] border border-[#222] rounded-3xl p-6 space-y-6 shadow-xl">
          <div className="flex items-center justify-between border-b border-[#222] pb-4">
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <Layout size={18} className="text-accent" /> Kreatív Vizuális Beállítások
            </h3>
            <span className="text-xs text-gray-400 font-mono">
              Prioritás: #{activeCreative.sort_order}
            </span>
          </div>

          {/* Form Controls Grid */}
          <div className="space-y-4 text-xs">
            {/* Active Switcher & Sort Order */}
            <div className="grid grid-cols-2 gap-4 p-3.5 bg-[#161616] border border-[#222] rounded-2xl">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="isActiveCheckbox"
                  checked={activeCreative.is_active}
                  onChange={(e) => handleInputChange('is_active', e.target.checked)}
                  className="w-4 h-4 rounded border-[#333] text-accent focus:ring-accent cursor-pointer"
                />
                <label htmlFor="isActiveCheckbox" className="font-bold text-white cursor-pointer select-none">
                  Banner Aktív (Megjelenik)
                </label>
              </div>

              <div className="flex items-center gap-2 justify-end">
                <label className="text-gray-400 font-semibold">Prioritás (Sorrend):</label>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={activeCreative.sort_order}
                  onChange={(e) => handleInputChange('sort_order', Number(e.target.value))}
                  className="w-16 bg-[#1A1A1A] border border-[#2A2A2A] rounded-lg px-2 py-1 text-white font-mono text-center font-bold"
                />
              </div>
            </div>

            {/* Placement Key & Partner Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Elhelyezési Sáv (Placement)</label>
                <select
                  value={activeCreative.placement_key}
                  onChange={(e) => handleInputChange('placement_key', e.target.value as AdCreative['placement_key'])}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent font-bold"
                >
                  <option value="top_banner">Fejléc Banner (Főoldal)</option>
                  <option value="in_feed">In-Feed Banner (Cikkek között)</option>
                  <option value="sidebar">Oldalsáv Banner (Sidebar)</option>
                  <option value="footer_banner">Lábléc Feletti Banner (Footer)</option>
                  <option value="tile_ad">Csempe Hirdetés (Tile Ad)</option>
                </select>
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1">Partner Neve</label>
                <input
                  type="text"
                  value={activeCreative.partner_name}
                  onChange={(e) => handleInputChange('partner_name', e.target.value)}
                  placeholder="pl. Bosch Professional"
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent font-bold"
                />
              </div>
            </div>

            {/* Badge Text & Headline */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Felső Címke / Badge Szöveg</label>
                <input
                  type="text"
                  value={activeCreative.badge_text}
                  onChange={(e) => handleInputChange('badge_text', e.target.value)}
                  placeholder="pl. Hivatalos Partner / Kiemelt Ajánlat"
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1">Főcím (Headline)</label>
                <input
                  type="text"
                  value={activeCreative.headline}
                  onChange={(e) => handleInputChange('headline', e.target.value)}
                  placeholder="pl. Bosch Akkus Szerszámgépek & Zöld Lézeres Szintezők"
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-bold focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            {/* Description */}
            <div>
              <label className="text-gray-400 font-semibold block mb-1">Leírás (Description)</label>
              <textarea
                rows={2}
                value={activeCreative.description}
                onChange={(e) => handleInputChange('description', e.target.value)}
                placeholder="Fedezd fel a prémium ipari szerszámokat és akciókat..."
                className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl p-3 text-white focus:outline-none focus:border-accent text-xs leading-relaxed"
              />
            </div>

            {/* CTA Button Text & URL */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-gray-400 font-semibold block mb-1">CTA Gomb Szövege</label>
                <input
                  type="text"
                  value={activeCreative.cta_text}
                  onChange={(e) => handleInputChange('cta_text', e.target.value)}
                  placeholder="pl. Ajánlat megtekintése"
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent font-bold"
                />
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1">CTA Cél URL (Target Link)</label>
                <input
                  type="url"
                  value={activeCreative.cta_url}
                  onChange={(e) => handleInputChange('cta_url', e.target.value)}
                  placeholder="https://www.partner-weboldal.hu"
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            {/* Media Type & URLs */}
            <div className="p-4 bg-[#161616] border border-[#222] rounded-2xl space-y-4">
              <div>
                <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                  <Film size={12} className="text-accent" /> Média Típusa
                </label>
                <select
                  value={activeCreative.media_type || 'image'}
                  onChange={(e) => handleInputChange('media_type', e.target.value as AdCreative['media_type'])}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent font-bold"
                >
                  <option value="image">Kép (PNG, JPG, WebP)</option>
                  <option value="gif">GIF Animáció (.gif teljes háttérként)</option>
                  <option value="video">Videó (MP4, WebM)</option>
                </select>
              </div>

              {activeCreative.media_type === 'video' ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                        <Film size={12} className="text-accent" /> Desktop Videó URL (MP4 / WebM)
                      </label>
                      <input
                        type="url"
                        value={activeCreative.video_url || ''}
                        onChange={(e) => handleInputChange('video_url', e.target.value)}
                        placeholder="https://domain.hu/banner-video.mp4"
                        className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-mono text-[11px] focus:outline-none focus:border-accent"
                      />
                      {renderMediaUploadControls('video_url', 'video', 'video/mp4,video/webm,.mp4,.webm')}
                    </div>

                    <div>
                      <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                        <Smartphone size={12} className="text-accent" /> Mobil Videó URL (Külön)
                      </label>
                      <input
                        type="url"
                        value={activeCreative.mobile_video_url || ''}
                        onChange={(e) => handleInputChange('mobile_video_url', e.target.value)}
                        placeholder="https://domain.hu/mobile-video.mp4"
                        className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-mono text-[11px] focus:outline-none focus:border-accent"
                      />
                      {renderMediaUploadControls('mobile_video_url', 'video', 'video/mp4,video/webm,.mp4,.webm')}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                        <ImageIcon size={12} className="text-accent" /> Poster / Fallback Desktop Kép URL
                      </label>
                      <input
                        type="url"
                        value={activeCreative.image_url || ''}
                        onChange={(e) => handleInputChange('image_url', e.target.value)}
                        placeholder="https://images.unsplash..."
                        className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-mono text-[11px] focus:outline-none focus:border-accent"
                      />
                      {renderMediaUploadControls('image_url', 'image', 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif')}
                    </div>

                    <div>
                      <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                        <Smartphone size={12} className="text-accent" /> Poster / Fallback Mobil Kép URL
                      </label>
                      <input
                        type="url"
                        value={activeCreative.mobile_image_url || ''}
                        onChange={(e) => handleInputChange('mobile_image_url', e.target.value)}
                        placeholder="https://images.unsplash..."
                        className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-mono text-[11px] focus:outline-none focus:border-accent"
                      />
                      {renderMediaUploadControls('mobile_image_url', 'image', 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif')}
                    </div>
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                      <ImageIcon size={12} className="text-accent" /> Desktop Kép / GIF URL
                    </label>
                    <input
                      type="url"
                      value={activeCreative.image_url || ''}
                      onChange={(e) => handleInputChange('image_url', e.target.value)}
                      placeholder="https://images.unsplash... vagy .gif link"
                      className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-mono text-[11px] focus:outline-none focus:border-accent"
                    />
                    {renderMediaUploadControls(
                      'image_url',
                      'image',
                      activeCreative.media_type === 'gif'
                        ? 'image/gif,.gif'
                        : 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'
                    )}
                  </div>

                  <div>
                    <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                      <Smartphone size={12} className="text-accent" /> Mobil Kép / GIF URL (Külön)
                    </label>
                    <input
                      type="url"
                      value={activeCreative.mobile_image_url || ''}
                      onChange={(e) => handleInputChange('mobile_image_url', e.target.value)}
                      placeholder="https://images.unsplash... vagy .gif link"
                      className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-mono text-[11px] focus:outline-none focus:border-accent"
                    />
                    {renderMediaUploadControls(
                      'mobile_image_url',
                      'image',
                      activeCreative.media_type === 'gif'
                        ? 'image/gif,.gif'
                        : 'image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif'
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* R2 Media Library Panel */}
            {renderMediaLibraryPanel()}

            {/* Visual Styling Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-[#161616] border border-[#222] rounded-2xl">
              <div>
                <label className="text-gray-400 font-semibold block mb-1">Háttér Stílus</label>
                <select
                  value={activeCreative.background_style}
                  onChange={(e) => handleInputChange('background_style', e.target.value as BackgroundStyle)}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent"
                >
                  <option value="light_neutral">Világos Semleges (Light Neutral)</option>
                  <option value="dark_slate">Sötét Pala (Dark Slate)</option>
                  <option value="petrol_teal">Petrol Türkiz (Petrol Teal)</option>
                  <option value="glassmorphism">Üveg Hatás (Glassmorphism)</option>
                  <option value="soft_gradient">Finom Átmenet (Soft Gradient)</option>
                </select>
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1">Gomb Stílus</label>
                <select
                  value={activeCreative.button_style}
                  onChange={(e) => handleInputChange('button_style', e.target.value as ButtonStyle)}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent"
                >
                  <option value="petrol_teal">Petrol Türkiz Gomb</option>
                  <option value="amber_gold">Smaragdzöld Gomb</option>
                  <option value="dark_slate">Sötét Grafitszürke Gomb</option>
                  <option value="outline">Körvonalas Gomb (Outline)</option>
                </select>
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1">Szöveg Igazítása</label>
                <select
                  value={activeCreative.text_align}
                  onChange={(e) => handleInputChange('text_align', e.target.value as TextAlign)}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent"
                >
                  <option value="left">Balra igazított (Left)</option>
                  <option value="center">Középre igazított (Center)</option>
                  <option value="right">Jobbra igazított (Right)</option>
                </select>
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1">Animáció Típusa</label>
                <select
                  value={activeCreative.animation_type}
                  onChange={(e) => handleInputChange('animation_type', e.target.value as AnimationType)}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent"
                >
                  <option value="none">Nincs animáció (Statikus)</option>
                  <option value="fade_in">Finom Fade-in Áttűnés</option>
                  <option value="float">Lassú Lebegés / Finom Mozgás</option>
                  <option value="marquee">Futó Szöveg / Ticker Jelzés</option>
                  <option value="pulse">Pulzáló Kiemelés</option>
                </select>
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                  <Clock size={12} className="text-accent" /> Rotációs Időtartam (másodperc)
                </label>
                <input
                  type="number"
                  min={2}
                  max={60}
                  value={activeCreative.rotation_seconds || 6}
                  onChange={(e) => handleInputChange('rotation_seconds', Math.max(2, Number(e.target.value)))}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white font-bold focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="text-gray-400 font-semibold block mb-1 flex items-center gap-1">
                  <RefreshCw size={12} className="text-accent" /> Áttűnés Stílusa Váltáskor
                </label>
                <select
                  value={activeCreative.transition_effect || 'slide_left'}
                  onChange={(e) => handleInputChange('transition_effect', e.target.value as TransitionEffect)}
                  className="w-full bg-[#1A1A1A] border border-[#2A2A2A] rounded-xl px-3 py-2 text-white focus:outline-none focus:border-accent"
                >
                  <option value="slide_left">Csúsztatás Balra (Slide Left)</option>
                  <option value="slide_up">Csúsztatás Felfelé (Slide Up)</option>
                  <option value="fade">Finom Áttűnés (Fade)</option>
                  <option value="zoom">Zoom Pop-in Áttűnés</option>
                  <option value="instant">Azonnali Váltás (Nincs áttűnés)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="pt-4 border-t border-[#222] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <button
              onClick={handleReset}
              className="px-4 py-2.5 bg-[#161616] border border-[#333] hover:bg-[#222] text-gray-300 font-bold text-xs rounded-xl transition-all flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw size={14} /> Alaphelyzet Visszaállítása
            </button>

            <div className="flex items-center gap-3 flex-wrap justify-end">
              {saveStatus && (
                <div
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 border transition-all ${
                    saveStatus.type === 'success'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 shadow-sm'
                      : saveStatus.type === 'error'
                      ? 'bg-red-500/20 text-red-300 border-red-500/40 shadow-sm'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/40 shadow-sm'
                  }`}
                >
                  {saveStatus.type === 'loading' && <RefreshCw size={14} className="animate-spin" />}
                  {saveStatus.type === 'success' && <CheckCircle2 size={14} className="text-emerald-400" />}
                  {saveStatus.type === 'error' && <AlertTriangle size={14} className="text-red-400" />}
                  <span>{saveStatus.message}</span>
                </div>
              )}

              <button
                onClick={() => handleSave(true)}
                className="px-4 py-2.5 bg-[#181F33] border border-blue-500/40 text-blue-300 hover:bg-blue-600 hover:text-white font-bold text-xs rounded-xl transition-all flex items-center gap-2 cursor-pointer"
              >
                <Save size={14} /> Vázlat Mentése
              </button>

              <button
                onClick={() => handleSave(false)}
                className="px-6 py-2.5 bg-accent hover:bg-accent-hover text-black font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer"
              >
                <CheckCircle2 size={16} /> [ Élesítés & Mentés ]
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Live Real-Time Banner Preview (6 Cols) */}
        <div className="lg:col-span-6 space-y-4 sticky top-6">
          {/* Preview Toolbar */}
          <div className="bg-[#111111] border border-[#222] rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3 shadow-md">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-white flex items-center gap-1.5">
                <Eye size={14} className="text-accent" /> Élő Előnézet (Live Preview)
              </span>
            </div>

            <div className="flex items-center gap-2">
              {/* Desktop / Mobile Viewport Switcher */}
              <div className="bg-[#1A1A1A] p-1 rounded-xl flex items-center gap-1 border border-[#2B2B2B]">
                <button
                  onClick={() => setViewMode('desktop')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    viewMode === 'desktop'
                      ? 'bg-accent text-black shadow-sm'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Monitor size={14} /> Desktop
                </button>
                <button
                  onClick={() => setViewMode('mobile')}
                  className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                    viewMode === 'mobile'
                      ? 'bg-accent text-black shadow-sm'
                      : 'text-gray-400 hover:text-white'
                  }`}
                >
                  <Smartphone size={14} /> Mobil (375px)
                </button>
              </div>

              {/* Reduced Motion Toggle */}
              <button
                onClick={() => setSimulateReducedMotion(!simulateReducedMotion)}
                title="Szimulálja a böngésző prefers-reduced-motion beállítását"
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                  simulateReducedMotion
                    ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                    : 'bg-[#1A1A1A] text-gray-400 border-[#2A2A2A] hover:text-white'
                }`}
              >
                ♿ Reduced Motion: {simulateReducedMotion ? 'BE' : 'KI'}
              </button>
            </div>
          </div>

          {/* Render Preview Frame */}
          <div
            className={`transition-all duration-300 mx-auto ${
              viewMode === 'mobile' ? 'max-w-[375px]' : 'w-full'
            }`}
          >
            <div className="bg-[#0A0D14] border border-[#222] rounded-3xl p-4 shadow-2xl space-y-3">
              <div className="flex items-center justify-between text-[11px] text-gray-500 border-b border-[#1E1E1E] pb-2 font-mono">
                <span>Nézet: {viewMode === 'desktop' ? 'Desktop (Széles)' : 'Mobil (Keskeny)'}</span>
                <span>Placement: {activeCreative.placement_key}</span>
              </div>

              {/* LIVE RENDERED BANNER CREATIVE */}
              {activeCreative.placement_key === 'top_banner' ? (
                <div className="w-full block relative overflow-hidden rounded-2xl border border-slate-800 h-[200px] sm:h-[210px] md:h-[235px] shadow-xl">
                  {/* Full-Surface Background Media */}
                  <div className="absolute inset-0 z-0 overflow-hidden bg-slate-950">
                    {activeCreative.media_type === 'video' && (activeCreative.video_url || activeCreative.mobile_video_url) ? (
                      <>
                        {(viewMode === 'mobile' ? activeCreative.mobile_image_url || activeCreative.image_url : activeCreative.image_url) && (
                          <img
                            src={viewMode === 'mobile' ? activeCreative.mobile_image_url || activeCreative.image_url || '' : activeCreative.image_url || ''}
                            alt={activeCreative.headline}
                            className={`w-full h-full object-cover z-0 ${simulateReducedMotion ? '' : getAnimationClass(activeCreative.animation_type)}`}
                          />
                        )}
                        <video
                          key={viewMode === 'mobile' ? activeCreative.mobile_video_url || activeCreative.video_url || '' : activeCreative.video_url || ''}
                          ref={(el) => {
                            if (el) {
                              el.muted = true;
                              el.defaultMuted = true;
                              el.setAttribute('playsinline', 'true');
                              el.setAttribute('webkit-playsinline', 'true');
                              const playPromise = el.play();
                              if (playPromise !== undefined) {
                                playPromise.catch(() => {});
                              }
                            }
                          }}
                          src={viewMode === 'mobile' ? activeCreative.mobile_video_url || activeCreative.video_url || '' : activeCreative.video_url || ''}
                          autoPlay
                          loop
                          muted
                          playsInline
                          poster={viewMode === 'mobile' ? activeCreative.mobile_image_url || activeCreative.image_url || undefined : activeCreative.image_url || undefined}
                          className={`absolute inset-0 w-full h-full object-cover z-10 ${simulateReducedMotion ? '' : getAnimationClass(activeCreative.animation_type)}`}
                        />
                      </>
                    ) : (viewMode === 'mobile' ? activeCreative.mobile_image_url || activeCreative.image_url : activeCreative.image_url) ? (
                      <picture className="absolute inset-0 w-full h-full block z-0">
                        <img
                          src={viewMode === 'mobile' ? activeCreative.mobile_image_url || activeCreative.image_url || '' : activeCreative.image_url || ''}
                          alt={activeCreative.headline}
                          className={`w-full h-full object-cover z-0 ${simulateReducedMotion ? '' : getAnimationClass(activeCreative.animation_type)}`}
                        />
                      </picture>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-slate-950 text-emerald-400/50 z-0">
                        <Sparkles size={48} />
                      </div>
                    )}
                    <div className="absolute inset-0 z-10 bg-gradient-to-t from-slate-950/95 via-slate-950/80 to-slate-950/40 md:bg-gradient-to-r md:from-slate-950/95 md:via-slate-950/80 md:to-slate-950/30 pointer-events-none" />
                  </div>

                  {/* Foreground Content */}
                  <div className={`relative z-20 h-full flex flex-col p-4 sm:p-5 md:p-6 max-w-3xl ${
                    activeCreative.text_align === 'center' || viewMode === 'mobile'
                      ? 'text-center items-center justify-center mx-auto'
                      : activeCreative.text_align === 'right'
                      ? 'text-right items-end justify-center ml-auto'
                      : 'text-left items-start justify-center'
                  }`}>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-xs backdrop-blur-xs">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {activeCreative.badge_text || 'Hivatalos partner'}
                      </span>
                      {activeCreative.partner_name && (
                        <span className="text-xs sm:text-sm font-extrabold text-white truncate max-w-[180px] drop-shadow-xs">
                          {activeCreative.partner_name}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 space-y-1">
                      <h3 className="text-base sm:text-lg md:text-xl font-extrabold text-white leading-snug drop-shadow-md line-clamp-2">
                        {activeCreative.headline}
                      </h3>
                      {activeCreative.description && (
                        <p className="text-xs sm:text-sm text-gray-200 line-clamp-2 font-normal leading-relaxed opacity-90 max-w-2xl">
                          {activeCreative.description}
                        </p>
                      )}
                    </div>

                    {activeCreative.cta_text && activeCreative.cta_text.trim() !== '' && (
                      <div className="mt-3 shrink-0">
                        <div className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-xl font-extrabold text-xs bg-emerald-400 text-slate-950 shadow-md">
                          <span>{activeCreative.cta_text}</span>
                          <ExternalLink size={13} />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div
                  className={`w-full transition-all duration-300 p-4 rounded-2xl ${getBackgroundClasses(
                    activeCreative.background_style
                  )} ${getAnimationClass(activeCreative.animation_type)}`}
                >
                  <div
                    className={`flex items-center justify-between gap-4 flex-wrap ${
                      viewMode === 'mobile'
                        ? 'flex-col text-center items-center justify-center'
                        : activeCreative.text_align === 'center'
                        ? 'flex-col text-center items-center justify-center'
                        : activeCreative.text_align === 'right'
                        ? 'flex-row-reverse text-right items-center justify-between'
                        : 'flex-row text-left items-center justify-between'
                    }`}
                  >
                    <div
                      className={`flex items-center gap-3 min-w-0 ${
                        viewMode === 'mobile'
                          ? 'flex-col text-center items-center'
                          : activeCreative.text_align === 'center'
                          ? 'flex-col text-center items-center'
                          : activeCreative.text_align === 'right'
                          ? 'flex-row-reverse text-right items-center'
                          : 'flex-row text-left items-center'
                      }`}
                    >
                      {/* Image / Thumbnail */}
                      {(viewMode === 'mobile' ? activeCreative.mobile_image_url || activeCreative.image_url : activeCreative.image_url) ? (
                        <div className="relative shrink-0 overflow-hidden rounded-xl border border-slate-200/40 w-12 h-12 bg-slate-100 shadow-sm">
                          <img
                            src={
                              viewMode === 'mobile'
                                ? activeCreative.mobile_image_url || activeCreative.image_url || ''
                                : activeCreative.image_url || ''
                            }
                            alt={activeCreative.partner_name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-teal-500/20 border border-teal-500/40 flex items-center justify-center text-teal-400 shrink-0">
                          <Sparkles size={20} />
                        </div>
                      )}

                      {/* Text block */}
                      <div
                        className={`min-w-0 space-y-1 ${
                          activeCreative.text_align === 'center' || viewMode === 'mobile'
                            ? 'text-center'
                            : activeCreative.text_align === 'right'
                            ? 'text-right'
                            : 'text-left'
                        }`}
                      >
                        <div
                          className={`flex items-center gap-2 flex-wrap ${
                            activeCreative.text_align === 'center' || viewMode === 'mobile'
                              ? 'justify-center'
                              : activeCreative.text_align === 'right'
                              ? 'justify-end'
                              : 'justify-start'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 bg-teal-500/10 border border-teal-500/30 text-[#0F766E] font-bold px-2.5 py-0.5 rounded-full text-[11px] uppercase tracking-wider">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E] animate-pulse" />
                            {activeCreative.partner_name}
                          </span>

                          {activeCreative.badge_text && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
                              <ShieldCheck size={13} className="text-[#0F766E]" /> {activeCreative.badge_text}
                            </span>
                          )}
                        </div>

                        <h4 className="text-sm sm:text-base font-extrabold leading-tight">
                          {activeCreative.headline}
                        </h4>

                        {activeCreative.description && (
                          <p className="text-xs opacity-80 leading-relaxed line-clamp-2">
                            {activeCreative.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* CTA Button */}
                    {activeCreative.cta_text && activeCreative.cta_text.trim() !== '' && (
                      <a
                        href={sanitizeExternalUrl(activeCreative.cta_url, { allowAutoHttps: true, allowRelative: true }) || '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.preventDefault()}
                        className={`w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 font-extrabold text-xs px-4 py-2.5 rounded-xl transition-all duration-300 hover:scale-105 ${getButtonClasses(
                          activeCreative.button_style
                        )}`}
                      >
                        <span>{activeCreative.cta_text}</span>
                        <ExternalLink size={13} />
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={Boolean(deleteCreativeId)}
        title="Hirdetési kreatív törlése"
        message="Biztosan törölni szeretnéd ezt a hirdetési kreatívot?"
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          if (deleteCreativeId) {
            try {
              const filtered = storedCreatives.filter((c) => c.id !== deleteCreativeId);
              await saveStoredCreatives(filtered);
              refreshCreativesList();
            } catch (err: unknown) {
              setSaveStatus({
                type: 'error',
                message: `⚠️ Hiba a kreatív törlésekor: ${err instanceof Error ? err.message : 'Sikertelen törlés'}`,
              });
            }
          }
          setDeleteCreativeId(null);
        }}
        onCancel={() => setDeleteCreativeId(null)}
      />
    </div>
  );
}

// =========================================================================
// HELPER COMPONENT: CREATIVE SELECTOR CARD
// =========================================================================
interface CreativeCardProps {
  creative: AdCreative;
  onEdit: () => void;
  onToggleActive: (e: React.MouseEvent) => void;
  onDelete: (e: React.MouseEvent) => void;
}

function CreativeCard({ creative, onEdit, onToggleActive, onDelete }: CreativeCardProps) {
  return (
    <div
      onClick={onEdit}
      className={`group relative bg-[#141414] border hover:border-accent rounded-3xl p-5 transition-all duration-300 shadow-xl flex flex-col justify-between gap-5 cursor-pointer hover:scale-[1.01] ${
        creative.is_active ? 'border-[#262626]' : 'border-red-500/20 opacity-75'
      }`}
    >
      <div className="space-y-4">
        {/* Card Header: Badges & Status */}
        <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold flex items-center gap-1.5 border ${
                creative.is_active
                  ? 'bg-green-500/10 border-green-500/30 text-green-400'
                  : 'bg-red-500/10 border-red-500/30 text-red-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  creative.is_active ? 'bg-green-400 animate-pulse' : 'bg-red-400'
                }`}
              />
              {creative.is_active ? 'Aktív' : 'Inaktív'}
            </span>

            <span className="bg-[#1F1F1F] border border-[#333] text-gray-300 font-mono text-[11px] px-2 py-0.5 rounded-full">
              Prioritás: #{creative.sort_order}
            </span>
          </div>

          <span className="text-[10px] font-mono text-gray-400 bg-black/40 px-2 py-0.5 rounded-lg border border-white/5 uppercase">
            {creative.placement_key}
          </span>
        </div>

        {/* Thumbnail + Partner Info */}
        <div className="flex items-start gap-3.5">
          {creative.image_url ? (
            <div className="w-12 h-12 rounded-2xl overflow-hidden border border-white/10 shrink-0 bg-black/40 shadow-sm">
              <img
                src={creative.image_url}
                alt={creative.partner_name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
              />
            </div>
          ) : (
            <div className="w-12 h-12 rounded-2xl bg-teal-500/10 border border-teal-500/30 flex items-center justify-center text-teal-400 shrink-0">
              <Building2 size={20} />
            </div>
          )}

          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-extrabold text-white truncate group-hover:text-accent transition-colors">
                {creative.partner_name}
              </h4>
            </div>

            <p className="text-xs text-gray-300 font-semibold line-clamp-2 leading-snug">
              {creative.headline}
            </p>
          </div>
        </div>

        {/* Metadata Badges (Duration, Transition, Style) */}
        <div className="flex items-center gap-2 flex-wrap text-[11px] text-gray-400 pt-2 border-t border-[#1F1F1F]">
          <span className="bg-[#1A1A1A] border border-[#2B2B2B] px-2 py-0.5 rounded-lg flex items-center gap-1">
            <Clock size={11} className="text-teal-400" /> {creative.rotation_seconds || 6} mp váltás
          </span>

          <span className="bg-[#1A1A1A] border border-[#2B2B2B] px-2 py-0.5 rounded-lg flex items-center gap-1">
            <RefreshCw size={11} className="text-emerald-400" /> {creative.transition_effect || 'slide_left'}
          </span>

          <span className="bg-[#1A1A1A] border border-[#2B2B2B] px-2 py-0.5 rounded-lg capitalize">
            🎨 {creative.background_style.replace('_', ' ')}
          </span>
        </div>
      </div>

      {/* Card Action Buttons */}
      <div className="pt-3 border-t border-[#1F1F1F] flex items-center justify-between gap-2">
        <button
          onClick={onEdit}
          className="flex-1 py-2 px-3 bg-accent/10 hover:bg-accent text-accent hover:text-black font-extrabold text-xs rounded-xl border border-accent/30 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
        >
          <Edit3 size={14} />
          <span>Szerkesztés</span>
        </button>

        <button
          onClick={onToggleActive}
          title={creative.is_active ? 'Inaktiválás' : 'Aktiválás'}
          className={`p-2 rounded-xl border transition-all cursor-pointer ${
            creative.is_active
              ? 'bg-green-500/10 border-green-500/30 text-green-400 hover:bg-green-500/20'
              : 'bg-gray-800 border-gray-700 text-gray-400 hover:text-white'
          }`}
        >
          <Check size={14} />
        </button>

        <button
          onClick={onDelete}
          title="Reklám Törlése"
          className="p-2 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 hover:bg-red-500 hover:text-white transition-all cursor-pointer"
        >
          <Trash2 size={14} />
        </button>
      </div>
    </div>
  );
}
