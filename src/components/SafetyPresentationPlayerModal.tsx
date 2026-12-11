import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  X,
  Play,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Maximize2,
  Minimize2,
  StickyNote,
  AlertCircle,
  RefreshCw,
  ShieldAlert,
  BookOpen,
  Scale,
  ListChecks,
  HelpCircle,
  Image as ImageIcon,
  Briefcase,
  Layers,
} from 'lucide-react';
import {
  getSafetyPresentation,
  listSafetyPresentationSlides,
  type SafetyPresentation,
  type SafetyPresentationSlide,
  type SafetyPresentationVersionSnapshot,
  type SafetySlideLayoutType,
  type SafetySlideBlock,
  type SafetySlideImageSize,
  type SafetySlideImageAlign,
} from '../services/safetyPresentationsService';
import {
  getSafetyPresentationImageUrl,
  getPartnerSharedPresentationImageUrl,
  getTrainingEventPresentationImageUrl,
  SafetyAssetBucketNotConfiguredError,
} from '../services/safetyPresentationAssetsService';

export interface TrainingEventPresentationPlayerSource {
  eventId: string;
  versionSnapshot: SafetyPresentationVersionSnapshot;
}

export interface PartnerSharedPresentationPlayerSource {
  shareId: string;
  allowOnlineView: boolean;
  status?: 'active' | 'revoked';
  startsAt?: string | null;
  expiresAt?: string | null;
  versionSnapshot: SafetyPresentationVersionSnapshot;
}

export interface SafetyPresentationPlayerModalProps {
  open: boolean;
  presentationId?: string | null;
  partnerShare?: PartnerSharedPresentationPlayerSource | null;
  trainingEvent?: TrainingEventPresentationPlayerSource | null;
  onClose: () => void;
}

interface CachedSignedImageEntry {
  signedUrl: string;
  expiresAt: number;
}

const LAYOUT_META: Record<
  SafetySlideLayoutType,
  { label: string; badgeCls: string; accentBorder: string }
> = {
  title: {
    label: 'Nyitó dia',
    badgeCls: 'bg-[#4165b4]/20 text-[#93c5fd] border-[#4165b4]/40',
    accentBorder: 'border-[#4165b4]/50',
  },
  text_image: {
    label: 'Szöveg és kép',
    badgeCls: 'bg-[#5ce1e6]/15 text-[#5ce1e6] border-[#5ce1e6]/30',
    accentBorder: 'border-[#284b63]',
  },
  hazard_prevention: {
    label: 'Veszélyforrás és megelőzés',
    badgeCls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    accentBorder: 'border-amber-500/40',
  },
  workflow_steps: {
    label: 'Munkafolyamat lépései',
    badgeCls: 'bg-[#5ce1e6]/15 text-[#5ce1e6] border-[#5ce1e6]/30',
    accentBorder: 'border-[#284b63]',
  },
  ppe_requirements: {
    label: 'Kötelező védőeszközök',
    badgeCls: 'bg-[#4165b4]/20 text-[#93c5fd] border-[#4165b4]/40',
    accentBorder: 'border-[#2b3f6b]',
  },
  legal_reference: {
    label: 'Jogszabályi hivatkozás',
    badgeCls: 'bg-[#8b5cf6]/15 text-[#c4b5fd] border-[#8b5cf6]/40',
    accentBorder: 'border-[#3b2c59]',
  },
  quiz_check: {
    label: 'Ellenőrző kérdés',
    badgeCls: 'bg-[#8b5cf6]/15 text-[#c4b5fd] border-[#8b5cf6]/40',
    accentBorder: 'border-[#3b2c59]',
  },
  summary: {
    label: 'Összefoglaló',
    badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    accentBorder: 'border-emerald-500/30',
  },
};

const IMAGE_SIZE_PLAYER_CLASSES: Record<SafetySlideImageSize, string> = {
  medium: 'w-auto max-w-full sm:max-w-md max-h-[26vh] sm:max-h-[30vh] lg:max-h-[38vh] object-contain',
  large: 'w-auto max-w-full sm:max-w-2xl max-h-[30vh] sm:max-h-[34vh] lg:max-h-[48vh] object-contain',
  full: 'w-full max-w-full max-h-[34vh] sm:max-h-[38vh] lg:max-h-[52vh] object-contain',
};

const IMAGE_ALIGN_PLAYER_CLASSES: Record<SafetySlideImageAlign, string> = {
  left: 'flex flex-col items-start text-left',
  center: 'flex flex-col items-center text-center',
  right: 'flex flex-col items-end text-right',
};

