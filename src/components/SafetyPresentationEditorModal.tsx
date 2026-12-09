import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  X,
  Save,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  AlertCircle,
  Eye,
  Edit2,
  Image as ImageIcon,
  Upload,
  ShieldAlert,
  BookOpen,
  Scale,
  ListChecks,
  HelpCircle,
  FileText,
  StickyNote,
  Layers,
  Download,
  RefreshCw,
} from 'lucide-react';
import {
  getSafetyPresentation,
  updateSafetyPresentation,
  listSafetyPresentationSlides,
  createSafetyPresentationSlide,
  updateSafetyPresentationSlide,
  deleteSafetyPresentationSlide,
  reorderSafetyPresentationSlides,
  listAllPresentationVersionImagePaths,
  SafetyPresentationConflictError,
  type SafetyPresentation,
  type SafetyPresentationStatus,
  type SafetyPresentationChecklistItem,
  type SafetyPresentationSlide,
  type SafetySlideLayoutType,
  type SafetySlideBlock,
  type SafetySlideImageSize,
  type SafetySlideImageAlign,
} from '../services/safetyPresentationsService';
import {
  uploadSafetyPresentationImage,
  getSafetyPresentationImageUrl,
  deleteSafetyPresentationImage,
  SafetyAssetBucketNotConfiguredError,
  SafetyAssetPermissionError,
} from '../services/safetyPresentationAssetsService';
import { listOwnSafetyRules, type SafetyStudioRule } from '../services/safetyStudioService';
import {
  listOwnPresentationShares,
  listShareablePartners,
  refreshSafetyPresentationShare,
  type SafetyPresentationShare,
  type ShareablePartner,
} from '../services/safetyExpertSharesService';
import { useToast } from './ToastProvider';
import ConfirmDialog from './ConfirmDialog';

export interface SafetyPresentationEditorModalProps {
  open: boolean;
  presentationId: string | null;
  onClose: () => void;
  onPresentationUpdated?: (presentation: SafetyPresentation) => void;
  onExportPresentation?: (presentationId: string, format: 'pptx' | 'pdf') => Promise<void>;
  exportingFormat?: 'pptx' | 'pdf' | null;
  exportStage?: string | null;
  isExportBusy?: boolean;
}

const LAYOUT_OPTIONS: { value: SafetySlideLayoutType; label: string; hint: string }[] = [
  { value: 'title', label: 'Cím / Nyitó dia', hint: 'Főcím, bevezető és oktatási cél.' },
  { value: 'text_image', label: 'Szöveg + Kép', hint: 'Magyarázó szöveg és szemléltető kép.' },
  {
    value: 'hazard_prevention',
    label: 'Veszélyforrás és megelőzés',
    hint: 'Veszélyek és kötelező védelmi intézkedések.',
  },
  {
    value: 'workflow_steps',
    label: 'Lépésenkénti munkafolyamat',
    hint: 'Műveleti sorrend és ellenőrzési pontok.',
  },
  {
    value: 'ppe_requirements',
    label: 'Kötelező védőeszközök',
    hint: 'Előírt egyéni védőeszközök (EVE).',
  },
  {
    value: 'legal_reference',
    label: 'Jogszabályi hivatkozás',
    hint: 'Vonatkozó törvények, rendeletek és szabványok.',
  },
  {
    value: 'quiz_check',
    label: 'Ellenőrző kérdések',
    hint: 'Tudásellenőrző kérdések és magyarázat.',
  },
  {
    value: 'summary',
    label: 'Összefoglaló / Záró dia',
    hint: 'Kulcsüzenetek és lezárás.',
  },
];

const BLOCK_TYPE_META: { type: SafetySlideBlock['type']; label: string }[] = [
  { type: 'text', label: 'Szövegblokk' },
  { type: 'warning', label: 'Figyelmeztetés' },
  { type: 'image', label: 'Privát kép' },
  { type: 'rule_ref', label: 'Szabályhivatkozás' },
  { type: 'legal_ref', label: 'Jogszabályi forrás' },
  { type: 'checklist', label: 'Ellenőrzőlista' },
  { type: 'quiz', label: 'Kvíz kérdés' },
];

const IMAGE_SIZE_OPTIONS: { value: SafetySlideImageSize; label: string }[] = [
  { value: 'medium', label: 'Közepes' },
  { value: 'large', label: 'Nagy' },
  { value: 'full', label: 'Teljes szélesség' },
];

const IMAGE_ALIGN_OPTIONS: { value: SafetySlideImageAlign; label: string }[] = [
  { value: 'left', label: 'Balra' },
  { value: 'center', label: 'Középre' },
  { value: 'right', label: 'Jobbra' },
];

const IMAGE_SIZE_PREVIEW_CLASSES: Record<SafetySlideImageSize, string> = {
  medium: 'w-auto max-w-full sm:max-w-sm max-h-48 object-contain',
  large: 'w-auto max-w-full sm:max-w-xl max-h-72 object-contain',
  full: 'w-full max-w-full max-h-96 object-contain',
};

