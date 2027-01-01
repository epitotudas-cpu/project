import { Component, Suspense, lazy, useState, useEffect, useMemo, useCallback, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Plus,
  Trash2,
  BookOpen,
  Layers,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  PanelLeft,
  Eye,
  Sliders,
  Clock,
  Bookmark,
  Monitor,
  Smartphone,
  Edit3,
  Undo2,
  Redo2,
  Upload,
  Loader2,
  Image as ImageIcon,
  Video,
  FolderOpen,
  ShieldAlert,
  CheckSquare,
  Target,
  Award,
  MapPin,
  Box,
} from 'lucide-react';
import type { LearningCourse, LearningChapter, KeyTermItem, CourseDifficulty, TargetAudience, LearningStatus, Quiz } from '../lib/supabase';
import { saveCourse, listQuizzes } from '../services/learningService';
import { uploadLearningImage } from '../services/learningMediaService';
import { uploadLearning3dModel } from '../services/learning3dModelService';
import { getContrastTextColor } from '../services/siteSettingsService';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import { useAdminTheme } from './admin/adminTheme';
import { ArticleContentRenderer } from './ArticleContentRenderer';
import { parseBlocksFromContent, parseAndSanitizeVideoInput, ImageHotspotEditor, type ContentBlock } from './EditArticleModal';
import ConfirmDialog from './ConfirmDialog';

const Model3DViewer = lazy(() => import('./Model3DViewer'));
const Model3DEditorModal = lazy(() => import('./Model3DEditorModal'));

class Model3DPreviewErrorBoundary extends Component<
  { children: ReactNode; resetKey: string },
  { hasError: boolean }
> {
  constructor(props: { children: ReactNode; resetKey: string }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="my-3 rounded-xl border border-amber-500/30 bg-[#081e36] p-4 text-center text-xs text-amber-200">
          A 3D előnézet betöltése közben hiba történt. Ellenőrizd a GLB modellt.
        </div>
      );
    }
    return this.props.children;
  }
}

interface EditCourseModalProps {
  course?: LearningCourse | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => void;
  partnerId?: string | null;
  partnerName?: string | null;
  forceAdminTheme?: boolean;
}

type StudioTarget = 'course' | 'chapter' | 'key_terms';
type MobileStudioTab = 'structure' | 'preview' | 'properties';
type PreviewMode = 'editor' | 'student';
type PreviewWidth = 'desktop' | 'mobile';
type MediaPickerTarget =
  | { kind: 'featured' }
  | { kind: 'chapter'; chapterId: string }
  | { kind: 'block'; chapterId: string; blockId: string }
  | null;
type VideoPickerTarget =
  | { kind: 'course' }
  | { kind: 'block'; chapterId: string; blockId: string }
  | null;

interface ReusableImageItem {
  url: string;
  sources: string[];
}

interface ReusableVideoItem {
  rawUrl: string;
  embedUrl: string;
  provider: 'youtube' | 'vimeo';
  sources: string[];
}

interface ReusableModelItem {
  url: string;
  title: string;
  sources: string[];
}

const MAX_STUDIO_HISTORY = 40;
const TYPING_DEBOUNCE_MS = 450;

const STATUS_LABELS: Record<LearningStatus, string> = {
  draft: 'Piszkozat',
  pending: 'Jóváhagyásra vár',
  review: 'Felülvizsgálat',
  approved: 'Jóváhagyva',
  published: 'Közzétéve',
  rejected: 'Elutasítva',
  archived: 'Archivált',
};

function serializeCourseBlocks(blocks: ContentBlock[]): string {
  const markdownParts = blocks
    .map((block) => {
      if (block.type === 'model_3d') {
        const lines: string[] = [];
        const modelTitle = block.title?.trim() || '3D modell';
        lines.push(`### 3D modell: ${modelTitle}`);
        if (block.description?.trim()) {
          lines.push(block.description.trim());
        }
        if (block.modelUrl?.trim()) {
          lines.push(`[GLB modell megnyitása](${block.modelUrl.trim()})`);
        }
        return lines.join('\n');
      }
      if (block.type === 'image_hotspot') {
        const lines: string[] = [];
        if (block.imageUrl?.trim()) {
          lines.push(`![${block.imageAlt?.trim() || 'Interaktív képmagyarázó'}](${block.imageUrl.trim()})`);
        }
        if (block.imageCaption?.trim()) {
          lines.push(`*${block.imageCaption.trim()}*`);
        }
        if (Array.isArray(block.hotspots) && block.hotspots.length > 0) {
          lines.push(
            ...block.hotspots.map((hs, idx) =>
              `- **${idx + 1}. ${hs.title?.trim() || 'Pont'}**: ${hs.description?.trim() || ''}`.trim()
            )
          );
        }
        return lines.join('\n');
      }
      if (block.type === 'image') {
        const lines: string[] = [];
        if (block.imageUrl?.trim()) {
          lines.push(`![${block.imageAlt?.trim() || 'Kép'}](${block.imageUrl.trim()})`);
        }
        if (block.imageCaption?.trim()) {
          lines.push(`*${block.imageCaption.trim()}*`);
        }
        if (block.content?.trim()) {
          lines.push(block.content.trim());
        }
        return lines.join('\n\n');
      }
      if (block.type === 'video') {
        const parsed = parseAndSanitizeVideoInput(block.videoUrl || block.videoEmbedCode);
        const lines: string[] = [];
        if (parsed.isValid && parsed.embedUrl) {
          lines.push(block.videoTitle?.trim() || parsed.embedUrl);
        }
        if (block.videoDescription?.trim()) {
          lines.push(`*${block.videoDescription.trim()}*`);
        }
        return lines.join('\n\n');
      }
      if (block.type === 'checklist') {
        const items = (block.checkItems || [])
          .map((item) => item.text?.trim())
          .filter(Boolean)
          .map((txt) => `- [ ] ${txt}`);
        return items.join('\n');
      }
      if (block.type === 'highlight') {
        const prefix = block.highlightTitle?.trim() || block.highlightType || 'Kiemelés';
        return block.content?.trim() ? `**${prefix}:** ${block.content.trim()}` : '';
      }
      if (block.type === 'warning') {
        return block.content?.trim() ? `**Figyelmeztetés:** ${block.content.trim()}` : '';
      }
      return block.content?.trim() || '';
    })
    .filter(Boolean);

  const payload = JSON.stringify({ blocks });
  const prefix = markdownParts.join('\n\n');
  return prefix ? `${prefix}\n\n[EPITOTUDAS_BLOCKS_DATA:${payload}]` : `[EPITOTUDAS_BLOCKS_DATA:${payload}]`;
}

interface CourseStudioSnapshot {
  title: string;
  excerpt: string;
  content: string;
  categoryId: string;
  categoryName: string;
  subcategoryName: string;
  topic: string;
  difficulty: CourseDifficulty;
  audience: TargetAudience;
  estimatedTime: number;
  featuredImage: string;
  videoUrl: string;
  tags: string[];
  relatedQuizIds: string[];
  status: LearningStatus;
  chapters: Array<{
    id: string;
    title: string;
    content: string;
    summary: string;
    image_url: string;
    estimated_minutes: number;
  }>;
  keyTerms: Array<{
    id: string;
    term: string;
    definition: string;
    explanation: string;
    example: string;
  }>;
}

function buildCourseStudioSnapshot(input: {
  title: string;
  excerpt: string;
  content: string;
  categoryId: string;
  categoryName: string;
  subcategoryName: string;
  topic: string;
  difficulty: CourseDifficulty;
  audience: TargetAudience;
  estimatedTime: number;
  featuredImage: string;
  videoUrl: string;
  tagsStr: string;
  relatedQuizIds: string[];
  status: LearningStatus;
  chapters: LearningChapter[];
  keyTerms: KeyTermItem[];
}): CourseStudioSnapshot {
  return {
    title: input.title,
    excerpt: input.excerpt,
    content: input.content,
    categoryId: input.categoryId,
    categoryName: input.categoryName,
    subcategoryName: input.subcategoryName,
    topic: input.topic,
    difficulty: input.difficulty,
    audience: input.audience,
    estimatedTime: input.estimatedTime,
    featuredImage: input.featuredImage,
    videoUrl: input.videoUrl,
    tags: input.tagsStr.split(',').map((t) => t.trim()).filter(Boolean),
    relatedQuizIds: [...input.relatedQuizIds],
    status: input.status,
    chapters: input.chapters.map((c) => ({
      id: c.id,
      title: c.title,
      content: c.content,
      summary: c.summary || '',
      image_url: c.image_url || '',
      estimated_minutes: c.estimated_minutes ?? 10,
    })),
    keyTerms: input.keyTerms.map((kt) => ({
      id: kt.id,
      term: kt.term,
      definition: kt.definition,
      explanation: kt.explanation || '',
      example: kt.example || '',
    })),
  };
}