function resolveImageSize(size: unknown): SafetySlideImageSize {
  if (size === 'medium' || size === 'large' || size === 'full') return size;
  return 'large';
}

function resolveImageAlign(align: unknown): SafetySlideImageAlign {
  if (align === 'left' || align === 'center' || align === 'right') return align;
  return 'center';
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function getSingleImageBlock(
  slide: SafetyPresentationSlide | null
): Extract<SafetySlideBlock, { type: 'image' }> | null {
  if (!slide || !Array.isArray(slide.blocks) || slide.blocks.length !== 1) {
    return null;
  }
  const onlyBlock = slide.blocks[0];
  return onlyBlock && onlyBlock.type === 'image' ? onlyBlock : null;
}

export default function SafetyPresentationPlayerModal({
  open,
  presentationId = null,
  partnerShare = null,
  trainingEvent = null,
  onClose,
}: SafetyPresentationPlayerModalProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inFlightPathsRef = useRef<Set<string>>(new Set());
  const isPartnerMode = Boolean(partnerShare);
  const isTrainingEventMode = Boolean(trainingEvent);

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [presentation, setPresentation] = useState<SafetyPresentation | null>(null);
  const [slides, setSlides] = useState<SafetyPresentationSlide[]>([]);

  const [started, setStarted] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showImageControls, setShowImageControls] = useState(false);

  // Ephemeral signed URL cache with expiration timestamps
  const [signedUrlCache, setSignedUrlCache] = useState<Record<string, CachedSignedImageEntry>>({});
  const [signedUrlErrors, setSignedUrlErrors] = useState<Record<string, string>>({});

  const loadPartnerSnapshot = useCallback((share: PartnerSharedPresentationPlayerSource) => {
    setLoading(true);
    setLoadError(null);
    setPresentation(null);
    setSlides([]);

    if (!share.allowOnlineView) {
      setLoadError('Ehhez a megosztott prezentációhoz az online megtekintés nincs engedélyezve.');
      setLoading(false);
      return;
    }

    if (share.status === 'revoked') {
      setLoadError('Ez a megosztott prezentáció vissza lett vonva.');
      setLoading(false);
      return;
    }

    const now = Date.now();
    if (share.startsAt) {
      const startsMs = Date.parse(share.startsAt);
      if (!Number.isNaN(startsMs) && startsMs > now) {
        setLoadError('A megosztott prezentáció megtekintési időszaka még nem kezdődött el.');
        setLoading(false);
        return;
      }
    }

    if (share.expiresAt) {
      const expiresMs = Date.parse(share.expiresAt);
      if (!Number.isNaN(expiresMs) && expiresMs <= now) {
        setLoadError('A megosztott prezentáció megtekintési ideje lejárt.');
        setLoading(false);
        return;
      }
    }

    const snapshot = share.versionSnapshot;
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      !snapshot.presentation ||
      typeof snapshot.presentation !== 'object' ||
      !Array.isArray(snapshot.slides)
    ) {
      setLoadError('A megosztott prezentáció verzió-snapshotja érvénytelen vagy hiányos.');
      setLoading(false);
      return;
    }

    const sortedSlides = [...snapshot.slides].sort((a, b) => a.position - b.position);
    setPresentation(snapshot.presentation);
    setSlides(sortedSlides);
    setCurrentIndex(0);
    setLoading(false);
  }, []);

  const loadTrainingEventSnapshot = useCallback((source: TrainingEventPresentationPlayerSource) => {
    setLoading(true);
    setLoadError(null);
    setPresentation(null);
    setSlides([]);

    const snapshot = source.versionSnapshot;
    if (
      !snapshot ||
      typeof snapshot !== 'object' ||
      !snapshot.presentation ||
      typeof snapshot.presentation !== 'object' ||
      !Array.isArray(snapshot.slides)
    ) {
      setLoadError('Az oktatási esemény prezentációs pillanatképe érvénytelen vagy hiányos.');
      setLoading(false);
      return;
    }

    const sortedSlides = [...snapshot.slides].sort((a, b) => a.position - b.position);
    setPresentation(snapshot.presentation);
    setSlides(sortedSlides);
    setCurrentIndex(0);
    setLoading(false);
  }, []);

  const loadData = useCallback(async (targetId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [loadedPres, loadedSlides] = await Promise.all([
        getSafetyPresentation(targetId),
        listSafetyPresentationSlides(targetId),
      ]);
      setPresentation(loadedPres);
      setSlides(loadedSlides);
      setCurrentIndex(0);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a prezentációt.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) {
      inFlightPathsRef.current.clear();
      setSignedUrlCache({});
      setSignedUrlErrors({});
      return;
    }

    setStarted(false);
    setShowNotes(false);
    setShowImageControls(false);
    setCurrentIndex(0);
    inFlightPathsRef.current.clear();
    setSignedUrlCache({});
    setSignedUrlErrors({});

    if (partnerShare) {
      loadPartnerSnapshot(partnerShare);
    } else if (trainingEvent) {
      loadTrainingEventSnapshot(trainingEvent);
    } else if (presentationId) {
      void loadData(presentationId);
    }
  }, [open, presentationId, partnerShare, trainingEvent, loadData, loadPartnerSnapshot, loadTrainingEventSnapshot]);

  useEffect(() => {
    inFlightPathsRef.current.clear();
    setSignedUrlCache({});
    setSignedUrlErrors({});
  }, [partnerShare?.shareId, trainingEvent?.eventId]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const currentSlide = useMemo(
    () => (slides.length > 0 ? slides[Math.min(currentIndex, slides.length - 1)] ?? null : null),
    [slides, currentIndex]
  );

  const singleImageBlock = useMemo(() => getSingleImageBlock(currentSlide), [currentSlide]);
  const isImageOnlySlide = Boolean(
    started && !loading && !loadError && presentation && singleImageBlock
  );

  useEffect(() => {
    if (!isImageOnlySlide) {
      setShowImageControls(false);
    }
  }, [isImageOnlySlide]);

  // Load and refresh signed URLs ONLY for the active slide's image blocks
  useEffect(() => {
    if (!open || !started || !currentSlide || loadError) return;

    const slideImagePaths = Array.from(
      new Set(
        (currentSlide.blocks || [])
          .filter((b): b is Extract<SafetySlideBlock, { type: 'image' }> => b.type === 'image')
          .map((b) => (b.storage_path || '').trim())
          .filter((p) => p.length > 0)
      )
    );

    if (slideImagePaths.length === 0) return;

    const inFlightPaths = inFlightPathsRef.current;
    const now = Date.now();
    const pathsToFetch = slideImagePaths.filter((path) => {
      if (signedUrlErrors[path] || inFlightPaths.has(path)) return false;
      const cached = signedUrlCache[path];
      return !cached || cached.expiresAt <= now;
    });

    let cancelled = false;

    for (const path of pathsToFetch) {
      inFlightPaths.add(path);
      const request = isPartnerMode
        ? getPartnerSharedPresentationImageUrl(path, partnerShare?.shareId, 'view').then((res) => ({
            signedUrl: res.signedUrl,
            expiresAt: res.expiresAt,
          }))
        : isTrainingEventMode
        ? getTrainingEventPresentationImageUrl(path, trainingEvent?.eventId).then((res) => ({
            signedUrl: res.signedUrl,
            expiresAt: res.expiresAt,
          }))
        : getSafetyPresentationImageUrl(path).then((res) => ({
            signedUrl: res.signedUrl,
            expiresAt: Date.now() + res.expiresIn * 1000,
          }));

      void request
        .then((entry) => {
          inFlightPaths.delete(path);
          if (cancelled) return;
          setSignedUrlCache((prev) => ({ ...prev, [path]: entry }));
        })
        .catch((err) => {
          inFlightPaths.delete(path);
          if (cancelled) return;
          const msg =
            err instanceof SafetyAssetBucketNotConfiguredError
              ? err.message
              : err instanceof Error
              ? err.message
              : 'A privát kép nem tölthető be.';
          setSignedUrlCache((prev) => {
            if (!(path in prev)) return prev;
            const next = { ...prev };
            delete next[path];
            return next;
          });
          setSignedUrlErrors((prev) => ({ ...prev, [path]: msg }));
        });
    }

    // Schedule eviction/refresh at the earliest expiration among active slide URLs
    let earliestExpiresAt = Infinity;
    for (const path of slideImagePaths) {
      const cached = signedUrlCache[path];
      if (cached && cached.expiresAt > now && cached.expiresAt < earliestExpiresAt) {
        earliestExpiresAt = cached.expiresAt;
      }
    }

    let expiryTimerId: number | undefined;
    if (Number.isFinite(earliestExpiresAt)) {
      const delayMs = Math.max(50, earliestExpiresAt - now);
      expiryTimerId = window.setTimeout(() => {
        if (cancelled) return;
        const cutoff = Date.now();
        setSignedUrlCache((prev) => {
          let changed = false;
          const next: Record<string, CachedSignedImageEntry> = {};
          for (const [k, v] of Object.entries(prev)) {
            if (v.expiresAt > cutoff) {
              next[k] = v;
            } else {
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }, delayMs);
    }

    return () => {
      cancelled = true;
      for (const path of pathsToFetch) {
        inFlightPaths.delete(path);
      }
      if (expiryTimerId !== undefined) {
        window.clearTimeout(expiryTimerId);
      }
    };
  }, [
    open,
    started,
    currentSlide,
    loadError,
    isPartnerMode,
    partnerShare?.shareId,
    isTrainingEventMode,
    trainingEvent?.eventId,
    signedUrlCache,
    signedUrlErrors,
  ]);

  const exitFullscreenIfActive = useCallback(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignore fullscreen exit errors
      }
    }
  }, []);

  const handleClosePlayer = useCallback(async () => {
    await exitFullscreenIfActive();
    onClose();
  }, [exitFullscreenIfActive, onClose]);

  const handleStartPresentation = async () => {
    if (slides.length === 0) return;
    setStarted(true);
    const el = containerRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
      } catch {
        // Fallback to normal view if fullscreen is unsupported or denied
      }
    }
  };

  const handleToggleFullscreen = async () => {
    if (document.fullscreenElement) {
      await exitFullscreenIfActive();
      return;
    }
    const el = containerRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
      } catch {
        // Ignore if denied
      }
    }
  };

  const goToFirst = useCallback(() => setCurrentIndex(0), []);
  const goToLast = useCallback(
    () => setCurrentIndex(Math.max(0, slides.length - 1)),
    [slides.length]
  );
  const goPrev = useCallback(() => setCurrentIndex((i) => Math.max(0, i - 1)), []);
  const goNext = useCallback(
    () => setCurrentIndex((i) => Math.min(Math.max(0, slides.length - 1), i + 1)),
    [slides.length]
  );

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
        return;
      }

      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          void exitFullscreenIfActive();
        } else {
          onClose();
        }
        return;
      }

      if (!started || slides.length === 0) return;

      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'Home') {
        e.preventDefault();
        goToFirst();
      } else if (e.key === 'End') {
        e.preventDefault();
        goToLast();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, started, slides.length, goNext, goPrev, goToFirst, goToLast, exitFullscreenIfActive, onClose]);

  if (!open) return null;

  if (isImageOnlySlide && singleImageBlock) {
    const path = (singleImageBlock.storage_path || '').trim();
    const cachedEntry = path ? signedUrlCache[path] : undefined;
    const signedUrl =
      cachedEntry && cachedEntry.expiresAt > Date.now() ? cachedEntry.signedUrl : undefined;
    const errMsg = path ? signedUrlErrors[path] : undefined;

    return (
      <div
        ref={containerRef}
        data-testid="image-only-slide-stage"
        onClick={() => setShowImageControls((prev) => !prev)}
        className="fixed inset-0 z-50 w-[100dvw] h-[100dvh] bg-[#07090d] text-white flex items-center justify-center overflow-hidden p-0 m-0 select-none"
      >
        {signedUrl ? (
          <img
            src={signedUrl}
            alt={singleImageBlock.alt || singleImageBlock.caption || 'Prezentációs kép'}
            className="w-full h-full max-w-none max-h-none object-contain block"
          />
        ) : errMsg || !path ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-md mx-4 px-5 py-6 rounded-2xl bg-[#12161f]/95 border border-amber-500/30 text-center space-y-3"
          >
            <AlertCircle size={28} className="mx-auto text-amber-400" />
            <p className="text-sm font-bold text-amber-200">
              A privát kép jelenleg nem tölthető be
            </p>
            <p className="text-xs text-amber-300/80">
              {errMsg || 'Nincs megadott kép ehhez a diához.'}
            </p>
            <button
              type="button"
              onClick={() => void handleClosePlayer()}
              className="px-4 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X size={14} /> Kilépés
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2 text-xs text-gray-400">
            <ImageIcon size={28} className="animate-pulse text-gray-500" />
            <span>Privát kép betöltése...</span>
          </div>
        )}

        {showImageControls && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleClosePlayer();
              }}
              aria-label="Kilépés"
              className="fixed top-[max(0.75rem,env(safe-area-inset-top))] right-[max(0.75rem,env(safe-area-inset-right))] z-10 px-3 py-2 rounded-xl bg-black/60 hover:bg-black/75 backdrop-blur-sm text-white border border-white/15 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X size={15} /> Kilépés
            </button>

            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-2.5 py-2 rounded-2xl bg-black/60 backdrop-blur-sm border border-white/15"
            >
              <button
                type="button"
                onClick={() => goPrev()}
                disabled={currentIndex === 0}
                aria-label="Előző dia"
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronLeft size={15} /> Előző
              </button>
              <button
                type="button"
                onClick={() => goNext()}
                disabled={currentIndex >= slides.length - 1}
                aria-label="Következő dia"
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                Következő <ChevronRight size={15} />
              </button>
            </div>
          </>
        )}
      </div>
    );
  }

  const progressPct =
    slides.length > 0 ? Math.round(((currentIndex + 1) / slides.length) * 100) : 0;

  const renderBlock = (block: SafetySlideBlock, idx: number) => {
    if (block.type === 'text') {
      return (
        <div
          key={idx}
          className="bg-white/5 border border-white/10 rounded-2xl p-4 sm:p-5 space-y-1.5"
        >
          {block.label && (
            <p className="text-xs font-bold text-[#93c5fd] uppercase tracking-wide">
              {block.label}
            </p>
          )}
          <p className="text-sm sm:text-base text-[#f8fafc] leading-relaxed whitespace-pre-wrap">
            {block.text}
          </p>
        </div>
      );
    }

    if (block.type === 'warning') {
      return (
        <div
          key={idx}
          className="bg-amber-500/15 border-2 border-amber-400/60 rounded-2xl p-4 sm:p-5 space-y-1.5"
        >
          <p className="text-xs sm:text-sm font-black text-amber-300 uppercase flex items-center gap-2">
            <ShieldAlert size={16} className="shrink-0" />
            {block.label || 'Figyelmeztetés'}
          </p>
          <p className="text-sm sm:text-base text-amber-50 leading-relaxed whitespace-pre-wrap">
            {block.text}
          </p>
        </div>
      );
    }

    if (block.type === 'image') {
      const path = (block.storage_path || '').trim();
      const cachedEntry = path ? signedUrlCache[path] : undefined;
      const signedUrl =
        cachedEntry && cachedEntry.expiresAt > Date.now() ? cachedEntry.signedUrl : undefined;
      const errMsg = path ? signedUrlErrors[path] : undefined;
      const imgSize = resolveImageSize(block.size);
      const imgAlign = resolveImageAlign(block.align);

      return (
        <figure
          key={idx}
          className={`w-full justify-center gap-2 ${IMAGE_ALIGN_PLAYER_CLASSES[imgAlign]}`}
        >
          {signedUrl ? (
            <img
              src={signedUrl}
              alt={block.alt || block.caption || 'Prezentációs kép'}
              className={IMAGE_SIZE_PLAYER_CLASSES[imgSize]}
            />
          ) : errMsg ? (
            <div className="w-full py-6 px-4 text-center space-y-1.5 text-amber-200 text-xs">
              <AlertCircle size={20} className="mx-auto text-amber-400" />
              <p className="font-bold">A privát kép jelenleg nem tölthető be</p>
              <p className="text-[11px] text-amber-300/80">{errMsg}</p>
            </div>
          ) : (
            <div className="w-full py-8 text-xs text-gray-400 flex flex-col items-center gap-1.5">
              <ImageIcon size={24} />
              <span>{path ? 'Privát kép betöltése...' : 'Nincs megadott kép'}</span>
            </div>
          )}
          {block.caption && (
            <figcaption className="text-xs sm:text-sm text-gray-300 max-w-2xl">
              {block.caption}
            </figcaption>
          )}
        </figure>
      );
    }

    if (block.type === 'rule_ref') {
      return (
        <div
          key={idx}
          className="bg-[#162738] border border-[#284b63] rounded-2xl p-4 flex items-center gap-3 text-sm text-[#5ce1e6] font-bold"
        >
          <BookOpen size={18} className="shrink-0" />
          <div>
            <span>Szabályhivatkozás: {block.rule_title || block.rule_id || '—'}</span>
            {block.rule_version && (
              <span className="ml-2 px-2 py-0.5 rounded bg-black/30 text-xs font-mono text-[#93c5fd]">
                v{block.rule_version}
              </span>
            )}
          </div>
        </div>
      );
    }

    if (block.type === 'legal_ref') {
      return (
        <div
          key={idx}
          className="bg-[#221933]/80 border border-[#3b2c59] rounded-2xl p-4 space-y-2"
        >
          <p className="text-xs font-black text-[#c4b5fd] uppercase flex items-center gap-2">
            <Scale size={14} /> Jogszabályi források
          </p>
          <ul className="space-y-1.5 text-xs sm:text-sm text-gray-100">
            {block.sources.map((src, sIdx) => (
              <li key={sIdx} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-bold text-white">{src.name}</span>
                {src.section && <span className="text-[#c4b5fd]">({src.section})</span>}
                {src.status && (
                  <span className="text-[11px] text-emerald-300 font-mono">[{src.status}]</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      );
    }

    if (block.type === 'checklist') {
      return (
        <div
          key={idx}
          className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2"
        >
          <p className="text-xs font-black text-[#5ce1e6] uppercase flex items-center gap-2">
            <ListChecks size={15} /> {block.label || 'Ellenőrzőlista'}
          </p>
          <ul className="space-y-1.5 text-sm sm:text-base text-gray-100">
            {block.items.filter(Boolean).map((item, itemIdx) => (
              <li key={itemIdx} className="flex items-start gap-2">
                <span className="text-[#5ce1e6] font-bold">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      );
    }

    return (
      <div
        key={idx}
        className="bg-[#221933]/70 border border-[#3b2c59] rounded-2xl p-4 sm:p-5 space-y-3"
      >
        <p className="text-sm sm:text-base font-black text-[#c4b5fd] flex items-center gap-2">
          <HelpCircle size={16} className="shrink-0" /> {block.question || 'Ellenőrző kérdés'}
        </p>
        <ul className="space-y-1.5 text-xs sm:text-sm text-gray-100">
          {(block.options || []).map((opt, oIdx) => (
            <li
              key={oIdx}
              className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 flex items-center gap-2"
            >
              <span className="font-mono text-[#5ce1e6] font-bold">
                {String.fromCharCode(65 + oIdx)}.
              </span>
              <span>{opt}</span>
            </li>
          ))}
        </ul>
        {block.explanation && (
          <p className="text-xs text-gray-300 border-t border-white/10 pt-2">
            Magyarázat: {block.explanation}
          </p>
        )}
      </div>
    );
  };

  const renderSlideCanvas = (slide: SafetyPresentationSlide) => {
    const meta = LAYOUT_META[slide.layout_type] || LAYOUT_META.text_image;
    const blocks = Array.isArray(slide.blocks) ? slide.blocks : [];
    const imageBlocks = blocks.filter((b) => b.type === 'image');
    const nonImageBlocks = blocks.filter((b) => b.type !== 'image');

    return (
      <div
        className="w-full flex-1 min-h-0 bg-transparent border-0 rounded-none px-3 py-2 sm:px-6 sm:py-3 lg:px-12 lg:py-6 flex flex-col justify-between gap-2 sm:gap-3 shadow-none"
      >
        {/* Slide Header */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 border-b border-white/10 pb-1.5 sm:pb-2 shrink-0">
          <span className={`px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-bold border ${meta.badgeCls}`}>
            {meta.label}
          </span>
          <span className="text-[11px] sm:text-xs text-gray-400 font-medium break-words sm:truncate sm:max-w-md">
            {presentation?.title}
          </span>
        </div>

        {/* Slide Body */}
        {slide.layout_type === 'title' ? (
          <div className="my-auto py-1 sm:py-2 text-center space-y-2.5 sm:space-y-4 max-w-5xl w-full mx-auto">
            <h1 className="text-xl sm:text-3xl lg:text-5xl font-black text-[#f8fafc] leading-tight break-words">
              {slide.title}
            </h1>
            {presentation?.target_role_label && (
              <div className="inline-flex items-center gap-2 px-3 py-1 sm:px-4 sm:py-1.5 rounded-full bg-[#221933] text-[#c4b5fd] border border-[#3b2c59] text-xs font-bold">
                <Briefcase size={13} /> {presentation.target_role_label}
              </div>
            )}
            <div className="space-y-2 sm:space-y-3 text-left">{blocks.map(renderBlock)}</div>
          </div>
        ) : slide.layout_type === 'text_image' && imageBlocks.length > 0 ? (
          <div className="my-auto py-1 sm:py-2 space-y-2 sm:space-y-4 w-full">
            <h2 className="text-lg sm:text-2xl lg:text-3xl font-black text-[#f8fafc] leading-snug break-words">
              {slide.title}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-6 items-start">
              <div className="space-y-2 sm:space-y-3">{nonImageBlocks.map(renderBlock)}</div>
              <div className="space-y-2 sm:space-y-3">{imageBlocks.map(renderBlock)}</div>
            </div>
          </div>
        ) : (
          <div className="my-auto py-1 sm:py-2 space-y-2 sm:space-y-4 w-full">
            <h2 className="text-lg sm:text-2xl lg:text-3xl font-black text-[#f8fafc] leading-snug break-words">
              {slide.title}
            </h2>
            <div className="space-y-2.5 sm:space-y-3">{blocks.map(renderBlock)}</div>
          </div>
        )}

        {/* Slide Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 sm:pt-3 text-[10px] sm:text-[11px] text-gray-400 font-mono shrink-0">
          <span>ÉpítőTudás • Munkavédelmi Stúdió</span>
          <span>
            Dia {currentIndex + 1} / {slides.length}
          </span>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 h-dvh bg-[#07090d] text-white flex flex-col overflow-hidden"
    >
      {/* TOP BAR */}
      <header className="px-2 sm:px-6 py-1.5 sm:py-2.5 bg-[#0f131b] border-b border-white/10 flex items-center justify-between gap-2 sm:gap-3 shrink-0">
        <div className="min-w-0 flex-1 flex items-center gap-2 sm:gap-3">
          <span className="hidden sm:inline-flex px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider bg-[#162738] text-[#5ce1e6] border border-[#284b63] shrink-0">
            Online előadás
          </span>
          <h3 className="min-w-0 text-xs sm:text-sm font-bold text-white leading-snug truncate">
            {presentation?.title || 'Betöltés...'}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          {started && currentSlide && (
            <button
              type="button"
              onClick={() => setShowNotes((prev) => !prev)}
              className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold border flex items-center gap-1 sm:gap-1.5 cursor-pointer ${
                showNotes
                  ? 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]'
                  : 'bg-[#171c26] text-gray-300 border-white/10 hover:text-white'
              }`}
              title="Előadói jegyzetek"
            >
              <StickyNote size={13} />
              <span className="hidden sm:inline">Jegyzetek</span>
            </button>
          )}

          {started && (
            <button
              type="button"
              onClick={() => void handleToggleFullscreen()}
              className="px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold bg-[#171c26] text-gray-300 border border-white/10 hover:text-white flex items-center gap-1.5 cursor-pointer"
              title={isFullscreen ? 'Kilépés teljes képernyőből' : 'Teljes képernyő'}
            >
              {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              <span className="hidden sm:inline">
                {isFullscreen ? 'Normál nézet' : 'Teljes képernyő'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleClosePlayer()}
            className="px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/30 flex items-center gap-1 sm:gap-1.5 cursor-pointer"
          >
            <X size={13} /> Kilépés
          </button>
        </div>
      </header>

      {/* BODY */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto overflow-x-hidden flex flex-col ${
          started && currentSlide && !loading && !loadError
            ? 'bg-gradient-to-br from-[#0b1220] via-[#101827] to-[#171226] p-0'
            : 'items-center p-3 sm:p-4 lg:p-6'
        }`}
      >
        {loading && (
          <div className="my-auto text-xs text-gray-400">Prezentáció és diák betöltése...</div>
        )}

        {!loading && loadError && (
          <div className="my-auto max-w-md w-full bg-[#12161f] border border-red-500/30 rounded-2xl p-5 sm:p-6 text-center space-y-3">
            <AlertCircle size={28} className="mx-auto text-red-400" />
            <p className="text-xs text-red-200">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                if (partnerShare) {
                  loadPartnerSnapshot(partnerShare);
                } else if (trainingEvent) {
                  loadTrainingEventSnapshot(trainingEvent);
                } else if (presentationId) {
                  void loadData(presentationId);
                }
              }}
              className="px-4 py-2 bg-[#4165b4] text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw size={13} /> Újrapróbálás
            </button>
          </div>
        )}

        {/* START SCREEN */}
        {!loading && !loadError && presentation && !started && (
          <div className="my-auto max-w-2xl w-full bg-gradient-to-br from-[#0f172a] via-[#121826] to-[#1a1625] border border-[#2b3f6b] rounded-2xl sm:rounded-3xl p-4 sm:p-8 space-y-4 sm:space-y-6 shadow-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#5ce1e6]/15 text-[#5ce1e6] border border-[#5ce1e6]/30 inline-flex items-center gap-1.5">
                <Layers size={13} /> {slides.length} dia
              </span>
              {presentation.target_role_label && (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#221933] text-[#c4b5fd] border border-[#3b2c59] inline-flex items-center gap-1.5">
                  <Briefcase size={13} /> {presentation.target_role_label}
                </span>
              )}
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl sm:text-3xl font-black text-[#f8fafc]">
                {presentation.title}
              </h1>
              {presentation.description && (
                <p className="text-sm text-gray-300 leading-relaxed">
                  {presentation.description}
                </p>
              )}
            </div>

            {slides.length === 0 ? (
              <div className="bg-amber-950/50 border border-amber-500/30 rounded-2xl p-4 text-xs text-amber-200">
                {isPartnerMode
                  ? 'Ez a megosztott prezentáció nem tartalmaz megjeleníthető diákat.'
                  : 'Ez a prezentáció még nem tartalmaz diákat. Előadás indítása előtt adj hozzá diákat a szerkesztőben.'}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <span className="text-xs text-gray-400">
                  Vezérlés: nyilak, Space, PageUp/PageDown, Home/End, Esc
                </span>
                <button
                  type="button"
                  onClick={() => void handleStartPresentation()}
                  className="px-6 py-3 bg-[#4165b4] hover:bg-[#365496] text-white font-black rounded-2xl text-sm flex items-center gap-2 cursor-pointer shadow-lg"
                >
                  <Play size={16} /> Előadás indítása
                </button>
              </div>
            )}
          </div>
        )}

        {/* ACTIVE SLIDE STAGE + OPTIONAL NOTES */}
        {!loading && !loadError && presentation && started && currentSlide && (
          <div className="w-full flex-1 min-h-0 flex flex-col lg:flex-row lg:items-stretch lg:gap-4">
            <div className="flex-1 min-w-0 min-h-0 w-full flex flex-col">
              {renderSlideCanvas(currentSlide)}
            </div>

            {showNotes && (
              <aside className="mx-4 mb-4 lg:mx-0 lg:mb-0 lg:w-80 bg-[#12161f] border border-[#3b2c59] rounded-2xl p-4 space-y-2 shrink-0">
                <h4 className="text-xs font-black text-[#c4b5fd] uppercase flex items-center gap-1.5">
                  <StickyNote size={13} /> Előadói jegyzetek
                </h4>
                <p className="text-xs sm:text-sm text-gray-200 whitespace-pre-wrap leading-relaxed">
                  {currentSlide.speaker_notes?.trim()
                    ? currentSlide.speaker_notes
                    : 'Ehhez a diához nincs rögzített előadói jegyzet.'}
                </p>
              </aside>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM NAVIGATION & PROGRESS */}
      {!loading && !loadError && started && slides.length > 0 && (
        <footer className="px-2.5 sm:px-6 pt-2 sm:pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-3 bg-[#0f131b] border-t border-white/10 space-y-1.5 sm:space-y-2 shrink-0">
          <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#5ce1e6] transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={goToFirst}
                disabled={currentIndex === 0}
                className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-[#171c26] text-gray-200 border border-white/10 cursor-pointer disabled:opacity-30"
                title="Első dia (Home)"
              >
                <SkipBack size={14} />
              </button>
              <button
                type="button"
                onClick={goPrev}
                disabled={currentIndex === 0}
                className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl bg-[#171c26] text-gray-200 border border-white/10 text-[11px] sm:text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-30"
              >
                <ChevronLeft size={14} /> Előző
              </button>
            </div>

            <span className="text-[11px] sm:text-xs font-mono font-bold text-[#5ce1e6] whitespace-nowrap">
              {currentIndex + 1} / {slides.length}
            </span>

            <div className="flex items-center gap-1 sm:gap-1.5">
              <button
                type="button"
                onClick={goNext}
                disabled={currentIndex >= slides.length - 1}
                className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-lg sm:rounded-xl bg-[#4165b4] hover:bg-[#365496] text-white text-[11px] sm:text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-30"
              >
                Következő <ChevronRight size={14} />
              </button>
              <button
                type="button"
                onClick={goToLast}
                disabled={currentIndex >= slides.length - 1}
                className="p-1.5 sm:p-2 rounded-lg sm:rounded-xl bg-[#171c26] text-gray-200 border border-white/10 cursor-pointer disabled:opacity-30"
                title="Utolsó dia (End)"
              >
                <SkipForward size={14} />
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