const IMAGE_ALIGN_PREVIEW_CLASSES: Record<SafetySlideImageAlign, string> = {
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

function collectSlideImagePaths(blocks: SafetySlideBlock[] | undefined): string[] {
  if (!Array.isArray(blocks)) return [];
  return blocks
    .filter((b): b is Extract<SafetySlideBlock, { type: 'image' }> => b.type === 'image')
    .map((b) => (b.storage_path || '').trim())
    .filter((p) => p.length > 0);
}

function createEmptyBlock(type: SafetySlideBlock['type']): SafetySlideBlock {
  switch (type) {
    case 'text':
      return { type: 'text', label: '', text: '' };
    case 'warning':
      return { type: 'warning', label: 'Figyelem', text: '' };
    case 'image':
      return { type: 'image', storage_path: '', caption: '', alt: '' };
    case 'rule_ref':
      return { type: 'rule_ref', rule_id: '', rule_title: '' };
    case 'legal_ref':
      return {
        type: 'legal_ref',
        sources: [{ name: '', section: '', url: '', status: 'hatályos' }],
      };
    case 'checklist':
      return { type: 'checklist', label: 'Ellenőrzési pontok', items: [''] };
    case 'quiz':
      return {
        type: 'quiz',
        question: '',
        options: ['Válasz 1', 'Válasz 2'],
        answer_index: 0,
        explanation: '',
      };
  }
}

export default function SafetyPresentationEditorModal({
  open,
  presentationId,
  onClose,
  onPresentationUpdated,
  onExportPresentation,
  exportingFormat = null,
  exportStage = null,
  isExportBusy = false,
}: SafetyPresentationEditorModalProps) {
  const toast = useToast();

  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [presentation, setPresentation] = useState<SafetyPresentation | null>(null);
  const [slides, setSlides] = useState<SafetyPresentationSlide[]>([]);
  const [orderedSlides, setOrderedSlides] = useState<SafetyPresentationSlide[]>([]);
  const [ownRules, setOwnRules] = useState<SafetyStudioRule[]>([]);

  // Presentation metadata draft
  const [presTitle, setPresTitle] = useState('');
  const [presDescription, setPresDescription] = useState('');
  const [presTargetRole, setPresTargetRole] = useState('');
  const [presStatus, setPresStatus] = useState<SafetyPresentationStatus>('draft');
  const [presChecklist, setPresChecklist] = useState<SafetyPresentationChecklistItem[]>([]);
  const [newChecklistLabel, setNewChecklistLabel] = useState('');
  const [savingPresentation, setSavingPresentation] = useState(false);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);

  // Slide selection & draft
  const [centerMode, setCenterMode] = useState<'slide' | 'presentation'>('slide');
  const [slideViewMode, setSlideViewMode] = useState<'edit' | 'preview'>('edit');
  const [mobilePane, setMobilePane] = useState<'slides' | 'editor' | 'notes'>('editor');

  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [slideTitle, setSlideTitle] = useState('');
  const [slideLayout, setSlideLayout] = useState<SafetySlideLayoutType>('text_image');
  const [slideBlocks, setSlideBlocks] = useState<SafetySlideBlock[]>([]);
  const [slideNotes, setSlideNotes] = useState('');

  const [savingSlide, setSavingSlide] = useState(false);
  const [creatingSlide, setCreatingSlide] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [uploadingBlockIdx, setUploadingBlockIdx] = useState<number | null>(null);
  const [deleteSlideTarget, setDeleteSlideTarget] = useState<SafetyPresentationSlide | null>(null);
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);

  // Partner share refresh state
  const [shares, setShares] = useState<SafetyPresentationShare[]>([]);
  const [sharePartners, setSharePartners] = useState<ShareablePartner[]>([]);
  const [refreshSharesConfirmOpen, setRefreshSharesConfirmOpen] = useState(false);
  const [refreshingPartnerShares, setRefreshingPartnerShares] = useState(false);
  const sharesReqIdRef = useRef(0);

  // Ephemeral signed URL cache (never persisted to DB)
  const [signedUrlCache, setSignedUrlCache] = useState<Record<string, string>>({});
  const [signedUrlErrors, setSignedUrlErrors] = useState<Record<string, string>>({});
  const pendingReplacedPathsRef = useRef<string[]>([]);

  const syncPresentationDraft = useCallback((pres: SafetyPresentation) => {
    setPresTitle(pres.title);
    setPresDescription(pres.description || '');
    setPresTargetRole(pres.target_role_label || '');
    setPresStatus(pres.status);
    setPresChecklist(Array.isArray(pres.checklist) ? pres.checklist : []);
  }, []);

  const syncSlideDraft = useCallback((slide: SafetyPresentationSlide | null) => {
    pendingReplacedPathsRef.current = [];
    if (!slide) {
      setSlideTitle('');
      setSlideLayout('text_image');
      setSlideBlocks([]);
      setSlideNotes('');
      return;
    }
    setSlideTitle(slide.title);
    setSlideLayout(slide.layout_type);
    setSlideBlocks(Array.isArray(slide.blocks) ? slide.blocks : []);
    setSlideNotes(slide.speaker_notes || '');
  }, []);

  const loadPresentationShareState = useCallback(async (targetId: string) => {
    const reqId = ++sharesReqIdRef.current;
    const [sharesRes, partnersRes] = await Promise.allSettled([
      listOwnPresentationShares(targetId),
      listShareablePartners(),
    ]);
    if (sharesReqIdRef.current !== reqId) return;

    if (sharesRes.status === 'fulfilled') {
      setShares(sharesRes.value);
    } else {
      setShares([]);
    }

    if (partnersRes.status === 'fulfilled') {
      setSharePartners(partnersRes.value);
    }
  }, []);

  const loadEditorData = useCallback(
    async (targetId: string, preserveDrafts = false) => {
      setLoading(true);
      setLoadError(null);
      try {
        const [loadedPres, loadedSlides, loadedRules] = await Promise.all([
          getSafetyPresentation(targetId),
          listSafetyPresentationSlides(targetId),
          listOwnSafetyRules(),
        ]);
        setPresentation(loadedPres);
        setSlides(loadedSlides);
        setOrderedSlides(loadedSlides);
        setOwnRules(loadedRules);
        void loadPresentationShareState(targetId);

        if (!preserveDrafts) {
          syncPresentationDraft(loadedPres);
          const firstSlide = loadedSlides[0] ?? null;
          setSelectedSlideId(firstSlide?.id ?? null);
          syncSlideDraft(firstSlide);
        }
      } catch (err) {
        setLoadError(
          err instanceof Error ? err.message : 'Nem sikerült betölteni a prezentáció szerkesztőjét.'
        );
      } finally {
        setLoading(false);
      }
    },
    [syncPresentationDraft, syncSlideDraft, loadPresentationShareState]
  );

  useEffect(() => {
    if (!open || !presentationId) return;
    setConflictBanner(null);
    setCenterMode('slide');
    setSlideViewMode('edit');
    setRefreshSharesConfirmOpen(false);
    setShares([]);
    void loadEditorData(presentationId, false);
  }, [open, presentationId, loadEditorData]);

  // Resolve ephemeral signed URLs for image blocks in current slide
  useEffect(() => {
    if (!open) return;
    const paths = slideBlocks
      .filter((b): b is Extract<SafetySlideBlock, { type: 'image' }> => b.type === 'image')
      .map((b) => (b.storage_path || '').trim())
      .filter((p) => p.length > 0 && !signedUrlCache[p] && !signedUrlErrors[p]);

    if (paths.length === 0) return;

    let cancelled = false;
    for (const path of paths) {
      void getSafetyPresentationImageUrl(path)
        .then((res) => {
          if (cancelled) return;
          setSignedUrlCache((prev) => ({ ...prev, [path]: res.signedUrl }));
        })
        .catch((err) => {
          if (cancelled) return;
          const msg =
            err instanceof SafetyAssetBucketNotConfiguredError
              ? err.message
              : err instanceof Error
              ? err.message
              : 'Kép előnézet nem elérhető.';
          setSignedUrlErrors((prev) => ({ ...prev, [path]: msg }));
        });
    }

    return () => {
      cancelled = true;
    };
  }, [open, slideBlocks, signedUrlCache, signedUrlErrors]);

  const selectedSlide = useMemo(
    () => slides.find((s) => s.id === selectedSlideId) ?? null,
    [slides, selectedSlideId]
  );

  const hasOrderChanges = useMemo(() => {
    if (orderedSlides.length !== slides.length) return false;
    return orderedSlides.some((s, idx) => s.id !== slides[idx]?.id);
  }, [orderedSlides, slides]);

  const hasUnsavedPresentationChanges = useMemo(() => {
    if (!presentation) return false;
    return (
      presTitle !== presentation.title ||
      presDescription !== (presentation.description || '') ||
      presTargetRole !== (presentation.target_role_label || '') ||
      presStatus !== presentation.status ||
      JSON.stringify(presChecklist) !== JSON.stringify(presentation.checklist || [])
    );
  }, [presentation, presTitle, presDescription, presTargetRole, presStatus, presChecklist]);

  const hasUnsavedSlideChanges = useMemo(() => {
    if (!selectedSlide) return false;
    return (
      slideTitle !== selectedSlide.title ||
      slideLayout !== selectedSlide.layout_type ||
      slideNotes !== (selectedSlide.speaker_notes || '') ||
      JSON.stringify(slideBlocks) !== JSON.stringify(selectedSlide.blocks || [])
    );
  }, [selectedSlide, slideTitle, slideLayout, slideNotes, slideBlocks]);

  const partnersById = useMemo(() => {
    const map = new Map<string, ShareablePartner>();
    for (const partner of sharePartners) {
      map.set(partner.id, partner);
    }
    return map;
  }, [sharePartners]);

  const outdatedShares = useMemo(() => {
    if (!presentation) return [];
    const nowMs = Date.now();
    return shares.filter((share) => {
      if (share.status !== 'active') return false;
      if (share.expiresAt) {
        const expiresMs = Date.parse(share.expiresAt);
        if (!Number.isNaN(expiresMs) && expiresMs <= nowMs) return false;
      }
      return share.presentationVersion < presentation.version;
    });
  }, [shares, presentation]);

  const affectedPartnerCount = useMemo(
    () => new Set(outdatedShares.map((s) => s.partnerId)).size,
    [outdatedShares]
  );

  const refreshSharesConfirmMessage = useMemo(() => {
    if (!presentation || outdatedShares.length === 0) return '';
    const details = outdatedShares
      .map((share) => {
        const partnerName = partnersById.get(share.partnerId)?.name || share.partnerId;
        return `${partnerName} (v${share.presentationVersion} → v${presentation.version})`;
      })
      .join(', ');
    return (
      `Frissítendő megosztások száma: ${outdatedShares.length} db. ` +
      `Új elérhető verzió: v${presentation.version}. ` +
      `Érintett partnerek: ${details}. ` +
      `A régi megosztások visszavonásra kerülnek, az új megosztások pedig öröklik a korábbi beállításokat és címzetteket.`
    );
  }, [presentation, outdatedShares, partnersById]);

  const hasAnyUnsavedChanges =
    hasUnsavedPresentationChanges || hasUnsavedSlideChanges || hasOrderChanges;

  const isBusy =
    savingPresentation ||
    savingSlide ||
    creatingSlide ||
    savingOrder ||
    refreshingPartnerShares ||
    uploadingBlockIdx !== null ||
    isExportBusy;

  const refreshPresentationAndSlides = useCallback(
    async (presId: string, nextSelectedSlideId?: string | null) => {
      const [freshPres, freshSlides] = await Promise.all([
        getSafetyPresentation(presId),
        listSafetyPresentationSlides(presId),
      ]);
      setPresentation(freshPres);
      setSlides(freshSlides);
      setOrderedSlides(freshSlides);
      onPresentationUpdated?.(freshPres);
      void loadPresentationShareState(presId);

      if (nextSelectedSlideId !== undefined) {
        const target = freshSlides.find((s) => s.id === nextSelectedSlideId) ?? freshSlides[0] ?? null;
        setSelectedSlideId(target?.id ?? null);
        syncSlideDraft(target);
      }
      return { freshPres, freshSlides };
    },
    [onPresentationUpdated, syncSlideDraft, loadPresentationShareState]
  );

  const handleSelectSlide = (slide: SafetyPresentationSlide) => {
    if (savingSlide || slide.id === selectedSlideId) {
      setCenterMode('slide');
      setMobilePane('editor');
      return;
    }
    if (hasUnsavedSlideChanges) {
      toast.error('Előbb mentsd vagy állítsd vissza az aktuális dia módosításait.');
      return;
    }
    setSelectedSlideId(slide.id);
    syncSlideDraft(slide);
    setCenterMode('slide');
    setMobilePane('editor');
  };

  const handleSavePresentationMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!presentation || savingPresentation) return;

    const cleanTitle = presTitle.trim();
    if (!cleanTitle) {
      toast.error('A prezentáció címe kötelező.');
      return;
    }

    setSavingPresentation(true);
    setConflictBanner(null);
    try {
      const updated = await updateSafetyPresentation(
        presentation.id,
        {
          title: cleanTitle,
          description: presDescription,
          target_role_label: presTargetRole.trim() || null,
          checklist: presChecklist,
          status: presStatus,
        },
        presentation.version
      );
      setPresentation(updated);
      syncPresentationDraft(updated);
      onPresentationUpdated?.(updated);
      void loadPresentationShareState(updated.id);
      toast.success(`Prezentáció mentve (v${updated.version}).`);
    } catch (err) {
      if (err instanceof SafetyPresentationConflictError) {
        toast.error(err.message);
        setConflictBanner(
          `${err.message} A szerveroldali adatokat frissítettük; a még nem mentett mezőidet meghagytuk.`
        );
        void refreshPresentationAndSlides(presentation.id);
      } else {
        toast.error(
          err instanceof Error ? err.message : 'A prezentáció mentése nem sikerült.'
        );
      }
    } finally {
      setSavingPresentation(false);
    }
  };

  const handleCreateSlide = async () => {
    if (!presentation || creatingSlide || savingSlide) return;
    if (hasUnsavedSlideChanges) {
      toast.error('Új dia létrehozása előtt mentsd az aktuális dia módosításait.');
      return;
    }

    setCreatingSlide(true);
    try {
      const created = await createSafetyPresentationSlide({
        presentation_id: presentation.id,
        layout_type: 'text_image',
        title: `Új dia ${slides.length + 1}`,
        blocks: [{ type: 'text', label: 'Tartalom', text: '' }],
        speaker_notes: '',
      });
      await refreshPresentationAndSlides(presentation.id, created.id);
      setCenterMode('slide');
      setSlideViewMode('edit');
      toast.success(`Új dia létrehozva: ${created.title}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült létrehozni az új diát.');
    } finally {
      setCreatingSlide(false);
    }
  };

  const cleanupUnusedPresentationImages = useCallback(
    async (
      candidatePaths: string[],
      remainingSlides: SafetyPresentationSlide[],
      activePresentation: SafetyPresentation
    ) => {
      const uniqueCandidates = Array.from(
        new Set(candidatePaths.map((p) => p.trim()).filter((p) => p.length > 0))
      );
      if (uniqueCandidates.length === 0) return;

      const stillReferenced = new Set(
        remainingSlides.flatMap((s) => collectSlideImagePaths(s.blocks))
      );

      let versionImagePaths: Set<string>;
      try {
        versionImagePaths = await listAllPresentationVersionImagePaths(activePresentation.id);
      } catch {
        toast.info(
          'A korábbi képfájlok biztonsági okból megőrzésre kerültek a tárhelyen, mert a verziótörténet nem volt teljes körűen ellenőrizhető.'
        );
        return;
      }

      for (const versionPath of versionImagePaths) {
        stillReferenced.add(versionPath);
      }

      const expectedPrefix = `${activePresentation.owner_user_id}/${activePresentation.id}/`;
      const pathsToDelete = uniqueCandidates.filter(
        (p) => !stillReferenced.has(p) && p.startsWith(expectedPrefix)
      );
      if (pathsToDelete.length === 0) return;

      let retainedForActiveShare = false;
      for (const path of pathsToDelete) {
        try {
          await deleteSafetyPresentationImage(path);
          setSignedUrlCache((prev) => {
            if (!(path in prev)) return prev;
            const next = { ...prev };
            delete next[path];
            return next;
          });
          setSignedUrlErrors((prev) => {
            if (!(path in prev)) return prev;
            const next = { ...prev };
            delete next[path];
            return next;
          });
        } catch (err) {
          if (err instanceof SafetyAssetPermissionError) {
            retainedForActiveShare = true;
          } else {
            toast.notify(
              err instanceof Error
                ? err.message
                : 'A korábbi képfájl eltávolítása a tárhelyről nem sikerült.',
              'warning'
            );
          }
        }
      }

      if (retainedForActiveShare) {
        toast.info(
          'A korábbi képfájl egy aktív partneri megosztás miatt megőrzésre került a tárhelyen.'
        );
      }
    },
    [toast]
  );

  const persistPendingSlideOrder = async (): Promise<SafetyPresentation | null> => {
    if (!presentation || !hasOrderChanges) return presentation;
    const prevOrder = [...slides];
    const slideIds = orderedSlides.map((s) => s.id);

    setSavingOrder(true);
    try {
      const updatedPres = await reorderSafetyPresentationSlides(
        presentation.id,
        slideIds,
        presentation.version
      );
      setPresentation(updatedPres);
      onPresentationUpdated?.(updatedPres);
      return updatedPres;
    } catch (err) {
      setOrderedSlides(prevOrder);
      if (err instanceof SafetyPresentationConflictError) {
        toast.error(err.message);
        setConflictBanner(
          `${err.message} A szerveroldali adatok frissültek.`
        );
        void refreshPresentationAndSlides(presentation.id);
      } else {
        toast.error(err instanceof Error ? err.message : 'Nem sikerült menteni a diasorrendet.');
      }
      return null;
    } finally {
      setSavingOrder(false);
    }
  };

  const handleConfirmRefreshPartnerShares = async () => {
    if (!presentation || refreshingPartnerShares || outdatedShares.length === 0) return;

    const targets = [...outdatedShares];
    setRefreshingPartnerShares(true);

    let succeededCount = 0;
    const failedPartners: string[] = [];

    try {
      for (const share of targets) {
        try {
          await refreshSafetyPresentationShare(share.id);
          succeededCount += 1;
        } catch {
          const partnerName = partnersById.get(share.partnerId)?.name || share.partnerId;
          failedPartners.push(partnerName);
        }
      }

      await loadPresentationShareState(presentation.id);

      if (failedPartners.length === 0) {
        toast.success(
          `${succeededCount} partneri megosztás frissítve a(z) v${presentation.version} verzióra.`
        );
      } else if (succeededCount > 0) {
        toast.error(
          `Részleges frissítés: ${succeededCount} megosztás frissült, ${failedPartners.length} sikertelen (${failedPartners.join(', ')}).`
        );
      } else {
        toast.error(
          `A partneri megosztások frissítése sikertelen (${failedPartners.join(', ')}).`
        );
      }
    } finally {
      setRefreshingPartnerShares(false);
    }
  };

  const handleSaveCurrentSlide = async () => {
    if (!presentation || !selectedSlide || savingSlide || savingOrder) return;
    const cleanTitle = slideTitle.trim();
    if (!cleanTitle) {
      toast.error('A dia címe kötelező.');
      return;
    }

    const previousSlidePaths = collectSlideImagePaths(selectedSlide.blocks);
    const replacedPaths = [...pendingReplacedPathsRef.current];
    const hadOrderChanges = hasOrderChanges;

    setSavingSlide(true);
    try {
      if (hadOrderChanges) {
        const reorderedPres = await persistPendingSlideOrder();
        if (!reorderedPres) return;
      }

      await updateSafetyPresentationSlide(selectedSlide.id, presentation.id, {
        title: cleanTitle,
        layout_type: slideLayout,
        blocks: slideBlocks,
        speaker_notes: slideNotes,
      });
      const { freshPres, freshSlides } = await refreshPresentationAndSlides(
        presentation.id,
        selectedSlide.id
      );
      pendingReplacedPathsRef.current = [];
      toast.success(
        hadOrderChanges
          ? `Dia és diasorrend mentve (v${freshPres.version}).`
          : 'Dia mentve.'
      );
      await cleanupUnusedPresentationImages(
        [...previousSlidePaths, ...replacedPaths],
        freshSlides,
        freshPres
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A dia mentése nem sikerült.');
    } finally {
      setSavingSlide(false);
    }
  };

  const handleConfirmDeleteSlide = async (slide: SafetyPresentationSlide) => {
    if (!presentation || savingSlide) return;
    const deletedSlidePaths = collectSlideImagePaths(slide.blocks);
    setSavingSlide(true);
    try {
      await deleteSafetyPresentationSlide(slide.id, presentation.id);
      const nextFallback =
        slides.find((s) => s.id !== slide.id)?.id ?? null;
      const { freshPres, freshSlides } = await refreshPresentationAndSlides(
        presentation.id,
        nextFallback
      );
      toast.success(`Dia törölve: ${slide.title}`);
      await cleanupUnusedPresentationImages(deletedSlidePaths, freshSlides, freshPres);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A dia törlése nem sikerült.');
    } finally {
      setSavingSlide(false);
    }
  };

  const moveSlide = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= orderedSlides.length) return;
    setOrderedSlides((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleSaveSlideOrder = async () => {
    if (!presentation || savingOrder || savingSlide || !hasOrderChanges) return;
    const updatedPres = await persistPendingSlideOrder();
    if (!updatedPres) return;
    try {
      const freshSlides = await listSafetyPresentationSlides(presentation.id);
      setSlides(freshSlides);
      setOrderedSlides(freshSlides);
      toast.success(`Diasorrend mentve (v${updatedPres.version}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült frissíteni a diasorrendet.');
    }
  };

  const handleUploadImageForBlock = async (blockIdx: number, file: File | undefined) => {
    if (!presentation || !file || uploadingBlockIdx !== null) return;
    setUploadingBlockIdx(blockIdx);
    try {
      const uploaded = await uploadSafetyPresentationImage(presentation.id, file);
      const previousBlock = slideBlocks[blockIdx];
      const previousPath =
        previousBlock?.type === 'image' ? (previousBlock.storage_path || '').trim() : '';
      if (previousPath && previousPath !== uploaded.storage_path) {
        pendingReplacedPathsRef.current.push(previousPath);
      }

      setSlideBlocks((prev) =>
        prev.map((b, idx) =>
          idx === blockIdx && b.type === 'image'
            ? { ...b, storage_path: uploaded.storage_path }
            : b
        )
      );
      try {
        const signed = await getSafetyPresentationImageUrl(uploaded.storage_path);
        setSignedUrlCache((prev) => ({ ...prev, [uploaded.storage_path]: signed.signedUrl }));
      } catch {
        // Signed URL preview error handled softly
      }
      toast.success('Kép feltöltve a privát tárhelyre.');
    } catch (err) {
      if (err instanceof SafetyAssetBucketNotConfiguredError) {
        toast.error(err.message);
      } else {
        toast.error(err instanceof Error ? err.message : 'A kép feltöltése nem sikerült.');
      }
    } finally {
      setUploadingBlockIdx(null);
    }
  };

  const handleRequestClose = () => {
    if (isBusy) return;
    if (hasAnyUnsavedChanges) {
      setConfirmCloseOpen(true);
      return;
    }
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-7xl bg-[#0F0F12] border border-[#262626] rounded-3xl flex flex-col max-h-[94vh] overflow-hidden shadow-2xl">
        {/* TOP BAR */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-[#262626] bg-[#141418] flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black text-[#5ce1e6] uppercase tracking-wider">
                Prezentációszerkesztő
              </span>
              {presentation && (
                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#1F1F1F] text-[#60a5fa] border border-[#2F2F2F]">
                  v{presentation.version}
                </span>
              )}
              {hasAnyUnsavedChanges && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  Mentetlen módosítások
                </span>
              )}
            </div>
            <h2 className="text-sm sm:text-base font-black text-white truncate">
              {presentation?.title || 'Betöltés...'}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onExportPresentation && presentation && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    if (hasAnyUnsavedChanges) {
                      toast.error(
                        'Mentetlen módosítások vannak. Exportálás előtt mentsd a változtatásokat!'
                      );
                      return;
                    }
                    void onExportPresentation(presentation.id, 'pptx');
                  }}
                  disabled={isBusy || loading || hasAnyUnsavedChanges}
                  title={
                    hasAnyUnsavedChanges
                      ? 'Exportáláshoz előbb mentsd a módosításokat'
                      : 'PowerPoint (.pptx) letöltése'
                  }
                  className="px-3 py-1.5 bg-[#182238] hover:bg-[#22304d] text-[#93c5fd] border border-[#2b3f6b] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Download size={13} />{' '}
                  {exportingFormat === 'pptx' && exportStage ? exportStage : 'PPTX export'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (hasAnyUnsavedChanges) {
                      toast.error(
                        'Mentetlen módosítások vannak. Exportálás előtt mentsd a változtatásokat!'
                      );
                      return;
                    }
                    void onExportPresentation(presentation.id, 'pdf');
                  }}
                  disabled={isBusy || loading || hasAnyUnsavedChanges}
                  title={
                    hasAnyUnsavedChanges
                      ? 'Exportáláshoz előbb mentsd a módosításokat'
                      : 'PDF (.pdf) letöltése'
                  }
                  className="px-3 py-1.5 bg-[#221933] hover:bg-[#2d2144] text-[#c4b5fd] border border-[#3b2c59] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <FileText size={13} />{' '}
                  {exportingFormat === 'pdf' && exportStage ? exportStage : 'PDF export'}
                </button>
              </>
            )}

            {presentation && outdatedShares.length > 0 && (
              <button
                type="button"
                onClick={() => setRefreshSharesConfirmOpen(true)}
                disabled={isBusy || loading}
                className="px-3 py-1.5 bg-[#5ce1e6]/15 hover:bg-[#5ce1e6]/25 text-[#5ce1e6] border border-[#5ce1e6]/40 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <RefreshCw
                  size={13}
                  className={refreshingPartnerShares ? 'animate-spin' : ''}
                />
                {refreshingPartnerShares
                  ? 'Megosztások frissítése...'
                  : `Partneri megosztások frissítése (${affectedPartnerCount})`}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setCenterMode((m) => (m === 'presentation' ? 'slide' : 'presentation'));
                setMobilePane('editor');
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                centerMode === 'presentation'
                  ? 'bg-[#4165b4] text-white border-[#4165b4]'
                  : 'bg-[#1A1A1A] text-gray-300 border-[#2F2F2F] hover:text-white'
              }`}
            >
              Prezentáció adatai & Checklist
            </button>

            <button
              type="button"
              onClick={handleRequestClose}
              disabled={isBusy}
              className="p-2 rounded-xl bg-[#1F1F1F] text-gray-400 hover:text-white cursor-pointer disabled:opacity-40"
              title="Bezárás"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* CONFLICT NOTICE */}
        {conflictBanner && (
          <div className="mx-4 mt-3 bg-amber-950/60 border border-amber-500/40 rounded-2xl px-4 py-3 text-xs text-amber-200 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <AlertCircle size={15} className="text-amber-300 shrink-0" />
              {conflictBanner}
            </span>
            <button
              type="button"
              onClick={() => setConflictBanner(null)}
              className="text-amber-300 hover:text-white cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* LOADING / ERROR */}
        {loading && (
          <div className="p-12 text-center text-xs text-gray-400">
            Prezentáció és diák betöltése...
          </div>
        )}

        {!loading && loadError && (
          <div className="p-8 text-center space-y-3">
            <AlertCircle size={28} className="mx-auto text-red-400" />
            <p className="text-xs text-red-200">{loadError}</p>
            <button
              type="button"
              onClick={() => presentationId && void loadEditorData(presentationId, false)}
              className="px-4 py-2 bg-[#4165b4] text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              Újrapróbálás
            </button>
          </div>
        )}

        {/* MOBILE PANE SWITCHER */}
        {!loading && !loadError && presentation && (
          <div className="lg:hidden px-4 pt-3 flex gap-1.5 border-b border-[#262626] pb-2.5 bg-[#121216]">
            {(
              [
                ['slides', `Diák (${orderedSlides.length})`],
                ['editor', centerMode === 'presentation' ? 'Alapadatok' : 'Diaszerkesztő'],
                ['notes', 'Jegyzetek & tulajdonságok'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setMobilePane(key)}
                className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold cursor-pointer ${
                  mobilePane === key
                    ? 'bg-[#4165b4] text-white'
                    : 'bg-[#1A1A1A] text-gray-400 border border-[#262626]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* 3-AREA WORKSPACE */}
        {!loading && !loadError && presentation && (
          <div className="flex-1 overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-0">
            {/* LEFT SIDEBAR: SLIDE LIST & REORDER */}
            <aside
              className={`lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[#262626] bg-[#121216] p-4 flex flex-col gap-3 overflow-y-auto ${
                mobilePane === 'slides' ? 'block' : 'hidden lg:flex'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Layers size={13} className="text-[#5ce1e6]" /> Diák ({orderedSlides.length})
                </h3>
                <button
                  type="button"
                  onClick={() => void handleCreateSlide()}
                  disabled={creatingSlide || savingSlide}
                  className="px-2.5 py-1.5 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Plus size={12} /> Új dia
                </button>
              </div>

              {hasOrderChanges && (
                <div className="bg-[#182238] border border-[#2b3f6b] rounded-xl p-2.5 space-y-2">
                  <p className="text-[11px] text-[#93c5fd] font-bold">
                    A diasorrend módosult
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setOrderedSlides(slides)}
                      disabled={savingOrder}
                      className="flex-1 py-1 bg-[#141414] text-gray-300 border border-[#333] rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      Mégse
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveSlideOrder()}
                      disabled={savingOrder}
                      className="flex-1 py-1 bg-[#4165b4] text-white rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-40"
                    >
                      {savingOrder ? 'Mentés...' : 'Sorrend mentése'}
                    </button>
                  </div>
                </div>
              )}

              {orderedSlides.length === 0 ? (
                <div className="bg-[#18181C] border border-[#262626] rounded-xl p-4 text-xs text-gray-400 text-center">
                  Még nincs dia ebben a prezentációban. Kattints az „Új dia” gombra.
                </div>
              ) : (
                <div className="space-y-2">
                  {orderedSlides.map((slide, idx) => {
                    const isSelected = slide.id === selectedSlideId && centerMode === 'slide';
                    return (
                      <div
                        key={slide.id}
                        className={`rounded-xl border p-2.5 transition-colors ${
                          isSelected
                            ? 'bg-[#162738] border-[#5ce1e6]/60'
                            : 'bg-[#18181C] border-[#262626] hover:border-[#3A3A3A]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectSlide(slide)}
                          className="w-full text-left space-y-1 cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono font-black text-[#5ce1e6]">
                              #{idx + 1}
                            </span>
                            <span className="text-[10px] text-gray-400 truncate">
                              {LAYOUT_OPTIONS.find((l) => l.value === slide.layout_type)?.label ||
                                slide.layout_type}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-white line-clamp-2">
                            {slide.title}
                          </p>
                        </button>

                        <div className="flex items-center justify-end gap-1 pt-2 mt-2 border-t border-[#262626]">
                          <button
                            type="button"
                            onClick={() => moveSlide(idx, -1)}
                            disabled={idx === 0 || savingOrder}
                            className="p-1 rounded bg-[#141414] text-gray-300 hover:text-white border border-[#2F2F2F] cursor-pointer disabled:opacity-30"
                            title="Feljebb"
                          >
                            <ChevronUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveSlide(idx, 1)}
                            disabled={idx === orderedSlides.length - 1 || savingOrder}
                            className="p-1 rounded bg-[#141414] text-gray-300 hover:text-white border border-[#2F2F2F] cursor-pointer disabled:opacity-30"
                            title="Lejjebb"
                          >
                            <ChevronDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteSlideTarget(slide)}
                            disabled={savingSlide || savingOrder}
                            className="p-1 rounded bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/30 cursor-pointer disabled:opacity-30 ml-1"
                            title="Dia törlése"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>

            {/* CENTER AREA: SLIDE EDITOR / PREVIEW OR PRESENTATION META */}
            <main
              className={`lg:col-span-6 p-4 sm:p-5 overflow-y-auto space-y-4 ${
                mobilePane === 'editor' ? 'block' : 'hidden lg:block'
              }`}
            >
              {centerMode === 'presentation' ? (
                <form onSubmit={handleSavePresentationMeta} className="space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#262626] pb-3">
                    <h3 className="text-sm font-black text-white">Prezentáció alapadatai</h3>
                    <button
                      type="submit"
                      disabled={savingPresentation}
                      className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Save size={13} /> {savingPresentation ? 'Mentés...' : 'Alapadatok mentése'}
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                        Prezentáció címe *
                      </label>
                      <input
                        type="text"
                        required
                        value={presTitle}
                        onChange={(e) => setPresTitle(e.target.value)}
                        className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                        Státusz
                      </label>
                      <select
                        value={presStatus}
                        onChange={(e) =>
                          setPresStatus(e.target.value as SafetyPresentationStatus)
                        }
                        className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                      >
                        <option value="draft">Piszkozat</option>
                        <option value="active">Aktív</option>
                        <option value="archived">Archivált</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                      Célfeladatkör megnevezése
                    </label>
                    <input
                      type="text"
                      value={presTargetRole}
                      onChange={(e) => setPresTargetRole(e.target.value)}
                      placeholder="pl. Állványozó, Zsaluzó ács..."
                      className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                      Leírás
                    </label>
                    <textarea
                      rows={3}
                      value={presDescription}
                      onChange={(e) => setPresDescription(e.target.value)}
                      className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                    />
                  </div>

                  {/* Presenter Checklist */}
                  <div className="bg-[#18181C] border border-[#262626] rounded-2xl p-4 space-y-3">
                    <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#5ce1e6] uppercase">
                      <ListChecks size={13} /> Előadói ellenőrzőlista ({presChecklist.length})
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newChecklistLabel}
                        onChange={(e) => setNewChecklistLabel(e.target.value)}
                        placeholder="pl. Jelenléti ív kiosztása, védősisak bemutatása..."
                        className="flex-1 px-3 py-2 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const label = newChecklistLabel.trim();
                          if (!label) return;
                          setPresChecklist((prev) => [
                            ...prev,
                            { id: `chk-${Date.now()}`, label, required: true },
                          ]);
                          setNewChecklistLabel('');
                        }}
                        className="px-3 py-2 bg-[#4165b4] text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                    {presChecklist.length > 0 && (
                      <ul className="space-y-1.5">
                        {presChecklist.map((item, idx) => (
                          <li
                            key={item.id || idx}
                            className="flex items-center justify-between gap-2 px-3 py-2 bg-[#141414] border border-[#262626] rounded-xl text-xs text-gray-200"
                          >
                            <span className="truncate">{item.label}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setPresChecklist((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-1 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </form>
              ) : !selectedSlide ? (
                <div className="bg-[#18181C] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
                  Válassz ki egy diát a bal oldali listából, vagy hozz létre egy újat.
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Slide Mode Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#262626] pb-3">
                    <div className="flex items-center gap-1.5 bg-[#18181C] p-1 rounded-xl border border-[#262626]">
                      <button
                        type="button"
                        onClick={() => setSlideViewMode('edit')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                          slideViewMode === 'edit'
                            ? 'bg-[#4165b4] text-white'
                            : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        <Edit2 size={12} /> Szerkesztés
                      </button>
                      <button
                        type="button"
                        onClick={() => setSlideViewMode('preview')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                          slideViewMode === 'preview'
                            ? 'bg-[#162738] text-[#5ce1e6]'
                            : 'text-gray-400 hover:text-white'
                        }`}
                      >
                        <Eye size={12} /> Előnézet
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSaveCurrentSlide()}
                      disabled={savingSlide}
                      className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Save size={13} /> {savingSlide ? 'Mentés...' : 'Dia mentése'}
                    </button>
                  </div>

                  {slideViewMode === 'edit' ? (
                    <div className="space-y-4">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                          Dia címe *
                        </label>
                        <input
                          type="text"
                          value={slideTitle}
                          onChange={(e) => setSlideTitle(e.target.value)}
                          className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                        />
                      </div>

                      {/* Structured Blocks */}
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-black text-white uppercase tracking-wider">
                            Tartalmi blokkok ({slideBlocks.length})
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {BLOCK_TYPE_META.map((bm) => (
                              <button
                                key={bm.type}
                                type="button"
                                onClick={() =>
                                  setSlideBlocks((prev) => [...prev, createEmptyBlock(bm.type)])
                                }
                                className="px-2.5 py-1 bg-[#18181C] hover:bg-[#22222A] text-gray-200 border border-[#2F2F2F] rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                              >
                                <Plus size={11} /> {bm.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {slideBlocks.length === 0 ? (
                          <div className="bg-[#18181C] border border-[#262626] rounded-2xl p-4 text-xs text-gray-400 text-center">
                            Adj hozzá strukturált tartalmi blokkot a fenti gombokkal.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {slideBlocks.map((block, idx) => (
                              <div
                                key={idx}
                                className="bg-[#18181C] border border-[#262626] rounded-2xl p-4 space-y-2.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-black text-[#5ce1e6] uppercase">
                                    {BLOCK_TYPE_META.find((m) => m.type === block.type)?.label ||
                                      block.type}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSlideBlocks((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="p-1 text-red-400 hover:bg-red-500/10 rounded cursor-pointer"
                                    title="Blokk eltávolítása a diáról"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>

                                {block.type === 'text' && (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      placeholder="Címke (opcionális)"
                                      value={block.label || ''}
                                      onChange={(e) =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'text'
                                              ? { ...b, label: e.target.value }
                                              : b
                                          )
                                        )
                                      }
                                      className="w-full px-3 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                    />
                                    <textarea
                                      rows={3}
                                      placeholder="Szöveges tartalom..."
                                      value={block.text}
                                      onChange={(e) =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'text'
                                              ? { ...b, text: e.target.value }
                                              : b
                                          )
                                        )
                                      }
                                      className="w-full px-3 py-2 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                    />
                                  </div>
                                )}

                                {block.type === 'warning' && (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      placeholder="Figyelmeztetés címkéje"
                                      value={block.label || ''}
                                      onChange={(e) =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'warning'
                                              ? { ...b, label: e.target.value }
                                              : b
                                          )
                                        )
                                      }
                                      className="w-full px-3 py-1.5 bg-[#141414] border border-amber-500/40 rounded-xl text-xs text-amber-200"
                                    />
                                    <textarea
                                      rows={2}
                                      placeholder="Figyelmeztető szöveg..."
                                      value={block.text}
                                      onChange={(e) =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'warning'
                                              ? { ...b, text: e.target.value }
                                              : b
                                          )
                                        )
                                      }
                                      className="w-full px-3 py-2 bg-[#141414] border border-amber-500/40 rounded-xl text-xs text-amber-100"
                                    />
                                  </div>
                                )}

                                {block.type === 'image' && (
                                  <div className="space-y-2">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <label className="px-3 py-1.5 bg-[#162738] hover:bg-[#1e354d] text-[#5ce1e6] border border-[#284b63] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                                        <Upload size={12} />
                                        {uploadingBlockIdx === idx
                                          ? 'Feltöltés...'
                                          : 'Privát kép feltöltése'}
                                        <input
                                          type="file"
                                          accept="image/jpeg,image/png,image/webp"
                                          className="hidden"
                                          disabled={uploadingBlockIdx !== null}
                                          onChange={(e) => {
                                            const f = e.target.files?.[0];
                                            e.target.value = '';
                                            void handleUploadImageForBlock(idx, f);
                                          }}
                                        />
                                      </label>
                                      {block.storage_path && (
                                        <span className="text-[10px] font-mono text-gray-400 truncate max-w-full">
                                          {block.storage_path}
                                        </span>
                                      )}
                                    </div>
                                    {block.storage_path && signedUrlCache[block.storage_path] && (
                                      <img
                                        src={signedUrlCache[block.storage_path]}
                                        alt={block.alt || block.caption || 'Dia kép'}
                                        className="max-h-40 rounded-xl object-contain border border-[#262626] bg-black/40"
                                      />
                                    )}
                                    {block.storage_path && signedUrlErrors[block.storage_path] && (
                                      <p className="text-[11px] text-amber-300">
                                        {signedUrlErrors[block.storage_path]}
                                      </p>
                                    )}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        placeholder="Képaláírás"
                                        value={block.caption || ''}
                                        onChange={(e) =>
                                          setSlideBlocks((prev) =>
                                            prev.map((b, i) =>
                                              i === idx && b.type === 'image'
                                                ? { ...b, caption: e.target.value }
                                                : b
                                            )
                                          )
                                        }
                                        className="px-3 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                      />
                                      <input
                                        type="text"
                                        placeholder="Alternatív szöveg (alt)"
                                        value={block.alt || ''}
                                        onChange={(e) =>
                                          setSlideBlocks((prev) =>
                                            prev.map((b, i) =>
                                              i === idx && b.type === 'image'
                                                ? { ...b, alt: e.target.value }
                                                : b
                                            )
                                          )
                                        }
                                        className="px-3 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                      />
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                      <div className="space-y-1">
                                        <span className="block text-[11px] font-semibold text-gray-400">
                                          Képméret
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                          {IMAGE_SIZE_OPTIONS.map((opt) => {
                                            const active =
                                              resolveImageSize(block.size) === opt.value;
                                            return (
                                              <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() =>
                                                  setSlideBlocks((prev) =>
                                                    prev.map((b, i) =>
                                                      i === idx && b.type === 'image'
                                                        ? { ...b, size: opt.value }
                                                        : b
                                                    )
                                                  )
                                                }
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                                  active
                                                    ? 'bg-[#162738] text-[#5ce1e6] border-[#284b63]'
                                                    : 'bg-[#141414] text-gray-300 border-[#2F2F2F] hover:border-gray-500'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                      <div className="space-y-1">
                                        <span className="block text-[11px] font-semibold text-gray-400">
                                          Igazítás
                                        </span>
                                        <div className="flex flex-wrap gap-1.5">
                                          {IMAGE_ALIGN_OPTIONS.map((opt) => {
                                            const active =
                                              resolveImageAlign(block.align) === opt.value;
                                            return (
                                              <button
                                                key={opt.value}
                                                type="button"
                                                onClick={() =>
                                                  setSlideBlocks((prev) =>
                                                    prev.map((b, i) =>
                                                      i === idx && b.type === 'image'
                                                        ? { ...b, align: opt.value }
                                                        : b
                                                    )
                                                  )
                                                }
                                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                                  active
                                                    ? 'bg-[#162738] text-[#5ce1e6] border-[#284b63]'
                                                    : 'bg-[#141414] text-gray-300 border-[#2F2F2F] hover:border-gray-500'
                                                }`}
                                              >
                                                {opt.label}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {block.type === 'rule_ref' && (
                                  <select
                                    value={block.rule_id}
                                    onChange={(e) => {
                                      const r = ownRules.find((item) => item.id === e.target.value);
                                      setSlideBlocks((prev) =>
                                        prev.map((b, i) =>
                                          i === idx && b.type === 'rule_ref'
                                            ? {
                                                ...b,
                                                rule_id: e.target.value,
                                                rule_title: r?.title,
                                                rule_version: r?.version,
                                              }
                                            : b
                                        )
                                      );
                                    }}
                                    className="w-full px-3 py-2 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                  >
                                    <option value="">— Válassz saját szabályt —</option>
                                    {ownRules.map((r) => (
                                      <option key={r.id} value={r.id}>
                                        {r.title} (v{r.version})
                                      </option>
                                    ))}
                                  </select>
                                )}

                                {block.type === 'legal_ref' && (
                                  <div className="space-y-2">
                                    {block.sources.map((src, sIdx) => (
                                      <div
                                        key={sIdx}
                                        className="grid grid-cols-1 sm:grid-cols-4 gap-1.5 items-center"
                                      >
                                        <input
                                          type="text"
                                          placeholder="Jogszabály neve"
                                          value={src.name}
                                          onChange={(e) =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'legal_ref'
                                                  ? {
                                                      ...b,
                                                      sources: b.sources.map((s, si) =>
                                                        si === sIdx ? { ...s, name: e.target.value } : s
                                                      ),
                                                    }
                                                  : b
                                              )
                                            )
                                          }
                                          className="px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-xs text-white"
                                        />
                                        <input
                                          type="text"
                                          placeholder="Szakasz"
                                          value={src.section}
                                          onChange={(e) =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'legal_ref'
                                                  ? {
                                                      ...b,
                                                      sources: b.sources.map((s, si) =>
                                                        si === sIdx
                                                          ? { ...s, section: e.target.value }
                                                          : s
                                                      ),
                                                    }
                                                  : b
                                              )
                                            )
                                          }
                                          className="px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-xs text-white"
                                        />
                                        <input
                                          type="text"
                                          placeholder="URL"
                                          value={src.url}
                                          onChange={(e) =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'legal_ref'
                                                  ? {
                                                      ...b,
                                                      sources: b.sources.map((s, si) =>
                                                        si === sIdx ? { ...s, url: e.target.value } : s
                                                      ),
                                                    }
                                                  : b
                                              )
                                            )
                                          }
                                          className="px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-xs text-white"
                                        />
                                        <div className="flex gap-1">
                                          <input
                                            type="text"
                                            placeholder="Státusz"
                                            value={src.status}
                                            onChange={(e) =>
                                              setSlideBlocks((prev) =>
                                                prev.map((b, i) =>
                                                  i === idx && b.type === 'legal_ref'
                                                    ? {
                                                        ...b,
                                                        sources: b.sources.map((s, si) =>
                                                          si === sIdx
                                                            ? { ...s, status: e.target.value }
                                                            : s
                                                        ),
                                                      }
                                                    : b
                                                )
                                              )
                                            }
                                            className="w-full px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-xs text-white"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSlideBlocks((prev) =>
                                                prev.map((b, i) =>
                                                  i === idx && b.type === 'legal_ref'
                                                    ? {
                                                        ...b,
                                                        sources: b.sources.filter(
                                                          (_, si) => si !== sIdx
                                                        ),
                                                      }
                                                    : b
                                                )
                                              )
                                            }
                                            className="p-1.5 text-red-400 cursor-pointer"
                                          >
                                            <X size={12} />
                                          </button>
                                        </div>
                                      </div>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'legal_ref'
                                              ? {
                                                  ...b,
                                                  sources: [
                                                    ...b.sources,
                                                    {
                                                      name: '',
                                                      section: '',
                                                      url: '',
                                                      status: 'hatályos',
                                                    },
                                                  ],
                                                }
                                              : b
                                          )
                                        )
                                      }
                                      className="text-[11px] font-bold text-[#93c5fd] hover:underline cursor-pointer"
                                    >
                                      + Forrás hozzáadása
                                    </button>
                                  </div>
                                )}

                                {block.type === 'checklist' && (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      placeholder="Lista címe"
                                      value={block.label || ''}
                                      onChange={(e) =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'checklist'
                                              ? { ...b, label: e.target.value }
                                              : b
                                          )
                                        )
                                      }
                                      className="w-full px-3 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                    />
                                    {block.items.map((it, itemIdx) => (
                                      <div key={itemIdx} className="flex gap-1.5">
                                        <input
                                          type="text"
                                          value={it}
                                          placeholder={`Pont #${itemIdx + 1}`}
                                          onChange={(e) =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'checklist'
                                                  ? {
                                                      ...b,
                                                      items: b.items.map((x, xi) =>
                                                        xi === itemIdx ? e.target.value : x
                                                      ),
                                                    }
                                                  : b
                                              )
                                            )
                                          }
                                          className="flex-1 px-3 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-xs text-white"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'checklist'
                                                  ? {
                                                      ...b,
                                                      items: b.items.filter(
                                                        (_, xi) => xi !== itemIdx
                                                      ),
                                                    }
                                                  : b
                                              )
                                            )
                                          }
                                          className="p-1.5 text-red-400 cursor-pointer"
                                        >
                                          <X size={12} />
                                        </button>
                                      </div>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'checklist'
                                              ? { ...b, items: [...b.items, ''] }
                                              : b
                                          )
                                        )
                                      }
                                      className="text-[11px] font-bold text-[#5ce1e6] hover:underline cursor-pointer"
                                    >
                                      + Listaelem hozzáadása
                                    </button>
                                  </div>
                                )}

                                {block.type === 'quiz' && (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      placeholder="Ellenőrző kérdés..."
                                      value={block.question}
                                      onChange={(e) =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'quiz'
                                              ? { ...b, question: e.target.value }
                                              : b
                                          )
                                        )
                                      }
                                      className="w-full px-3 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                    />
                                    {(block.options || []).map((opt, optIdx) => (
                                      <div key={optIdx} className="flex items-center gap-2">
                                        <input
                                          type="radio"
                                          name={`quiz-ans-${idx}`}
                                          checked={(block.answer_index ?? 0) === optIdx}
                                          onChange={() =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'quiz'
                                                  ? { ...b, answer_index: optIdx }
                                                  : b
                                              )
                                            )
                                          }
                                          title="Helyes válasz"
                                        />
                                        <input
                                          type="text"
                                          value={opt}
                                          onChange={(e) =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'quiz'
                                                  ? {
                                                      ...b,
                                                      options: (b.options || []).map((o, oi) =>
                                                        oi === optIdx ? e.target.value : o
                                                      ),
                                                    }
                                                  : b
                                              )
                                            )
                                          }
                                          className="flex-1 px-2.5 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-lg text-xs text-white"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSlideBlocks((prev) =>
                                              prev.map((b, i) =>
                                                i === idx && b.type === 'quiz'
                                                  ? {
                                                      ...b,
                                                      options: (b.options || []).filter(
                                                        (_, oi) => oi !== optIdx
                                                      ),
                                                    }
                                                  : b
                                              )
                                            )
                                          }
                                          className="p-1 text-red-400 cursor-pointer"
                                        >
                                          <X size={12} />
                                        </button>
                                      </div>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'quiz'
                                              ? {
                                                  ...b,
                                                  options: [
                                                    ...(b.options || []),
                                                    `Válasz ${(b.options || []).length + 1}`,
                                                  ],
                                                }
                                              : b
                                          )
                                        )
                                      }
                                      className="text-[11px] font-bold text-[#c4b5fd] hover:underline cursor-pointer"
                                    >
                                      + Válaszlehetőség
                                    </button>
                                    <input
                                      type="text"
                                      placeholder="Magyarázat (opcionális)"
                                      value={block.explanation || ''}
                                      onChange={(e) =>
                                        setSlideBlocks((prev) =>
                                          prev.map((b, i) =>
                                            i === idx && b.type === 'quiz'
                                              ? { ...b, explanation: e.target.value }
                                              : b
                                          )
                                        )
                                      }
                                      className="w-full px-3 py-1.5 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white"
                                    />
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* VISUAL SLIDE PREVIEW */
                    <div className="bg-gradient-to-br from-[#0f172a] via-[#121826] to-[#1a1625] border border-[#2b3f6b] rounded-3xl p-6 sm:p-8 space-y-5 shadow-xl min-h-[340px]">
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#5ce1e6]/15 text-[#5ce1e6] border border-[#5ce1e6]/30">
                          {LAYOUT_OPTIONS.find((l) => l.value === slideLayout)?.label || slideLayout}
                        </span>
                        <span className="text-[11px] font-mono text-gray-400">
                          {presentation.title}
                        </span>
                      </div>

                      <h3 className="text-xl sm:text-2xl font-black text-[#f8fafc] break-words">
                        {slideTitle || 'Névtelen dia'}
                      </h3>

                      <div className="space-y-3">
                        {slideBlocks.map((block, idx) => {
                          if (block.type === 'text') {
                            return (
                              <div
                                key={idx}
                                className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1"
                              >
                                {block.label && (
                                  <p className="text-[11px] font-bold text-[#93c5fd] uppercase flex items-center gap-1.5">
                                    <FileText size={12} /> {block.label}
                                  </p>
                                )}
                                <p className="text-sm text-gray-100 whitespace-pre-wrap">
                                  {block.text}
                                </p>
                              </div>
                            );
                          }
                          if (block.type === 'warning') {
                            return (
                              <div
                                key={idx}
                                className="bg-amber-500/15 border border-amber-400/50 rounded-2xl p-4 space-y-1"
                              >
                                <p className="text-xs font-black text-amber-300 uppercase flex items-center gap-1.5">
                                  <ShieldAlert size={14} /> {block.label || 'Figyelmeztetés'}
                                </p>
                                <p className="text-sm text-amber-100 whitespace-pre-wrap">
                                  {block.text}
                                </p>
                              </div>
                            );
                          }
                          if (block.type === 'image') {
                            const url = block.storage_path
                              ? signedUrlCache[block.storage_path]
                              : undefined;
                            const imgSize = resolveImageSize(block.size);
                            const imgAlign = resolveImageAlign(block.align);
                            return (
                              <figure
                                key={idx}
                                className={`w-full space-y-2 ${IMAGE_ALIGN_PREVIEW_CLASSES[imgAlign]}`}
                              >
                                {url ? (
                                  <img
                                    src={url}
                                    alt={block.alt || block.caption || 'Dia kép'}
                                    className={IMAGE_SIZE_PREVIEW_CLASSES[imgSize]}
                                  />
                                ) : (
                                  <div className="w-full py-6 text-xs text-gray-400 flex flex-col items-center gap-1">
                                    <ImageIcon size={22} />
                                    <span>
                                      {block.storage_path
                                        ? 'Privát kép előnézet nem elérhető'
                                        : 'Nincs kép feltöltve'}
                                    </span>
                                  </div>
                                )}
                                {block.caption && (
                                  <figcaption className="text-xs text-gray-300">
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
                                className="bg-[#162738] border border-[#284b63] rounded-2xl p-3.5 text-xs text-[#5ce1e6] font-bold flex items-center gap-2"
                              >
                                <BookOpen size={14} />
                                <span>
                                  Hivatkozott szabály: {block.rule_title || block.rule_id || '—'}
                                  {block.rule_version ? ` (v${block.rule_version})` : ''}
                                </span>
                              </div>
                            );
                          }
                          if (block.type === 'legal_ref') {
                            return (
                              <div
                                key={idx}
                                className="bg-[#221933]/70 border border-[#3b2c59] rounded-2xl p-3.5 space-y-1.5 text-xs text-[#c4b5fd]"
                              >
                                <p className="font-bold flex items-center gap-1.5">
                                  <Scale size={13} /> Jogszabályi források
                                </p>
                                {block.sources.map((s, si) => (
                                  <p key={si} className="text-gray-200">
                                    {s.name} {s.section ? `— ${s.section}` : ''}
                                  </p>
                                ))}
                              </div>
                            );
                          }
                          if (block.type === 'checklist') {
                            return (
                              <div
                                key={idx}
                                className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1.5 text-xs"
                              >
                                <p className="font-bold text-[#5ce1e6] flex items-center gap-1.5">
                                  <ListChecks size={13} /> {block.label || 'Ellenőrzőlista'}
                                </p>
                                <ul className="list-disc list-inside space-y-1 text-gray-100">
                                  {block.items.filter(Boolean).map((it, ii) => (
                                    <li key={ii}>{it}</li>
                                  ))}
                                </ul>
                              </div>
                            );
                          }
                          return (
                            <div
                              key={idx}
                              className="bg-[#221933]/60 border border-[#3b2c59] rounded-2xl p-4 space-y-2 text-xs"
                            >
                              <p className="font-bold text-[#c4b5fd] flex items-center gap-1.5">
                                <HelpCircle size={13} /> {block.question || 'Kérdés'}
                              </p>
                              <ul className="space-y-1 text-gray-200">
                                {(block.options || []).map((opt, oi) => (
                                  <li key={oi}>
                                    {oi === block.answer_index ? '✓ ' : '• '}
                                    {opt}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </main>

            {/* RIGHT PANEL: SPEAKER NOTES & SLIDE PROPERTIES */}
            <aside
              className={`lg:col-span-3 border-t lg:border-t-0 lg:border-l border-[#262626] bg-[#121216] p-4 space-y-4 overflow-y-auto ${
                mobilePane === 'notes' ? 'block' : 'hidden lg:block'
              }`}
            >
              <h3 className="text-xs font-black text-white uppercase tracking-wider flex items-center gap-1.5">
                <StickyNote size={13} className="text-[#c4b5fd]" /> Dia tulajdonságok & jegyzetek
              </h3>

              {!selectedSlide ? (
                <p className="text-xs text-gray-500">Nincs kiválasztott dia.</p>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                      Dia elrendezése
                    </label>
                    <select
                      value={slideLayout}
                      onChange={(e) => setSlideLayout(e.target.value as SafetySlideLayoutType)}
                      className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                    >
                      {LAYOUT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-gray-500 mt-1">
                      {LAYOUT_OPTIONS.find((l) => l.value === slideLayout)?.hint}
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                      Előadói jegyzetek
                    </label>
                    <textarea
                      rows={7}
                      value={slideNotes}
                      onChange={(e) => setSlideNotes(e.target.value)}
                      placeholder="Előadói támpontok, hangsúlyozandó jogszabályi vagy gyakorlati megjegyzések..."
                      className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                    />
                  </div>

                  <div className="bg-[#18181C] border border-[#262626] rounded-xl p-3 text-[11px] text-gray-400 space-y-1 font-mono">
                    <div>Pozíció: #{selectedSlide.position}</div>
                    <div>Blokkok száma: {slideBlocks.length}</div>
                    <div>Prezentáció verzió: v{presentation.version}</div>
                  </div>
                </div>
              )}
            </aside>
          </div>
        )}
      </div>

      {/* DELETE SLIDE CONFIRM */}
      <ConfirmDialog
        open={Boolean(deleteSlideTarget)}
        title="Dia törlése"
        message={
          deleteSlideTarget
            ? `Biztosan törlöd a(z) "${deleteSlideTarget.title}" diát a prezentációból?`
            : ''
        }
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          const target = deleteSlideTarget;
          setDeleteSlideTarget(null);
          if (target) await handleConfirmDeleteSlide(target);
        }}
        onCancel={() => setDeleteSlideTarget(null)}
      />

      {/* UNSAVED CHANGES CLOSE CONFIRM */}
      <ConfirmDialog
        open={confirmCloseOpen}
        title="Nem mentett módosítások"
        message="Mentetlen módosítások vannak a prezentációban vagy az aktuális dián. Biztosan bezárod mentés nélkül?"
        confirmLabel="Bezárás mentés nélkül"
        destructive
        onConfirm={() => {
          setConfirmCloseOpen(false);
          onClose();
        }}
        onCancel={() => setConfirmCloseOpen(false)}
      />

      {/* REFRESH PARTNER SHARES CONFIRM */}
      <ConfirmDialog
        open={refreshSharesConfirmOpen}
        title="Partneri megosztások frissítése"
        message={refreshSharesConfirmMessage}
        confirmLabel="Megosztások frissítése"
        onConfirm={async () => {
          setRefreshSharesConfirmOpen(false);
          await handleConfirmRefreshPartnerShares();
        }}
        onCancel={() => setRefreshSharesConfirmOpen(false)}
      />
    </div>
  );
}