export default function EditCourseModal({
  course,
  isOpen,
  onClose,
  onSaved,
  partnerId,
  partnerName,
  forceAdminTheme = false,
}: EditCourseModalProps) {
  const adminTheme = useAdminTheme();
  const isPartnerContext = Boolean(partnerId) && !forceAdminTheme;
  const cardBg = isPartnerContext ? '#0f172a' : adminTheme.cardBg;
  const cardHighlight = isPartnerContext ? '#3b82f6' : adminTheme.cardHighlight;
  const cardBorder = isPartnerContext ? '#1e293b' : adminTheme.cardBorder;
  const headerBg = isPartnerContext ? '#0f172a' : adminTheme.headerBg;
  const inputBg = isPartnerContext ? '#020617' : adminTheme.inputBg;
  const innerCardBg = isPartnerContext ? 'rgba(30, 41, 59, 0.5)' : adminTheme.innerCardBg;
  const textColor = isPartnerContext ? '#f1f5f9' : adminTheme.textColor;
  const inputTextColor = isPartnerContext ? '#f1f5f9' : adminTheme.inputTextColor;
  const mutedTextColor = isPartnerContext ? '#94a3b8' : adminTheme.mutedTextColor;
  const badgeTextColor = isPartnerContext ? '#60a5fa' : adminTheme.badgeTextColor;
  const highlightTextColor = getContrastTextColor(cardHighlight);

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const [title, setTitle] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [active3dEditorBlockId, setActive3dEditorBlockId] = useState<string | null>(null);
  const [content, setContent] = useState('');
  const [categoryId, setCategoryId] = useState('cat-1');
  const [categoryName, setCategoryName] = useState('Építési technológiák');
  const [subcategoryName, setSubcategoryName] = useState('');
  const [topic, setTopic] = useState('Szerkezetépítés');
  const [difficulty, setDifficulty] = useState<CourseDifficulty>('beginner');
  const [audience, setAudience] = useState<TargetAudience>('everyone');
  const [estimatedTime, setEstimatedTime] = useState(30);
  const [featuredImage, setFeaturedImage] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [tagsStr, setTagsStr] = useState('');
  const [relatedQuizIds, setRelatedQuizIds] = useState<string[]>([]);
  const [availableQuizzes, setAvailableQuizzes] = useState<Quiz[]>([]);
  const [status, setStatus] = useState<LearningStatus>('published');
  const [chapters, setChapters] = useState<LearningChapter[]>([]);
  const [keyTerms, setKeyTerms] = useState<KeyTermItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedCourseId, setSavedCourseId] = useState<string | undefined>(course?.id);
  const [savedSlug, setSavedSlug] = useState<string | undefined>(course?.slug);
  const [savedUpdatedAt, setSavedUpdatedAt] = useState<string | undefined>(course?.updated_at);
  const [savedSnapshotJson, setSavedSnapshotJson] = useState<string>('');
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [history, setHistory] = useState<{
    past: string[];
    present: string | null;
    future: string[];
  }>({ past: [], present: null, future: [] });
  const [hasPendingTyping, setHasPendingTyping] = useState(false);

  const studioUrlRef = useRef<string>('');
  const pendingNavigationHashRef = useRef<string | null>(null);
  const ignoreHashGuardRef = useRef(false);
  const skipNextHistoryPushRef = useRef(true);
  const immediateHistoryRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const historyPresentRef = useRef<string | null>(null);
  const latestSnapshotJsonRef = useRef<string>('');

  // Studio UI navigation & preview state
  const [selectedTarget, setSelectedTarget] = useState<StudioTarget>('course');
  const [activeChapterId, setActiveChapterId] = useState<string>('');
  const [mobileTab, setMobileTab] = useState<MobileStudioTab>('preview');
  const [tabletStructureOpen, setTabletStructureOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<PreviewMode>('editor');
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>('desktop');
  const [featuredImageUploading, setFeaturedImageUploading] = useState(false);
  const [featuredImageUploadError, setFeaturedImageUploadError] = useState<string | null>(null);
  const [featuredImagePreviewError, setFeaturedImagePreviewError] = useState(false);
  const [chapterImageUploading, setChapterImageUploading] = useState(false);
  const [chapterImageUploadError, setChapterImageUploadError] = useState<string | null>(null);
  const [chapterImagePreviewError, setChapterImagePreviewError] = useState(false);
  const [blockUploadingId, setBlockUploadingId] = useState<string | null>(null);
  const [blockUploadErrors, setBlockUploadErrors] = useState<Record<string, string>>({});
  const [sessionUploadedImages, setSessionUploadedImages] = useState<string[]>([]);
  const [sessionUploadedModels, setSessionUploadedModels] = useState<Array<{ url: string; title: string }>>([]);
  const [imageDimensions, setImageDimensions] = useState<Record<string, { width: number; height: number }>>({});
  const [mediaPickerTarget, setMediaPickerTarget] = useState<MediaPickerTarget>(null);
  const [videoPickerTarget, setVideoPickerTarget] = useState<VideoPickerTarget>(null);
  const [modelPickerTarget, setModelPickerTarget] = useState<{ chapterId: string; blockId: string } | null>(null);
  const featuredImageInputRef = useRef<HTMLInputElement | null>(null);
  const chapterImageInputRef = useRef<HTMLInputElement | null>(null);

  const recordImageDimension = useCallback((url: string, imgEl: HTMLImageElement) => {
    if (!url || imgEl.naturalWidth <= 0 || imgEl.naturalHeight <= 0) return;
    setImageDimensions((prev) => {
      const existing = prev[url];
      if (existing && existing.width === imgEl.naturalWidth && existing.height === imgEl.naturalHeight) {
        return prev;
      }
      return {
        ...prev,
        [url]: { width: imgEl.naturalWidth, height: imgEl.naturalHeight },
      };
    });
  }, []);

  useEffect(() => {
    setFeaturedImagePreviewError(false);
  }, [featuredImage]);

  useEffect(() => {
    setChapterImagePreviewError(false);
  }, [activeChapterId, chapters]);

  useEffect(() => {
    if (!isOpen) return;
    setFeaturedImageUploading(false);
    setFeaturedImageUploadError(null);
    setChapterImageUploading(false);
    setChapterImageUploadError(null);
    setBlockUploadingId(null);
    setBlockUploadErrors({});
    setSessionUploadedImages([]);
    setSessionUploadedModels([]);
    setMediaPickerTarget(null);
    setVideoPickerTarget(null);
    setModelPickerTarget(null);
    if (course) {
      const initTitle = course.title || '';
      const initExcerpt = course.excerpt || '';
      const initContent = course.content || '';
      const initCategoryId = course.category_id || 'cat-1';
      const initCategoryName = course.category_name || 'Építési technológiák';
      const initSubcategoryName = course.subcategory_name || '';
      const initTopic = course.topic || '';
      const initDifficulty = course.difficulty || 'beginner';
      const initAudience = course.audience || 'everyone';
      const initEstimatedTime = course.estimated_time_minutes || 30;
      const initFeaturedImage = course.featured_image || '';
      const initVideoUrl = course.video_url || '';
      const initTagsStr = course.tags?.join(', ') || '';
      const initRelatedQuizIds = Array.isArray(course.related_quiz_ids) ? course.related_quiz_ids : [];
      const initStatus = course.status || 'published';
      const initChapters = course.chapters || [];
      const initKeyTerms = course.key_terms || [];

      setTitle(initTitle);
      setExcerpt(initExcerpt);
      setContent(initContent);
      setCategoryId(initCategoryId);
      setCategoryName(initCategoryName);
      setSubcategoryName(initSubcategoryName);
      setTopic(initTopic);
      setDifficulty(initDifficulty);
      setAudience(initAudience);
      setEstimatedTime(initEstimatedTime);
      setFeaturedImage(initFeaturedImage);
      setVideoUrl(initVideoUrl);
      setTagsStr(initTagsStr);
      setRelatedQuizIds(initRelatedQuizIds);
      setStatus(initStatus);
      setChapters(initChapters);
      setKeyTerms(initKeyTerms);
      setActiveChapterId(initChapters[0]?.id || '');
      setSelectedTarget(initChapters.length > 0 ? 'chapter' : 'course');
      const initJson = JSON.stringify(
        buildCourseStudioSnapshot({
          title: initTitle,
          excerpt: initExcerpt,
          content: initContent,
          categoryId: initCategoryId,
          categoryName: initCategoryName,
          subcategoryName: initSubcategoryName,
          topic: initTopic,
          difficulty: initDifficulty,
          audience: initAudience,
          estimatedTime: initEstimatedTime,
          featuredImage: initFeaturedImage,
          videoUrl: initVideoUrl,
          tagsStr: initTagsStr,
          relatedQuizIds: initRelatedQuizIds,
          status: initStatus,
          chapters: initChapters,
          keyTerms: initKeyTerms,
        })
      );
      skipNextHistoryPushRef.current = true;
      setSavedSnapshotJson(initJson);
      setHistory({ past: [], present: initJson, future: [] });
      historyPresentRef.current = initJson;
      latestSnapshotJsonRef.current = initJson;
    } else {
      const initialChapterId = `chap-${Date.now()}-1`;
      const initChapters: LearningChapter[] = [
        {
          id: initialChapterId,
          title: '1. Fejezet: Bevezetés és Alapismeretek',
          summary: 'A fejezet összefoglalása.',
          content: 'A fejezet részletes szöveges és szakmai tartalma...',
          estimated_minutes: 15,
        },
      ];
      const initStatus: LearningStatus = partnerId ? 'draft' : 'published';
      const initFeaturedImage =
        'https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=1200&q=80';
      const initTagsStr = 'oktatás, építőipar';

      setTitle('');
      setExcerpt('');
      setContent('');
      setCategoryId('cat-1');
      setCategoryName('Építési technológiák');
      setSubcategoryName('');
      setTopic('Általános');
      setDifficulty('beginner');
      setAudience('everyone');
      setEstimatedTime(30);
      setFeaturedImage(initFeaturedImage);
      setVideoUrl('');
      setTagsStr(initTagsStr);
      setRelatedQuizIds([]);
      setStatus(initStatus);
      setChapters(initChapters);
      setKeyTerms([]);
      setActiveChapterId(initialChapterId);
      setSelectedTarget('course');
      const initJson = JSON.stringify(
        buildCourseStudioSnapshot({
          title: '',
          excerpt: '',
          content: '',
          categoryId: 'cat-1',
          categoryName: 'Építési technológiák',
          subcategoryName: '',
          topic: 'Általános',
          difficulty: 'beginner',
          audience: 'everyone',
          estimatedTime: 30,
          featuredImage: initFeaturedImage,
          videoUrl: '',
          tagsStr: initTagsStr,
          relatedQuizIds: [],
          status: initStatus,
          chapters: initChapters,
          keyTerms: [],
        })
      );
      skipNextHistoryPushRef.current = true;
      setSavedSnapshotJson(initJson);
      setHistory({ past: [], present: initJson, future: [] });
      historyPresentRef.current = initJson;
      latestSnapshotJsonRef.current = initJson;
    }
    if (debounceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setHasPendingTyping(false);
    immediateHistoryRef.current = false;
    setSavedCourseId(course?.id);
    setSavedSlug(course?.slug);
    setSavedUpdatedAt(course?.updated_at);
    setSaveStatus('idle');
    setSaveError(null);
    setConfirmCloseOpen(false);
    setMobileTab('preview');
    setTabletStructureOpen(false);
    pendingNavigationHashRef.current = null;
    ignoreHashGuardRef.current = false;
    studioUrlRef.current = typeof window !== 'undefined' ? window.location.href : '';
  }, [course, partnerId, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    listQuizzes({ partnerId: partnerId || undefined, includeAll: !partnerId })
      .then((list) => {
        if (active) setAvailableQuizzes(list);
      })
      .catch(() => {
        if (active) setAvailableQuizzes([]);
      });
    return () => {
      active = false;
    };
  }, [isOpen, partnerId]);

  const currentSnapshotJson = useMemo(
    () =>
      JSON.stringify(
        buildCourseStudioSnapshot({
          title,
          excerpt,
          content,
          categoryId,
          categoryName,
          subcategoryName,
          topic,
          difficulty,
          audience,
          estimatedTime,
          featuredImage,
          videoUrl,
          tagsStr,
          relatedQuizIds,
          status,
          chapters,
          keyTerms,
        })
      ),
    [
      title,
      excerpt,
      content,
      categoryId,
      categoryName,
      subcategoryName,
      topic,
      difficulty,
      audience,
      estimatedTime,
      featuredImage,
      videoUrl,
      tagsStr,
      relatedQuizIds,
      status,
      chapters,
      keyTerms,
    ]
  );

  const isDirty = isOpen && savedSnapshotJson !== '' && currentSnapshotJson !== savedSnapshotJson;

  useEffect(() => {
    historyPresentRef.current = history.present;
  }, [history.present]);

  useEffect(() => {
    latestSnapshotJsonRef.current = currentSnapshotJson;
  }, [currentSnapshotJson]);

  const commitSnapshotToHistory = useCallback((nextJson: string) => {
    setHistory((prev) => {
      if (!prev.present || prev.present === nextJson) return prev;
      const nextPast = [...prev.past, prev.present];
      if (nextPast.length > MAX_STUDIO_HISTORY) {
        nextPast.shift();
      }
      return { past: nextPast, present: nextJson, future: [] };
    });
  }, []);

  const flushPendingHistory = useCallback(() => {
    if (debounceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setHasPendingTyping(false);
    const latest = latestSnapshotJsonRef.current;
    if (latest && historyPresentRef.current && latest !== historyPresentRef.current) {
      commitSnapshotToHistory(latest);
    }
  }, [commitSnapshotToHistory]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    if (skipNextHistoryPushRef.current) {
      skipNextHistoryPushRef.current = false;
      return;
    }
    if (!historyPresentRef.current || currentSnapshotJson === historyPresentRef.current) {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      setHasPendingTyping(false);
      return;
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    if (immediateHistoryRef.current) {
      immediateHistoryRef.current = false;
      setHasPendingTyping(false);
      commitSnapshotToHistory(currentSnapshotJson);
      return;
    }

    setHasPendingTyping(true);
    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      setHasPendingTyping(false);
      commitSnapshotToHistory(currentSnapshotJson);
    }, TYPING_DEBOUNCE_MS);
  }, [currentSnapshotJson, isOpen, commitSnapshotToHistory]);

  useEffect(() => {
    if (!isOpen && debounceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      setHasPendingTyping(false);
    }
    return () => {
      if (debounceTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [isOpen]);

  const applySnapshot = useCallback(
    (snapshotJson: string) => {
      try {
        const snap = JSON.parse(snapshotJson) as CourseStudioSnapshot;
        skipNextHistoryPushRef.current = true;
        setTitle(snap.title);
        setExcerpt(snap.excerpt);
        setContent(snap.content);
        setCategoryId(snap.categoryId);
        setCategoryName(snap.categoryName);
        setSubcategoryName(snap.subcategoryName);
        setTopic(snap.topic);
        setDifficulty(snap.difficulty);
        setAudience(snap.audience);
        setEstimatedTime(snap.estimatedTime);
        setFeaturedImage(snap.featuredImage);
        setVideoUrl(snap.videoUrl || '');
        setTagsStr(snap.tags.join(', '));
        setRelatedQuizIds(Array.isArray(snap.relatedQuizIds) ? snap.relatedQuizIds : []);
        setStatus(snap.status);
        const restoredChapters: LearningChapter[] = snap.chapters.map((c) => ({
          id: c.id,
          title: c.title,
          content: c.content,
          summary: c.summary || undefined,
          image_url: c.image_url || undefined,
          estimated_minutes: c.estimated_minutes,
        }));
        setChapters(restoredChapters);
        setKeyTerms(
          snap.keyTerms.map((kt) => ({
            id: kt.id,
            term: kt.term,
            definition: kt.definition,
            explanation: kt.explanation || undefined,
            example: kt.example || undefined,
          }))
        );
        setActiveChapterId((prevId) => {
          if (restoredChapters.some((c) => c.id === prevId)) return prevId;
          return restoredChapters[0]?.id || '';
        });
        setSelectedTarget((prevTarget) => {
          if (prevTarget === 'chapter' && restoredChapters.length === 0) return 'course';
          return prevTarget;
        });
      } catch (err) {
        console.warn('History visszaállítási hiba:', err);
      }
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (saving) return;
    if (debounceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      setHasPendingTyping(false);
      const pendingJson = latestSnapshotJsonRef.current;
      const presentJson = historyPresentRef.current;
      if (presentJson && pendingJson && pendingJson !== presentJson) {
        setHistory((prev) => ({
          past: prev.past,
          present: prev.present,
          future: [pendingJson, ...prev.future],
        }));
        applySnapshot(presentJson);
        return;
      }
    }

    setHistory((prev) => {
      if (prev.past.length === 0 || !prev.present) return prev;
      const previous = prev.past[prev.past.length - 1];
      const nextPast = prev.past.slice(0, -1);
      applySnapshot(previous);
      return {
        past: nextPast,
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }, [saving, applySnapshot]);

  const handleRedo = useCallback(() => {
    if (saving) return;
    if (debounceTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      setHasPendingTyping(false);
    }

    setHistory((prev) => {
      if (prev.future.length === 0 || !prev.present) return prev;
      const next = prev.future[0];
      const nextFuture = prev.future.slice(1);
      const nextPast = [...prev.past, prev.present];
      if (nextPast.length > MAX_STUDIO_HISTORY) {
        nextPast.shift();
      }
      applySnapshot(next);
      return {
        past: nextPast,
        present: next,
        future: nextFuture,
      };
    });
  }, [saving, applySnapshot]);

  const canUndo = !saving && (history.past.length > 0 || hasPendingTyping);
  const canRedo = !saving && history.future.length > 0;

  const requestClose = useCallback(() => {
    if (saving) return;
    if (!isDirty) {
      pendingNavigationHashRef.current = null;
      onClose();
      return;
    }
    setConfirmCloseOpen(true);
  }, [saving, isDirty, onClose]);

  useEffect(() => {
    if (!isOpen || confirmCloseOpen || typeof window === 'undefined') return;
    function handleKeyDown(e: KeyboardEvent) {
      const isMod = e.ctrlKey || e.metaKey;
      if (isMod && !e.altKey) {
        const keyLower = e.key.toLowerCase();
        if (keyLower === 'z') {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
          return;
        }
        if (keyLower === 'y') {
          e.preventDefault();
          handleRedo();
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, confirmCloseOpen, requestClose, handleUndo, handleRedo]);

  useEffect(() => {
    if (!isOpen || !isDirty || typeof window === 'undefined') return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isOpen, isDirty]);

  useEffect(() => {
    if (!isOpen || !isDirty || typeof window === 'undefined') return;
    function handleNavAttempt(e: Event) {
      if (ignoreHashGuardRef.current) return;
      const targetUrl = window.location.href;
      if (targetUrl === studioUrlRef.current) return;
      e.stopImmediatePropagation();
      pendingNavigationHashRef.current = window.location.hash;
      window.history.replaceState(null, '', studioUrlRef.current);
      setConfirmCloseOpen(true);
    }
    window.addEventListener('popstate', handleNavAttempt, true);
    window.addEventListener('hashchange', handleNavAttempt, true);
    return () => {
      window.removeEventListener('popstate', handleNavAttempt, true);
      window.removeEventListener('hashchange', handleNavAttempt, true);
    };
  }, [isOpen, isDirty]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const activeChapter = chapters.find((c) => c.id === activeChapterId) || chapters[0] || null;

  const activeChapterBlocks = activeChapter?.content
    ? parseBlocksFromContent(activeChapter.content).blocks
    : [];

  const reusableImages: ReusableImageItem[] = (() => {
    const map = new Map<string, Set<string>>();
    const addUrl = (rawUrl: string | undefined, sourceLabel: string) => {
      const safe = sanitizeExternalUrl(rawUrl, { allowAutoHttps: true, allowRelative: true });
      if (!safe) return;
      if (!map.has(safe)) {
        map.set(safe, new Set());
      }
      map.get(safe)!.add(sourceLabel);
    };

    addUrl(featuredImage, 'Borítókép');
    chapters.forEach((chap, idx) => {
      addUrl(chap.image_url, `${idx + 1}. fejezet képe`);
      if (chap.content) {
        const blocks = parseBlocksFromContent(chap.content).blocks;
        blocks.forEach((blk) => {
          if (blk.type === 'image') {
            addUrl(blk.imageUrl, `${idx + 1}. fejezet • Kép–szöveg blokk`);
          } else if (blk.type === 'gallery' && Array.isArray(blk.galleryImages)) {
            blk.galleryImages.forEach((gImg) => {
              addUrl(gImg.url, `${idx + 1}. fejezet • Galéria`);
            });
          }
        });
      }
    });
    sessionUploadedImages.forEach((url) => addUrl(url, 'Munkamenetben feltöltve'));

    return Array.from(map.entries()).map(([url, sources]) => ({
      url,
      sources: Array.from(sources),
    }));
  })();

  const reusableVideos: ReusableVideoItem[] = (() => {
    const map = new Map<string, ReusableVideoItem>();
    const addVideo = (raw: string | undefined, sourceLabel: string) => {
      if (!raw?.trim()) return;
      const parsed = parseAndSanitizeVideoInput(raw);
      if (!parsed.isValid || !parsed.embedUrl || !parsed.provider) return;
      const existing = map.get(parsed.embedUrl);
      if (existing) {
        if (!existing.sources.includes(sourceLabel)) {
          existing.sources.push(sourceLabel);
        }
      } else {
        map.set(parsed.embedUrl, {
          rawUrl: raw.trim(),
          embedUrl: parsed.embedUrl,
          provider: parsed.provider,
          sources: [sourceLabel],
        });
      }
    };

    addVideo(videoUrl, 'Tananyag borítóvideó');
    chapters.forEach((chap, idx) => {
      if (chap.content) {
        const blocks = parseBlocksFromContent(chap.content).blocks;
        blocks.forEach((blk) => {
          if (blk.type === 'video') {
            addVideo(blk.videoUrl || blk.videoEmbedCode, `${idx + 1}. fejezet • Videó blokk`);
          }
        });
      }
    });

    return Array.from(map.values());
  })();

  const reusableModels: ReusableModelItem[] = (() => {
    const map = new Map<string, ReusableModelItem>();
    const addModel = (rawUrl: string | undefined, rawTitle: string | undefined, sourceLabel: string) => {
      const trimmed = (rawUrl || '').trim();
      if (!trimmed) return;
      const safe = sanitizeExternalUrl(trimmed, { allowAutoHttps: true, allowRelative: true });
      if (!safe) return;
      const existing = map.get(safe);
      if (existing) {
        if (!existing.sources.includes(sourceLabel)) {
          existing.sources.push(sourceLabel);
        }
        if (!existing.title && rawTitle?.trim()) {
          existing.title = rawTitle.trim();
        }
      } else {
        map.set(safe, {
          url: safe,
          title: rawTitle?.trim() || '',
          sources: [sourceLabel],
        });
      }
    };

    chapters.forEach((chap, idx) => {
      if (chap.content) {
        const blocks = parseBlocksFromContent(chap.content).blocks;
        blocks.forEach((blk) => {
          if (blk.type === 'model_3d') {
            addModel(blk.modelUrl, blk.title, `${idx + 1}. fejezet • 3D modell`);
          }
        });
      }
    });
    sessionUploadedModels.forEach((m) => addModel(m.url, m.title, 'Munkamenetben feltöltve'));

    return Array.from(map.values());
  })();

  const handleAddChapter = () => {
    flushPendingHistory();
    immediateHistoryRef.current = true;
    const newChap: LearningChapter = {
      id: `chap-${Date.now()}`,
      title: `${chapters.length + 1}. Fejezet: Új fejezet címe`,
      summary: '',
      content: '',
      estimated_minutes: 10,
    };
    setChapters([...chapters, newChap]);
    setActiveChapterId(newChap.id);
    setSelectedTarget('chapter');
  };

  const handleRemoveChapter = (id: string) => {
    flushPendingHistory();
    immediateHistoryRef.current = true;
    const remaining = chapters.filter((c) => c.id !== id);
    setChapters(remaining);
    if (activeChapterId === id) {
      if (remaining.length > 0) {
        setActiveChapterId(remaining[0].id);
      } else {
        setActiveChapterId('');
        setSelectedTarget('course');
      }
    }
  };

  const handleMoveChapter = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= chapters.length) return;
    flushPendingHistory();
    immediateHistoryRef.current = true;
    const next = [...chapters];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setChapters(next);
  };

  const handleChapterChange = <K extends keyof LearningChapter>(id: string, field: K, val: LearningChapter[K]) => {
    setChapters(chapters.map((c) => (c.id === id ? { ...c, [field]: val } : c)));
  };

  const handleFeaturedImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeaturedImageUploadError(null);
    setFeaturedImageUploading(true);
    try {
      const uploaded = await uploadLearningImage(file, { partnerId });
      setSessionUploadedImages((prev) => (prev.includes(uploaded.url) ? prev : [...prev, uploaded.url]));
      immediateHistoryRef.current = true;
      setFeaturedImage(uploaded.url);
    } catch (err) {
      setFeaturedImageUploadError(
        err instanceof Error ? err.message : 'A borítókép feltöltése sikertelen.'
      );
    } finally {
      setFeaturedImageUploading(false);
    }
  };

  const handleChapterImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetChapterId = activeChapter?.id;
    if (!file || !targetChapterId) return;

    setChapterImageUploadError(null);
    setChapterImageUploading(true);
    try {
      const uploaded = await uploadLearningImage(file, { partnerId });
      setSessionUploadedImages((prev) => (prev.includes(uploaded.url) ? prev : [...prev, uploaded.url]));
      immediateHistoryRef.current = true;
      setChapters((prev) =>
        prev.map((c) => (c.id === targetChapterId ? { ...c, image_url: uploaded.url } : c))
      );
    } catch (err) {
      setChapterImageUploadError(
        err instanceof Error ? err.message : 'A fejezetkép feltöltése sikertelen.'
      );
    } finally {
      setChapterImageUploading(false);
    }
  };

  const updateActiveChapterBlocks = (
    chapterId: string,
    updater: (prevBlocks: ContentBlock[]) => ContentBlock[],
    isStructural = false
  ) => {
    if (isStructural) {
      flushPendingHistory();
      immediateHistoryRef.current = true;
    }
    setChapters((prev) =>
      prev.map((c) => {
        if (c.id !== chapterId) return c;
        const parsed = parseBlocksFromContent(c.content || '').blocks;
        const nextBlocks = updater(parsed);
        const nextContent =
          nextBlocks.length === 0 ? '' : serializeCourseBlocks(nextBlocks);
        return { ...c, content: nextContent };
      })
    );
  };

  const handleAddCourseBlock = (
    blockType: 'text' | 'image' | 'image_hotspot' | 'model_3d' | 'video' | 'highlight' | 'checklist' | 'warning'
  ) => {
    if (!activeChapter) return;
    const chapterId = activeChapter.id;
    updateActiveChapterBlocks(
      chapterId,
      (existing) => {
        const base: ContentBlock[] = [...existing];
        if (base.length === 0 && activeChapter.content.trim()) {
          base.push({
            id: `blk-text-${Date.now()}`,
            type: 'text',
            content: activeChapter.content.trim(),
          });
        }
        const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        if (blockType === 'model_3d') {
          base.push({
            id: `blk-3d-${suffix}`,
            type: 'model_3d',
            modelUrl: '',
            modelFormat: 'glb',
            title: '',
            description: '',
            posterUrl: '',
            cameraControls: true,
            autoRotate: false,
          });
        } else if (blockType === 'image_hotspot') {
          base.push({
            id: `blk-hotspot-${suffix}`,
            type: 'image_hotspot',
            imageUrl: '',
            imageAlt: '',
            imageCaption: '',
            hotspots: [],
          });
        } else if (blockType === 'image') {
          base.push({
            id: `blk-img-${suffix}`,
            type: 'image',
            imageUrl: '',
            imageAlt: '',
            imageCaption: '',
            imageSource: '',
            imageSourceUrl: '',
            imageWidth: 'medium',
            imageAlign: 'left',
            content: '',
          });
        } else if (blockType === 'video') {
          base.push({
            id: `blk-vid-${suffix}`,
            type: 'video',
            videoUrl: '',
            videoEmbedCode: '',
            videoProvider: 'youtube',
            videoTitle: '',
            videoDescription: '',
            videoWidth: 'normal',
            videoAlign: 'center',
          });
        } else if (blockType === 'highlight') {
          base.push({
            id: `blk-hl-${suffix}`,
            type: 'highlight',
            highlightType: 'Szakmai tipp',
            highlightTitle: 'Gyakorlati feladat',
            content: '',
          });
        } else if (blockType === 'checklist') {
          base.push({
            id: `blk-chk-${suffix}`,
            type: 'checklist',
            checkItems: [
              { id: `ci-${suffix}-1`, text: '1. lépés: Szükséges eszközök és anyagok előkészítése' },
              { id: `ci-${suffix}-2`, text: '2. lépés: Munkafolyamat elvégzése és ellenőrzése' },
            ],
          });
        } else if (blockType === 'warning') {
          base.push({
            id: `blk-warn-${suffix}`,
            type: 'warning',
            warningType: 'safety',
            content: '',
          });
        } else {
          base.push({
            id: `blk-text-${suffix}`,
            type: 'text',
            content: '',
          });
        }
        return base;
      },
      true
    );
  };

  const handleUpdateCourseBlock = (
    blockId: string,
    patch: Partial<ContentBlock>,
    isStructural = false
  ) => {
    if (!activeChapter) return;
    updateActiveChapterBlocks(
      activeChapter.id,
      (blocks) => blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
      isStructural
    );
  };

  const handleMoveCourseBlock = (index: number, direction: -1 | 1) => {
    if (!activeChapter) return;
    updateActiveChapterBlocks(
      activeChapter.id,
      (blocks) => {
        const targetIndex = index + direction;
        if (targetIndex < 0 || targetIndex >= blocks.length) return blocks;
        const next = [...blocks];
        const [moved] = next.splice(index, 1);
        next.splice(targetIndex, 0, moved);
        return next;
      },
      true
    );
  };

  const handleRemoveCourseBlock = (blockId: string) => {
    if (!activeChapter) return;
    updateActiveChapterBlocks(
      activeChapter.id,
      (blocks) => blocks.filter((b) => b.id !== blockId),
      true
    );
  };

  const handleBlock3dModelUpload = async (
    blockId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetChapterId = activeChapter?.id;
    if (!file || !targetChapterId) return;

    setBlockUploadErrors((prev) => {
      const next = { ...prev };
      delete next[blockId];
      return next;
    });
    setBlockUploadingId(blockId);

    try {
      const uploaded = await uploadLearning3dModel(file, { partnerId });
      immediateHistoryRef.current = true;
      setSessionUploadedModels((prev) =>
        prev.some((m) => m.url === uploaded.url)
          ? prev
          : [...prev, { url: uploaded.url, title: file.name }],
      );
      setChapters((prev) =>
        prev.map((c) => {
          if (c.id !== targetChapterId) return c;
          const blocks = parseBlocksFromContent(c.content || '').blocks;
          const nextBlocks = blocks.map((b) =>
            b.id === blockId
              ? { ...b, modelUrl: uploaded.url, modelFormat: 'glb' as const }
              : b
          );
          return { ...c, content: serializeCourseBlocks(nextBlocks) };
        })
      );
    } catch (err) {
      setBlockUploadErrors((prev) => ({
        ...prev,
        [blockId]: err instanceof Error ? err.message : 'A 3D modell feltöltése sikertelen.',
      }));
    } finally {
      setBlockUploadingId((prev) => (prev === blockId ? null : prev));
    }
  };

  const handleBlockImageUpload = async (
    blockId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const targetChapterId = activeChapter?.id;
    if (!file || !targetChapterId) return;

    setBlockUploadErrors((prev) => {
      const next = { ...prev };
      delete next[blockId];
      return next;
    });
    setBlockUploadingId(blockId);

    try {
      const uploaded = await uploadLearningImage(file, { partnerId });
      setSessionUploadedImages((prev) => (prev.includes(uploaded.url) ? prev : [...prev, uploaded.url]));
      immediateHistoryRef.current = true;
      setChapters((prev) =>
        prev.map((c) => {
          if (c.id !== targetChapterId) return c;
          const blocks = parseBlocksFromContent(c.content || '').blocks;
          const nextBlocks = blocks.map((b) =>
            b.id === blockId ? { ...b, imageUrl: uploaded.url } : b
          );
          return { ...c, content: serializeCourseBlocks(nextBlocks) };
        })
      );
    } catch (err) {
      setBlockUploadErrors((prev) => ({
        ...prev,
        [blockId]: err instanceof Error ? err.message : 'A kép feltöltése sikertelen.',
      }));
    } finally {
      setBlockUploadingId((curr) => (curr === blockId ? null : curr));
    }
  };

  const handleSelectReusableImage = (url: string) => {
    if (!mediaPickerTarget) return;
    flushPendingHistory();
    immediateHistoryRef.current = true;
    if (mediaPickerTarget.kind === 'featured') {
      setFeaturedImageUploadError(null);
      setFeaturedImage(url);
    } else if (mediaPickerTarget.kind === 'chapter') {
      setChapterImageUploadError(null);
      setChapters((prev) =>
        prev.map((c) => (c.id === mediaPickerTarget.chapterId ? { ...c, image_url: url } : c))
      );
    } else if (mediaPickerTarget.kind === 'block') {
      const { chapterId, blockId } = mediaPickerTarget;
      setBlockUploadErrors((prev) => {
        const next = { ...prev };
        delete next[blockId];
        return next;
      });
      setChapters((prev) =>
        prev.map((c) => {
          if (c.id !== chapterId) return c;
          const blocks = parseBlocksFromContent(c.content || '').blocks;
          const nextBlocks = blocks.map((b) => (b.id === blockId ? { ...b, imageUrl: url } : b));
          return { ...c, content: serializeCourseBlocks(nextBlocks) };
        })
      );
    }
    setMediaPickerTarget(null);
  };

  const handleSelectReusableVideo = (item: ReusableVideoItem) => {
    if (!videoPickerTarget) return;
    flushPendingHistory();
    immediateHistoryRef.current = true;
    if (videoPickerTarget.kind === 'course') {
      setVideoUrl(item.rawUrl);
    } else if (videoPickerTarget.kind === 'block') {
      const { chapterId, blockId } = videoPickerTarget;
      setChapters((prev) =>
        prev.map((c) => {
          if (c.id !== chapterId) return c;
          const blocks = parseBlocksFromContent(c.content || '').blocks;
          const nextBlocks = blocks.map((b) =>
            b.id === blockId
              ? {
                  ...b,
                  videoUrl: item.rawUrl,
                  videoEmbedCode: item.rawUrl,
                  videoProvider: item.provider,
                }
              : b
          );
          return { ...c, content: serializeCourseBlocks(nextBlocks) };
        })
      );
    }
    setVideoPickerTarget(null);
  };

  const handleSelectReusableModel = (item: ReusableModelItem) => {
    if (!modelPickerTarget) return;
    flushPendingHistory();
    immediateHistoryRef.current = true;
    const { chapterId, blockId } = modelPickerTarget;
    setChapters((prev) =>
      prev.map((c) => {
        if (c.id !== chapterId) return c;
        const blocks = parseBlocksFromContent(c.content || '').blocks;
        const nextBlocks = blocks.map((b) =>
          b.id === blockId
            ? {
                ...b,
                modelUrl: item.url,
                modelFormat: 'glb' as const,
                ...( !b.title?.trim() && item.title ? { title: item.title } : {} ),
              }
            : b
        );
        return { ...c, content: serializeCourseBlocks(nextBlocks) };
      })
    );
    setModelPickerTarget(null);
  };

  const handleAddKeyTerm = () => {
    flushPendingHistory();
    immediateHistoryRef.current = true;
    const newTerm: KeyTermItem = {
      id: `kt-${Date.now()}`,
      term: 'Új Fogalom',
      definition: 'Fogalom leírása...',
    };
    setKeyTerms([...keyTerms, newTerm]);
  };

  const handleRemoveKeyTerm = (id: string) => {
    flushPendingHistory();
    immediateHistoryRef.current = true;
    setKeyTerms(keyTerms.filter((k) => k.id !== id));
  };

  const handleKeyTermChange = (id: string, field: keyof KeyTermItem, val: string) => {
    setKeyTerms(keyTerms.map((k) => (k.id === id ? { ...k, [field]: val } : k)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !excerpt.trim()) {
      setSelectedTarget('course');
      setMobileTab('properties');
      return;
    }
    flushPendingHistory();

    try {
      setSaving(true);
      setSaveStatus('saving');
      setSaveError(null);
      const tags = tagsStr.split(',').map((t) => t.trim()).filter(Boolean);
      const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9áéíóöőúüű]+/g, '-')
        .replace(/^-|-$/g, '');

      const saved = await saveCourse({
        id: savedCourseId,
        title: title.trim(),
        slug: savedSlug || slug,
        excerpt: excerpt.trim(),
        content: content.trim(),
        category_id: categoryId,
        category_name: categoryName,
        subcategory_name: subcategoryName.trim() || undefined,
        topic: topic.trim(),
        difficulty,
        audience,
        estimated_time_minutes: estimatedTime,
        featured_image: featuredImage.trim(),
        video_url: videoUrl.trim() || undefined,
        tags,
        related_quiz_ids: relatedQuizIds,
        chapters,
        key_terms: keyTerms,
        status,
        updated_at: savedUpdatedAt,
        partner_id: partnerId || course?.partner_id || null,
        partner_name: partnerName || course?.partner_name || null,
      });

      setSavedCourseId(saved.id);
      setSavedSlug(saved.slug);
      setSavedUpdatedAt(saved.updated_at);
      setSavedSnapshotJson(currentSnapshotJson);
      setSaveStatus('success');
      onSaved();
    } catch (e) {
      console.warn('Hiba a tananyag mentésekor:', e);
      setSaveStatus('error');
      setSaveError(e instanceof Error && e.message ? e.message : 'A mentés nem sikerült. Próbáld újra.');
    } finally {
      setSaving(false);
    }
  };

  const studioMarkup = (
    <div
      style={{ backgroundColor: isPartnerContext ? '#020617' : '#0a0a0a', color: textColor }}
      className="fixed inset-0 z-[1100] flex flex-col w-full h-[100dvh] overflow-hidden"
    >
      <div
        style={{ backgroundColor: isPartnerContext ? '#020617' : cardBg }}
        className="flex flex-col flex-1 min-h-0"
      >
      <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
        {/* TOP STUDIO TOOLBAR */}
        <header
          style={{ backgroundColor: isPartnerContext ? '#0f172a' : '#111827', borderColor: cardBorder }}
          className="min-h-14 lg:h-14 shrink-0 border-b px-3 sm:px-5 py-2 lg:py-0 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 sm:gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1 lg:flex-initial">
            <button
              type="button"
              onClick={requestClose}
              disabled={saving}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-focus-ring inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold hover:opacity-90 cursor-pointer shrink-0"
              title="Bezárás"
            >
              <ArrowLeft size={15} />
              <span className="hidden sm:inline">Vissza</span>
            </button>

            <button
              type="button"
              onClick={() => setTabletStructureOpen((prev) => !prev)}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="hidden md:inline-flex lg:hidden items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer shrink-0"
              title="Tartalomszerkezet"
            >
              <PanelLeft size={15} />
              <span>Szerkezet</span>
            </button>

            <BookOpen size={18} style={{ color: badgeTextColor }} className="shrink-0 hidden sm:block" />

            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-black truncate" style={{ color: textColor }}>
                {title.trim() || (course ? 'Tananyag Szerkesztése' : 'Új Tananyag Létrehozása')}
              </div>
              <div className="flex items-center gap-2 text-[10px] font-semibold" style={{ color: mutedTextColor }}>
                <span>{STATUS_LABELS[status] || status}</span>
                {partnerName && <span className="truncate">• {partnerName}</span>}
              </div>
            </div>
          </div>

          {/* PREVIEW MODE & VIEWPORT CONTROLS */}
          <div
            style={{ borderColor: cardBorder }}
            className="hidden md:flex items-center gap-2 shrink-0 order-3 lg:order-2 w-full lg:w-auto justify-center border-t lg:border-t-0 pt-2 lg:pt-0"
          >
            <div
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
              className="inline-flex items-center rounded-xl border p-0.5"
            >
              <button
                type="button"
                onClick={() => setPreviewMode('editor')}
                style={{
                  backgroundColor: previewMode === 'editor' ? cardHighlight : 'transparent',
                  color: previewMode === 'editor' ? highlightTextColor : mutedTextColor,
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
              >
                <Edit3 size={12} />
                <span>Szerkesztői</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('student')}
                style={{
                  backgroundColor: previewMode === 'student' ? cardHighlight : 'transparent',
                  color: previewMode === 'student' ? highlightTextColor : mutedTextColor,
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
              >
                <Eye size={12} />
                <span>Tanulói nézet</span>
              </button>
            </div>

            <div
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
              className="inline-flex items-center rounded-xl border p-0.5"
            >
              <button
                type="button"
                onClick={() => setPreviewWidth('desktop')}
                style={{
                  backgroundColor: previewWidth === 'desktop' ? cardHighlight : 'transparent',
                  color: previewWidth === 'desktop' ? highlightTextColor : mutedTextColor,
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                title="Asztali előnézet"
              >
                <Monitor size={12} />
                <span className="hidden xl:inline">Asztali</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewWidth('mobile')}
                style={{
                  backgroundColor: previewWidth === 'mobile' ? cardHighlight : 'transparent',
                  color: previewWidth === 'mobile' ? highlightTextColor : mutedTextColor,
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                title="Mobil előnézet (390 px)"
              >
                <Smartphone size={12} />
                <span className="hidden xl:inline">390 px</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 order-2 lg:order-3">
            <div
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
              className="inline-flex items-center rounded-xl border p-0.5"
            >
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo}
                style={{ color: textColor }}
                className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                title="Visszavonás (Ctrl+Z)"
                aria-label="Visszavonás"
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                onClick={handleRedo}
                disabled={!canRedo}
                style={{ color: textColor }}
                className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                title="Újra (Ctrl+Shift+Z)"
                aria-label="Újra"
              >
                <Redo2 size={14} />
              </button>
            </div>

            {saving || saveStatus === 'saving' ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold rounded-xl">
                <span className="w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin shrink-0" />
                Mentés folyamatban...
              </span>
            ) : saveStatus === 'error' ? (
              <span
                title={saveError || 'Mentési hiba'}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold rounded-xl"
              >
                <AlertCircle size={14} />
                Mentési hiba
              </span>
            ) : isDirty ? (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-bold rounded-xl">
                Nem mentett módosítások
              </span>
            ) : (
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold rounded-xl">
                <CheckCircle2 size={14} />
                Mentve
              </span>
            )}

            <button
              type="button"
              onClick={requestClose}
              disabled={saving}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="hidden sm:inline-flex et-admin-btn-secondary et-focus-ring px-3.5 py-1.5 border text-xs"
            >
              Mégse
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
              className="et-admin-btn-primary et-focus-ring px-4 py-1.5 shadow-md text-xs font-extrabold cursor-pointer"
            >
              {saving ? 'Mentés...' : 'Tananyag Mentése'}
            </button>
          </div>
        </header>

        {saveStatus === 'error' && saveError && (
          <div className="bg-red-950/90 border-b border-red-500/40 px-4 py-2 text-xs text-red-200 font-semibold flex items-center justify-between gap-2 shrink-0">
            <span className="flex items-center gap-2">
              <AlertCircle size={14} className="text-red-400 shrink-0" />
              {saveError}
            </span>
            <button
              type="button"
              onClick={() => setSaveStatus('idle')}
              className="text-red-300 hover:text-white text-[11px] font-bold cursor-pointer"
            >
              Bezárás
            </button>
          </div>
        )}

        {/* MOBILE TABS */}
        <div
          style={{ backgroundColor: headerBg, borderColor: cardBorder }}
          className="md:hidden grid grid-cols-3 border-b shrink-0"
        >
          {[
            { id: 'structure' as const, label: 'Szerkezet', icon: Layers },
            { id: 'preview' as const, label: 'Előnézet', icon: Eye },
            { id: 'properties' as const, label: 'Beállítások', icon: Sliders },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMobileTab(tab.id)}
                style={{
                  color: active ? badgeTextColor : mutedTextColor,
                  borderBottomColor: active ? cardHighlight : 'transparent',
                }}
                className="flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold border-b-2 transition-colors cursor-pointer"
              >
                <Icon size={14} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* 3-COLUMN STUDIO WORKSPACE */}
        <div className="flex-1 min-h-0 flex relative overflow-hidden">
          {/* LEFT PANEL: STRUCTURE NAVIGATION */}
          <aside
            style={{ backgroundColor: headerBg, borderColor: cardBorder }}
            className={`${
              mobileTab === 'structure' ? 'flex w-full' : 'hidden'
            } ${
              tabletStructureOpen ? 'md:flex md:absolute md:inset-y-0 md:left-0 md:z-20 md:w-72 md:shadow-2xl' : 'md:hidden'
            } lg:static lg:flex lg:w-72 shrink-0 border-r flex-col min-h-0`}
          >
            <div className="p-3 border-b flex items-center justify-between" style={{ borderColor: cardBorder }}>
              <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: mutedTextColor }}>
                Tartalomszerkezet
              </span>
              <button
                type="button"
                onClick={() => setTabletStructureOpen(false)}
                style={{ color: mutedTextColor }}
                className="hidden md:inline-flex lg:hidden p-1 rounded-lg hover:bg-white/10"
              >
                <X size={14} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              <button
                type="button"
                onClick={() => {
                  setSelectedTarget('course');
                  setMobileTab('properties');
                  setTabletStructureOpen(false);
                }}
                style={{
                  backgroundColor: selectedTarget === 'course' ? innerCardBg : 'transparent',
                  borderColor: selectedTarget === 'course' ? cardHighlight : cardBorder,
                  color: textColor,
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl border text-xs font-extrabold flex items-center gap-2 cursor-pointer"
              >
                <BookOpen size={15} style={{ color: badgeTextColor }} />
                <span className="truncate">Tananyag alapadatai</span>
              </button>

              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: mutedTextColor }}>
                    Fejezetek ({chapters.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleAddChapter}
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold cursor-pointer"
                  >
                    <Plus size={12} /> Új
                  </button>
                </div>

                <div className="space-y-1.5">
                  {chapters.map((chap, idx) => {
                    const isSelected = selectedTarget === 'chapter' && activeChapter?.id === chap.id;
                    return (
                      <div
                        key={chap.id}
                        style={{
                          backgroundColor: isSelected ? innerCardBg : 'transparent',
                          borderColor: isSelected ? cardHighlight : cardBorder,
                        }}
                        className="rounded-xl border p-2 flex items-center justify-between gap-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setActiveChapterId(chap.id);
                            setSelectedTarget('chapter');
                            setTabletStructureOpen(false);
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                        >
                          <span
                            style={{ backgroundColor: isSelected ? cardHighlight : innerCardBg, color: isSelected ? highlightTextColor : textColor }}
                            className="w-5 h-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0"
                          >
                            {idx + 1}
                          </span>
                          <span className="text-xs font-bold truncate" style={{ color: textColor }}>
                            {chap.title || `${idx + 1}. Fejezet`}
                          </span>
                        </button>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMoveChapter(idx, -1)}
                            disabled={idx === 0}
                            style={{ color: mutedTextColor }}
                            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            title="Feljebb"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveChapter(idx, 1)}
                            disabled={idx === chapters.length - 1}
                            style={{ color: mutedTextColor }}
                            className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            title="Lejjebb"
                          >
                            <ArrowDown size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveChapter(chap.id)}
                            className="p-1 rounded text-red-400 hover:text-red-300 hover:bg-red-500/10 cursor-pointer"
                            title="Fejezet törlése"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedTarget('key_terms');
                  setMobileTab('properties');
                  setTabletStructureOpen(false);
                }}
                style={{
                  backgroundColor: selectedTarget === 'key_terms' ? innerCardBg : 'transparent',
                  borderColor: selectedTarget === 'key_terms' ? cardHighlight : cardBorder,
                  color: textColor,
                }}
                className="w-full text-left px-3 py-2.5 rounded-xl border text-xs font-extrabold flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <Sparkles size={15} style={{ color: badgeTextColor }} />
                  <span>Fontos fogalmak</span>
                </span>
                <span className="text-[11px] font-bold" style={{ color: mutedTextColor }}>
                  {keyTerms.length}
                </span>
              </button>
            </div>
          </aside>

          {/* CENTER PANEL: LIVE STUDENT PREVIEW */}
          <main
            className={`${
              mobileTab === 'preview' ? 'flex' : 'hidden'
            } md:flex flex-1 min-w-0 min-h-0 bg-slate-200 text-[#1e293b] overflow-y-auto p-3 sm:p-5 lg:p-6 justify-center`}
          >
            <div
              className={`${
                previewWidth === 'mobile'
                  ? 'w-[390px] max-w-full rounded-[28px] border-4 border-slate-800 shadow-2xl overflow-hidden self-start'
                  : 'w-full max-w-5xl rounded-2xl shadow-sm overflow-hidden self-start'
              } bg-[#f8fafc] text-[#1e293b] transition-all`}
            >
              {/* Student Top Banner Header */}
              <div
                onClick={previewMode === 'editor' ? () => setSelectedTarget('course') : undefined}
                className={`bg-primary text-white border-b border-primary-700 ${
                  previewWidth === 'mobile' ? 'py-5 px-4' : 'py-7 px-6 sm:px-8'
                } ${
                  previewMode === 'editor'
                    ? `cursor-pointer transition-all ${
                        selectedTarget === 'course' ? 'ring-2 ring-inset ring-accent' : 'hover:brightness-105'
                      }`
                    : ''
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 text-[11px] text-gray-400 flex-wrap">
                    <span>Tanulási Központ</span>
                    <span>›</span>
                    <span className="text-gray-200 font-medium truncate">{title.trim() || 'Tananyag címe'}</span>
                  </div>

                  <h1
                    className={`${
                      previewWidth === 'mobile' ? 'text-xl' : 'text-2xl sm:text-3xl'
                    } font-black text-white tracking-tight leading-tight`}
                  >
                    {title.trim() || 'Tananyag címe'}
                  </h1>

                  <p className="text-gray-300 text-xs sm:text-sm leading-relaxed">
                    {excerpt.trim() || 'Rövid összefoglaló (kivonat)...'}
                  </p>

                  <div className="flex items-center gap-3 text-[11px] text-gray-300 pt-1 flex-wrap font-semibold">
                    <span className="flex items-center gap-1">
                      <Clock size={13} className="text-accent" /> {estimatedTime} perc tanulási idő
                    </span>
                    {categoryName && (
                      <>
                        <span>•</span>
                        <span>{categoryName}</span>
                      </>
                    )}
                    {(partnerName || course?.partner_name) && (
                      <>
                        <span>•</span>
                        <span className="text-accent font-bold">Partner: {partnerName || course?.partner_name}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Student Main Content Container */}
              <div className={previewWidth === 'mobile' ? 'p-4 space-y-4' : 'p-6 sm:p-8 space-y-6'}>
                {/* Course Cover Video Preview (LearningCourse.video_url) */}
                {(() => {
                  const parsedCourseVideo = parseAndSanitizeVideoInput(videoUrl);
                  if (!parsedCourseVideo.isValid || !parsedCourseVideo.embedUrl) return null;
                  return (
                    <div
                      onClick={previewMode === 'editor' ? () => setSelectedTarget('course') : undefined}
                      className={`bg-white rounded-3xl border border-gray-200 ${
                        previewWidth === 'mobile' ? 'p-3.5 space-y-2.5' : 'p-5 space-y-3'
                      } shadow-sm ${
                        previewMode === 'editor'
                          ? `cursor-pointer transition-all ${
                              selectedTarget === 'course' ? 'ring-2 ring-accent/70' : 'hover:border-gray-300'
                            }`
                          : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-black text-gray-800 uppercase tracking-wider">
                        <Video size={14} className="text-accent" />
                        <span>Tananyag bemutató videó</span>
                      </div>
                      <div className="aspect-video w-full rounded-2xl overflow-hidden border border-gray-200 bg-black">
                        <iframe
                          src={parsedCourseVideo.embedUrl}
                          title={title.trim() || 'Tananyag bemutató videó'}
                          loading="lazy"
                          className="w-full h-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    </div>
                  );
                })()}

                {/* Learning Objectives Preview (LearningCourse.content) */}
                {content.trim() && (
                  <div
                    onClick={previewMode === 'editor' ? () => setSelectedTarget('course') : undefined}
                    className={`bg-sky-50/70 border border-sky-200 rounded-3xl ${
                      previewWidth === 'mobile' ? 'p-4 space-y-2' : 'p-6 space-y-3'
                    } ${
                      previewMode === 'editor'
                        ? `cursor-pointer transition-all ${
                            selectedTarget === 'course' ? 'ring-2 ring-accent/70' : 'hover:border-sky-300'
                          }`
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-black text-sky-900 uppercase tracking-wider">
                      <Target size={15} className="text-sky-600" />
                      <span>Tanulási célok • Mit fogsz megtanulni?</span>
                    </div>
                    <ArticleContentRenderer
                      content={content}
                      forceMobileLayout={previewWidth === 'mobile'}
                    />
                  </div>
                )}

                {/* Mobile / Compact Chapter Switcher inside Preview */}
                {chapters.length > 0 && (
                  <div className="bg-white rounded-2xl border border-gray-200 p-3 shadow-2xs space-y-2">
                    <div className="text-[11px] font-black text-gray-500 uppercase tracking-wider flex items-center gap-1.5">
                      <BookOpen size={13} className="text-accent" /> Tartalomjegyzék ({chapters.length} fejezet)
                    </div>
                    <div className={previewWidth === 'mobile' ? 'space-y-1.5' : 'flex flex-wrap gap-1.5'}>
                      {chapters.map((chap, idx) => {
                        const isActive = activeChapter?.id === chap.id;
                        return (
                          <button
                            key={chap.id}
                            type="button"
                            onClick={() => {
                              setActiveChapterId(chap.id);
                              if (previewMode === 'editor') setSelectedTarget('chapter');
                            }}
                            className={`${
                              previewWidth === 'mobile' ? 'w-full justify-start' : ''
                            } px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 border cursor-pointer ${
                              isActive
                                ? 'bg-primary text-white border-primary shadow-xs'
                                : 'bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100'
                            }`}
                          >
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                                isActive ? 'bg-accent text-white' : 'bg-gray-200 text-gray-700'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <span className="truncate">{chap.title || `${idx + 1}. Fejezet`}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Active Chapter Student Card */}
                {activeChapter ? (
                  <div
                    onClick={previewMode === 'editor' ? () => setSelectedTarget('chapter') : undefined}
                    className={`bg-white rounded-3xl border border-gray-200 ${
                      previewWidth === 'mobile' ? 'p-4 space-y-5' : 'p-6 sm:p-8 space-y-6'
                    } shadow-sm ${
                      previewMode === 'editor'
                        ? `cursor-pointer transition-all ${
                            selectedTarget === 'chapter' ? 'ring-2 ring-accent/70' : 'hover:border-gray-300'
                          }`
                        : ''
                    }`}
                  >
                    <div className="border-b border-gray-100 pb-4">
                      {previewMode === 'editor' && (
                        <span className="inline-block text-[10px] font-bold text-accent bg-primary px-2.5 py-0.5 rounded-full uppercase tracking-wider mb-2">
                          Szerkesztői előnézet • {activeChapter.estimated_minutes ?? 10} perc
                        </span>
                      )}
                      <h2
                        className={`${
                          previewWidth === 'mobile' ? 'text-xl' : 'text-2xl sm:text-3xl'
                        } font-black text-gray-900`}
                      >
                        {activeChapter.title || 'Fejezet címe'}
                      </h2>
                      {activeChapter.summary && (
                        <p className="text-xs sm:text-sm text-gray-600 mt-2">{activeChapter.summary}</p>
                      )}
                    </div>

                    {activeChapter.image_url &&
                      sanitizeExternalUrl(activeChapter.image_url, { allowAutoHttps: true, allowRelative: true }) && (
                        <div className="rounded-2xl overflow-hidden border border-gray-200 bg-gray-50">
                          <img
                            src={sanitizeExternalUrl(activeChapter.image_url, { allowAutoHttps: true, allowRelative: true }) || ''}
                            alt={activeChapter.title}
                            className="w-full h-auto max-h-80 object-cover"
                          />
                        </div>
                      )}

                    <ArticleContentRenderer
                      content={activeChapter.content || ''}
                      emptyText="A fejezet tartalma hamarosan elérhető..."
                      forceMobileLayout={previewWidth === 'mobile'}
                    />
                  </div>
                ) : (
                  <div className="bg-white rounded-3xl border border-gray-200 p-8 text-center text-xs text-gray-500">
                    Adj hozzá legalább egy fejezetet a bal oldali panelen.
                  </div>
                )}

                {/* End-of-Course Structured Summary Preview (shown on last chapter) */}
                {activeChapter &&
                  chapters.length > 0 &&
                  chapters[chapters.length - 1]?.id === activeChapter.id && (
                    <div
                      className={`bg-emerald-50/60 border border-emerald-200 rounded-3xl ${
                        previewWidth === 'mobile' ? 'p-4 space-y-3' : 'p-6 space-y-4'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-black text-emerald-950 uppercase tracking-wider">
                        <Award size={16} className="text-emerald-600" />
                        <span>Tananyag végi összefoglaló</span>
                      </div>
                      {chapters.some((c) => c.summary?.trim()) && (
                        <ul className="space-y-1.5 text-xs text-emerald-950/90">
                          {chapters.map((c, idx) =>
                            c.summary?.trim() ? (
                              <li key={c.id} className="flex items-start gap-2">
                                <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                                <span>
                                  <strong>{idx + 1}. {c.title}:</strong> {c.summary}
                                </span>
                              </li>
                            ) : null
                          )}
                        </ul>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-emerald-200/70 text-[11px] text-emerald-900 font-semibold">
                        <span>
                          Kulcsfogalmak: {keyTerms.length} db • Fejezetek: {chapters.length} db
                        </span>
                        {relatedQuizIds.length > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold">
                            Tudásellenőrző kvíz kapcsolva ({relatedQuizIds.length})
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                {/* Key Terms Student Card */}
                {keyTerms.length > 0 && (
                  <div
                    onClick={previewMode === 'editor' ? () => setSelectedTarget('key_terms') : undefined}
                    className={`bg-amber-50/60 border-2 border-amber-200 rounded-3xl ${
                      previewWidth === 'mobile' ? 'p-4 space-y-3' : 'p-6 space-y-4'
                    } ${
                      previewMode === 'editor'
                        ? `cursor-pointer transition-all ${
                            selectedTarget === 'key_terms' ? 'ring-2 ring-amber-500' : ''
                          }`
                        : ''
                    }`}
                  >
                    <h4 className="text-xs sm:text-sm font-black text-amber-950 uppercase tracking-wider flex items-center gap-2">
                      <Bookmark size={16} className="text-amber-600" /> Fontos Fogalmak ({keyTerms.length})
                    </h4>
                    <div className={previewWidth === 'mobile' ? 'grid grid-cols-1 gap-3' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
                      {keyTerms.map((term) => (
                        <div key={term.id} className="bg-white rounded-2xl p-4 border border-amber-200 space-y-1.5 shadow-2xs">
                          <h5 className="text-sm font-bold text-gray-900">{term.term}</h5>
                          <p className="text-xs text-gray-600 font-medium leading-relaxed">{term.definition}</p>
                          {term.example && (
                            <p className="text-[11px] text-amber-900 bg-amber-50 p-2 rounded-lg font-medium">
                              💡 {term.example}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </main>

          {/* RIGHT PANEL: CONTEXTUAL PROPERTIES */}
          <aside
            style={{ backgroundColor: cardBg, borderColor: cardBorder }}
            className={`${
              mobileTab === 'properties' ? 'flex w-full' : 'hidden'
            } md:flex md:w-80 xl:w-96 shrink-0 border-l flex-col min-h-0`}
          >
            <div className="p-3 border-b flex items-center justify-between" style={{ borderColor: cardBorder }}>
              <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: badgeTextColor }}>
                {selectedTarget === 'course'
                  ? 'Tananyag beállításai'
                  : selectedTarget === 'chapter'
                  ? 'Fejezet szerkesztése'
                  : 'Fontos fogalmak'}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {selectedTarget === 'course' && (
                <>
                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Tananyag Címe *
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input w-full px-3 py-2 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Rövid Összefoglaló (Excerpt) *
                    </label>
                    <textarea
                      required
                      rows={3}
                      value={excerpt}
                      onChange={(e) => setExcerpt(e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input w-full p-2.5 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-bold" style={{ color: mutedTextColor }}>
                        Tanulási célok és bevezető (Mit fog megtanulni?)
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          flushPendingHistory();
                          immediateHistoryRef.current = true;
                          const template = [
                            '- **Mit fogsz megtanulni:** ',
                            '- **Elsajátított ismeretek:** ',
                            '- **Gyakorlati feladat:** ',
                            '- **Elvárt kompetencia:** ',
                          ].join('\n');
                          setContent((prev) => (prev.trim() ? `${prev.trim()}\n\n${template}` : template));
                        }}
                        className="text-[11px] font-bold px-2 py-0.5 rounded-lg cursor-pointer"
                        style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                      >
                        + Célok sablon
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      placeholder="Rövid, mérhető tanulási célok és elvárt kompetenciák (Markdown támogatott)..."
                      value={content}
                      onChange={(e) => setContent(e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input w-full p-2.5 text-xs font-medium leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                        Kategória
                      </label>
                      <input
                        type="text"
                        value={categoryName}
                        onChange={(e) => setCategoryName(e.target.value)}
                        style={fieldStyle}
                        className="et-admin-input w-full px-3 py-2 text-xs font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                        Alkategória
                      </label>
                      <input
                        type="text"
                        value={subcategoryName}
                        onChange={(e) => setSubcategoryName(e.target.value)}
                        style={fieldStyle}
                        className="et-admin-input w-full px-3 py-2 text-xs font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Témakör
                    </label>
                    <input
                      type="text"
                      value={topic}
                      onChange={(e) => setTopic(e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input w-full px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                        Nehézségi Szint
                      </label>
                      <select
                        value={difficulty}
                        onChange={(e) => setDifficulty(e.target.value as CourseDifficulty)}
                        style={fieldStyle}
                        className="et-admin-input w-full px-3 py-2 text-xs font-bold cursor-pointer"
                      >
                        <option value="beginner" style={{ backgroundColor: cardBg, color: textColor }}>Kezdő</option>
                        <option value="intermediate" style={{ backgroundColor: cardBg, color: textColor }}>Középhaladó</option>
                        <option value="advanced" style={{ backgroundColor: cardBg, color: textColor }}>Haladó</option>
                        <option value="professional" style={{ backgroundColor: cardBg, color: textColor }}>Szakmai / Mester</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                        Célközönség
                      </label>
                      <select
                        value={audience}
                        onChange={(e) => setAudience(e.target.value as TargetAudience)}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                      >
                        <option value="everyone" style={{ backgroundColor: cardBg, color: textColor }}>Mindenkinek</option>
                        <option value="students" style={{ backgroundColor: cardBg, color: textColor }}>Tanulóknak</option>
                        <option value="beginners" style={{ backgroundColor: cardBg, color: textColor }}>Kezdőknek</option>
                        <option value="specialists" style={{ backgroundColor: cardBg, color: textColor }}>Szakembereknek</option>
                        <option value="instructors" style={{ backgroundColor: cardBg, color: textColor }}>Oktatóknak</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                        Becsült Idő (perc)
                      </label>
                      <input
                        type="number"
                        min={5}
                        max={300}
                        value={estimatedTime}
                        onChange={(e) => setEstimatedTime(Number(e.target.value))}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-bold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                        Státusz
                      </label>
                      <select
                        value={isPartnerContext && status !== 'draft' ? 'pending' : status}
                        onChange={(e) => setStatus(e.target.value as LearningStatus)}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-bold cursor-pointer"
                      >
                        {isPartnerContext ? (
                          <>
                            <option value="draft" style={{ backgroundColor: cardBg, color: textColor }}>Piszkozat</option>
                            <option value="pending" style={{ backgroundColor: cardBg, color: textColor }}>Jóváhagyásra küldés</option>
                          </>
                        ) : (
                          <>
                            <option value="draft" style={{ backgroundColor: cardBg, color: textColor }}>Piszkozat</option>
                            <option value="pending" style={{ backgroundColor: cardBg, color: textColor }}>Jóváhagyásra vár</option>
                            <option value="published" style={{ backgroundColor: cardBg, color: textColor }}>Közzétéve</option>
                            <option value="archived" style={{ backgroundColor: cardBg, color: textColor }}>Archivált</option>
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                      <label className="block text-xs font-bold" style={{ color: mutedTextColor }}>
                        Borítókép URL
                      </label>
                      <input
                        ref={featuredImageInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFeaturedImageUpload}
                        className="hidden"
                      />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setMediaPickerTarget({ kind: 'featured' })}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                          style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                        >
                          <FolderOpen size={11} />
                          <span>Korábbi kép ({reusableImages.length})</span>
                        </button>
                        <button
                          type="button"
                          disabled={featuredImageUploading}
                          onClick={() => featuredImageInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                          style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                        >
                          {featuredImageUploading ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Upload size={12} />
                          )}
                          {featuredImageUploading
                            ? 'Feltöltés...'
                            : featuredImage.trim()
                            ? 'Kép cseréje'
                            : 'Kép feltöltése'}
                        </button>
                        {featuredImage.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              flushPendingHistory();
                              immediateHistoryRef.current = true;
                              setFeaturedImageUploadError(null);
                              setFeaturedImage('');
                            }}
                            className="text-[11px] font-bold text-red-400 hover:underline px-1 cursor-pointer"
                          >
                            Eltávolítás
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={featuredImage}
                      onChange={(e) => {
                        setFeaturedImageUploadError(null);
                        setFeaturedImage(e.target.value);
                      }}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                    />
                    {featuredImageUploadError && (
                      <div className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                        <AlertCircle size={13} className="shrink-0 mt-0.5" />
                        <span>{featuredImageUploadError}</span>
                      </div>
                    )}
                    {(() => {
                      const safeFeaturedUrl = sanitizeExternalUrl(featuredImage, {
                        allowAutoHttps: true,
                        allowRelative: true,
                      });
                      if (!safeFeaturedUrl) return null;
                      const dims = imageDimensions[safeFeaturedUrl];
                      return (
                        <div className="mt-2 rounded-xl overflow-hidden border" style={{ borderColor: cardBorder }}>
                          {featuredImagePreviewError ? (
                            <div className="px-3 py-3 text-[11px] flex items-center gap-2" style={{ color: mutedTextColor }}>
                              <ImageIcon size={14} />
                              <span>A borítókép előnézete nem tölthető be.</span>
                            </div>
                          ) : (
                            <>
                              <img
                                src={safeFeaturedUrl}
                                alt={title || 'Borítókép előnézet'}
                                onLoad={(e) => recordImageDimension(safeFeaturedUrl, e.currentTarget)}
                                onError={() => setFeaturedImagePreviewError(true)}
                                className="w-full h-28 object-cover block"
                              />
                              <div
                                className="px-2.5 py-1.5 border-t flex items-center justify-between gap-2 text-[10px]"
                                style={{ borderColor: cardBorder, backgroundColor: innerCardBg, color: mutedTextColor }}
                              >
                                <span className="truncate">{safeFeaturedUrl}</span>
                                {dims && (
                                  <span className="shrink-0 font-bold" style={{ color: textColor }}>
                                    {dims.width} × {dims.height} px
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                      <label className="block text-xs font-bold" style={{ color: mutedTextColor }}>
                        Tananyag borítóvideó URL (YouTube / Vimeo)
                      </label>
                      <div className="flex items-center gap-2">
                        {reusableVideos.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setVideoPickerTarget({ kind: 'course' })}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                          >
                            <FolderOpen size={11} />
                            <span>Korábbi ({reusableVideos.length})</span>
                          </button>
                        )}
                        {videoUrl.trim() && (
                          <button
                            type="button"
                            onClick={() => {
                              immediateHistoryRef.current = true;
                              setVideoUrl('');
                            }}
                            className="text-[11px] font-bold text-red-400 hover:underline cursor-pointer"
                          >
                            Eltávolítás
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="url"
                      placeholder="https://www.youtube.com/watch?v=... vagy https://vimeo.com/..."
                      value={videoUrl}
                      onChange={(e) => setVideoUrl(e.target.value)}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                    />
                    {(() => {
                      if (!videoUrl.trim()) return null;
                      const parsed = parseAndSanitizeVideoInput(videoUrl);
                      if (!parsed.isValid || !parsed.embedUrl) {
                        return (
                          <div className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                            <AlertCircle size={13} className="shrink-0 mt-0.5" />
                            <span>{parsed.errorMessage || 'Érvénytelen videó URL.'}</span>
                          </div>
                        );
                      }
                      return (
                        <div className="mt-2 space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-500">
                            <CheckCircle2 size={12} />
                            <span>
                              Szanitált {parsed.provider === 'youtube' ? 'YouTube' : 'Vimeo'} borítóvideó
                            </span>
                          </div>
                          <div className="aspect-video w-full rounded-xl overflow-hidden border bg-black" style={{ borderColor: cardBorder }}>
                            <iframe
                              src={parsed.embedUrl}
                              title={title || 'Tananyag borítóvideó előnézet'}
                              loading="lazy"
                              className="w-full h-full border-0"
                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                              allowFullScreen
                            />
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Címkék (vesszővel elválasztva)
                    </label>
                    <input
                      type="text"
                      value={tagsStr}
                      onChange={(e) => setTagsStr(e.target.value)}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Kapcsolódó tudásellenőrző kvízek ({relatedQuizIds.length})
                    </label>
                    {availableQuizzes.length === 0 ? (
                      <div
                        className="text-[11px] rounded-xl border px-3 py-2"
                        style={{ borderColor: cardBorder, color: mutedTextColor }}
                      >
                        Nincs elérhető kvíz a rendszerben.
                      </div>
                    ) : (
                      <div
                        className="max-h-36 overflow-y-auto rounded-xl border p-2 space-y-1"
                        style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                      >
                        {availableQuizzes.map((q) => {
                          const checked = relatedQuizIds.includes(q.id);
                          return (
                            <label
                              key={q.id}
                              className="flex items-center gap-2 text-xs cursor-pointer px-1.5 py-1 rounded hover:bg-white/5"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  flushPendingHistory();
                                  immediateHistoryRef.current = true;
                                  setRelatedQuizIds((prev) =>
                                    e.target.checked
                                      ? [...prev, q.id]
                                      : prev.filter((id) => id !== q.id)
                                  );
                                }}
                              />
                              <span className="truncate font-medium" style={{ color: textColor }}>
                                {q.title}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}

              {selectedTarget === 'chapter' && activeChapter && (
                <>
                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Fejezet címe
                    </label>
                    <input
                      type="text"
                      placeholder="Fejezet címe..."
                      value={activeChapter.title}
                      onChange={(e) => handleChapterChange(activeChapter.id, 'title', e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input w-full px-3 py-2 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Rövid összefoglaló
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Fejezet rövid összefoglalása..."
                      value={activeChapter.summary || ''}
                      onChange={(e) => handleChapterChange(activeChapter.id, 'summary', e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input w-full px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                      Becsült idő (perc)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={activeChapter.estimated_minutes ?? 10}
                      onChange={(e) => handleChapterChange(activeChapter.id, 'estimated_minutes', Number(e.target.value))}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-bold"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                      <label className="block text-xs font-bold" style={{ color: mutedTextColor }}>
                        Fejezetkép URL
                      </label>
                      <input
                        ref={chapterImageInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleChapterImageUpload}
                        className="hidden"
                      />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setMediaPickerTarget({ kind: 'chapter', chapterId: activeChapter.id })}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                          style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                        >
                          <FolderOpen size={11} />
                          <span>Korábbi kép ({reusableImages.length})</span>
                        </button>
                        <button
                          type="button"
                          disabled={chapterImageUploading}
                          onClick={() => chapterImageInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-50 cursor-pointer"
                          style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                        >
                          {chapterImageUploading ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Upload size={12} />
                          )}
                          {chapterImageUploading
                            ? 'Feltöltés...'
                            : activeChapter.image_url
                            ? 'Kép cseréje'
                            : 'Kép feltöltése'}
                        </button>
                        {activeChapter.image_url && (
                          <button
                            type="button"
                            onClick={() => {
                              flushPendingHistory();
                              immediateHistoryRef.current = true;
                              setChapterImageUploadError(null);
                              handleChapterChange(activeChapter.id, 'image_url', '');
                            }}
                            className="text-[11px] font-bold text-red-400 hover:underline px-1 cursor-pointer"
                          >
                            Eltávolítás
                          </button>
                        )}
                      </div>
                    </div>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={activeChapter.image_url || ''}
                      onChange={(e) => {
                        setChapterImageUploadError(null);
                        handleChapterChange(activeChapter.id, 'image_url', e.target.value);
                      }}
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                    />
                    {chapterImageUploadError && (
                      <div className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                        <AlertCircle size={13} className="shrink-0 mt-0.5" />
                        <span>{chapterImageUploadError}</span>
                      </div>
                    )}
                    {(() => {
                      const safeChapterUrl = sanitizeExternalUrl(activeChapter.image_url, {
                        allowAutoHttps: true,
                        allowRelative: true,
                      });
                      if (!safeChapterUrl) return null;
                      const dims = imageDimensions[safeChapterUrl];
                      return (
                        <div className="mt-2 rounded-xl overflow-hidden border" style={{ borderColor: cardBorder }}>
                          {chapterImagePreviewError ? (
                            <div className="px-3 py-3 text-[11px] flex items-center gap-2" style={{ color: mutedTextColor }}>
                              <ImageIcon size={14} />
                              <span>A fejezetkép előnézete nem tölthető be.</span>
                            </div>
                          ) : (
                            <>
                              <img
                                src={safeChapterUrl}
                                alt={activeChapter.title || 'Fejezetkép előnézet'}
                                onLoad={(e) => recordImageDimension(safeChapterUrl, e.currentTarget)}
                                onError={() => setChapterImagePreviewError(true)}
                                className="w-full h-28 object-cover block"
                              />
                              <div
                                className="px-2.5 py-1.5 border-t flex items-center justify-between gap-2 text-[10px]"
                                style={{ borderColor: cardBorder, backgroundColor: innerCardBg, color: mutedTextColor }}
                              >
                                <span className="truncate">{safeChapterUrl}</span>
                                {dims && (
                                  <span className="shrink-0 font-bold" style={{ color: textColor }}>
                                    {dims.width} × {dims.height} px
                                  </span>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {activeChapterBlocks.length === 0 ? (
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold mb-1" style={{ color: mutedTextColor }}>
                          Fejezet szakmai tartalma
                        </label>
                        <textarea
                          rows={12}
                          placeholder="Fejezet részletes szakmai tartalma..."
                          value={activeChapter.content}
                          onChange={(e) => handleChapterChange(activeChapter.id, 'content', e.target.value)}
                          style={fieldStyle}
                          className="et-admin-input w-full px-3 py-2 text-xs font-mono leading-relaxed"
                        />
                      </div>

                      <div
                        className="rounded-xl border p-3 space-y-2.5"
                        style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold" style={{ color: textColor }}>
                            Kép–szöveg és videó blokkok
                          </div>
                          <div className="text-[11px]" style={{ color: mutedTextColor }}>
                            Adj hozzá képet szöveggel vagy YouTube/Vimeo videót a fejezethez.
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('image')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Plus size={12} /> Kép–szöveg blokk
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('video')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Video size={12} /> Videó blokk
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('highlight')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Sparkles size={12} /> Gyakorlati feladat
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('checklist')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <CheckSquare size={12} /> Ellenőrzőlista
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('warning')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <ShieldAlert size={12} /> Figyelmeztetés
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('image_hotspot')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <MapPin size={12} /> Interaktív képmagyarázó
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('model_3d')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Box size={12} /> 3D modell
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold" style={{ color: textColor }}>
                          Fejezet blokkjai ({activeChapterBlocks.length})
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('text')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                          >
                            <Plus size={11} /> Szöveg
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('image')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Plus size={11} /> Kép–szöveg
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('video')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Video size={11} /> Videó
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('highlight')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Sparkles size={11} /> Gyakorlat
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('checklist')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <CheckSquare size={11} /> Lista
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('warning')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <ShieldAlert size={11} /> Védelem
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('image_hotspot')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <MapPin size={11} /> Képmagyarázó
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAddCourseBlock('model_3d')}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer"
                            style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                          >
                            <Box size={11} /> 3D modell
                          </button>
                        </div>
                      </div>

                      {activeChapterBlocks.map((block, bIdx) => {
                        const safeBlockImgUrl =
                          block.type === 'image'
                            ? sanitizeExternalUrl(block.imageUrl, {
                                allowAutoHttps: true,
                                allowRelative: true,
                              })
                            : null;
                        const isBlockUploading = blockUploadingId === block.id;
                        const blockUploadErr = blockUploadErrors[block.id];

                        return (
                          <div
                            key={block.id || bIdx}
                            className="rounded-xl border p-3 space-y-2.5"
                            style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: badgeTextColor }}>
                                {bIdx + 1}.{' '}
                                {block.type === 'model_3d'
                                  ? '3D modell (GLB)'
                                  : block.type === 'image_hotspot'
                                  ? 'Interaktív képmagyarázó'
                                  : block.type === 'image'
                                  ? 'Kép–szöveg blokk'
                                  : block.type === 'video'
                                  ? 'Videó blokk'
                                  : block.type === 'highlight'
                                  ? 'Gyakorlati feladat / Kiemelés'
                                  : block.type === 'checklist'
                                  ? 'Munkafolyamat-ellenőrzőlista'
                                  : block.type === 'warning'
                                  ? 'Munkavédelmi figyelmeztetés'
                                  : block.type === 'text'
                                  ? 'Szöveg blokk'
                                  : `${block.type} blokk`}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={bIdx === 0}
                                  onClick={() => handleMoveCourseBlock(bIdx, -1)}
                                  title="Mozgatás fel"
                                  className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                                  style={{ color: mutedTextColor }}
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  disabled={bIdx === activeChapterBlocks.length - 1}
                                  onClick={() => handleMoveCourseBlock(bIdx, 1)}
                                  title="Mozgatás le"
                                  className="p-1 rounded hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                                  style={{ color: mutedTextColor }}
                                >
                                  <ArrowDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveCourseBlock(block.id)}
                                  title="Blokk törlése"
                                  className="p-1 rounded text-red-400 hover:bg-red-500/15 cursor-pointer"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            </div>

                            {block.type === 'text' && (
                              <textarea
                                rows={5}
                                placeholder="Szöveges tartalom (Markdown támogatott)..."
                                value={block.content || ''}
                                onChange={(e) => handleUpdateCourseBlock(block.id, { content: e.target.value })}
                                style={fieldStyle}
                                className="et-admin-input w-full px-2.5 py-2 text-xs font-mono leading-relaxed"
                              />
                            )}

                            {block.type === 'model_3d' && (
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#14b8a6]/15 text-[#2dd4bf] border border-[#14b8a6]/30">
                                      <Box size={12} />
                                      Formátum: {(block.modelFormat || 'glb').toUpperCase()}
                                    </span>
                                    {block.sceneData && (
                                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#8b5cf6]/20 text-[#ddd6fe] border border-[#8b5cf6]/35">
                                        Szerkeszthető jelenet: {block.sceneData.objects.length} objektum
                                      </span>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setActive3dEditorBlockId(block.id)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#0b2a4a] text-[#2dd4bf] border border-[#14b8a6]/40 hover:bg-[#14b8a6]/20 transition-colors cursor-pointer"
                                  >
                                    <Box size={12} />
                                    <span>
                                      {block.sceneData
                                        ? '3D jelenet szerkesztése'
                                        : '3D szerkesztő megnyitása'}
                                    </span>
                                  </button>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                    Modell címe
                                  </label>
                                  <input
                                    type="text"
                                    value={block.title || ''}
                                    onChange={(e) =>
                                      handleUpdateCourseBlock(block.id, { title: e.target.value })
                                    }
                                    placeholder="pl. Vasbeton sarokcsomópont 3D modell"
                                    className="w-full px-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-teal-500"
                                    style={{
                                      backgroundColor: innerCardBg,
                                      borderColor: cardBorder,
                                      color: textColor,
                                    }}
                                  />
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                    Rövid leírás
                                  </label>
                                  <textarea
                                    rows={2}
                                    value={block.description || ''}
                                    onChange={(e) =>
                                      handleUpdateCourseBlock(block.id, { description: e.target.value })
                                    }
                                    placeholder="Mit mutat be a 3D modell, mire figyeljen a tanuló..."
                                    className="w-full px-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-teal-500 resize-y"
                                    style={{
                                      backgroundColor: innerCardBg,
                                      borderColor: cardBorder,
                                      color: textColor,
                                    }}
                                  />
                                </div>

                                <div>
                                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                                    <label className="text-[11px] font-bold" style={{ color: mutedTextColor }}>
                                      Modell URL (.glb)
                                    </label>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setModelPickerTarget({
                                            chapterId: activeChapter.id,
                                            blockId: block.id,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                                        style={{
                                          backgroundColor: innerCardBg,
                                          borderColor: cardBorder,
                                          color: textColor,
                                        }}
                                      >
                                        <FolderOpen size={11} />
                                        <span>Korábbi 3D modell ({reusableModels.length})</span>
                                      </button>
                                      <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#14b8a6]/15 text-[#2dd4bf] border border-[#14b8a6]/30 hover:bg-[#14b8a6]/25 transition-colors cursor-pointer">
                                      <Upload size={11} />
                                      <span>
                                        {isBlockUploading
                                          ? 'Feltöltés...'
                                          : block.modelUrl
                                          ? 'GLB cseréje'
                                          : 'GLB fájl feltöltése'}
                                      </span>
                                      <input
                                        type="file"
                                        accept=".glb,model/gltf-binary"
                                        disabled={isBlockUploading}
                                        onChange={(e) => handleBlock3dModelUpload(block.id, e)}
                                        className="hidden"
                                      />
                                      </label>
                                    </div>
                                  </div>
                                  {blockUploadErr && (
                                    <p className="text-[11px] text-red-400 font-medium mb-1.5">
                                      {blockUploadErr}
                                    </p>
                                  )}
                                  <input
                                    type="text"
                                    value={block.modelUrl || ''}
                                    onChange={(e) =>
                                      handleUpdateCourseBlock(block.id, {
                                        modelUrl: e.target.value,
                                        modelFormat: 'glb',
                                      })
                                    }
                                    placeholder="https://models.epitotudas.hu/models/.../modell.glb"
                                    className="w-full px-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-teal-500"
                                    style={{
                                      backgroundColor: innerCardBg,
                                      borderColor: cardBorder,
                                      color: textColor,
                                    }}
                                  />
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                    Poster kép URL (opcionális)
                                  </label>
                                  <input
                                    type="text"
                                    value={block.posterUrl || ''}
                                    onChange={(e) =>
                                      handleUpdateCourseBlock(block.id, { posterUrl: e.target.value })
                                    }
                                    placeholder="https://media.epitotudas.hu/learning/.../poster.webp"
                                    className="w-full px-3 py-2 text-xs rounded-lg border focus:outline-none focus:ring-2 focus:ring-teal-500"
                                    style={{
                                      backgroundColor: innerCardBg,
                                      borderColor: cardBorder,
                                      color: textColor,
                                    }}
                                  />
                                  {block.posterUrl?.trim() &&
                                    !sanitizeExternalUrl(block.posterUrl, {
                                      allowAutoHttps: true,
                                      allowRelative: true,
                                    }) && (
                                      <p className="text-[11px] text-amber-400 mt-1">
                                        Érvénytelen poster kép URL (csak biztonságos HTTP(S) vagy relatív útvonal engedélyezett).
                                      </p>
                                    )}
                                </div>

                                <div className="flex flex-wrap items-center gap-4 pt-1">
                                  <label
                                    className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none"
                                    style={{ color: textColor }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={block.cameraControls !== false}
                                      onChange={(e) =>
                                        handleUpdateCourseBlock(
                                          block.id,
                                          { cameraControls: e.target.checked },
                                          true
                                        )
                                      }
                                      className="rounded border-slate-500 text-teal-500 focus:ring-teal-500"
                                    />
                                    <span>Kamera vezérlése (forgatás, zoom)</span>
                                  </label>

                                  <label
                                    className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none"
                                    style={{ color: textColor }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={Boolean(block.autoRotate)}
                                      onChange={(e) =>
                                        handleUpdateCourseBlock(
                                          block.id,
                                          { autoRotate: e.target.checked },
                                          true
                                        )
                                      }
                                      className="rounded border-slate-500 text-teal-500 focus:ring-teal-500"
                                    />
                                    <span>Automatikus forgatás</span>
                                  </label>
                                </div>

                                {block.modelUrl?.trim() ? (
                                  <Model3DPreviewErrorBoundary resetKey={block.modelUrl.trim()}>
                                    <Suspense
                                      fallback={
                                        <div
                                          className="rounded-xl border border-dashed p-6 text-center text-xs"
                                          style={{
                                            backgroundColor: innerCardBg,
                                            borderColor: cardBorder,
                                            color: mutedTextColor,
                                          }}
                                        >
                                          3D előnézet előkészítése...
                                        </div>
                                      }
                                    >
                                      <Model3DViewer
                                        key={block.modelUrl.trim()}
                                        modelUrl={block.modelUrl}
                                        modelFormat={block.modelFormat}
                                        title={block.title}
                                        description={block.description}
                                        posterUrl={block.posterUrl}
                                        cameraControls={block.cameraControls}
                                        autoRotate={block.autoRotate}
                                        sceneData={block.sceneData}
                                      />
                                    </Suspense>
                                  </Model3DPreviewErrorBoundary>
                                ) : (
                                  <div
                                    className="rounded-xl border border-dashed p-5 flex flex-col items-center justify-center text-center gap-1.5"
                                    style={{
                                      backgroundColor: innerCardBg,
                                      borderColor: cardBorder,
                                    }}
                                  >
                                    <Box size={22} className="text-[#2dd4bf]" />
                                    <p className="text-xs font-bold" style={{ color: textColor }}>
                                      A 3D előnézethez először tölts fel egy GLB modellt.
                                    </p>
                                    <p className="text-[11px]" style={{ color: mutedTextColor }}>
                                      A feltöltés vagy URL megadása után kattintással indítható a valós 3D nézet.
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}

                            {block.type === 'image_hotspot' && (
                              <ImageHotspotEditor
                                imageUrl={block.imageUrl || ''}
                                imageAlt={block.imageAlt || ''}
                                imageCaption={block.imageCaption || ''}
                                hotspots={block.hotspots || []}
                                onChange={(updates) =>
                                  handleUpdateCourseBlock(block.id, updates)
                                }
                                onUploadFile={(file) =>
                                  void handleBlockImageUpload(block.id, {
                                    target: { files: [file], value: '' },
                                  } as unknown as React.ChangeEvent<HTMLInputElement>)
                                }
                                isUploading={isBlockUploading}
                                uploadError={blockUploadErr}
                                onPickFromMedia={() =>
                                  setMediaPickerTarget({
                                    kind: 'block',
                                    chapterId: activeChapter.id,
                                    blockId: block.id,
                                  })
                                }
                                reusableImagesCount={reusableImages.length}
                              />
                            )}

                            {block.type === 'image' && (
                              <div className="space-y-2.5">
                                <div>
                                  <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                                    <label className="text-[11px] font-bold" style={{ color: mutedTextColor }}>
                                      Kép URL
                                    </label>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setMediaPickerTarget({
                                            kind: 'block',
                                            chapterId: activeChapter.id,
                                            blockId: block.id,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                                        style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                                      >
                                        <FolderOpen size={11} />
                                        <span>Korábbi ({reusableImages.length})</span>
                                      </button>
                                      <label
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                          isBlockUploading ? 'opacity-50 pointer-events-none' : ''
                                        }`}
                                        style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                                      >
                                        {isBlockUploading ? (
                                          <Loader2 size={12} className="animate-spin" />
                                        ) : (
                                          <Upload size={12} />
                                        )}
                                        {isBlockUploading
                                          ? 'Feltöltés...'
                                          : block.imageUrl
                                          ? 'Kép cseréje'
                                          : 'Kép feltöltése'}
                                        <input
                                          type="file"
                                          accept="image/jpeg,image/png,image/webp"
                                          disabled={isBlockUploading}
                                          onChange={(e) => handleBlockImageUpload(block.id, e)}
                                          className="hidden"
                                        />
                                      </label>
                                      {block.imageUrl && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setBlockUploadErrors((prev) => {
                                              const next = { ...prev };
                                              delete next[block.id];
                                              return next;
                                            });
                                            handleUpdateCourseBlock(block.id, { imageUrl: '' }, true);
                                          }}
                                          className="text-[11px] font-bold text-red-400 hover:underline px-1 cursor-pointer"
                                        >
                                          Eltávolítás
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <input
                                    type="url"
                                    placeholder="https://..."
                                    value={block.imageUrl || ''}
                                    onChange={(e) => {
                                      setBlockUploadErrors((prev) => {
                                        const next = { ...prev };
                                        delete next[block.id];
                                        return next;
                                      });
                                      handleUpdateCourseBlock(block.id, { imageUrl: e.target.value });
                                    }}
                                    style={fieldStyle}
                                    className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                  />
                                  {blockUploadErr && (
                                    <div className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                                      <AlertCircle size={13} className="shrink-0 mt-0.5" />
                                      <span>{blockUploadErr}</span>
                                    </div>
                                  )}
                                  {safeBlockImgUrl && (() => {
                                    const dims = imageDimensions[safeBlockImgUrl];
                                    return (
                                      <div className="mt-1.5 rounded-xl overflow-hidden border" style={{ borderColor: cardBorder }}>
                                        <img
                                          src={safeBlockImgUrl}
                                          alt={block.imageAlt || 'Blokk kép előnézet'}
                                          onLoad={(e) => recordImageDimension(safeBlockImgUrl, e.currentTarget)}
                                          className="w-full h-24 object-cover block"
                                        />
                                        <div
                                          className="px-2.5 py-1 border-t flex items-center justify-between gap-2 text-[10px]"
                                          style={{ borderColor: cardBorder, backgroundColor: cardBg, color: mutedTextColor }}
                                        >
                                          <span className="truncate">{safeBlockImgUrl}</span>
                                          {dims && (
                                            <span className="shrink-0 font-bold" style={{ color: textColor }}>
                                              {dims.width} × {dims.height} px
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })()}
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Igazítás
                                    </label>
                                    <select
                                      value={block.imageAlign || 'left'}
                                      onChange={(e) =>
                                        handleUpdateCourseBlock(
                                          block.id,
                                          { imageAlign: e.target.value as ContentBlock['imageAlign'] },
                                          true
                                        )
                                      }
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2 py-1.5 text-xs font-bold"
                                    >
                                      <option value="left" style={{ backgroundColor: cardBg, color: textColor }}>
                                        Balra (szöveg jobbra)
                                      </option>
                                      <option value="right" style={{ backgroundColor: cardBg, color: textColor }}>
                                        Jobbra (szöveg balra)
                                      </option>
                                      <option value="center" style={{ backgroundColor: cardBg, color: textColor }}>
                                        Középre
                                      </option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Képméret
                                    </label>
                                    <select
                                      value={block.imageWidth || 'medium'}
                                      onChange={(e) =>
                                        handleUpdateCourseBlock(
                                          block.id,
                                          { imageWidth: e.target.value as ContentBlock['imageWidth'] },
                                          true
                                        )
                                      }
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2 py-1.5 text-xs font-bold"
                                    >
                                      <option value="small" style={{ backgroundColor: cardBg, color: textColor }}>
                                        Kicsi (small)
                                      </option>
                                      <option value="medium" style={{ backgroundColor: cardBg, color: textColor }}>
                                        Közepes (medium)
                                      </option>
                                      <option value="large" style={{ backgroundColor: cardBg, color: textColor }}>
                                        Nagy (large)
                                      </option>
                                      <option value="full" style={{ backgroundColor: cardBg, color: textColor }}>
                                        Teljes szélesség (full)
                                      </option>
                                    </select>
                                  </div>
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                    Szöveg a kép mellett / alatt (több bekezdés is)
                                  </label>
                                  <textarea
                                    rows={4}
                                    placeholder="Írj ide egy vagy több bekezdést (üres sorral elválasztva)..."
                                    value={block.content || ''}
                                    onChange={(e) => handleUpdateCourseBlock(block.id, { content: e.target.value })}
                                    style={fieldStyle}
                                    className="et-admin-input w-full px-2.5 py-2 text-xs leading-relaxed"
                                  />
                                </div>

                                <div>
                                  <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                    Képaláírás
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="Rövid képaláírás..."
                                    value={block.imageCaption || ''}
                                    onChange={(e) => handleUpdateCourseBlock(block.id, { imageCaption: e.target.value })}
                                    style={fieldStyle}
                                    className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                  />
                                </div>

                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Képforrás
                                    </label>
                                    <input
                                      type="text"
                                      placeholder="pl. ÉpítőTudás"
                                      value={block.imageSource || ''}
                                      onChange={(e) => handleUpdateCourseBlock(block.id, { imageSource: e.target.value })}
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    />
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Forrás URL
                                    </label>
                                    <input
                                      type="url"
                                      placeholder="https://..."
                                      value={block.imageSourceUrl || ''}
                                      onChange={(e) => handleUpdateCourseBlock(block.id, { imageSourceUrl: e.target.value })}
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}

                            {block.type === 'video' && (() => {
                              const videoInput = block.videoUrl || block.videoEmbedCode || '';
                              const parsedVideo = parseAndSanitizeVideoInput(videoInput);
                              return (
                                <div className="space-y-2.5">
                                  <div>
                                    <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                                      <label className="block text-[11px] font-bold" style={{ color: mutedTextColor }}>
                                        Videó URL (YouTube, Shorts vagy Vimeo)
                                      </label>
                                      {reusableVideos.length > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setVideoPickerTarget({
                                              kind: 'block',
                                              chapterId: activeChapter.id,
                                              blockId: block.id,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer"
                                          style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                                        >
                                          <FolderOpen size={11} />
                                          <span>Korábbi ({reusableVideos.length})</span>
                                        </button>
                                      )}
                                    </div>
                                    <input
                                      type="url"
                                      placeholder="https://www.youtube.com/watch?v=... vagy https://vimeo.com/..."
                                      value={videoInput}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const res = parseAndSanitizeVideoInput(val);
                                        handleUpdateCourseBlock(block.id, {
                                          videoUrl: val,
                                          videoEmbedCode: val,
                                          videoProvider: res.provider || block.videoProvider || 'youtube',
                                        });
                                      }}
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    />
                                    {videoInput.trim() && (
                                      parsedVideo.isValid && parsedVideo.embedUrl ? (
                                        <div className="mt-1.5 space-y-1.5">
                                          <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-500">
                                            <CheckCircle2 size={12} />
                                            <span>
                                              Szanitált {parsedVideo.provider === 'youtube' ? 'YouTube' : 'Vimeo'} videó
                                            </span>
                                          </div>
                                          <div className="aspect-video w-full rounded-xl overflow-hidden border bg-black" style={{ borderColor: cardBorder }}>
                                            <iframe
                                              src={parsedVideo.embedUrl}
                                              title={block.videoTitle || 'Videó előnézet'}
                                              loading="lazy"
                                              className="w-full h-full border-0"
                                              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                              allowFullScreen
                                            />
                                          </div>
                                        </div>
                                      ) : (
                                        <div className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                                          <AlertCircle size={13} className="shrink-0 mt-0.5" />
                                          <span>{parsedVideo.errorMessage || 'Érvénytelen videó URL.'}</span>
                                        </div>
                                      )
                                    )}
                                  </div>

                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Videó címe (opcionális)
                                    </label>
                                    <input
                                      type="text"
                                      placeholder="pl. Szerelési bemutató..."
                                      value={block.videoTitle || ''}
                                      onChange={(e) => handleUpdateCourseBlock(block.id, { videoTitle: e.target.value })}
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    />
                                  </div>

                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Rövid leírás (opcionális)
                                    </label>
                                    <input
                                      type="text"
                                      placeholder="Rövid megjegyzés a videó alá..."
                                      value={block.videoDescription || ''}
                                      onChange={(e) => handleUpdateCourseBlock(block.id, { videoDescription: e.target.value })}
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    />
                                  </div>

                                  <div className="grid grid-cols-2 gap-2">
                                    <div>
                                      <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                        Szélesség
                                      </label>
                                      <select
                                        value={block.videoWidth || 'normal'}
                                        onChange={(e) =>
                                          handleUpdateCourseBlock(
                                            block.id,
                                            { videoWidth: e.target.value as ContentBlock['videoWidth'] },
                                            true
                                          )
                                        }
                                        style={fieldStyle}
                                        className="w-full border rounded-xl px-2 py-1.5 text-xs font-bold"
                                      >
                                        <option value="normal" style={{ backgroundColor: cardBg, color: textColor }}>
                                          Normál (max-w-4xl)
                                        </option>
                                        <option value="full" style={{ backgroundColor: cardBg, color: textColor }}>
                                          Teljes szélesség
                                        </option>
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                        Igazítás
                                      </label>
                                      <select
                                        value={block.videoAlign || 'center'}
                                        onChange={(e) =>
                                          handleUpdateCourseBlock(
                                            block.id,
                                            { videoAlign: e.target.value as ContentBlock['videoAlign'] },
                                            true
                                          )
                                        }
                                        style={fieldStyle}
                                        className="w-full border rounded-xl px-2 py-1.5 text-xs font-bold"
                                      >
                                        <option value="center" style={{ backgroundColor: cardBg, color: textColor }}>
                                          Középre
                                        </option>
                                        <option value="left" style={{ backgroundColor: cardBg, color: textColor }}>
                                          Balra
                                        </option>
                                        <option value="right" style={{ backgroundColor: cardBg, color: textColor }}>
                                          Jobbra
                                        </option>
                                      </select>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            {block.type === 'highlight' && (
                              <div className="space-y-2">
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Típus
                                    </label>
                                    <select
                                      value={block.highlightType || 'Szakmai tipp'}
                                      onChange={(e) =>
                                        handleUpdateCourseBlock(
                                          block.id,
                                          { highlightType: e.target.value as ContentBlock['highlightType'] },
                                          true
                                        )
                                      }
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2 py-1.5 text-xs font-bold"
                                    >
                                      <option value="Szakmai tipp" style={{ backgroundColor: cardBg, color: textColor }}>Szakmai tipp</option>
                                      <option value="Fontos" style={{ backgroundColor: cardBg, color: textColor }}>Fontos</option>
                                      <option value="Jó tudni" style={{ backgroundColor: cardBg, color: textColor }}>Jó tudni</option>
                                      <option value="Figyelem" style={{ backgroundColor: cardBg, color: textColor }}>Figyelem</option>
                                      <option value="Biztonság" style={{ backgroundColor: cardBg, color: textColor }}>Biztonság</option>
                                    </select>
                                  </div>
                                  <div>
                                    <label className="block text-[11px] font-bold mb-1" style={{ color: mutedTextColor }}>
                                      Cím
                                    </label>
                                    <input
                                      type="text"
                                      placeholder="pl. Gyakorlati feladat"
                                      value={block.highlightTitle || ''}
                                      onChange={(e) => handleUpdateCourseBlock(block.id, { highlightTitle: e.target.value })}
                                      style={fieldStyle}
                                      className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    />
                                  </div>
                                </div>
                                <textarea
                                  rows={4}
                                  placeholder="Gyakorlati feladat leírása, szükséges eszközök, lépések vagy önellenőrző kérdések..."
                                  value={block.content || ''}
                                  onChange={(e) => handleUpdateCourseBlock(block.id, { content: e.target.value })}
                                  style={fieldStyle}
                                  className="et-admin-input w-full px-2.5 py-2 text-xs leading-relaxed"
                                />
                              </div>
                            )}

                            {block.type === 'checklist' && (
                              <div className="space-y-2">
                                {(block.checkItems || []).map((item, cIdx) => (
                                  <div key={item.id || cIdx} className="flex items-center gap-1.5">
                                    <input
                                      type="text"
                                      value={item.text}
                                      onChange={(e) => {
                                        const nextItems = (block.checkItems || []).map((ci, i) =>
                                          i === cIdx ? { ...ci, text: e.target.value } : ci
                                        );
                                        handleUpdateCourseBlock(block.id, { checkItems: nextItems });
                                      }}
                                      style={fieldStyle}
                                      className="flex-1 border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextItems = (block.checkItems || []).filter((_, i) => i !== cIdx);
                                        handleUpdateCourseBlock(block.id, { checkItems: nextItems }, true);
                                      }}
                                      className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 cursor-pointer"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                ))}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextItems = [
                                      ...(block.checkItems || []),
                                      { id: `ci-${Date.now()}`, text: `${(block.checkItems || []).length + 1}. lépés...` },
                                    ];
                                    handleUpdateCourseBlock(block.id, { checkItems: nextItems }, true);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
                                  style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                                >
                                  <Plus size={11} /> Lépés hozzáadása
                                </button>
                              </div>
                            )}

                            {block.type === 'warning' && (
                              <div className="space-y-2">
                                <select
                                  value={block.warningType || 'safety'}
                                  onChange={(e) =>
                                    handleUpdateCourseBlock(
                                      block.id,
                                      { warningType: e.target.value as ContentBlock['warningType'] },
                                      true
                                    )
                                  }
                                  style={fieldStyle}
                                  className="w-full border rounded-xl px-2 py-1.5 text-xs font-bold"
                                >
                                  <option value="safety" style={{ backgroundColor: cardBg, color: textColor }}>Munkavédelmi figyelmeztetés</option>
                                  <option value="warning" style={{ backgroundColor: cardBg, color: textColor }}>Általános figyelmeztetés</option>
                                  <option value="technical" style={{ backgroundColor: cardBg, color: textColor }}>Műszaki előírás</option>
                                  <option value="specialist" style={{ backgroundColor: cardBg, color: textColor }}>Szakember bevonása szükséges</option>
                                </select>
                                <textarea
                                  rows={3}
                                  placeholder="Munkavédelmi vagy műszaki figyelmeztetés szövege..."
                                  value={block.content || ''}
                                  onChange={(e) => handleUpdateCourseBlock(block.id, { content: e.target.value })}
                                  style={fieldStyle}
                                  className="et-admin-input w-full px-2.5 py-2 text-xs leading-relaxed"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}

              {selectedTarget === 'key_terms' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold" style={{ color: textColor }}>
                      Fogalmak ({keyTerms.length})
                    </span>
                    <button
                      type="button"
                      onClick={handleAddKeyTerm}
                      style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                      className="et-admin-btn-secondary et-focus-ring px-3 py-1.5 border text-xs"
                    >
                      <Plus size={13} /> Fogalom
                    </button>
                  </div>

                  {keyTerms.map((kt) => (
                    <div key={kt.id} style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="border rounded-2xl p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <input
                          type="text"
                          placeholder="Fogalom címe..."
                          value={kt.term}
                          onChange={(e) => handleKeyTermChange(kt.id, 'term', e.target.value)}
                          style={fieldStyle}
                          className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-bold"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveKeyTerm(kt.id)}
                          className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                      <input
                        type="text"
                        placeholder="Definíció..."
                        value={kt.definition}
                        onChange={(e) => handleKeyTermChange(kt.id, 'definition', e.target.value)}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                      />
                      <input
                        type="text"
                        placeholder="Magyarázat (opcionális)..."
                        value={kt.explanation || ''}
                        onChange={(e) => handleKeyTermChange(kt.id, 'explanation', e.target.value)}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                      />
                      <input
                        type="text"
                        placeholder="Példa (opcionális)..."
                        value={kt.example || ''}
                        onChange={(e) => handleKeyTermChange(kt.id, 'example', e.target.value)}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-2.5 py-1.5 text-xs font-medium"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </form>
      </div>
      {mediaPickerTarget && (
        <div
          className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setMediaPickerTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[85vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
            style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
          >
            <div className="px-5 py-4 border-b flex items-center justify-between gap-3" style={{ borderColor: cardBorder }}>
              <div>
                <h3 className="text-sm font-black">Korábban használt képek kiválasztása</h3>
                <p className="text-[11px]" style={{ color: mutedTextColor }}>
                  Válassz a jelenlegi tananyagban már szereplő vagy ebben a munkamenetben feltöltött képek közül újrafeltöltés nélkül.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMediaPickerTarget(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                style={{ color: mutedTextColor }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1">
              {reusableImages.length === 0 ? (
                <div className="py-10 text-center text-xs" style={{ color: mutedTextColor }}>
                  Még nincs korábban használt kép ebben a tananyagban. Tölts fel egy képet, vagy adj meg egy érvényes kép URL-t.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {reusableImages.map((item) => {
                    const dims = imageDimensions[item.url];
                    return (
                      <button
                        key={item.url}
                        type="button"
                        onClick={() => handleSelectReusableImage(item.url)}
                        className="text-left rounded-xl border overflow-hidden transition-all hover:ring-2 cursor-pointer flex flex-col"
                        style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                      >
                        <img
                          src={item.url}
                          alt={item.sources.join(', ')}
                          onLoad={(e) => recordImageDimension(item.url, e.currentTarget)}
                          className="w-full h-28 object-cover block bg-black/20"
                        />
                        <div className="p-2.5 space-y-1 flex-1 flex flex-col justify-between">
                          <div className="flex flex-wrap gap-1">
                            {item.sources.map((src) => (
                              <span
                                key={src}
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                                style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                              >
                                {src}
                              </span>
                            ))}
                          </div>
                          <div className="text-[10px] truncate" style={{ color: mutedTextColor }}>
                            {item.url}
                          </div>
                          {dims && (
                            <div className="text-[10px] font-bold" style={{ color: textColor }}>
                              {dims.width} × {dims.height} px
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {videoPickerTarget && (
        <div
          className="fixed inset-0 z-[10000] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setVideoPickerTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[80vh] rounded-2xl border shadow-2xl flex flex-col overflow-hidden"
            style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
          >
            <div className="px-5 py-4 border-b flex items-center justify-between gap-3" style={{ borderColor: cardBorder }}>
              <div>
                <h3 className="text-sm font-black">Korábban használt videók kiválasztása</h3>
                <p className="text-[11px]" style={{ color: mutedTextColor }}>
                  Válassz a jelenlegi tananyagban már szereplő YouTube vagy Vimeo videók közül.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVideoPickerTarget(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                style={{ color: mutedTextColor }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1 space-y-2.5">
              {reusableVideos.length === 0 ? (
                <div className="py-8 text-center text-xs" style={{ color: mutedTextColor }}>
                  Még nincs korábban használt videó ebben a tananyagban.
                </div>
              ) : (
                reusableVideos.map((item) => (
                  <button
                    key={item.embedUrl}
                    type="button"
                    onClick={() => handleSelectReusableVideo(item)}
                    className="w-full text-left rounded-xl border p-3 transition-all hover:ring-2 cursor-pointer flex items-center justify-between gap-3"
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                        >
                          {item.provider}
                        </span>
                        {item.sources.map((src) => (
                          <span key={src} className="text-[11px] font-bold" style={{ color: textColor }}>
                            {src}
                          </span>
                        ))}
                      </div>
                      <div className="text-xs truncate" style={{ color: mutedTextColor }}>
                        {item.rawUrl}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-bold" style={{ color: badgeTextColor }}>
                      Kiválasztás
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {modelPickerTarget && (
        <div
          className="fixed inset-0 z-[10002] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          onClick={() => setModelPickerTarget(null)}
        >
          <div
            className="w-full max-w-xl max-h-[80vh] flex flex-col rounded-2xl border shadow-2xl overflow-hidden"
            style={{ backgroundColor: surfaceBg, borderColor: cardBorder }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-5 py-3.5 border-b flex items-center justify-between gap-3"
              style={{ borderColor: cardBorder }}
            >
              <div>
                <h3 className="text-sm font-bold" style={{ color: textColor }}>
                  Korábbi 3D modellek kiválasztása
                </h3>
                <p className="text-[11px]" style={{ color: mutedTextColor }}>
                  Válassz a tananyag fejezeteiben vagy a munkamenetben már hivatkozott GLB modellek közül.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModelPickerTarget(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                style={{ color: mutedTextColor }}
                aria-label="Bezárás"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5 overflow-y-auto flex-1 space-y-2.5">
              {reusableModels.length === 0 ? (
                <div className="py-8 text-center text-xs" style={{ color: mutedTextColor }}>
                  Még nincs korábban hivatkozott 3D GLB modell ebben a tananyagban.
                </div>
              ) : (
                reusableModels.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => handleSelectReusableModel(item)}
                    className="w-full text-left rounded-xl border p-3 transition-all hover:ring-2 cursor-pointer flex items-center justify-between gap-3"
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded"
                          style={{ backgroundColor: `${cardHighlight}20`, color: badgeTextColor }}
                        >
                          GLB
                        </span>
                        {item.title && (
                          <span className="text-xs font-bold truncate" style={{ color: textColor }}>
                            {item.title}
                          </span>
                        )}
                        {item.sources.map((src) => (
                          <span key={src} className="text-[11px] font-semibold" style={{ color: mutedTextColor }}>
                            {src}
                          </span>
                        ))}
                      </div>
                      <div className="text-xs truncate" style={{ color: mutedTextColor }}>
                        {item.url}
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-bold" style={{ color: badgeTextColor }}>
                      Kiválasztás
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmCloseOpen}
        title="Nem mentett módosítások"
        message="A tananyagban még nem mentett módosítások vannak. Ha most kilépsz, ezek a változtatások elvesznek."
        confirmLabel="Kilépés mentés nélkül"
        cancelLabel="Szerkesztés folytatása"
        destructive
        onCancel={() => {
          pendingNavigationHashRef.current = null;
          setConfirmCloseOpen(false);
        }}
        onConfirm={() => {
          const targetHash = pendingNavigationHashRef.current;
          pendingNavigationHashRef.current = null;
          setConfirmCloseOpen(false);
          ignoreHashGuardRef.current = true;
          onClose();
          if (targetHash !== null && typeof window !== 'undefined') {
            window.location.hash = targetHash;
          }
        }}
      />
      {active3dEditorBlockId && (
        <Suspense fallback={null}>
          <Model3DEditorModal
            isOpen={true}
            initialSceneData={
              activeChapterBlocks.find((b) => b.id === active3dEditorBlockId)?.sceneData ?? null
            }
            externalModelUrl={
              activeChapterBlocks.find((b) => b.id === active3dEditorBlockId)?.modelUrl ?? null
            }
            partnerId={partnerId}
            onSaveScene={(sceneData) => {
              handleUpdateCourseBlock(active3dEditorBlockId, { sceneData });
            }}
            onApplyExportedGlb={(url, sceneData) => {
              handleUpdateCourseBlock(active3dEditorBlockId, {
                modelUrl: url,
                modelFormat: 'glb',
                sceneData,
              });
            }}
            onClose={() => setActive3dEditorBlockId(null)}
          />
        </Suspense>
      )}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(studioMarkup, document.body);
  }
  return studioMarkup;
}
