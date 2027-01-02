import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Box,
  Circle,
  Cylinder,
  Triangle,
  Square,
  Grid,
  Move3d,
  RotateCcw,
  RotateCw,
  Maximize2,
  Move,
  X,
  Info,
  Edit2,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  FolderPlus,
  ChevronDown,
  ChevronRight,
  Ungroup,
  Save,
  CheckCircle2,
  AlertCircle,
  Upload,
  FileDown,
  Download,
  RefreshCw,
  Layers,
  ArrowUp,
  ArrowDown,
  Plus,
  MousePointerClick,
  Expand,
  Scissors,
  ArrowLeftRight,
  Camera,
  Film,
  Play,
  Pause,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import ConfirmDialog from './ConfirmDialog';
import Model3DEditorCanvas, {
  WHOLE_EXTERNAL_MODEL_ID,
  type Model3DEditorAnimationPreview,
  type Model3DEditorCameraApi,
  type Model3DExternalNodeTransform,
} from './Model3DEditorCanvas';
import {
  exportExternalObject3DToGlb,
  exportSceneToGlb,
  type GlbExportSuccess,
} from '../lib/model3dGlbExport';
import {
  MAX_LEARNING_3D_MODEL_BYTES,
  uploadLearning3dModel,
  validateGlbHeaderClient,
} from '../services/learning3dModelService';
import {
  MAX_SCENE_OBJECTS,
  MIN_GEOMETRY_SIZE_METERS,
  MAX_CLIPPING_PLANES,
  MAX_EDUCATIONAL_VIEWS,
  MAX_ANIMATION_STEPS,
  MAX_INTERACTIVE_TASKS,
  MIN_SEQUENCE_ITEMS,
  MAX_SEQUENCE_ITEMS,
  MIN_ANIMATION_STEP_DURATION_MS,
  MAX_ANIMATION_STEP_DURATION_MS,
  DEFAULT_EXPLODE_CONFIG,
  addSequenceItemToTask,
  applyObjectTransformMeters,
  assignObjectToLayer,
  assignObjectsToLayer,
  captureAnimationStepFromScene,
  createClippingPlaneConfig,
  createDefaultSceneObject,
  createEducationalView,
  createEmptySceneProject,
  createInteractiveTask,
  createSceneGroupFromSelection,
  createSceneLayer,
  createShuffledSequenceOrder,
  degreesToRadians,
  deleteAnimationStep,
  deleteClippingPlane,
  deleteEducationalView,
  deleteInteractiveTask,
  deleteSceneLayer,
  deleteSequenceItemFromTask,
  deserializeSceneProject,
  dissolveSceneGroup,
  duplicateSceneObject,
  evaluateExecutionSequenceTask,
  evaluateMultiObjectTaskSelection,
  evaluateErrorIdentificationObjectSelection,
  evaluateErrorIdentificationTask,
  evaluateProcessDecisionTask,
  MAX_DECISION_OPTIONS,
  MIN_DECISION_OPTIONS,
  MAX_ERROR_DIAGNOSIS_OPTIONS,
  MIN_ERROR_DIAGNOSIS_OPTIONS,
  fromMeters,
  getEffectiveObjectLocked,
  getEffectiveObjectVisibility,
  getObjectIdsInLayer,
  moveAnimationStepOrder,
  moveEducationalViewOrder,
  moveInteractiveTaskOrder,
  moveSceneLayerOrder,
  moveSequenceItemOrder,
  normalizeHexColor,
  radiansToDegrees,
  removeObjectFromGroup,
  removeSceneObject,
  renameAnimationStep,
  renameClippingPlane,
  renameEducationalView,
  renameSceneLayer,
  renameSceneObject,
  serializeSceneProject,
  serializeSceneProjectToJson,
  setSceneLayerColor,
  toggleSceneLayerLock,
  toggleSceneLayerVisibility,
  toggleSceneObjectLock,
  toggleSceneObjectVisibility,
  toMeters,
  updateAnimationStep,
  updateClippingPlane,
  updateEducationalViewDescription,
  updateEducationalViewState,
  updateInteractiveTask,
  updateSequenceItemInTask,
  updateObjectMaterialField,
  updateObjectPositionField,
  updateObjectRotationField,
  updateObjectScaleField,
  type Model3DCameraPose,
  type Model3DExternalNodeOverride,
  type Model3DInteractiveTaskType,
  type Model3DMaterialType,
  type Model3DSequenceItem,
  type ExecutionSequenceEvaluation,
  type MultiObjectTaskEvaluation,
  type Model3DObjectPreset,
  type Model3DClippingAxis,
  type Model3DExplodeConfig,
  type Model3DExplodeDirection,
  type Model3DSceneObject,
  type Model3DSceneProject,
  type Model3DTransformMode,
  type Model3DUnit,
  type Model3DVec3,
} from '../lib/model3dScene';

function CommitTextInput({
  value,
  ariaLabel,
  placeholder,
  className,
  allowEmpty = false,
  onCommit,
}: {
  value: string;
  ariaLabel: string;
  placeholder?: string;
  className: string;
  allowEmpty?: boolean;
  onCommit: (nextValue: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(value);
    }
  }, [value, focused]);

  const commitDraft = () => {
    const trimmed = draft.trim();
    if (!allowEmpty && !trimmed) {
      setDraft(value);
      return;
    }
    if (trimmed !== value) {
      onCommit(trimmed);
    } else if (draft !== value) {
      setDraft(value);
    }
  };

  return (
    <input
      type="text"
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (allowEmpty) {
          onCommit(next);
        } else if (next.trim() !== '') {
          onCommit(next);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          commitDraft();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          e.nativeEvent.stopImmediatePropagation();
          setDraft(value);
          setFocused(false);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft();
      }}
      className={className}
    />
  );
}

const EMPTY_EXTERNAL_OVERRIDES: Record<string, Model3DExternalNodeOverride> = {};

function DurationMsInput({
  value,
  ariaLabel,
  onCommit,
}: {
  value: number;
  ariaLabel: string;
  onCommit: (nextMs: number) => void;
}) {
  const [draft, setDraft] = useState(String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  const commitDraft = () => {
    const parsed = Number(draft);
    if (!Number.isFinite(parsed) || draft.trim() === '') {
      setDraft(String(value));
      return;
    }
    const clamped = Math.max(
      MIN_ANIMATION_STEP_DURATION_MS,
      Math.min(MAX_ANIMATION_STEP_DURATION_MS, Math.round(parsed)),
    );
    setDraft(String(clamped));
    if (clamped !== value) {
      onCommit(clamped);
    }
  };

  return (
    <input
      type="number"
      min={MIN_ANIMATION_STEP_DURATION_MS}
      max={MAX_ANIMATION_STEP_DURATION_MS}
      step={100}
      aria-label={ariaLabel}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        const parsed = Number(next);
        if (
          next.trim() !== '' &&
          Number.isFinite(parsed) &&
          parsed >= MIN_ANIMATION_STEP_DURATION_MS &&
          parsed <= MAX_ANIMATION_STEP_DURATION_MS
        ) {
          onCommit(Math.round(parsed));
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitDraft();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(String(value));
          setFocused(false);
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        commitDraft();
      }}
      className="w-24 px-2 py-0.5 rounded bg-[#383A40] border border-[#55575E]/70 text-[11px] font-mono text-white text-right focus:border-[#397FE0] focus:outline-none"
    />
  );
}

function HexColorInput({
  color,
  onCommit,
}: {
  color: string;
  onCommit: (hex: string) => void;
}) {
  const [draft, setDraft] = useState(color);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(color);
    }
  }, [color, focused]);

  const trimmed = draft.trim();
  const isValid = normalizeHexColor(trimmed) !== null;

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label="Színválasztó"
          value={normalizeHexColor(color) ?? '#8B9AAF'}
          onChange={(e) => {
            const next = e.target.value.toUpperCase();
            setDraft(next);
            onCommit(next);
          }}
          className="w-9 h-8 rounded-lg border border-[#55575E] bg-[#383A40] cursor-pointer shrink-0 p-0.5"
        />
        <input
          type="text"
          aria-label="HEX színkód"
          value={draft}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            const normalized = normalizeHexColor(draft);
            if (normalized) {
              setDraft(normalized);
              onCommit(normalized);
            } else {
              setDraft(color);
            }
          }}
          onChange={(e) => {
            const next = e.target.value;
            setDraft(next);
            const normalized = normalizeHexColor(next);
            if (normalized) {
              onCommit(normalized);
            }
          }}
          placeholder="#8B9AAF"
          className="w-full px-2.5 py-1.5 rounded-lg border border-[#55575E] bg-[#383A40] text-xs font-mono text-[#E2E4E8] focus:outline-none focus:ring-2 focus:ring-[#397FE0]"
        />
      </div>
      {focused && !isValid && (
        <p className="text-[10px] text-amber-400">
          Érvényes HEX formátum: #RGB vagy #RRGGBB
        </p>
      )}
    </div>
  );
}

function NumericAxisInput({
  label,
  value,
  step,
  min,
  disabled = false,
  onCommit,
}: {
  label: string;
  value: number;
  step?: number;
  min?: number;
  disabled?: boolean;
  onCommit: (num: number) => void;
}) {
  const [draft, setDraft] = useState<string>(() => String(value));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(String(value));
    }
  }, [value, focused]);

  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-bold text-[#AEB2BA]">{label}</span>
      <input
        type="number"
        step={step ?? 'any'}
        min={min}
        disabled={disabled}
        value={draft}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          const parsed = Number(draft);
          if (!Number.isFinite(parsed) || (typeof min === 'number' && parsed < min)) {
            setDraft(String(value));
          }
        }}
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() === '' || next === '-' || next === '.') return;
          const parsed = Number(next);
          if (!Number.isFinite(parsed)) return;
          if (typeof min === 'number' && parsed < min) return;
          onCommit(parsed);
        }}
        className="w-full px-2 py-1.5 rounded-lg border border-[#55575E] bg-[#383A40] text-xs font-mono text-[#E2E4E8] disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#397FE0]"
      />
    </label>
  );
}

export interface Model3DEditorModalProps {
  isOpen: boolean;
  initialSceneData?: Model3DSceneProject | null;
  externalModelUrl?: string | null;
  partnerId?: string | null;
  onSaveScene?: (sceneData: Model3DSceneProject) => Promise<void> | void;
  onApplyExportedGlb?: (url: string, sceneData: Model3DSceneProject) => Promise<void> | void;
  onClose: () => void;
}

const PRIMITIVE_BUTTONS: Array<{
  preset: Model3DObjectPreset;
  label: string;
  icon: typeof Box;
}> = [
  { preset: 'cube', label: 'Kocka', icon: Box },
  { preset: 'box', label: 'Téglatest', icon: Box },
  { preset: 'sphere', label: 'Gömb', icon: Circle },
  { preset: 'cylinder', label: 'Henger', icon: Cylinder },
  { preset: 'cone', label: 'Kúp', icon: Triangle },
  { preset: 'plane', label: 'Sík', icon: Square },
];

export default function Model3DEditorModal({
  isOpen,
  initialSceneData,
  externalModelUrl,
  partnerId,
  onSaveScene,
  onApplyExportedGlb,
  onClose,
}: Model3DEditorModalProps) {
  const [project, setProject] = useState<Model3DSceneProject>(() => createEmptySceneProject('cm'));
  const [selectedObjectIds, setSelectedObjectIds] = useState<string[]>([]);
  const [transformMode, setTransformMode] = useState<Model3DTransformMode>('translate');
  const [resetSignal, setResetSignal] = useState(0);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Record<string, boolean>>({});
  const [leftPanelTab, setLeftPanelTab] = useState<'objects' | 'layers'>('objects');
  const [rightPanelTab, setRightPanelTab] = useState<'properties' | 'explode' | 'clipping' | 'views' | 'process' | 'tasks'>('properties');
  const [taskPreviewId, setTaskPreviewId] = useState<string | null>(null);
  const [taskPreviewFeedback, setTaskPreviewFeedback] = useState<'correct' | 'incorrect' | null>(null);
  const [taskPreviewMultiIds, setTaskPreviewMultiIds] = useState<string[]>([]);
  const [taskPreviewMultiEval, setTaskPreviewMultiEval] = useState<MultiObjectTaskEvaluation | null>(null);
  const [taskPreviewSequenceIds, setTaskPreviewSequenceIds] = useState<string[]>([]);
  const [taskPreviewSequenceEval, setTaskPreviewSequenceEval] = useState<ExecutionSequenceEvaluation | null>(null);
  const [taskPreviewErrorObjectEval, setTaskPreviewErrorObjectEval] = useState<ReturnType<typeof evaluateErrorIdentificationObjectSelection> | null>(null);
  const [taskPreviewErrorDiagnosisIds, setTaskPreviewErrorDiagnosisIds] = useState<string[]>([]);
  const [taskPreviewErrorFinalEval, setTaskPreviewErrorFinalEval] = useState<ReturnType<typeof evaluateErrorIdentificationTask> | null>(null);
  const [taskPreviewDecisionIds, setTaskPreviewDecisionIds] = useState<string[]>([]);
  const [taskPreviewDecisionEval, setTaskPreviewDecisionEval] = useState<ReturnType<typeof evaluateProcessDecisionTask> | null>(null);
  const [newTaskType, setNewTaskType] = useState<Model3DInteractiveTaskType>('object_recognition');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPrompt, setNewTaskPrompt] = useState('');
  const [newTaskExplanation, setNewTaskExplanation] = useState('');
  const [newTaskPoints, setNewTaskPoints] = useState('10');
  const [newTaskTargetIds, setNewTaskTargetIds] = useState<string[]>([]);
  const [newTaskSequenceItems, setNewTaskSequenceItems] = useState<Model3DSequenceItem[]>([]);
  const [newSeqLabelDraft, setNewSeqLabelDraft] = useState('');
  const [newSeqDescDraft, setNewSeqDescDraft] = useState('');
  const [newTaskErrorCategory, setNewTaskErrorCategory] = useState<'structural' | 'execution' | 'safety' | 'material' | ''>('');
  const [newTaskDiagnosisOptions, setNewTaskDiagnosisOptions] = useState<Array<{ id: string; label: string; isCorrect: boolean }>>([]);
  const [newDiagLabelDraft, setNewDiagLabelDraft] = useState('');
  const [newTaskDecisionOptions, setNewTaskDecisionOptions] = useState<Array<{ id: string; label: string; isCorrect: boolean; feedback?: string }>>([]);
  const [newDecisionLabelDraft, setNewDecisionLabelDraft] = useState('');
  const [newDecisionFeedbackDraft, setNewDecisionFeedbackDraft] = useState('');
  const [newTaskViewId, setNewTaskViewId] = useState('');
  const [newTaskAnimationStepId, setNewTaskAnimationStepId] = useState('');
  const [newTaskPartialCredit, setNewTaskPartialCredit] = useState(true);
  const [externalGlbNodeNames, setExternalGlbNodeNames] = useState<string[]>([]);
  const [externalGlbMaxExtent, setExternalGlbMaxExtent] = useState<number>(0);
  const [externalGlbError, setExternalGlbError] = useState<string | null>(null);
  const [externalGlbSearch, setExternalGlbSearch] = useState('');
  const [editSeqDrafts, setEditSeqDrafts] = useState<Record<string, string>>({});
  const [editDiagDrafts, setEditDiagDrafts] = useState<Record<string, string>>({});
  const [editDecDrafts, setEditDecDrafts] = useState<Record<string, string>>({});
  const [selectedExternalObjectIds, setSelectedExternalObjectIds] = useState<string[]>([]);
  const selectedExternalObjectId = selectedExternalObjectIds[0] ?? null;
  const setSelectedExternalObjectId = useCallback((id: string | null) => {
    setSelectedExternalObjectIds(id ? [id] : []);
  }, []);
  const externalNodeOverrides = project.externalNodeOverrides ?? EMPTY_EXTERNAL_OVERRIDES;
  const updateExternalNodeOverrides = useCallback(
    (
      updater: (
        prev: Record<string, Model3DExternalNodeOverride>,
      ) => Record<string, Model3DExternalNodeOverride>,
    ) => {
      setProject((prev) => {
        const current = prev.externalNodeOverrides ?? {};
        const next = updater(current);
        const hasKeys = Object.keys(next).length > 0;
        return {
          ...prev,
          externalNodeOverrides: hasKeys ? next : undefined,
        };
      });
    },
    [],
  );
  const [localGlbFile, setLocalGlbFile] = useState<{ name: string; buffer: ArrayBuffer } | null>(null);
  const [externalNodeBaselines, setExternalNodeBaselines] = useState<Record<string, Model3DExternalNodeTransform>>({});
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [layerRenameDraft, setLayerRenameDraft] = useState('');
  const [renamingClipId, setRenamingClipId] = useState<string | null>(null);
  const [clipRenameDraft, setClipRenameDraft] = useState('');
  const [renamingViewId, setRenamingViewId] = useState<string | null>(null);
  const [viewRenameDraft, setViewRenameDraft] = useState('');
  const [renamingStepId, setRenamingStepId] = useState<string | null>(null);
  const [stepRenameDraft, setStepRenameDraft] = useState('');
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [previewState, setPreviewState] = useState<{
    active: boolean;
    isPlaying: boolean;
    stepIndex: number;
    speed: 0.5 | 1 | 2;
    transitionKey: number;
    animateTransition: boolean;
  }>({
    active: false,
    isPlaying: false,
    stepIndex: 0,
    speed: 1,
    transitionKey: 0,
    animateTransition: false,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isUploadingGlb, setIsUploadingGlb] = useState(false);
  const [exportedGlb, setExportedGlb] = useState<GlbExportSuccess | null>(null);
  const [uploadedGlbUrl, setUploadedGlbUrl] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const lastClickedIdRef = useRef<string | null>(null);
  const cameraApiRef = useRef<Model3DEditorCameraApi | null>(null);
  const escapeCancelRef = useRef(false);
  const layerEscapeCancelRef = useRef(false);
  const clipEscapeCancelRef = useRef(false);
  const viewEscapeCancelRef = useRef(false);
  const stepEscapeCancelRef = useRef(false);
  const previewBackupCameraRef = useRef<Model3DCameraPose | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const lastSavedJsonRef = useRef<string>('');
  const exportedForProjectJsonRef = useRef<string>('');

  const resetTaskPreview = useCallback(() => {
    setTaskPreviewId(null);
    setTaskPreviewFeedback(null);
    setTaskPreviewMultiIds([]);
    setTaskPreviewMultiEval(null);
    setTaskPreviewSequenceIds([]);
    setTaskPreviewSequenceEval(null);
    setTaskPreviewErrorObjectEval(null);
    setTaskPreviewErrorDiagnosisIds([]);
    setTaskPreviewErrorFinalEval(null);
    setTaskPreviewDecisionIds([]);
    setTaskPreviewDecisionEval(null);
  }, []);

  const initializedOnOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      initializedOnOpenRef.current = false;
      return;
    }
    if (initializedOnOpenRef.current) return;
    initializedOnOpenRef.current = true;
    if (initialSceneData) {
      const res = deserializeSceneProject(initialSceneData);
      if (res.ok) {
        const clean = serializeSceneProject(res.value);
        setProject(clean);
        lastSavedJsonRef.current = JSON.stringify(clean);
        setSaveError(null);
      } else {
        const fallback = createEmptySceneProject('cm');
        setProject(fallback);
        lastSavedJsonRef.current = JSON.stringify(fallback);
        setSaveError(res.error);
      }
    } else {
      const empty = createEmptySceneProject('cm');
      setProject(empty);
      lastSavedJsonRef.current = JSON.stringify(empty);
      setSaveError(null);
    }
    setSelectedObjectIds([]);
    setRenamingId(null);
    setRenamingLayerId(null);
    setRenamingClipId(null);
    setRenamingViewId(null);
    setRenamingStepId(null);
    setStepRenameDraft('');
    setSelectedStepId(null);
    setLeftPanelTab('objects');
    setRightPanelTab('properties');
    setPendingDeleteId(null);
    setCollapsedGroupIds({});
    setConfirmDiscardOpen(false);
    setSaveNotice(null);
    setIsSaving(false);
    setIsExporting(false);
    setIsUploadingGlb(false);
    setExportedGlb(null);
    exportedForProjectJsonRef.current = '';
    setUploadedGlbUrl(null);
    setExternalGlbNodeNames(initialSceneData?.externalObjectIds ?? []);
    setExternalGlbMaxExtent(0);
    setExternalGlbError(null);
    setExternalGlbSearch('');
    setEditSeqDrafts({});
    setEditDiagDrafts({});
    setEditDecDrafts({});
    setSelectedExternalObjectIds([]);
    setLocalGlbFile(null);
    setExternalNodeBaselines({});
    resetTaskPreview();
    setNewTaskType('object_recognition');
    setNewTaskTitle('');
    setNewTaskPrompt('');
    setNewTaskExplanation('');
    setNewTaskPoints('10');
    setNewTaskTargetIds([]);
    setNewTaskSequenceItems([]);
    setNewSeqLabelDraft('');
    setNewSeqDescDraft('');
    setNewTaskErrorCategory('');
    setNewTaskDiagnosisOptions([]);
    setNewDiagLabelDraft('');
    setNewTaskDecisionOptions([]);
    setNewDecisionLabelDraft('');
    setNewDecisionFeedbackDraft('');
    setNewTaskViewId('');
    setNewTaskAnimationStepId('');
    setNewTaskPartialCredit(true);
    lastClickedIdRef.current = null;
  }, [isOpen, initialSceneData, resetTaskPreview]);

  const externalGlbSource = useMemo(() => {
    if (!isOpen || project.objects.length > 0) return null;
    if (localGlbFile) {
      return { buffer: localGlbFile.buffer };
    }
    const trimmedUrl = externalModelUrl?.trim();
    if (trimmedUrl) {
      return { url: trimmedUrl };
    }
    return null;
  }, [isOpen, project.objects.length, localGlbFile, externalModelUrl]);

  const handleLocalGlbFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSaveError(null);
    setSaveNotice(null);
    setExternalGlbError(null);

    if (!file.name.toLowerCase().endsWith('.glb')) {
      setExternalGlbError('Csak .glb kiterjesztésű bináris 3D modell tölthető be.');
      return;
    }
    if (file.size <= 0 || file.size > MAX_LEARNING_3D_MODEL_BYTES) {
      setExternalGlbError('A GLB fájl mérete 1 bájt és 20 MB között lehet.');
      return;
    }
    if (project.objects.length > 0) {
      setExternalGlbError(
        'Helyi GLB megnyitásához előbb töröld a saját primitív objektumokat (vagy nyiss egy üres 3D blokkot).',
      );
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      const headerSlice = new Uint8Array(buffer, 0, Math.min(12, buffer.byteLength));
      const headerErr = validateGlbHeaderClient(headerSlice, file.size);
      if (headerErr) {
        setExternalGlbError(headerErr);
        return;
      }
      setSelectedExternalObjectIds([]);
      setExternalGlbNodeNames([]);
      setExternalGlbMaxExtent(0);
      setExternalNodeBaselines({});
      setProject((prev) => ({
        ...prev,
        externalNodeOverrides: undefined,
      }));
      setUploadedGlbUrl(null);
      setExportedGlb(null);
      exportedForProjectJsonRef.current = '';
      setLocalGlbFile({ name: file.name, buffer });
      setSaveNotice(`Helyi GLB betöltve előnézetre: ${file.name} (R2-feltöltés nélkül).`);
    } catch {
      setExternalGlbError('A helyi GLB fájl beolvasása sikertelen.');
    }
  };

  const currentProjectJson = useMemo(() => serializeSceneProjectToJson(project), [project]);
  const sortedLayers = useMemo(
    () => [...(project.layers ?? [])].sort((a, b) => a.order - b.order),
    [project.layers],
  );
  const sortedViews = useMemo(
    () => [...(project.educationalViews ?? [])].sort((a, b) => a.order - b.order),
    [project.educationalViews],
  );
  const sortedAnimationSteps = useMemo(
    () => [...(project.animationSteps ?? [])].sort((a, b) => a.order - b.order),
    [project.animationSteps],
  );
  const sortedInteractiveTasks = useMemo(
    () => [...(project.interactiveTasks ?? [])].sort((a, b) => a.order - b.order),
    [project.interactiveTasks],
  );
  const isExternalGlbMode =
    project.objects.length === 0 &&
    Boolean(externalModelUrl?.trim() || localGlbFile || externalGlbNodeNames.length > 0);
  const isTaskPreviewActive = rightPanelTab === 'tasks' && taskPreviewId !== null;
  const isDirty = currentProjectJson !== lastSavedJsonRef.current;
  const hasUnsavedEditorWork =
    isDirty || (Boolean(localGlbFile) && !uploadedGlbUrl);
  const clippingExtentMeters = useMemo(() => {
    let maxExtent = Math.max(5, externalGlbMaxExtent * 0.75);
    for (const obj of project.objects) {
      const rx = (obj.dimensions.width * obj.scale.x) / 2;
      const ry = (obj.dimensions.height * obj.scale.y) / 2;
      const rz = (obj.dimensions.depth * obj.scale.z) / 2;
      maxExtent = Math.max(
        maxExtent,
        Math.abs(obj.position.x) + rx + 1,
        Math.abs(obj.position.y) + ry + 1,
        Math.abs(obj.position.z) + rz + 1,
      );
    }
    return Math.ceil(maxExtent);
  }, [project.objects, externalGlbMaxExtent]);

  useEffect(() => {
    if (!isOpen || !hasUnsavedEditorWork) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isOpen, hasUnsavedEditorWork]);

  const stopProcessPreview = useCallback(() => {
    if (previewTimerRef.current !== null) {
      window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = null;
    }
    setPreviewState((prev) => ({
      ...prev,
      active: false,
      isPlaying: false,
      transitionKey: prev.transitionKey + 1,
      animateTransition: false,
    }));
    const backupCam = previewBackupCameraRef.current;
    previewBackupCameraRef.current = null;
    if (backupCam) {
      cameraApiRef.current?.setCameraPose(backupCam, false);
    }
  }, []);

  const enterPreviewAtStep = useCallback(
    (
      targetIdx: number,
      opts?: { play?: boolean; animate?: boolean; speedOverride?: 0.5 | 1 | 2 },
    ) => {
      if (sortedAnimationSteps.length === 0) return;
      const clampedIdx = Math.max(0, Math.min(sortedAnimationSteps.length - 1, targetIdx));
      const targetStep = sortedAnimationSteps[clampedIdx];
      if (!previewBackupCameraRef.current && !previewState.active) {
        previewBackupCameraRef.current = cameraApiRef.current?.getCameraPose() ?? null;
      }
      const nextSpeed = opts?.speedOverride ?? previewState.speed;
      const animate = opts?.animate ?? true;
      setSelectedStepId(targetStep.id);
      setPreviewState((prev) => ({
        ...prev,
        active: true,
        isPlaying: opts?.play ?? prev.isPlaying,
        stepIndex: clampedIdx,
        speed: nextSpeed,
        transitionKey: prev.transitionKey + 1,
        animateTransition: animate,
      }));
      if (targetStep.camera) {
        const camDuration = Math.max(100, Math.round(targetStep.durationMs / nextSpeed));
        cameraApiRef.current?.setCameraPose(targetStep.camera, animate, camDuration);
      }
    },
    [sortedAnimationSteps, previewState.active, previewState.speed],
  );

  useEffect(() => {
    if (!isOpen) {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      previewBackupCameraRef.current = null;
      setPreviewState((prev) =>
        prev.active || prev.isPlaying
          ? { ...prev, active: false, isPlaying: false }
          : prev,
      );
      return;
    }

    if (!previewState.active || !previewState.isPlaying || sortedAnimationSteps.length === 0) {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
      return;
    }

    const currentStep = sortedAnimationSteps[previewState.stepIndex];
    if (!currentStep) {
      setPreviewState((prev) => ({ ...prev, isPlaying: false }));
      return;
    }

    const waitMs = Math.max(100, Math.round(currentStep.durationMs / previewState.speed));
    previewTimerRef.current = window.setTimeout(() => {
      previewTimerRef.current = null;
      if (previewState.stepIndex + 1 < sortedAnimationSteps.length) {
        enterPreviewAtStep(previewState.stepIndex + 1, { play: true, animate: true });
      } else {
        setPreviewState((prev) => ({ ...prev, isPlaying: false }));
      }
    }, waitMs);

    return () => {
      if (previewTimerRef.current !== null) {
        window.clearTimeout(previewTimerRef.current);
        previewTimerRef.current = null;
      }
    };
  }, [
    isOpen,
    previewState.active,
    previewState.isPlaying,
    previewState.stepIndex,
    previewState.speed,
    sortedAnimationSteps,
    enterPreviewAtStep,
  ]);

  const activePreviewStep = previewState.active
    ? sortedAnimationSteps[previewState.stepIndex] ?? null
    : null;

  const canvasAnimationPreview: Model3DEditorAnimationPreview | undefined = previewState.active
    ? {
        active: true,
        targetStep: activePreviewStep,
        transitionDurationMs: activePreviewStep
          ? Math.max(100, Math.round(activePreviewStep.durationMs / previewState.speed))
          : 300,
        animateTransition: previewState.animateTransition,
        transitionKey: previewState.transitionKey,
      }
    : undefined;

  useEffect(() => {
    if (!exportedGlb || isUploadingGlb) return;
    if (currentProjectJson !== exportedForProjectJsonRef.current) {
      setExportedGlb(null);
      exportedForProjectJsonRef.current = '';
      setUploadedGlbUrl(null);
    }
  }, [currentProjectJson, exportedGlb, isUploadingGlb]);

  const handleRequestClose = useCallback(() => {
    if (isSaving || isExporting || isUploadingGlb) return;
    if (previewState.active) {
      stopProcessPreview();
    }
    if (hasUnsavedEditorWork) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [isSaving, isExporting, isUploadingGlb, previewState.active, stopProcessPreview, hasUnsavedEditorWork, onClose]);

  const handleRightTabChange = useCallback(
    (nextTab: 'properties' | 'explode' | 'clipping' | 'views' | 'process' | 'tasks') => {
      if (nextTab !== 'process' && previewState.active) {
        stopProcessPreview();
      }
      if (nextTab !== 'tasks' && taskPreviewId !== null) {
        resetTaskPreview();
      }
      setRightPanelTab(nextTab);
    },
    [previewState.active, stopProcessPreview, taskPreviewId, resetTaskPreview],
  );

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      if (renamingId !== null) {
        escapeCancelRef.current = true;
        setRenamingId(null);
        return;
      }
      if (renamingLayerId !== null) {
        layerEscapeCancelRef.current = true;
        setRenamingLayerId(null);
        return;
      }
      if (renamingClipId !== null) {
        clipEscapeCancelRef.current = true;
        setRenamingClipId(null);
        return;
      }
      if (renamingViewId !== null) {
        viewEscapeCancelRef.current = true;
        setRenamingViewId(null);
        return;
      }
      if (renamingStepId !== null) {
        stepEscapeCancelRef.current = true;
        setRenamingStepId(null);
        return;
      }
      if (pendingDeleteId !== null) {
        setPendingDeleteId(null);
        return;
      }
      if (confirmDiscardOpen) {
        setConfirmDiscardOpen(false);
        return;
      }
      handleRequestClose();
    };
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
  }, [isOpen, renamingId, renamingLayerId, renamingClipId, renamingViewId, renamingStepId, pendingDeleteId, confirmDiscardOpen, handleRequestClose]);

  const handleObjectTransform = useCallback(
    (
      id: string,
      transform: { position: Model3DVec3; rotation: Model3DVec3; scale: Model3DVec3 },
    ) => {
      setProject((prev) => {
        const current = prev.objects.find((o) => o.id === id);
        if (!current) return prev;
        if (selectedObjectIds.length <= 1 || !selectedObjectIds.includes(id)) {
          return {
            ...prev,
            objects: prev.objects.map((o) =>
              o.id === id ? applyObjectTransformMeters(o, transform) : o,
            ),
          };
        }
        const dx = transform.position.x - current.position.x;
        const dy = transform.position.y - current.position.y;
        const dz = transform.position.z - current.position.z;
        const drx = transform.rotation.x - current.rotation.x;
        const dry = transform.rotation.y - current.rotation.y;
        const drz = transform.rotation.z - current.rotation.z;
        const sxRatio = current.scale.x !== 0 ? transform.scale.x / current.scale.x : 1;
        const syRatio = current.scale.y !== 0 ? transform.scale.y / current.scale.y : 1;
        const szRatio = current.scale.z !== 0 ? transform.scale.z / current.scale.z : 1;
        return {
          ...prev,
          objects: prev.objects.map((o) => {
            if (o.id === id) {
              return applyObjectTransformMeters(o, transform);
            }
            if (!selectedObjectIds.includes(o.id) || getEffectiveObjectLocked(o, prev.layers)) {
              return o;
            }
            return applyObjectTransformMeters(o, {
              position: {
                x: o.position.x + dx,
                y: o.position.y + dy,
                z: o.position.z + dz,
              },
              rotation: {
                x: o.rotation.x + drx,
                y: o.rotation.y + dry,
                z: o.rotation.z + drz,
              },
              scale: {
                x: Math.max(MIN_GEOMETRY_SIZE_METERS, o.scale.x * sxRatio),
                y: Math.max(MIN_GEOMETRY_SIZE_METERS, o.scale.y * syRatio),
                z: Math.max(MIN_GEOMETRY_SIZE_METERS, o.scale.z * szRatio),
              },
            });
          }),
        };
      });
    },
    [selectedObjectIds],
  );

  const handleTaskPreviewObjectPick = useCallback(
    (id: string) => {
      const previewTask = sortedInteractiveTasks.find((t) => t.id === taskPreviewId);
      if (!previewTask || !id || id === WHOLE_EXTERNAL_MODEL_ID) return;
      if (previewTask.type === 'multi_object_recognition') {
        if (taskPreviewMultiEval !== null) return;
        setTaskPreviewMultiIds((prev) =>
          prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
        );
        return;
      }
      if (previewTask.type === 'error_identification') {
        if (taskPreviewErrorObjectEval !== null) return;
        setTaskPreviewMultiIds((prev) =>
          prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
        );
        return;
      }
      if (previewTask.type === 'execution_sequence' || previewTask.type === 'process_decision') {
        return;
      }
      setTaskPreviewFeedback(id === previewTask.targetObjectId ? 'correct' : 'incorrect');
    },
    [sortedInteractiveTasks, taskPreviewId, taskPreviewMultiEval, taskPreviewErrorObjectEval],
  );

  const handleSelectExternalObject = useCallback(
    (id: string | null, opts?: { multi?: boolean }) => {
      if (isTaskPreviewActive) {
        if (!id || id === WHOLE_EXTERNAL_MODEL_ID) return;
        handleTaskPreviewObjectPick(id);
        return;
      }
      if (!id) {
        setSelectedExternalObjectIds([]);
        return;
      }
      if (id === WHOLE_EXTERNAL_MODEL_ID) {
        setSelectedExternalObjectIds([WHOLE_EXTERNAL_MODEL_ID]);
        return;
      }
      if (opts?.multi) {
        setSelectedExternalObjectIds((prev) => {
          const filtered = prev.filter((item) => item !== WHOLE_EXTERNAL_MODEL_ID);
          if (filtered.includes(id)) {
            return filtered.filter((item) => item !== id);
          }
          return [...filtered, id];
        });
        return;
      }
      setSelectedExternalObjectIds([id]);
    },
    [isTaskPreviewActive, handleTaskPreviewObjectPick],
  );

  const handleSelectObject = useCallback(
    (id: string | null, opts?: { multi?: boolean; shift?: boolean }) => {
      if (isTaskPreviewActive) {
        if (!id) return;
        handleTaskPreviewObjectPick(id);
        return;
      }
      if (!id) {
        setSelectedObjectIds([]);
        lastClickedIdRef.current = null;
        return;
      }

      if (opts?.shift && lastClickedIdRef.current) {
        const list = project.objects;
        const startIdx = list.findIndex((o) => o.id === lastClickedIdRef.current);
        const endIdx = list.findIndex((o) => o.id === id);
        if (startIdx >= 0 && endIdx >= 0) {
          const [lo, hi] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
          setSelectedObjectIds(list.slice(lo, hi + 1).map((o) => o.id));
          return;
        }
      }

      if (opts?.multi) {
        setSelectedObjectIds((prev) =>
          prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
        );
        lastClickedIdRef.current = id;
        return;
      }

      setSelectedObjectIds([id]);
      lastClickedIdRef.current = id;
    },
    [project.objects, isTaskPreviewActive, handleTaskPreviewObjectPick],
  );

  if (!isOpen) return null;

  const primarySelectedId =
    selectedObjectIds.length > 0 ? selectedObjectIds[selectedObjectIds.length - 1] : null;
  const selectedObject = project.objects.find((o) => o.id === primarySelectedId) || null;
  const activeSingleTaskTargetId =
    project.objects.length > 0
      ? selectedObject?.id ?? null
      : selectedExternalObjectId && selectedExternalObjectId !== WHOLE_EXTERNAL_MODEL_ID
        ? selectedExternalObjectId
        : null;
  const activeTaskSelectableIds =
    project.objects.length > 0
      ? selectedObjectIds
      : selectedExternalObjectIds.filter((id) => id !== WHOLE_EXTERNAL_MODEL_ID);
  const pendingDeleteObject = pendingDeleteId
    ? project.objects.find((o) => o.id === pendingDeleteId) || null
    : null;
  const pendingDeleteAffectedTaskCount = pendingDeleteObject
    ? (project.interactiveTasks ?? []).filter(
        (t) =>
          t.targetObjectId === pendingDeleteObject.id ||
          (t.targetObjectIds ?? []).includes(pendingDeleteObject.id),
      ).length
    : 0;

  const handleAddObject = (preset: Model3DObjectPreset) => {
    if (isExternalGlbMode || project.objects.length >= MAX_SCENE_OBJECTS) return;
    const nextObj = createDefaultSceneObject(
      preset,
      project.objects.length + 1,
      project.objects.length,
    );
    setProject((prev) => {
      if (prev.objects.length >= MAX_SCENE_OBJECTS) return prev;
      return {
        ...prev,
        objects: [...prev.objects, nextObj],
      };
    });
    setSelectedObjectIds([nextObj.id]);
    lastClickedIdRef.current = nextObj.id;
  };

  const handleDuplicateObject = (obj: Model3DSceneObject) => {
    const dup = duplicateSceneObject(obj, project.objects.length, project.unit);
    if (!dup) return;
    setProject((prev) => {
      if (prev.objects.length >= MAX_SCENE_OBJECTS) return prev;
      return {
        ...prev,
        objects: [...prev.objects, dup],
      };
    });
    setSelectedObjectIds([dup.id]);
    lastClickedIdRef.current = dup.id;
  };

  const handleCommitRename = (objId: string) => {
    if (escapeCancelRef.current) {
      escapeCancelRef.current = false;
      setRenamingId(null);
      return;
    }
    setProject((prev) => ({
      ...prev,
      objects: prev.objects.map((o) => {
        if (o.id !== objId) return o;
        return renameSceneObject(o, renameDraft) ?? o;
      }),
    }));
    setRenamingId(null);
  };

  const handleCommitLayerRename = (layerId: string) => {
    if (layerEscapeCancelRef.current) {
      layerEscapeCancelRef.current = false;
      setRenamingLayerId(null);
      return;
    }
    setProject((prev) => renameSceneLayer(prev, layerId, layerRenameDraft) ?? prev);
    setRenamingLayerId(null);
  };

  const handleCommitClipRename = (clipId: string) => {
    if (clipEscapeCancelRef.current) {
      clipEscapeCancelRef.current = false;
      setRenamingClipId(null);
      return;
    }
    setProject((prev) => ({
      ...prev,
      clippingPlanes:
        renameClippingPlane(prev.clippingPlanes ?? [], clipId, clipRenameDraft) ??
        prev.clippingPlanes,
    }));
    setRenamingClipId(null);
  };

  const handleCommitViewRename = (viewId: string) => {
    if (viewEscapeCancelRef.current) {
      viewEscapeCancelRef.current = false;
      setRenamingViewId(null);
      return;
    }
    setProject((prev) => ({
      ...prev,
      educationalViews:
        renameEducationalView(prev.educationalViews ?? [], viewId, viewRenameDraft) ??
        prev.educationalViews,
    }));
    setRenamingViewId(null);
  };

  const handleCreateGroup = () => {
    if (selectedObjectIds.length < 2) return;
    const res = createSceneGroupFromSelection(project, selectedObjectIds);
    if (!res) return;
    setProject(res.project);
  };

  const handleUnitChange = (unit: Model3DUnit) => {
    setProject((prev) => ({ ...prev, unit }));
  };

  const handleSaveScene = async () => {
    if (!onSaveScene || isSaving) return;
    if (previewState.active) {
      stopProcessPreview();
    }
    setIsSaving(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const cleanScene = serializeSceneProject(project);
      await onSaveScene(cleanScene);
      lastSavedJsonRef.current = JSON.stringify(cleanScene);
      setProject(cleanScene);
      setSaveNotice(
        localGlbFile && !uploadedGlbUrl
          ? 'Jelenetadatok átadva a tananyagszerkesztőnek, de a helyi GLB fájlt a „GLB exportálása” -> „Feltöltés R2 tárhelyre” gombbal kell feltölteni!'
          : 'Jelenet átadva a tananyagszerkesztőnek. A végleges mentéshez mentsd a tananyagot!',
      );
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült elmenteni a 3D jelenetet. Próbáld újra!',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportGlb = async () => {
    if (isExporting || isUploadingGlb || isSaving) return;
    setIsExporting(true);
    setSaveError(null);
    setSaveNotice(null);
    setUploadedGlbUrl(null);
    try {
      let result;
      if (project.objects.length === 0) {
        const extRoot = cameraApiRef.current?.getExternalExportRoot?.();
        if (!extRoot) {
          setExportedGlb(null);
          exportedForProjectJsonRef.current = '';
          setSaveError('Nincs exportálható 3D objektum vagy betöltött GLB modell a jelenetben.');
          return;
        }
        result = await exportExternalObject3DToGlb(extRoot, project);
      } else {
        result = await exportSceneToGlb(project);
      }
      if (!result.ok) {
        setExportedGlb(null);
        exportedForProjectJsonRef.current = '';
        setSaveError(result.error);
        return;
      }
      exportedForProjectJsonRef.current = currentProjectJson;
      setExportedGlb(result);
    } catch (err) {
      setExportedGlb(null);
      exportedForProjectJsonRef.current = '';
      setSaveError(
        err instanceof Error ? err.message : 'Váratlan hiba történt a GLB exportálásakor.',
      );
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadExportedGlb = () => {
    if (!exportedGlb) return;
    const url = URL.createObjectURL(exportedGlb.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportedGlb.file.name || 'epitotudas-scene.glb';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleUploadExportedGlb = async () => {
    if (!exportedGlb || isUploadingGlb || isExporting || isSaving) return;
    setIsUploadingGlb(true);
    setSaveError(null);
    setSaveNotice(null);
    try {
      const uploaded = await uploadLearning3dModel(exportedGlb.file, { partnerId });
      await onApplyExportedGlb?.(uploaded.url, exportedGlb.sceneSnapshot);
      const nextJson = JSON.stringify(exportedGlb.sceneSnapshot);
      setProject(exportedGlb.sceneSnapshot);
      setLocalGlbFile(null);
      lastSavedJsonRef.current = nextJson;
      exportedForProjectJsonRef.current = nextJson;
      setUploadedGlbUrl(uploaded.url);
      setSaveNotice(
        `GLB feltöltve (${exportedGlb.sizeMbText} MB) és beillesztve a tananyagba. A végleges mentéshez mentsd a tananyagot!`,
      );
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'A GLB feltöltése az R2 tárhelyre sikertelen. Próbáld újra!',
      );
    } finally {
      setIsUploadingGlb(false);
    }
  };

  const explodeConfig: Model3DExplodeConfig = project.explodeConfig ?? DEFAULT_EXPLODE_CONFIG;
  const isExplodedActive = Boolean(explodeConfig.enabled);

  const updateExplodeConfig = (patch: Partial<Model3DExplodeConfig>) => {
    setProject((prev) => {
      const current = prev.explodeConfig ?? DEFAULT_EXPLODE_CONFIG;
      return {
        ...prev,
        explodeConfig: {
          ...current,
          ...patch,
        },
      };
    });
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[1150] flex flex-col w-full h-[100dvh] bg-[#424242] text-[#E2E4E8] overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="3D Szerkesztő Stúdió"
      onContextMenu={(e) => {
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
        e.preventDefault();
      }}
      onMouseDown={(e) => {
        if (e.button !== 2) return;
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
        e.preventDefault();
      }}
    >
      {/* Top Toolbar */}
      <header className="shrink-0 min-h-14 border-b border-[#55575E]/70 bg-[#303238] px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#397FE0]/20 border border-[#35C6A0]/50 flex items-center justify-center shrink-0">
            <Box className="w-4 h-4 text-[#35C6A0]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold tracking-tight truncate">
              3D Szerkesztő Stúdió
            </h2>
            <p className="text-[11px] text-[#AEB2BA] truncate">
              1 egység = 1 méter · Rács: 10 m
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="inline-flex rounded-lg border border-[#55575E] bg-[#383A40] p-0.5" role="group" aria-label="Transzformációs mód">
            {(
              [
                { mode: 'translate', label: 'Mozgatás', icon: Move },
                { mode: 'rotate', label: 'Forgatás', icon: RotateCw },
                { mode: 'scale', label: 'Méretezés', icon: Maximize2 },
              ] as const
            ).map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                title={label}
                aria-pressed={transformMode === mode}
                onClick={() => setTransformMode(mode)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  transformMode === mode
                    ? 'bg-[#397FE0] text-white'
                    : 'text-[#AEB2BA] hover:text-white'
                }`}
              >
                <Icon size={12} />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-lg border border-[#55575E] bg-[#383A40] p-0.5" role="group" aria-label="Mértékegység">
            {(['mm', 'cm', 'm'] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                title={`Mértékegység: ${unit}`}
                aria-pressed={project.unit === unit}
                onClick={() => handleUnitChange(unit)}
                className={`px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                  project.unit === unit
                    ? 'bg-[#397FE0] text-white'
                    : 'text-[#AEB2BA] hover:text-white'
                }`}
              >
                {unit}
              </button>
            ))}
          </div>

          <button
            type="button"
            title={project.settings.showGrid ? 'Rács elrejtése' : 'Rács megjelenítése'}
            aria-pressed={project.settings.showGrid}
            onClick={() =>
              setProject((p) => ({
                ...p,
                settings: { ...p.settings, showGrid: !p.settings.showGrid },
              }))
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              project.settings.showGrid
                ? 'bg-[#383A40] text-[#35C6A0] border-[#35C6A0]/60'
                : 'bg-[#383A40] text-[#AEB2BA] border-[#55575E]/70'
            }`}
          >
            <Grid size={13} />
            <span>Rács</span>
          </button>

          <button
            type="button"
            title={project.settings.showAxes ? 'Tengelyek elrejtése' : 'Tengelyek megjelenítése'}
            aria-pressed={project.settings.showAxes}
            onClick={() =>
              setProject((p) => ({
                ...p,
                settings: { ...p.settings, showAxes: !p.settings.showAxes },
              }))
            }
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
              project.settings.showAxes
                ? 'bg-[#383A40] text-[#35C6A0] border-[#35C6A0]/60'
                : 'bg-[#383A40] text-[#AEB2BA] border-[#55575E]/70'
            }`}
          >
            <Move3d size={13} />
            <span>Tengelyek</span>
          </button>

          <button
            type="button"
            title="Kamera visszaállítása alapnézetbe"
            onClick={() => setResetSignal((s) => s + 1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-[#55575E] bg-[#383A40] text-[#E2E4E8] hover:border-[#397FE0] cursor-pointer transition-colors"
          >
            <RotateCcw size={13} />
            <span>Alapnézet</span>
          </button>

          <label
            title="Helyi .glb fájl megnyitása előnézetre és feladatokhoz (R2 feltöltés nélkül)"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-[#55575E] bg-[#383A40] text-[#E2E4E8] hover:border-[#35C6A0] hover:text-white cursor-pointer transition-colors"
          >
            <Upload size={13} className="text-[#35C6A0]" />
            <span>Helyi GLB megnyitása</span>
            <input
              type="file"
              accept=".glb,model/gltf-binary"
              disabled={isSaving || isExporting || isUploadingGlb}
              onChange={(e) => void handleLocalGlbFileChange(e)}
              className="hidden"
            />
          </label>

          <button
            type="button"
            title="Jelenet exportálása bináris GLB fájlba"
            disabled={isExporting || isUploadingGlb || isSaving}
            onClick={handleExportGlb}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <FileDown size={13} />
            <span>{isExporting ? 'Exportálás...' : 'GLB exportálása'}</span>
          </button>

          {onSaveScene && (
            <button
              type="button"
              title="3D jelenet átadása a tananyagszerkesztőnek"
              disabled={isSaving || isExporting || isUploadingGlb}
              onClick={handleSaveScene}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
            >
              <Save size={13} />
              <span>{isSaving ? 'Mentés...' : 'Jelenet mentése'}</span>
            </button>
          )}

          <button
            type="button"
            title="3D szerkesztő bezárása"
            disabled={isSaving || isExporting || isUploadingGlb}
            onClick={handleRequestClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white/10 hover:bg-white/20 text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
          >
            <X size={14} />
            <span>Bezárás</span>
          </button>
        </div>
      </header>

      {exportedGlb && (
        <div
          role="region"
          aria-label="GLB export és feltöltés"
          className="shrink-0 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border-b bg-[#383A40] border-[#397FE0]/50 text-[#E2E4E8]"
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 font-bold text-[#E2E4E8]">
              <CheckCircle2 size={14} className="text-[#35C6A0] shrink-0" />
              GLB export kész ({exportedGlb.sizeMbText} MB · {exportedGlb.objectCount} objektum · tömörítetlen)
            </span>
            {uploadedGlbUrl && (
              <span className="text-[11px] font-mono text-[#35C6A0] truncate max-w-md">
                {uploadedGlbUrl}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadExportedGlb}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold border border-[#55575E] bg-[#303238] hover:border-[#397FE0] text-[#E2E4E8] cursor-pointer transition-colors"
            >
              <Download size={12} />
              <span>GLB letöltése</span>
            </button>
            {!uploadedGlbUrl && (
              <button
                type="button"
                disabled={isUploadingGlb}
                onClick={handleUploadExportedGlb}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-50 cursor-pointer transition-colors"
              >
                {saveError ? <RefreshCw size={12} /> : <Upload size={12} />}
                <span>
                  {isUploadingGlb
                    ? 'Feltöltés R2-re...'
                    : saveError
                    ? 'Újrapróbálás'
                    : 'Feltöltés R2 tárhelyre'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {(saveError || saveNotice) && (
        <div
          role={saveError ? 'alert' : 'status'}
          className={`shrink-0 px-4 py-2 text-xs font-semibold flex items-center justify-between gap-3 border-b ${
            saveError
              ? 'bg-red-950/80 border-red-500/40 text-red-200'
              : 'bg-[#383A40] border-[#35C6A0]/50 text-[#35C6A0]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {saveError ? (
              <AlertCircle size={14} className="shrink-0 text-red-400" />
            ) : (
              <CheckCircle2 size={14} className="shrink-0 text-[#35C6A0]" />
            )}
            <span className="truncate">{saveError || saveNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setSaveError(null);
              setSaveNotice(null);
            }}
            className="text-[#AEB2BA] hover:text-white cursor-pointer shrink-0"
            aria-label="Értesítés bezárása"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Main 3-column Workspace */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* Left Panel: Primitive Palette & Object List */}
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-[#55575E]/70 bg-[#303238] p-3 flex flex-col gap-3 lg:overflow-y-auto">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#35C6A0] mb-2">
              Alapobjektumok hozzáadása
            </p>
            <div className="grid grid-cols-3 lg:grid-cols-2 gap-1.5">
              {PRIMITIVE_BUTTONS.map(({ preset, label, icon: Icon }) => (
                <button
                  key={preset}
                  type="button"
                  title={
                    isExternalGlbMode
                      ? 'Külső GLB modell betöltve – primitív objektum hozzáadása nem engedélyezett ebben a módban'
                      : project.objects.length >= MAX_SCENE_OBJECTS
                        ? `Elérted a maximum ${MAX_SCENE_OBJECTS} objektumos korlátot`
                        : `${label} hozzáadása`
                  }
                  disabled={isExternalGlbMode || project.objects.length >= MAX_SCENE_OBJECTS}
                  onClick={() => handleAddObject(preset)}
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-bold border border-[#55575E]/70 bg-[#383A40] hover:border-[#397FE0] hover:bg-[#383A40] text-[#E2E4E8] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Icon size={13} className="text-[#35C6A0] shrink-0" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
            {isExternalGlbMode && (
              <p className="mt-1.5 text-[10px] text-[#AEB2BA] leading-snug">
                Külső GLB mód aktív: az alapobjektumok hozzáadása tiltva van a meglévő modell és feladatok védelme érdekében.
              </p>
            )}
          </div>

          <div className="inline-flex rounded-lg border border-[#55575E] bg-[#383A40] p-0.5" role="tablist" aria-label="Bal oldali nézet">
            <button
              type="button"
              role="tab"
              aria-selected={leftPanelTab === 'objects'}
              onClick={() => setLeftPanelTab('objects')}
              className={`flex-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                leftPanelTab === 'objects'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              Objektumok ({project.objects.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftPanelTab === 'layers'}
              onClick={() => setLeftPanelTab('layers')}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                leftPanelTab === 'layers'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              <Layers size={11} />
              <span>Rétegek ({sortedLayers.length})</span>
            </button>
          </div>

          {leftPanelTab === 'layers' ? (
            <div className="flex-1 min-h-0 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#35C6A0]">
                  Szerkezeti rétegek
                </p>
                <button
                  type="button"
                  title="Új réteg létrehozása"
                  onClick={() => {
                    const res = createSceneLayer(project);
                    setProject(res.project);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] cursor-pointer transition-colors"
                >
                  <Plus size={12} />
                  <span>Új réteg</span>
                </button>
              </div>

              {selectedObjectIds.length > 0 && sortedLayers.length > 0 && (
                <label className="block rounded-lg border border-[#55575E] bg-[#383A40]/60 p-2 space-y-1">
                  <span className="block text-[10px] font-bold text-[#35C6A0]">
                    {selectedObjectIds.length} kijelölt objektum áthelyezése:
                  </span>
                  <select
                    aria-label="Kijelölt objektumok áthelyezése rétegbe"
                    value=""
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) return;
                      const nextLayerId = val === '__none__' ? null : val;
                      setProject((prev) =>
                        assignObjectsToLayer(prev, selectedObjectIds, nextLayerId),
                      );
                    }}
                    className="w-full px-2 py-1 rounded bg-[#383A40] border border-[#55575E] text-[11px] text-[#E2E4E8] focus:outline-none focus:ring-2 focus:ring-[#397FE0]"
                  >
                    <option value="">Válassz célréteget...</option>
                    <option value="__none__">Réteg nélküli</option>
                    {sortedLayers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {sortedLayers.length === 0 ? (
                <p className="text-xs text-[#AEB2BA] italic py-2 leading-relaxed">
                  Még nincs réteg. Hozz létre rétegeket (pl. Alapfalazat, Hőszigetelés, Vakolat) az objektumok rendszerezéséhez!
                </p>
              ) : (
                <ul className="space-y-1.5 max-h-60 lg:max-h-none overflow-y-auto">
                  {sortedLayers.map((layer, idx) => {
                    const layerObjectCount = project.objects.filter(
                      (o) => o.layerId === layer.id,
                    ).length;
                    const isRenamingLayer = renamingLayerId === layer.id;
                    return (
                      <li
                        key={layer.id}
                        className={`rounded-lg border border-[#55575E]/70 bg-[#383A40] p-2 text-xs space-y-1.5 ${
                          !layer.visible ? 'opacity-55' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0 flex-1">
                            <input
                              type="color"
                              aria-label={`Réteg színe: ${layer.name}`}
                              title="Réteg színének módosítása"
                              value={layer.color}
                              onChange={(e) => {
                                const nextColor = e.target.value;
                                setProject((prev) =>
                                  setSceneLayerColor(prev, layer.id, nextColor) ?? prev,
                                );
                              }}
                              className="w-5 h-5 rounded border border-white/20 bg-transparent cursor-pointer shrink-0 p-0"
                            />
                            {isRenamingLayer ? (
                              <input
                                type="text"
                                autoFocus
                                aria-label="Réteg átnevezése"
                                value={layerRenameDraft}
                                onFocus={() => {
                                  layerEscapeCancelRef.current = false;
                                }}
                                onChange={(e) => setLayerRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.nativeEvent.stopImmediatePropagation();
                                    handleCommitLayerRename(layer.id);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.nativeEvent.stopImmediatePropagation();
                                    layerEscapeCancelRef.current = true;
                                    setRenamingLayerId(null);
                                  }
                                }}
                                onBlur={() => handleCommitLayerRename(layer.id)}
                                className="w-full px-1.5 py-0.5 rounded bg-[#383A40] border border-[#397FE0] text-xs text-white focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onDoubleClick={() => {
                                  setRenamingLayerId(layer.id);
                                  setLayerRenameDraft(layer.name);
                                }}
                                onClick={() => {
                                  const ids = getObjectIdsInLayer(project, layer.id, true);
                                  if (ids.length > 0) {
                                    setSelectedObjectIds(ids);
                                    lastClickedIdRef.current = ids[ids.length - 1];
                                  }
                                }}
                                title="Kattintás: réteg objektumainak kijelölése · Dupla kattintás: átnevezés"
                                className="font-bold text-[#E2E4E8] truncate text-left flex-1 cursor-pointer hover:text-[#35C6A0]"
                              >
                                {layer.name}
                              </button>
                            )}
                          </div>
                          <span className="text-[10px] font-semibold text-[#AEB2BA] shrink-0">
                            {layerObjectCount}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-white/5">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              title="Feljebb a sorrendben"
                              disabled={idx === 0}
                              onClick={() =>
                                setProject((prev) => moveSceneLayerOrder(prev, layer.id, 'up'))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              title="Lejjebb a sorrendben"
                              disabled={idx === sortedLayers.length - 1}
                              onClick={() =>
                                setProject((prev) => moveSceneLayerOrder(prev, layer.id, 'down'))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              title="Réteg objektumainak kijelölése"
                              disabled={layerObjectCount === 0}
                              onClick={() => {
                                const ids = getObjectIdsInLayer(project, layer.id, true);
                                setSelectedObjectIds(ids);
                                lastClickedIdRef.current = ids.length > 0 ? ids[ids.length - 1] : null;
                              }}
                              className="p-1 rounded text-[#AEB2BA] hover:text-[#35C6A0] hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            >
                              <MousePointerClick size={11} />
                            </button>
                          </div>

                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              title="Réteg átnevezése"
                              onClick={() => {
                                setRenamingLayerId(layer.id);
                                setLayerRenameDraft(layer.name);
                              }}
                              className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Edit2 size={11} />
                            </button>
                            <button
                              type="button"
                              title={layer.visible ? 'Réteg elrejtése' : 'Réteg megjelenítése'}
                              onClick={() =>
                                setProject((prev) => toggleSceneLayerVisibility(prev, layer.id))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-[#35C6A0] hover:bg-white/10 cursor-pointer"
                            >
                              {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                            </button>
                            <button
                              type="button"
                              title={layer.locked ? 'Réteg feloldása' : 'Réteg zárolása'}
                              onClick={() =>
                                setProject((prev) => toggleSceneLayerLock(prev, layer.id))
                              }
                              className={`p-1 rounded hover:bg-white/10 cursor-pointer ${
                                layer.locked ? 'text-amber-400' : 'text-[#AEB2BA] hover:text-white'
                              }`}
                            >
                              {layer.locked ? <Lock size={11} /> : <Unlock size={11} />}
                            </button>
                            <button
                              type="button"
                              title="Réteg törlése (az objektumok megmaradnak)"
                              onClick={() =>
                                setProject((prev) => deleteSceneLayer(prev, layer.id))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#AEB2BA]">
                Jelenet objektumai
              </p>
              <div className="flex items-center gap-2">
                {selectedObjectIds.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleCreateGroup}
                    title="Kijelöltek csoportosítása"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#397FE0]/20 text-[#35C6A0] border border-[#35C6A0]/50 hover:bg-[#397FE0]/30 cursor-pointer"
                  >
                    <FolderPlus size={11} />
                    <span>Csoport</span>
                  </button>
                )}
                <span className="text-[11px] font-bold text-[#35C6A0]">
                  {project.objects.length} / {MAX_SCENE_OBJECTS}
                </span>
              </div>
            </div>

            {project.objects.length === 0 ? (
              externalGlbNodeNames.length > 0 || externalModelUrl || localGlbFile ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleSelectExternalObject(WHOLE_EXTERNAL_MODEL_ID)}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                      selectedExternalObjectId === WHOLE_EXTERNAL_MODEL_ID
                        ? 'bg-[#397FE0] text-white border-[#397FE0]'
                        : 'bg-[#383A40] text-[#E2E4E8] border-[#55575E] hover:border-[#35C6A0]'
                    }`}
                  >
                    <Box size={13} />
                    <span>Teljes modell kijelölése</span>
                  </button>
                  <p className="text-[10px] text-[#AEB2BA]">
                    Több elem kijelölése: Ctrl / Shift + kattintás a vásznon vagy a listában.
                  </p>
                  <div className="space-y-1 max-h-48 lg:max-h-72 overflow-y-auto pr-0.5">
                    {externalGlbNodeNames.map((nodeName) => {
                      const isSel = selectedExternalObjectIds.includes(nodeName);
                      const isHidden = externalNodeOverrides[nodeName]?.visible === false;
                      return (
                        <div
                          key={nodeName}
                          className={`flex items-center justify-between gap-1 rounded-lg border px-2 py-1 text-[11px] transition-colors ${
                            isSel
                              ? 'border-[#397FE0] bg-[#397FE0]/20 text-white'
                              : 'border-[#55575E]/60 bg-[#383A40] text-[#E2E4E8] hover:border-[#35C6A0]/60'
                          } ${isHidden ? 'opacity-55' : ''}`}
                        >
                          <button
                            type="button"
                            onClick={(e) =>
                              handleSelectExternalObject(nodeName, {
                                multi: e.ctrlKey || e.metaKey || e.shiftKey,
                              })
                            }
                            className="flex-1 text-left truncate cursor-pointer font-medium"
                            title={nodeName}
                          >
                            {nodeName}
                          </button>
                          <button
                            type="button"
                            title="Hozzáadás / eltávolítás a többes kijelölésből"
                            onClick={() => handleSelectExternalObject(nodeName, { multi: true })}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold border cursor-pointer shrink-0 ${
                              isSel
                                ? 'bg-[#35C6A0] text-[#0D2820] border-[#35C6A0]'
                                : 'bg-[#303238] text-[#AEB2BA] border-[#55575E] hover:text-white'
                            }`}
                          >
                            {isSel ? '✓' : '+'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#AEB2BA] italic py-2">
                  Még nincs objektum a jelenetben. Kattints egy fenti formára, vagy nyiss meg egy helyi GLB modellt!
                </p>
              )
            ) : (
              <div className="space-y-2 max-h-48 lg:max-h-none overflow-y-auto">
                {project.groups.map((grp) => {
                  const groupObjects = project.objects.filter((o) => o.groupId === grp.id);
                  const isCollapsed = Boolean(collapsedGroupIds[grp.id]);
                  return (
                    <div key={grp.id} className="rounded-lg border border-[#55575E]/70 bg-[#383A40]/70 p-1.5 space-y-1">
                      <div className="flex items-center justify-between gap-1 px-1">
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedGroupIds((prev) => ({ ...prev, [grp.id]: !prev[grp.id] }))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E2E4E8] hover:text-white cursor-pointer min-w-0"
                        >
                          {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                          <span className="truncate">{grp.name}</span>
                          <span className="text-[10px] text-[#AEB2BA]">({groupObjects.length})</span>
                        </button>
                        <button
                          type="button"
                          title="Csoport feloszlatása"
                          onClick={() => setProject((prev) => dissolveSceneGroup(prev, grp.id))}
                          className="p-1 rounded text-[#AEB2BA] hover:text-amber-300 hover:bg-white/5 cursor-pointer"
                        >
                          <Ungroup size={11} />
                        </button>
                      </div>
                      {!isCollapsed && (
                        <ul className="space-y-1 pl-1">
                          {groupObjects.map((obj) => {
                            const isSelected = selectedObjectIds.includes(obj.id);
                            const isRenaming = renamingId === obj.id;
                            return (
                              <li
                                key={obj.id}
                                className={`rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                                  isSelected
                                    ? 'border-[#397FE0] bg-[#397FE0]/20 text-white'
                                    : 'border-[#55575E]/70 bg-[#383A40] text-[#E2E4E8] hover:border-[#35C6A0]/60'
                                } ${!getEffectiveObjectVisibility(obj, project.layers) ? 'opacity-55' : ''}`}
                              >
                                <div className="flex items-center justify-between gap-1.5">
                                  {isRenaming ? (
                                    <input
                                      type="text"
                                      autoFocus
                                      aria-label="Objektum átnevezése"
                                      value={renameDraft}
                                      onFocus={() => {
                                        escapeCancelRef.current = false;
                                      }}
                                      onChange={(e) => setRenameDraft(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          e.nativeEvent.stopImmediatePropagation();
                                          handleCommitRename(obj.id);
                                        } else if (e.key === 'Escape') {
                                          e.preventDefault();
                                          e.stopPropagation();
                                          e.nativeEvent.stopImmediatePropagation();
                                          escapeCancelRef.current = true;
                                          setRenamingId(null);
                                        }
                                      }}
                                      onBlur={() => handleCommitRename(obj.id)}
                                      className="w-full px-1.5 py-0.5 rounded bg-[#383A40] border border-[#397FE0] text-xs text-white focus:outline-none"
                                    />
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) =>
                                        handleSelectObject(obj.id, {
                                          multi: e.ctrlKey || e.metaKey,
                                          shift: e.shiftKey,
                                        })
                                      }
                                      onDoubleClick={() => {
                                        setRenamingId(obj.id);
                                        setRenameDraft(obj.name);
                                      }}
                                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                                    >
                                      <span
                                        className="w-2.5 h-2.5 rounded-full shrink-0"
                                        style={{ backgroundColor: obj.material.color }}
                                      />
                                      <span className="font-semibold truncate">{obj.name}</span>
                                    </button>
                                  )}
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      title="Kivétel a csoportból"
                                      onClick={() =>
                                        setProject((prev) => removeObjectFromGroup(prev, obj.id))
                                      }
                                      className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 cursor-pointer"
                                    >
                                      <Ungroup size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      title="Átnevezés"
                                      onClick={() => {
                                        setRenamingId(obj.id);
                                        setRenameDraft(obj.name);
                                      }}
                                      className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 cursor-pointer"
                                    >
                                      <Edit2 size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      title={obj.visible ? 'Elrejtés' : 'Megjelenítés'}
                                      onClick={() =>
                                        setProject((prev) => ({
                                          ...prev,
                                          objects: prev.objects.map((o) =>
                                            o.id === obj.id ? toggleSceneObjectVisibility(o) : o,
                                          ),
                                        }))
                                      }
                                      className="p-1 rounded text-[#AEB2BA] hover:text-[#35C6A0] hover:bg-white/10 cursor-pointer"
                                    >
                                      {obj.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                                    </button>
                                    <button
                                      type="button"
                                      title={obj.locked ? 'Feloldás' : 'Zárolás'}
                                      onClick={() =>
                                        setProject((prev) => ({
                                          ...prev,
                                          objects: prev.objects.map((o) =>
                                            o.id === obj.id ? toggleSceneObjectLock(o) : o,
                                          ),
                                        }))
                                      }
                                      className={`p-1 rounded hover:bg-white/10 cursor-pointer ${
                                        obj.locked ? 'text-amber-400' : 'text-[#AEB2BA] hover:text-white'
                                      }`}
                                    >
                                      {obj.locked ? <Lock size={11} /> : <Unlock size={11} />}
                                    </button>
                                    <button
                                      type="button"
                                      title="Duplikálás"
                                      disabled={project.objects.length >= MAX_SCENE_OBJECTS}
                                      onClick={() => handleDuplicateObject(obj)}
                                      className="p-1 rounded text-[#AEB2BA] hover:text-[#35C6A0] hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                                    >
                                      <Copy size={11} />
                                    </button>
                                    <button
                                      type="button"
                                      title="Törlés"
                                      onClick={() => setPendingDeleteId(obj.id)}
                                      className="p-1 rounded text-[#AEB2BA] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}

                <ul className="space-y-1.5">
                  {project.objects
                    .filter((o) => !o.groupId || !project.groups.some((g) => g.id === o.groupId))
                    .map((obj) => {
                      const isSelected = selectedObjectIds.includes(obj.id);
                      const isRenaming = renamingId === obj.id;
                      return (
                        <li
                          key={obj.id}
                          className={`rounded-lg border px-2 py-1.5 text-xs transition-colors ${
                            isSelected
                              ? 'border-[#397FE0] bg-[#397FE0]/20 text-white'
                              : 'border-[#55575E]/70 bg-[#383A40] text-[#E2E4E8] hover:border-[#35C6A0]/60'
                          } ${!getEffectiveObjectVisibility(obj, project.layers) ? 'opacity-55' : ''}`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            {isRenaming ? (
                              <input
                                type="text"
                                autoFocus
                                aria-label="Objektum átnevezése"
                                value={renameDraft}
                                onFocus={() => {
                                  escapeCancelRef.current = false;
                                }}
                                onChange={(e) => setRenameDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.nativeEvent.stopImmediatePropagation();
                                    handleCommitRename(obj.id);
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    e.nativeEvent.stopImmediatePropagation();
                                    escapeCancelRef.current = true;
                                    setRenamingId(null);
                                  }
                                }}
                                onBlur={() => handleCommitRename(obj.id)}
                                className="w-full px-1.5 py-0.5 rounded bg-[#383A40] border border-[#397FE0] text-xs text-white focus:outline-none"
                              />
                            ) : (
                              <button
                                type="button"
                                onClick={(e) =>
                                  handleSelectObject(obj.id, {
                                    multi: e.ctrlKey || e.metaKey,
                                    shift: e.shiftKey,
                                  })
                                }
                                onDoubleClick={() => {
                                  setRenamingId(obj.id);
                                  setRenameDraft(obj.name);
                                }}
                                className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                              >
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{ backgroundColor: obj.material.color }}
                                />
                                <span className="font-semibold truncate">{obj.name}</span>
                              </button>
                            )}
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                title="Átnevezés"
                                onClick={() => {
                                  setRenamingId(obj.id);
                                  setRenameDraft(obj.name);
                                }}
                                className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 cursor-pointer"
                              >
                                <Edit2 size={11} />
                              </button>
                              <button
                                type="button"
                                title={obj.visible ? 'Elrejtés' : 'Megjelenítés'}
                                onClick={() =>
                                  setProject((prev) => ({
                                    ...prev,
                                    objects: prev.objects.map((o) =>
                                      o.id === obj.id ? toggleSceneObjectVisibility(o) : o,
                                    ),
                                  }))
                                }
                                className="p-1 rounded text-[#AEB2BA] hover:text-[#35C6A0] hover:bg-white/10 cursor-pointer"
                              >
                                {obj.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                              </button>
                              <button
                                type="button"
                                title={obj.locked ? 'Feloldás' : 'Zárolás'}
                                onClick={() =>
                                  setProject((prev) => ({
                                    ...prev,
                                    objects: prev.objects.map((o) =>
                                      o.id === obj.id ? toggleSceneObjectLock(o) : o,
                                    ),
                                  }))
                                }
                                className={`p-1 rounded hover:bg-white/10 cursor-pointer ${
                                  obj.locked ? 'text-amber-400' : 'text-[#AEB2BA] hover:text-white'
                                }`}
                              >
                                {obj.locked ? <Lock size={11} /> : <Unlock size={11} />}
                              </button>
                              <button
                                type="button"
                                title="Duplikálás"
                                disabled={project.objects.length >= MAX_SCENE_OBJECTS}
                                onClick={() => handleDuplicateObject(obj)}
                                className="p-1 rounded text-[#AEB2BA] hover:text-[#35C6A0] hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                              >
                                <Copy size={11} />
                              </button>
                              <button
                                type="button"
                                title="Törlés"
                                onClick={() => setPendingDeleteId(obj.id)}
                                className="p-1 rounded text-[#AEB2BA] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-[10px] text-[#AEB2BA] mt-0.5 pl-4">
                            <span>{obj.primitiveType}</span>
                            <span>
                              {fromMeters(obj.dimensions.width, project.unit)}×
                              {fromMeters(obj.dimensions.height, project.unit)} {project.unit}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                </ul>
              </div>
            )}
          </div>
          )}
        </aside>

        {/* Center: 3D Canvas */}
        <main className="flex-1 min-h-[320px] lg:min-h-0 relative">
          <Model3DEditorCanvas
            objects={project.objects}
            layers={project.layers}
            explodeConfig={project.explodeConfig}
            clippingPlanes={project.clippingPlanes}
            animationPreview={canvasAnimationPreview}
            disableTransformGizmo={isTaskPreviewActive}
            externalGlbSource={externalGlbSource}
            selectedExternalObjectId={selectedExternalObjectId}
            selectedExternalObjectIds={selectedExternalObjectIds}
            externalNodeOverrides={externalNodeOverrides}
            onSelectExternalObject={handleSelectExternalObject}
            onExternalNodeBaselines={(baselines) => {
              setExternalNodeBaselines(baselines);
            }}
            onExternalObjectTransform={(nodeName, nextTransform) => {
              updateExternalNodeOverrides((prev) => {
                const defaultSpec: Model3DExternalNodeTransform = {
                  position: { x: 0, y: 0, z: 0 },
                  rotation: { x: 0, y: 0, z: 0 },
                  scale: { x: 1, y: 1, z: 1 },
                  visible: true,
                };
                const current = prev[nodeName] ?? externalNodeBaselines[nodeName] ?? defaultSpec;
                if (
                  nodeName === WHOLE_EXTERNAL_MODEL_ID ||
                  selectedExternalObjectIds.length <= 1 ||
                  !selectedExternalObjectIds.includes(nodeName)
                ) {
                  return {
                    ...prev,
                    [nodeName]: {
                      ...current,
                      ...nextTransform,
                    },
                  };
                }
                const dx = nextTransform.position.x - current.position.x;
                const dy = nextTransform.position.y - current.position.y;
                const dz = nextTransform.position.z - current.position.z;
                const drx = nextTransform.rotation.x - current.rotation.x;
                const dry = nextTransform.rotation.y - current.rotation.y;
                const drz = nextTransform.rotation.z - current.rotation.z;
                const sxRatio = current.scale.x !== 0 ? nextTransform.scale.x / current.scale.x : 1;
                const syRatio = current.scale.y !== 0 ? nextTransform.scale.y / current.scale.y : 1;
                const szRatio = current.scale.z !== 0 ? nextTransform.scale.z / current.scale.z : 1;
                const next = { ...prev, [nodeName]: { ...current, ...nextTransform } };
                selectedExternalObjectIds.forEach((id) => {
                  if (id === nodeName || id === WHOLE_EXTERNAL_MODEL_ID) return;
                  const cur = prev[id] ?? externalNodeBaselines[id] ?? defaultSpec;
                  next[id] = {
                    ...cur,
                    position: {
                      x: cur.position.x + dx,
                      y: cur.position.y + dy,
                      z: cur.position.z + dz,
                    },
                    rotation: {
                      x: cur.rotation.x + drx,
                      y: cur.rotation.y + dry,
                      z: cur.rotation.z + drz,
                    },
                    scale: {
                      x: Math.max(MIN_GEOMETRY_SIZE_METERS, cur.scale.x * sxRatio),
                      y: Math.max(MIN_GEOMETRY_SIZE_METERS, cur.scale.y * syRatio),
                      z: Math.max(MIN_GEOMETRY_SIZE_METERS, cur.scale.z * szRatio),
                    },
                  };
                });
                return next;
              });
            }}
            onExternalGlbLoaded={(names, maxExtentMeters) => {
              setExternalGlbNodeNames(names);
              if (typeof maxExtentMeters === 'number' && Number.isFinite(maxExtentMeters)) {
                setExternalGlbMaxExtent(maxExtentMeters);
              }
              setProject((prev) =>
                prev.objects.length === 0 ? { ...prev, externalObjectIds: names } : prev,
              );
            }}
            onExternalGlbError={(msg) => setExternalGlbError(msg)}
            selectedObjectId={selectedObject?.id ?? null}
            selectedObjectIds={selectedObjectIds}
            transformMode={transformMode}
            onSelectObject={handleSelectObject}
            onObjectTransform={handleObjectTransform}
            cameraApiRef={cameraApiRef}
            showGrid={project.settings.showGrid}
            showAxes={project.settings.showAxes}
            gridSizeMeters={project.settings.gridSizeMeters}
            gridDivisions={project.settings.gridDivisions}
            resetSignal={resetSignal}
          />
        </main>

        {/* Right Panel: Numeric & Material Inspector / Exploded View */}
        <aside className="w-full lg:w-72 shrink-0 border-t lg:border-t-0 lg:border-l border-[#55575E]/70 bg-[#303238] p-3 flex flex-col gap-3 lg:overflow-y-auto">
          <div className="grid grid-cols-2 gap-0.5 rounded-lg border border-[#55575E] bg-[#383A40] p-0.5" role="tablist" aria-label="Jobb oldali nézet">
            <button
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'properties'}
              onClick={() => handleRightTabChange('properties')}
              className={`flex-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                rightPanelTab === 'properties'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              Tulajdonságok
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'explode'}
              onClick={() => handleRightTabChange('explode')}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                rightPanelTab === 'explode'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              <Expand size={11} />
              <span>Robbantás{isExplodedActive ? ' •' : ''}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'clipping'}
              onClick={() => handleRightTabChange('clipping')}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                rightPanelTab === 'clipping'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              <Scissors size={11} />
              <span>
                Metszet
                {(project.clippingPlanes ?? []).some((p) => p.enabled)
                  ? ` (${(project.clippingPlanes ?? []).filter((p) => p.enabled).length})`
                  : ''}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'views'}
              onClick={() => handleRightTabChange('views')}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                rightPanelTab === 'views'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              <Camera size={11} />
              <span>Nézetek{sortedViews.length > 0 ? ` (${sortedViews.length})` : ''}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'process'}
              onClick={() => handleRightTabChange('process')}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                rightPanelTab === 'process'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              <Film size={11} />
              <span>
                Folyamat{sortedAnimationSteps.length > 0 ? ` (${sortedAnimationSteps.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={rightPanelTab === 'tasks'}
              onClick={() => handleRightTabChange('tasks')}
              className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                rightPanelTab === 'tasks'
                  ? 'bg-[#397FE0] text-white'
                  : 'text-[#AEB2BA] hover:text-white'
              }`}
            >
              <MousePointerClick size={11} />
              <span>
                Feladatok{sortedInteractiveTasks.length > 0 ? ` (${sortedInteractiveTasks.length})` : ''}
              </span>
            </button>
          </div>

          {rightPanelTab === 'tasks' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[#35C6A0]">3D Oktatási feladatok</p>
                  <p className="text-[10px] text-[#AEB2BA]">
                    Objektumfelismerés ({sortedInteractiveTasks.length}/{MAX_INTERACTIVE_TASKS})
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#55575E] bg-[#383A40] p-2.5 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#282A2F] p-0.5 border border-[#55575E]">
                  <button
                    type="button"
                    onClick={() => setNewTaskType('object_recognition')}
                    className={`px-1.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      newTaskType === 'object_recognition'
                        ? 'bg-[#397FE0] text-white'
                        : 'text-[#AEB2BA] hover:text-white'
                    }`}
                  >
                    Egy objektum
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTaskType('multi_object_recognition')}
                    className={`px-1.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      newTaskType === 'multi_object_recognition'
                        ? 'bg-[#397FE0] text-white'
                        : 'text-[#AEB2BA] hover:text-white'
                    }`}
                  >
                    Több objektum
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTaskType('execution_sequence')}
                    className={`px-1.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      newTaskType === 'execution_sequence'
                        ? 'bg-[#397FE0] text-white'
                        : 'text-[#AEB2BA] hover:text-white'
                    }`}
                  >
                    Sorrend
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTaskType('error_identification')}
                    className={`px-1.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      newTaskType === 'error_identification'
                        ? 'bg-[#397FE0] text-white'
                        : 'text-[#AEB2BA] hover:text-white'
                    }`}
                  >
                    Hibaazonosítás
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewTaskType('process_decision')}
                    className={`col-span-2 px-1.5 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      newTaskType === 'process_decision'
                        ? 'bg-[#397FE0] text-white'
                        : 'text-[#AEB2BA] hover:text-white'
                    }`}
                  >
                    Helyes kivitelezési lépés
                  </button>
                </div>

                {newTaskType === 'object_recognition' ? (
                  <>
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold text-[#AEB2BA]">Célobjektum:</span>
                      <span className="text-[11px] font-bold text-[#E2E4E8] truncate">
                        {selectedObject
                          ? `${selectedObject.name}`
                          : selectedExternalObjectId === WHOLE_EXTERNAL_MODEL_ID
                            ? 'Válassz egy konkrét alkatrészt (nem a teljes modellt)'
                            : activeSingleTaskTargetId
                              ? activeSingleTaskTargetId
                              : 'Kattints egy elemre vagy válassz lent'}
                      </span>
                    </div>
                    {activeSingleTaskTargetId && (
                      <p className="text-[10px] font-mono text-[#AEB2BA] truncate">
                        ID: {activeSingleTaskTargetId}
                      </p>
                    )}
                  </>
                ) : newTaskType === 'multi_object_recognition' ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold text-[#AEB2BA]">
                        Célobjektumok ({newTaskTargetIds.length} db):
                      </span>
                      <button
                        type="button"
                        disabled={activeTaskSelectableIds.length === 0}
                        onClick={() => {
                          setNewTaskTargetIds((prev) => {
                            const merged = new Set([...prev, ...activeTaskSelectableIds]);
                            return Array.from(merged);
                          });
                        }}
                        className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white disabled:opacity-40 cursor-pointer"
                      >
                        + Kijelöltek ({activeTaskSelectableIds.length})
                      </button>
                    </div>
                    {newTaskTargetIds.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {newTaskTargetIds.map((tid) => {
                          const obj = project.objects.find((o) => o.id === tid);
                          return (
                            <span
                              key={tid}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                            >
                              <span className="truncate max-w-[110px]">{obj ? obj.name : tid}</span>
                              <button
                                type="button"
                                aria-label={`Eltávolítás (${obj ? obj.name : tid})`}
                                onClick={() =>
                                  setNewTaskTargetIds((prev) => prev.filter((x) => x !== tid))
                                }
                                className="text-[#AEB2BA] hover:text-[#E05252] cursor-pointer"
                              >
                                ×
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {newTaskTargetIds.length < 2 && (
                      <p className="text-[10px] text-[#E05252]">
                        Legalább 2 különböző célobjektumot adj hozzá!
                      </p>
                    )}
                  </div>
                ) : newTaskType === 'execution_sequence' ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-[10px] font-semibold text-[#AEB2BA]">
                        Helyes sorrend lépései ({newTaskSequenceItems.length}/{MAX_SEQUENCE_ITEMS}):
                      </span>
                    </div>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        placeholder="Lépés címe (pl. Zsaluzat előkészítése)"
                        aria-label="Új sorrendlépés címe"
                        value={newSeqLabelDraft}
                        onChange={(e) => setNewSeqLabelDraft(e.target.value)}
                        className="flex-1 min-w-0 px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={
                          !newSeqLabelDraft.trim() ||
                          newTaskSequenceItems.length >= MAX_SEQUENCE_ITEMS
                        }
                        onClick={() => {
                          const updated = addSequenceItemToTask(newTaskSequenceItems, {
                            label: newSeqLabelDraft,
                            description: newSeqDescDraft,
                          });
                          if (!updated) return;
                          setNewTaskSequenceItems(updated);
                          setNewSeqLabelDraft('');
                          setNewSeqDescDraft('');
                        }}
                        className="px-2 py-1 rounded text-[10px] font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        + Lépés
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="Lépés leírása (opcionális)"
                      aria-label="Új sorrendlépés leírása"
                      value={newSeqDescDraft}
                      onChange={(e) => setNewSeqDescDraft(e.target.value)}
                      className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                    />
                    {newTaskSequenceItems.length > 0 && (
                      <ul className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                        {newTaskSequenceItems.map((item, sIdx) => (
                          <li
                            key={item.id}
                            className="flex items-center justify-between gap-1 rounded bg-[#282A2F] border border-[#55575E] px-2 py-1"
                          >
                            <span className="text-[10px] text-[#E2E4E8] truncate flex-1 min-w-0">
                              {sIdx + 1}. {item.label}
                            </span>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={sIdx === 0}
                                onClick={() =>
                                  setNewTaskSequenceItems((prev) =>
                                    moveSequenceItemOrder(prev, item.id, 'up'),
                                  )
                                }
                                className="p-0.5 text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp size={10} />
                              </button>
                              <button
                                type="button"
                                disabled={sIdx === newTaskSequenceItems.length - 1}
                                onClick={() =>
                                  setNewTaskSequenceItems((prev) =>
                                    moveSequenceItemOrder(prev, item.id, 'down'),
                                  )
                                }
                                className="p-0.5 text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown size={10} />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setNewTaskSequenceItems((prev) =>
                                    deleteSequenceItemFromTask(prev, item.id),
                                  )
                                }
                                className="p-0.5 text-[#AEB2BA] hover:text-[#E05252] cursor-pointer"
                              >
                                <Trash2 size={10} />
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                    {newTaskSequenceItems.length < MIN_SEQUENCE_ITEMS && (
                      <p className="text-[10px] text-[#E05252]">
                        Legalább 2 lépést adj hozzá a sorrendhez!
                      </p>
                    )}
                  </div>
                ) : null}

                <input
                  type="text"
                  placeholder="Feladat címe (opcionális)"
                  aria-label="Új feladat címe"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={
                    newTaskType === 'execution_sequence'
                      ? 'Feladat szövege (pl. Állítsd helyes sorrendbe a lépéseket!)'
                      : 'Feladat szövege (pl. Jelöld ki a támaszokat!)'
                  }
                  aria-label="Új feladat szövege"
                  value={newTaskPrompt}
                  onChange={(e) => setNewTaskPrompt(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Magyarázat helyes válasz után (opcionális)"
                  aria-label="Új feladat magyarázata"
                  value={newTaskExplanation}
                  onChange={(e) => setNewTaskExplanation(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] text-[#AEB2BA] font-semibold">Pontérték:</label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    aria-label="Új feladat pontértéke"
                    value={newTaskPoints}
                    onChange={(e) => setNewTaskPoints(e.target.value)}
                    className="w-20 px-2 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[11px] font-mono text-[#E2E4E8] text-right focus:border-[#397FE0] focus:outline-none"
                  />
                </div>
                {(newTaskType === 'multi_object_recognition' ||
                  newTaskType === 'execution_sequence' ||
                  newTaskType === 'error_identification' ||
                  newTaskType === 'process_decision') && (
                  <label className="flex items-center justify-between gap-2 text-[11px] text-[#E2E4E8] cursor-pointer">
                    <span>Részpontszám engedélyezése</span>
                    <input
                      type="checkbox"
                      checked={newTaskPartialCredit}
                      onChange={(e) => setNewTaskPartialCredit(e.target.checked)}
                      className="accent-[#397FE0]"
                    />
                  </label>
                )}
                {newTaskType === 'process_decision' && (
                  <div className="space-y-2 rounded-lg border border-[#55575E] bg-[#282A2F] p-2">
                    {(project.educationalViews ?? []).length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-semibold text-[#AEB2BA]">
                          Kapcsolódó 3D nézet (opcionális):
                        </span>
                        <select
                          aria-label="Kapcsolódó 3D nézet"
                          value={newTaskViewId}
                          onChange={(e) => setNewTaskViewId(e.target.value)}
                          className="w-full px-2 py-1 rounded bg-[#383A40] border border-[#55575E] text-[11px] text-[#E2E4E8] focus:border-[#397FE0] focus:outline-none"
                        >
                          <option value="">Aktuális 3D jelenet</option>
                          {(project.educationalViews ?? []).map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {sortedAnimationSteps.length > 0 && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-semibold text-[#AEB2BA]">
                          Kapcsolódó animációs lépés (opcionális):
                        </span>
                        <select
                          aria-label="Kapcsolódó animációs lépés"
                          value={newTaskAnimationStepId}
                          onChange={(e) => setNewTaskAnimationStepId(e.target.value)}
                          className="w-full px-2 py-1 rounded bg-[#383A40] border border-[#55575E] text-[11px] text-[#E2E4E8] focus:border-[#397FE0] focus:outline-none"
                        >
                          <option value="">Nincs kiválasztva</option>
                          {sortedAnimationSteps.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-[#AEB2BA]">
                        Válaszlehetőségek ({newTaskDecisionOptions.length}/{MAX_DECISION_OPTIONS}, min. {MIN_DECISION_OPTIONS}):
                      </span>
                      <input
                        type="text"
                        placeholder="Válaszlehetőség szövege"
                        aria-label="Új döntési válaszlehetőség"
                        value={newDecisionLabelDraft}
                        onChange={(e) => setNewDecisionLabelDraft(e.target.value)}
                        className="w-full px-2 py-1 rounded bg-[#383A40] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                      />
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          placeholder="Válasz visszajelzése (opcionális)"
                          aria-label="Új döntési válasz visszajelzése"
                          value={newDecisionFeedbackDraft}
                          onChange={(e) => setNewDecisionFeedbackDraft(e.target.value)}
                          className="flex-1 min-w-0 px-2 py-1 rounded bg-[#383A40] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={
                            !newDecisionLabelDraft.trim() ||
                            newTaskDecisionOptions.length >= MAX_DECISION_OPTIONS
                          }
                          onClick={() => {
                            const label = newDecisionLabelDraft.trim();
                            if (!label) return;
                            const feedback = newDecisionFeedbackDraft.trim() || undefined;
                            setNewTaskDecisionOptions((prev) => [
                              ...prev,
                              {
                                id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                label,
                                isCorrect: prev.length === 0,
                                ...(feedback ? { feedback } : {}),
                              },
                            ]);
                            setNewDecisionLabelDraft('');
                            setNewDecisionFeedbackDraft('');
                          }}
                          className="px-2 py-1 rounded text-[10px] font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white disabled:opacity-40 cursor-pointer shrink-0"
                        >
                          + Hozzáad
                        </button>
                      </div>
                      {newTaskDecisionOptions.length > 0 && (
                        <ul className="space-y-1">
                          {newTaskDecisionOptions.map((opt) => (
                            <li
                              key={opt.id}
                              className="flex items-center justify-between gap-1.5 rounded bg-[#383A40] border border-[#55575E] px-2 py-1"
                            >
                              <label className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={opt.isCorrect}
                                  onChange={(e) =>
                                    setNewTaskDecisionOptions((prev) =>
                                      prev.map((x) =>
                                        x.id === opt.id ? { ...x, isCorrect: e.target.checked } : x,
                                      ),
                                    )
                                  }
                                  className="accent-[#35C6A0] shrink-0"
                                />
                                <span className="text-[11px] text-[#E2E4E8] truncate">
                                  {opt.label}
                                </span>
                              </label>
                              <button
                                type="button"
                                aria-label={`Válasz törlése (${opt.label})`}
                                onClick={() =>
                                  setNewTaskDecisionOptions((prev) =>
                                    prev.filter((x) => x.id !== opt.id),
                                  )
                                }
                                className="text-[#AEB2BA] hover:text-[#E05252] cursor-pointer shrink-0"
                              >
                                <Trash2 size={11} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {(newTaskDecisionOptions.length < MIN_DECISION_OPTIONS ||
                        !newTaskDecisionOptions.some((o) => o.isCorrect)) && (
                        <p className="text-[10px] text-[#AEB2BA]">
                          Legalább {MIN_DECISION_OPTIONS} válasz és legalább 1 helyes válasz jelölése szükséges.
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {newTaskType === 'error_identification' && (
                  <div className="space-y-2 rounded-lg border border-[#55575E] bg-[#282A2F] p-2">
                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-[#AEB2BA]">
                        Hiba kategóriája (opcionális):
                      </span>
                      <select
                        aria-label="Hiba kategóriája"
                        value={newTaskErrorCategory}
                        onChange={(e) =>
                          setNewTaskErrorCategory(
                            e.target.value as 'structural' | 'execution' | 'safety' | 'material' | '',
                          )
                        }
                        className="w-full px-2 py-1 rounded bg-[#383A40] border border-[#55575E] text-[11px] text-[#E2E4E8] focus:border-[#397FE0] focus:outline-none"
                      >
                        <option value="">Nincs megadva</option>
                        <option value="structural">Szerkezeti hiba</option>
                        <option value="execution">Kivitelezési hiba</option>
                        <option value="safety">Munkavédelmi hiba</option>
                        <option value="material">Anyag- / rétegrendi hiba</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-semibold text-[#AEB2BA]">
                          Hibás objektumok ({newTaskTargetIds.length > 0 ? newTaskTargetIds.length : activeSingleTaskTargetId ? 1 : 0} db):
                        </span>
                        <button
                          type="button"
                          disabled={activeTaskSelectableIds.length === 0}
                          onClick={() =>
                            setNewTaskTargetIds((prev) =>
                              Array.from(new Set([...prev, ...activeTaskSelectableIds])),
                            )
                          }
                          className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white disabled:opacity-40 cursor-pointer"
                        >
                          + Kijelöltek ({activeTaskSelectableIds.length})
                        </button>
                      </div>
                      {selectedExternalObjectId === WHOLE_EXTERNAL_MODEL_ID && (
                        <p className="text-[10px] text-[#E05252]">
                          Válassz egy konkrét alkatrészt (nem a teljes modellt)!
                        </p>
                      )}
                      {newTaskTargetIds.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {newTaskTargetIds.map((tid) => {
                            const obj = project.objects.find((o) => o.id === tid);
                            return (
                              <span
                                key={tid}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#383A40] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                              >
                                <span className="truncate max-w-[110px]">{obj ? obj.name : tid}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setNewTaskTargetIds((prev) => prev.filter((x) => x !== tid))
                                  }
                                  className="text-[#AEB2BA] hover:text-[#E05252] cursor-pointer"
                                >
                                  ×
                                </button>
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <div className="space-y-1">
                      <span className="text-[10px] font-semibold text-[#AEB2BA]">
                        Diagnózisválaszok ({newTaskDiagnosisOptions.length}/{MAX_ERROR_DIAGNOSIS_OPTIONS}, min. {MIN_ERROR_DIAGNOSIS_OPTIONS}):
                      </span>
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          placeholder="Diagnózis válasz szövege"
                          aria-label="Új diagnózisválasz szövege"
                          value={newDiagLabelDraft}
                          onChange={(e) => setNewDiagLabelDraft(e.target.value)}
                          className="flex-1 min-w-0 px-2 py-1 rounded bg-[#383A40] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                        />
                        <button
                          type="button"
                          disabled={
                            !newDiagLabelDraft.trim() ||
                            newTaskDiagnosisOptions.length >= MAX_ERROR_DIAGNOSIS_OPTIONS
                          }
                          onClick={() => {
                            const label = newDiagLabelDraft.trim();
                            if (!label) return;
                            setNewTaskDiagnosisOptions((prev) => [
                              ...prev,
                              {
                                id: `diag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                label,
                                isCorrect: prev.length === 0,
                              },
                            ]);
                            setNewDiagLabelDraft('');
                          }}
                          className="px-2 py-1 rounded text-[10px] font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white disabled:opacity-40 cursor-pointer shrink-0"
                        >
                          + Hozzáad
                        </button>
                      </div>
                      {newTaskDiagnosisOptions.length > 0 && (
                        <ul className="space-y-1">
                          {newTaskDiagnosisOptions.map((opt) => (
                            <li
                              key={opt.id}
                              className="flex items-center justify-between gap-1.5 rounded bg-[#383A40] border border-[#55575E] px-2 py-1"
                            >
                              <label className="flex items-center gap-1.5 min-w-0 flex-1 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={opt.isCorrect}
                                  onChange={(e) =>
                                    setNewTaskDiagnosisOptions((prev) =>
                                      prev.map((x) =>
                                        x.id === opt.id ? { ...x, isCorrect: e.target.checked } : x,
                                      ),
                                    )
                                  }
                                  className="accent-[#35C6A0] shrink-0"
                                />
                                <span className="text-[11px] text-[#E2E4E8] truncate">
                                  {opt.label}
                                </span>
                              </label>
                              <button
                                type="button"
                                aria-label={`Diagnózis törlése (${opt.label})`}
                                onClick={() =>
                                  setNewTaskDiagnosisOptions((prev) =>
                                    prev.filter((x) => x.id !== opt.id),
                                  )
                                }
                                className="text-[#AEB2BA] hover:text-[#E05252] cursor-pointer shrink-0"
                              >
                                <Trash2 size={11} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {(newTaskDiagnosisOptions.length < MIN_ERROR_DIAGNOSIS_OPTIONS ||
                        !newTaskDiagnosisOptions.some((o) => o.isCorrect)) && (
                        <p className="text-[10px] text-[#AEB2BA]">
                          Legalább {MIN_ERROR_DIAGNOSIS_OPTIONS} válasz és legalább 1 helyes diagnózis jelölése szükséges.
                        </p>
                      )}
                    </div>
                  </div>
                )}
                <button
                  type="button"
                  disabled={
                    !newTaskPrompt.trim() ||
                    sortedInteractiveTasks.length >= MAX_INTERACTIVE_TASKS ||
                    (newTaskType === 'object_recognition'
                      ? !activeSingleTaskTargetId
                      : newTaskType === 'multi_object_recognition'
                        ? newTaskTargetIds.length < 2
                        : newTaskType === 'execution_sequence'
                          ? newTaskSequenceItems.length < MIN_SEQUENCE_ITEMS
                          : newTaskType === 'process_decision'
                            ? newTaskDecisionOptions.length < MIN_DECISION_OPTIONS ||
                              !newTaskDecisionOptions.some((o) => o.isCorrect)
                            : (newTaskTargetIds.length === 0 && !activeSingleTaskTargetId) ||
                              newTaskDiagnosisOptions.length < MIN_ERROR_DIAGNOSIS_OPTIONS ||
                              !newTaskDiagnosisOptions.some((o) => o.isCorrect))
                  }
                  onClick={() => {
                    const parsedPts = Number(newTaskPoints);
                    const fallbackSingleId = activeSingleTaskTargetId ?? '';
                    const targetArg =
                      newTaskType === 'multi_object_recognition'
                        ? newTaskTargetIds
                        : newTaskType === 'error_identification'
                          ? newTaskTargetIds.length > 0
                            ? newTaskTargetIds
                            : fallbackSingleId
                              ? [fallbackSingleId]
                              : []
                          : newTaskType === 'object_recognition'
                            ? fallbackSingleId
                            : '';
                    const created = createInteractiveTask(
                      project.interactiveTasks ?? [],
                      targetArg,
                      {
                        type: newTaskType,
                        title: newTaskTitle,
                        prompt: newTaskPrompt,
                        explanation: newTaskExplanation,
                        sequenceItems:
                          newTaskType === 'execution_sequence' ? newTaskSequenceItems : undefined,
                        errorCategory:
                          newTaskType === 'error_identification' && newTaskErrorCategory
                            ? newTaskErrorCategory
                            : undefined,
                        diagnosisOptions:
                          newTaskType === 'error_identification'
                            ? newTaskDiagnosisOptions
                            : undefined,
                        decisionOptions:
                          newTaskType === 'process_decision' ? newTaskDecisionOptions : undefined,
                        viewId:
                          newTaskType === 'process_decision' && newTaskViewId
                            ? newTaskViewId
                            : undefined,
                        animationStepId:
                          newTaskType === 'process_decision' && newTaskAnimationStepId
                            ? newTaskAnimationStepId
                            : undefined,
                        allowPartialCredit: newTaskPartialCredit,
                        points:
                          newTaskPoints.trim() !== '' &&
                          Number.isFinite(parsedPts) &&
                          parsedPts >= 0
                            ? parsedPts
                            : undefined,
                        active: true,
                      },
                    );
                    if (!created) return;
                    setProject((prev) => ({
                      ...prev,
                      interactiveTasks: [...(prev.interactiveTasks ?? []), created],
                    }));
                    setNewTaskTitle('');
                    setNewTaskPrompt('');
                    setNewTaskExplanation('');
                    if (newTaskType === 'multi_object_recognition') {
                      setNewTaskTargetIds([]);
                    } else if (newTaskType === 'execution_sequence') {
                      setNewTaskSequenceItems([]);
                      setNewSeqLabelDraft('');
                      setNewSeqDescDraft('');
                    } else if (newTaskType === 'error_identification') {
                      setNewTaskTargetIds([]);
                      setNewTaskErrorCategory('');
                      setNewTaskDiagnosisOptions([]);
                      setNewDiagLabelDraft('');
                    } else if (newTaskType === 'process_decision') {
                      setNewTaskDecisionOptions([]);
                      setNewDecisionLabelDraft('');
                      setNewDecisionFeedbackDraft('');
                      setNewTaskViewId('');
                      setNewTaskAnimationStepId('');
                    }
                  }}
                  className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <Plus size={12} />
                  <span>Új feladat hozzáadása</span>
                </button>
              </div>

              {project.objects.length === 0 &&
                (externalModelUrl || localGlbFile || externalGlbNodeNames.length > 0 || externalGlbError) && (() => {
                  const query = externalGlbSearch.trim().toLowerCase();
                  const filteredNodes = query
                    ? externalGlbNodeNames.filter((n) => n.toLowerCase().includes(query))
                    : externalGlbNodeNames;
                  const isMultiTargetType =
                    newTaskType === 'multi_object_recognition' ||
                    newTaskType === 'error_identification';

                  return (
                    <div className="rounded-xl border border-[#55575E] bg-[#383A40] p-2.5 space-y-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-[#E2E4E8]">
                          Külső GLB objektumok ({externalGlbNodeNames.length} db)
                        </span>
                        {localGlbFile && (
                          <span className="text-[10px] text-[#35C6A0] truncate max-w-[120px]" title={localGlbFile.name}>
                            {localGlbFile.name}
                          </span>
                        )}
                      </div>
                      {externalGlbError && (
                        <p className="text-[10px] text-[#E05252]">{externalGlbError}</p>
                      )}
                      {externalGlbNodeNames.length > 0 && (
                        <>
                          <input
                            type="text"
                            placeholder="Keresés objektumnévre..."
                            aria-label="Külső GLB objektumok keresése"
                            value={externalGlbSearch}
                            onChange={(e) => setExternalGlbSearch(e.target.value)}
                            className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                          />
                          <div className="max-h-40 overflow-y-auto space-y-1 pr-0.5">
                            {filteredNodes.length === 0 ? (
                              <p className="text-[10px] text-[#AEB2BA] italic">
                                Nincs találat a keresésre.
                              </p>
                            ) : (
                              filteredNodes.map((nodeName) => {
                                const isChecked = isMultiTargetType
                                  ? newTaskTargetIds.includes(nodeName)
                                  : selectedExternalObjectId === nodeName;
                                return (
                                  <label
                                    key={nodeName}
                                    className={`flex items-center gap-1.5 rounded px-2 py-1 border text-[10px] font-mono cursor-pointer transition-colors ${
                                      isChecked
                                        ? 'border-[#397FE0] bg-[#397FE0]/20 text-white'
                                        : 'border-[#55575E]/60 bg-[#282A2F] text-[#E2E4E8] hover:border-[#397FE0]/60'
                                    }`}
                                  >
                                    <input
                                      type={isMultiTargetType ? 'checkbox' : 'radio'}
                                      name="external-glb-node-picker"
                                      checked={isChecked}
                                      onChange={() => {
                                        if (isMultiTargetType) {
                                          setNewTaskTargetIds((prev) =>
                                            prev.includes(nodeName)
                                              ? prev.filter((x) => x !== nodeName)
                                              : [...prev, nodeName],
                                          );
                                        } else {
                                          setSelectedExternalObjectId(nodeName);
                                        }
                                      }}
                                      className="accent-[#397FE0] shrink-0"
                                    />
                                    <span className="truncate">{nodeName}</span>
                                  </label>
                                );
                              })
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })()}

              {isTaskPreviewActive && (() => {
                const activePreviewTask = sortedInteractiveTasks.find((t) => t.id === taskPreviewId);
                const isMultiPreview = activePreviewTask?.type === 'multi_object_recognition';
                const isSeqPreview = activePreviewTask?.type === 'execution_sequence';
                const isErrorPreview = activePreviewTask?.type === 'error_identification';
                const isDecisionPreview = activePreviewTask?.type === 'process_decision';
                return (
                  <div className="rounded-xl border border-[#397FE0] bg-[#397FE0]/15 p-2.5 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[#E2E4E8]">
                        Feladat előnézet aktív
                      </span>
                      <button
                        type="button"
                        onClick={resetTaskPreview}
                        className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#383A40] border border-[#55575E] text-[#E2E4E8] hover:border-[#397FE0] cursor-pointer"
                      >
                        Előnézet bezárása
                      </button>
                    </div>
                    <p className="text-[10px] text-[#AEB2BA]">
                      {isSeqPreview
                        ? 'Rendezd sorba a lépéseket a fel/le gombokkal, majd kattints az Ellenőrzés gombra!'
                        : isMultiPreview
                          ? 'Kattints több objektumra a 3D vásznon (ismételt kattintással visszavonható), majd nyomd meg az Ellenőrzés gombot!'
                          : isErrorPreview
                            ? '1. Jelöld ki a hibás objektumo(ka)t a 3D vásznon, kattints az Ellenőrzés gombra, majd 2. válaszd ki a hiba okát!'
                            : isDecisionPreview
                              ? 'Vizsgáld meg a 3D nézetet, majd válaszd ki a szakmailag helyes következő kivitelezési lépést!'
                              : 'Kattints egy objektumra a 3D vásznon a válasz teszteléséhez (mozgatás letiltva).'}
                    </p>
                    {isSeqPreview && activePreviewTask && (() => {
                      const itemsMap = new Map(
                        (activePreviewTask.sequenceItems ?? []).map((it) => [it.id, it]),
                      );
                      const previewList = taskPreviewSequenceIds
                        .map((id) => itemsMap.get(id))
                        .filter((it): it is Model3DSequenceItem => Boolean(it));
                      return (
                        <div className="space-y-1.5 pt-1">
                          <ul className="space-y-1">
                            {previewList.map((it, pIdx) => (
                              <li
                                key={it.id}
                                className="flex items-center justify-between gap-1 rounded bg-[#282A2F] border border-[#55575E] px-2 py-1"
                              >
                                <span className="text-[11px] text-[#E2E4E8] truncate flex-1 min-w-0">
                                  {pIdx + 1}. {it.label}
                                </span>
                                {!taskPreviewSequenceEval && (
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      aria-label={`Előnézet fel (${it.label})`}
                                      disabled={pIdx === 0}
                                      onClick={() =>
                                        setTaskPreviewSequenceIds((prev) => {
                                          const next = [...prev];
                                          if (pIdx <= 0) return prev;
                                          const t = next[pIdx - 1];
                                          next[pIdx - 1] = next[pIdx];
                                          next[pIdx] = t;
                                          return next;
                                        })
                                      }
                                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded bg-[#303238] border border-[#55575E]/60 text-[#AEB2BA] hover:text-white hover:border-[#397FE0] disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowUp size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={`Előnézet le (${it.label})`}
                                      disabled={pIdx === previewList.length - 1}
                                      onClick={() =>
                                        setTaskPreviewSequenceIds((prev) => {
                                          const next = [...prev];
                                          if (pIdx >= next.length - 1) return prev;
                                          const t = next[pIdx + 1];
                                          next[pIdx + 1] = next[pIdx];
                                          next[pIdx] = t;
                                          return next;
                                        })
                                      }
                                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded bg-[#303238] border border-[#55575E]/60 text-[#AEB2BA] hover:text-white hover:border-[#397FE0] disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowDown size={14} />
                                    </button>
                                  </div>
                                )}
                              </li>
                            ))}
                          </ul>
                          {!taskPreviewSequenceEval ? (
                            <button
                              type="button"
                              onClick={() =>
                                setTaskPreviewSequenceEval(
                                  evaluateExecutionSequenceTask(
                                    activePreviewTask,
                                    taskPreviewSequenceIds,
                                  ),
                                )
                              }
                              className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] cursor-pointer"
                            >
                              Ellenőrzés
                            </button>
                          ) : (
                            <div className="space-y-1">
                              <p
                                className={`text-[11px] font-bold ${
                                  taskPreviewSequenceEval.isCorrect ||
                                  taskPreviewSequenceEval.earnedPoints > 0
                                    ? 'text-[#35C6A0]'
                                    : 'text-[#E05252]'
                                }`}
                              >
                                {taskPreviewSequenceEval.isCorrect
                                  ? 'Helyes sorrend!'
                                  : `Helyes pozíciók: ${taskPreviewSequenceEval.correctPositions}/${taskPreviewSequenceEval.totalItems}${taskPreviewSequenceEval.maxPoints > 0 ? ` (${taskPreviewSequenceEval.earnedPoints}/${taskPreviewSequenceEval.maxPoints} pont)` : ''}`}
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setTaskPreviewSequenceIds(
                                    createShuffledSequenceOrder(
                                      activePreviewTask.sequenceItems ?? [],
                                      activePreviewTask.id,
                                    ),
                                  );
                                  setTaskPreviewSequenceEval(null);
                                }}
                                className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#383A40] border border-[#55575E] text-[#E2E4E8] cursor-pointer"
                              >
                                Újrapróbálás
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {isMultiPreview && activePreviewTask && (
                      <div className="space-y-1.5 pt-1">
                        <p className="text-[11px] font-semibold text-[#E2E4E8]">
                          Kijelölve: {taskPreviewMultiIds.length} /{' '}
                          {(activePreviewTask.targetObjectIds ?? []).length} elem
                        </p>
                        {!taskPreviewMultiEval ? (
                          <button
                            type="button"
                            disabled={taskPreviewMultiIds.length === 0}
                            onClick={() =>
                              setTaskPreviewMultiEval(
                                evaluateMultiObjectTaskSelection(
                                  activePreviewTask,
                                  taskPreviewMultiIds,
                                ),
                              )
                            }
                            className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-40 cursor-pointer"
                          >
                            Ellenőrzés
                          </button>
                        ) : (
                          <div className="space-y-1">
                            <p
                              className={`text-[11px] font-bold ${
                                taskPreviewMultiEval.isExactMatch ||
                                taskPreviewMultiEval.earnedPoints > 0
                                  ? 'text-[#35C6A0]'
                                  : 'text-[#E05252]'
                              }`}
                            >
                              {taskPreviewMultiEval.isExactMatch
                                ? 'Minden helyes elem kiválasztva!'
                                : `Helyes: ${taskPreviewMultiEval.correctSelectedIds.length}, Hiányzó: ${taskPreviewMultiEval.missingIds.length}, Téves: ${taskPreviewMultiEval.wrongSelectedIds.length}${taskPreviewMultiEval.maxPoints > 0 ? ` (${taskPreviewMultiEval.earnedPoints}/${taskPreviewMultiEval.maxPoints} pont)` : ''}`}
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setTaskPreviewMultiIds([]);
                                setTaskPreviewMultiEval(null);
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#383A40] border border-[#55575E] text-[#E2E4E8] cursor-pointer"
                            >
                              Újrapróbálás
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                    {isErrorPreview && activePreviewTask && (() => {
                      const diagOpts = activePreviewTask.diagnosisOptions ?? [];
                      const isMultiDiag = diagOpts.filter((o) => o.isCorrect).length > 1;
                      return (
                        <div className="space-y-1.5 pt-1">
                          <p className="text-[11px] font-semibold text-[#E2E4E8]">
                            1. lépés – Kijelölve: {taskPreviewMultiIds.length} db
                          </p>
                          {!taskPreviewErrorObjectEval ? (
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={taskPreviewMultiIds.length === 0}
                                onClick={() =>
                                  setTaskPreviewErrorObjectEval(
                                    evaluateErrorIdentificationObjectSelection(
                                      activePreviewTask,
                                      taskPreviewMultiIds,
                                    ),
                                  )
                                }
                                className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-40 cursor-pointer"
                              >
                                Ellenőrzés
                              </button>
                              {taskPreviewMultiIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setTaskPreviewMultiIds([])}
                                  className="px-2 py-1 rounded text-[10px] font-bold bg-[#383A40] border border-[#55575E] text-[#E2E4E8] cursor-pointer"
                                >
                                  Kijelölés törlése
                                </button>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-semibold text-[#35C6A0]">
                                1. lépés: Helyes {taskPreviewErrorObjectEval.correctSelectedIds.length}, Hiányzó {taskPreviewErrorObjectEval.missingIds.length}, Téves {taskPreviewErrorObjectEval.wrongSelectedIds.length} ({taskPreviewErrorObjectEval.earnedPoints}/{taskPreviewErrorObjectEval.maxPoints} pont)
                              </p>
                              <p className="text-[11px] font-semibold text-[#E2E4E8]">
                                2. lépés – Mi a hiba oka?
                              </p>
                              <div className="space-y-1">
                                {diagOpts.map((opt) => {
                                  const selected = taskPreviewErrorDiagnosisIds.includes(opt.id);
                                  return (
                                    <label
                                      key={opt.id}
                                      className="flex items-center gap-1.5 rounded bg-[#282A2F] border border-[#55575E] px-2 py-1 text-[11px] text-[#E2E4E8] cursor-pointer"
                                    >
                                      <input
                                        type={isMultiDiag ? 'checkbox' : 'radio'}
                                        name={`preview-diag-${activePreviewTask.id}`}
                                        disabled={taskPreviewErrorFinalEval !== null}
                                        checked={selected}
                                        onChange={() => {
                                          if (taskPreviewErrorFinalEval !== null) return;
                                          if (isMultiDiag) {
                                            setTaskPreviewErrorDiagnosisIds((prev) =>
                                              prev.includes(opt.id)
                                                ? prev.filter((x) => x !== opt.id)
                                                : [...prev, opt.id],
                                            );
                                          } else {
                                            setTaskPreviewErrorDiagnosisIds([opt.id]);
                                          }
                                        }}
                                        className="accent-[#35C6A0]"
                                      />
                                      <span className="break-words">{opt.label}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              {!taskPreviewErrorFinalEval ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTaskPreviewErrorFinalEval(
                                      evaluateErrorIdentificationTask(
                                        activePreviewTask,
                                        taskPreviewMultiIds,
                                        taskPreviewErrorDiagnosisIds,
                                      ),
                                    )
                                  }
                                  className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] cursor-pointer"
                                >
                                  Végleges értékelés
                                </button>
                              ) : (
                                <div className="space-y-1">
                                  <p
                                    className={`text-[11px] font-bold ${
                                      taskPreviewErrorFinalEval.isFullyCorrect ||
                                      taskPreviewErrorFinalEval.earnedPoints > 0
                                        ? 'text-[#35C6A0]'
                                        : 'text-[#E05252]'
                                    }`}
                                  >
                                    Objektum: {taskPreviewErrorFinalEval.objectEval.earnedPoints}/{taskPreviewErrorFinalEval.objectEval.maxPoints} · Diagnózis: {taskPreviewErrorFinalEval.diagnosisEarnedPoints}/{taskPreviewErrorFinalEval.diagnosisMaxPoints} · Összesen: {taskPreviewErrorFinalEval.earnedPoints}/{taskPreviewErrorFinalEval.maxPoints} pont
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTaskPreviewMultiIds([]);
                                      setTaskPreviewErrorObjectEval(null);
                                      setTaskPreviewErrorDiagnosisIds([]);
                                      setTaskPreviewErrorFinalEval(null);
                                    }}
                                    className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#383A40] border border-[#55575E] text-[#E2E4E8] cursor-pointer"
                                  >
                                    Újrapróbálás
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {isDecisionPreview && activePreviewTask && (() => {
                      const decOpts = activePreviewTask.decisionOptions ?? [];
                      const isMultiDec = decOpts.filter((o) => o.isCorrect).length > 1;
                      return (
                        <div className="space-y-1.5 pt-1">
                          <p className="text-[11px] font-semibold text-[#E2E4E8]">
                            {activePreviewTask.prompt}
                          </p>
                          <div className="space-y-1">
                            {decOpts.map((opt) => {
                              const selected = taskPreviewDecisionIds.includes(opt.id);
                              return (
                                <label
                                  key={opt.id}
                                  className="flex items-center gap-1.5 rounded bg-[#282A2F] border border-[#55575E] px-2 py-1 text-[11px] text-[#E2E4E8] cursor-pointer"
                                >
                                  <input
                                    type={isMultiDec ? 'checkbox' : 'radio'}
                                    name={`preview-dec-${activePreviewTask.id}`}
                                    disabled={taskPreviewDecisionEval !== null}
                                    checked={selected}
                                    onChange={() => {
                                      if (taskPreviewDecisionEval !== null) return;
                                      if (isMultiDec) {
                                        setTaskPreviewDecisionIds((prev) =>
                                          prev.includes(opt.id)
                                            ? prev.filter((x) => x !== opt.id)
                                            : [...prev, opt.id],
                                        );
                                      } else {
                                        setTaskPreviewDecisionIds([opt.id]);
                                      }
                                    }}
                                    className="accent-[#35C6A0]"
                                  />
                                  <span className="break-words">{opt.label}</span>
                                </label>
                              );
                            })}
                          </div>
                          {!taskPreviewDecisionEval ? (
                            <button
                              type="button"
                              disabled={taskPreviewDecisionIds.length === 0}
                              onClick={() =>
                                setTaskPreviewDecisionEval(
                                  evaluateProcessDecisionTask(
                                    activePreviewTask,
                                    taskPreviewDecisionIds,
                                  ),
                                )
                              }
                              className="px-2.5 py-1 rounded text-[10px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-40 cursor-pointer"
                            >
                              Ellenőrzés
                            </button>
                          ) : (
                            <div className="space-y-1">
                              <p
                                className={`text-[11px] font-bold ${
                                  taskPreviewDecisionEval.isCorrect ||
                                  taskPreviewDecisionEval.earnedPoints > 0
                                    ? 'text-[#35C6A0]'
                                    : 'text-[#E05252]'
                                }`}
                              >
                                {taskPreviewDecisionEval.isCorrect
                                  ? 'Helyes kivitelezési döntés!'
                                  : `Elért pont: ${taskPreviewDecisionEval.earnedPoints}/${taskPreviewDecisionEval.maxPoints}`}
                              </p>
                              {decOpts
                                .filter((o) => taskPreviewDecisionIds.includes(o.id) && o.feedback)
                                .map((o) => (
                                  <p key={o.id} className="text-[10px] text-[#E2E4E8] bg-[#282A2F] border border-[#55575E]/60 rounded px-2 py-1">
                                    <span className="font-bold">{o.label}:</span> {o.feedback}
                                  </p>
                                ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setTaskPreviewDecisionIds([]);
                                  setTaskPreviewDecisionEval(null);
                                }}
                                className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#383A40] border border-[#55575E] text-[#E2E4E8] cursor-pointer"
                              >
                                Újrapróbálás
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {!isMultiPreview && !isSeqPreview && !isErrorPreview && !isDecisionPreview && taskPreviewFeedback === 'correct' && (
                      <p className="text-[11px] font-bold text-[#35C6A0]">
                        Helyes célobjektum kiválasztva!
                      </p>
                    )}
                    {!isMultiPreview && !isSeqPreview && !isErrorPreview && !isDecisionPreview && taskPreviewFeedback === 'incorrect' && (
                      <p className="text-[11px] font-bold text-[#E05252]">
                        Nem a beállított célobjektumra kattintottál.
                      </p>
                    )}
                  </div>
                );
              })()}

              {sortedInteractiveTasks.length === 0 ? (
                <p className="text-xs text-[#AEB2BA] italic py-2 leading-relaxed">
                  Még nincs objektumfelismerő feladat. Jelölj ki egy objektumot a 3D-ben, add meg a kérdést, majd kattints az &bdquo;Új feladat hozzáadása&rdquo; gombra!
                </p>
              ) : (
                <ul className="space-y-2">
                  {sortedInteractiveTasks.map((task, idx) => {
                    const isSeqTask = task.type === 'execution_sequence';
                    const isMultiTask = task.type === 'multi_object_recognition';
                    const isErrorTask = task.type === 'error_identification';
                    const isDecisionTask = task.type === 'process_decision';
                    const taskTargetIds = task.targetObjectIds ?? [task.targetObjectId];
                    const targetObj = project.objects.find((o) => o.id === task.targetObjectId);
                    const isPreviewingThis = taskPreviewId === task.id;

                    return (
                      <li
                        key={task.id}
                        className={`rounded-xl border p-2.5 space-y-2 text-xs transition-colors ${
                          isPreviewingThis
                            ? 'border-[#397FE0] bg-[#397FE0]/15'
                            : 'border-[#55575E] bg-[#383A40]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-bold text-[#E2E4E8] truncate">
                            {idx + 1}.{' '}
                            {isSeqTask
                              ? `Sorrend (${(task.sequenceItems ?? []).length} lépés)`
                              : isDecisionTask
                                ? `Helyes lépés (${(task.decisionOptions ?? []).length} opció)`
                                : isErrorTask
                                  ? `Hibaazonosítás (${taskTargetIds.length} elem)`
                                  : isMultiTask
                                    ? `Több objektum (${taskTargetIds.length} db)`
                                    : targetObj
                                      ? targetObj.name
                                      : externalGlbNodeNames.includes(task.targetObjectId)
                                        ? task.targetObjectId
                                        : 'Ismeretlen objektum'}
                          </span>
                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              title={task.active ? 'Feladat deaktiválása' : 'Feladat aktiválása'}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  interactiveTasks: updateInteractiveTask(
                                    prev.interactiveTasks ?? [],
                                    task.id,
                                    { active: !task.active },
                                  ),
                                }))
                              }
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                task.active
                                  ? 'bg-[#35C6A0]/20 text-[#35C6A0]'
                                  : 'bg-[#282A2F] text-[#AEB2BA]'
                              }`}
                            >
                              {task.active ? 'Aktív' : 'Inaktív'}
                            </button>
                            <button
                              type="button"
                              title="Feladat feljebb"
                              disabled={idx === 0}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  interactiveTasks: moveInteractiveTaskOrder(
                                    prev.interactiveTasks ?? [],
                                    task.id,
                                    'up',
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              title="Feladat lejjebb"
                              disabled={idx === sortedInteractiveTasks.length - 1}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  interactiveTasks: moveInteractiveTaskOrder(
                                    prev.interactiveTasks ?? [],
                                    task.id,
                                    'down',
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              title="Feladat törlése"
                              onClick={() => {
                                if (taskPreviewId === task.id) {
                                  resetTaskPreview();
                                }
                                setProject((prev) => ({
                                  ...prev,
                                  interactiveTasks: deleteInteractiveTask(
                                    prev.interactiveTasks ?? [],
                                    task.id,
                                  ),
                                }));
                              }}
                              className="p-1 rounded text-[#AEB2BA] hover:text-[#E05252] cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        {isDecisionTask ? (
                          <div className="space-y-1.5">
                            <div className="space-y-1">
                              {(task.decisionOptions ?? []).map((opt) => (
                                <div key={opt.id} className="flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    aria-label={`Helyes döntés (${opt.label})`}
                                    checked={opt.isCorrect}
                                    onChange={(e) => {
                                      const nextOpts = (task.decisionOptions ?? []).map((o) =>
                                        o.id === opt.id ? { ...o, isCorrect: e.target.checked } : o,
                                      );
                                      if (!nextOpts.some((o) => o.isCorrect)) return;
                                      setProject((prev) => ({
                                        ...prev,
                                        interactiveTasks: updateInteractiveTask(
                                          prev.interactiveTasks ?? [],
                                          task.id,
                                          { decisionOptions: nextOpts },
                                        ),
                                      }));
                                    }}
                                    className="accent-[#35C6A0] shrink-0"
                                  />
                                  <CommitTextInput
                                    ariaLabel={`Döntési opció szövege (${opt.id})`}
                                    value={opt.label}
                                    onCommit={(nextVal) => {
                                      const nextOpts = (task.decisionOptions ?? []).map((o) =>
                                        o.id === opt.id ? { ...o, label: nextVal } : o,
                                      );
                                      setProject((prev) => ({
                                        ...prev,
                                        interactiveTasks: updateInteractiveTask(
                                          prev.interactiveTasks ?? [],
                                          task.id,
                                          { decisionOptions: nextOpts },
                                        ),
                                      }));
                                    }}
                                    className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                                  />
                                  {(task.decisionOptions ?? []).length > MIN_DECISION_OPTIONS && (
                                    <button
                                      type="button"
                                      aria-label={`Döntési opció törlése (${opt.label})`}
                                      onClick={() => {
                                        const nextOpts = (task.decisionOptions ?? []).filter(
                                          (o) => o.id !== opt.id,
                                        );
                                        if (!nextOpts.some((o) => o.isCorrect)) return;
                                        setProject((prev) => ({
                                          ...prev,
                                          interactiveTasks: updateInteractiveTask(
                                            prev.interactiveTasks ?? [],
                                            task.id,
                                            { decisionOptions: nextOpts },
                                          ),
                                        }));
                                      }}
                                      className="text-[#AEB2BA] hover:text-[#E05252] cursor-pointer shrink-0"
                                    >
                                      <Trash2 size={10} />
                                    </button>
                                  )}
                                </div>
                              ))}
                              {(task.decisionOptions ?? []).length < MAX_DECISION_OPTIONS && (
                                <div className="flex items-center gap-1 pt-0.5">
                                  <input
                                    type="text"
                                    placeholder="Új válaszopció..."
                                    aria-label={`Új döntési opció (${idx + 1})`}
                                    value={editDecDrafts[task.id] ?? ''}
                                    onChange={(e) =>
                                      setEditDecDrafts((prev) => ({
                                        ...prev,
                                        [task.id]: e.target.value,
                                      }))
                                    }
                                    className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                                  />
                                  <button
                                    type="button"
                                    disabled={!(editDecDrafts[task.id] ?? '').trim()}
                                    onClick={() => {
                                      const label = (editDecDrafts[task.id] ?? '').trim();
                                      if (!label) return;
                                      const nextOpts = [
                                        ...(task.decisionOptions ?? []),
                                        {
                                          id: `dec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                          label,
                                          isCorrect: false,
                                        },
                                      ];
                                      setProject((prev) => ({
                                        ...prev,
                                        interactiveTasks: updateInteractiveTask(
                                          prev.interactiveTasks ?? [],
                                          task.id,
                                          { decisionOptions: nextOpts },
                                        ),
                                      }));
                                      setEditDecDrafts((prev) => ({ ...prev, [task.id]: '' }));
                                    }}
                                    className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#397FE0] text-white disabled:opacity-40 cursor-pointer shrink-0"
                                  >
                                    + Opció
                                  </button>
                                </div>
                              )}
                            </div>
                            <label className="flex items-center justify-between gap-2 text-[10px] text-[#AEB2BA] cursor-pointer">
                              <span>Részpontszám</span>
                              <input
                                type="checkbox"
                                checked={Boolean(task.allowPartialCredit)}
                                onChange={(e) =>
                                  setProject((prev) => ({
                                    ...prev,
                                    interactiveTasks: updateInteractiveTask(
                                      prev.interactiveTasks ?? [],
                                      task.id,
                                      { allowPartialCredit: e.target.checked },
                                    ),
                                  }))
                                }
                                className="accent-[#397FE0]"
                              />
                            </label>
                          </div>
                        ) : isSeqTask ? (
                          <div className="space-y-1.5">
                            <ul className="space-y-1">
                              {(task.sequenceItems ?? []).map((seqItem, sIdx, arr) => (
                                <li
                                  key={seqItem.id}
                                  className="rounded bg-[#282A2F] border border-[#55575E] p-1.5 space-y-1"
                                >
                                  <div className="flex items-center gap-1">
                                    <span className="text-[10px] font-mono text-[#AEB2BA]">
                                      {sIdx + 1}.
                                    </span>
                                    <CommitTextInput
                                      ariaLabel={`Lépés címe (${idx + 1}.${sIdx + 1})`}
                                      value={seqItem.label}
                                      onCommit={(val) => {
                                        setProject((prev) => ({
                                          ...prev,
                                          interactiveTasks: updateInteractiveTask(
                                            prev.interactiveTasks ?? [],
                                            task.id,
                                            {
                                              sequenceItems: updateSequenceItemInTask(
                                                task.sequenceItems ?? [],
                                                seqItem.id,
                                                { label: val },
                                              ),
                                            },
                                          ),
                                        }));
                                      }}
                                      className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#383A40] border border-[#55575E] text-[10px] text-[#E2E4E8] focus:border-[#397FE0] focus:outline-none"
                                    />
                                    <button
                                      type="button"
                                      disabled={sIdx === 0}
                                      onClick={() =>
                                        setProject((prev) => ({
                                          ...prev,
                                          interactiveTasks: updateInteractiveTask(
                                            prev.interactiveTasks ?? [],
                                            task.id,
                                            {
                                              sequenceItems: moveSequenceItemOrder(
                                                task.sequenceItems ?? [],
                                                seqItem.id,
                                                'up',
                                              ),
                                            },
                                          ),
                                        }))
                                      }
                                      className="p-0.5 text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowUp size={10} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={sIdx === arr.length - 1}
                                      onClick={() =>
                                        setProject((prev) => ({
                                          ...prev,
                                          interactiveTasks: updateInteractiveTask(
                                            prev.interactiveTasks ?? [],
                                            task.id,
                                            {
                                              sequenceItems: moveSequenceItemOrder(
                                                task.sequenceItems ?? [],
                                                seqItem.id,
                                                'down',
                                              ),
                                            },
                                          ),
                                        }))
                                      }
                                      className="p-0.5 text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                                    >
                                      <ArrowDown size={10} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={arr.length <= MIN_SEQUENCE_ITEMS}
                                      onClick={() =>
                                        setProject((prev) => ({
                                          ...prev,
                                          interactiveTasks: updateInteractiveTask(
                                            prev.interactiveTasks ?? [],
                                            task.id,
                                            {
                                              sequenceItems: deleteSequenceItemFromTask(
                                                task.sequenceItems ?? [],
                                                seqItem.id,
                                              ),
                                            },
                                          ),
                                        }))
                                      }
                                      className="p-0.5 text-[#AEB2BA] hover:text-[#E05252] disabled:opacity-30 cursor-pointer"
                                    >
                                      <Trash2 size={10} />
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                            {(task.sequenceItems ?? []).length < MAX_SEQUENCE_ITEMS && (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  placeholder="Új sorrendlépés..."
                                  aria-label={`Új sorrendlépés (${idx + 1})`}
                                  value={editSeqDrafts[task.id] ?? ''}
                                  onChange={(e) =>
                                    setEditSeqDrafts((prev) => ({
                                      ...prev,
                                      [task.id]: e.target.value,
                                    }))
                                  }
                                  className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                                />
                                <button
                                  type="button"
                                  disabled={!(editSeqDrafts[task.id] ?? '').trim()}
                                  onClick={() => {
                                    const updated = addSequenceItemToTask(task.sequenceItems ?? [], {
                                      label: editSeqDrafts[task.id] ?? '',
                                    });
                                    if (!updated) return;
                                    setProject((prev) => ({
                                      ...prev,
                                      interactiveTasks: updateInteractiveTask(
                                        prev.interactiveTasks ?? [],
                                        task.id,
                                        { sequenceItems: updated },
                                      ),
                                    }));
                                    setEditSeqDrafts((prev) => ({ ...prev, [task.id]: '' }));
                                  }}
                                  className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#397FE0] text-white disabled:opacity-40 cursor-pointer shrink-0"
                                >
                                  + Lépés
                                </button>
                              </div>
                            )}
                            <label className="flex items-center justify-between gap-2 text-[10px] text-[#AEB2BA] cursor-pointer">
                              <span>Részpontszám</span>
                              <input
                                type="checkbox"
                                checked={Boolean(task.allowPartialCredit)}
                                onChange={(e) =>
                                  setProject((prev) => ({
                                    ...prev,
                                    interactiveTasks: updateInteractiveTask(
                                      prev.interactiveTasks ?? [],
                                      task.id,
                                      { allowPartialCredit: e.target.checked },
                                    ),
                                  }))
                                }
                                className="accent-[#397FE0]"
                              />
                            </label>
                          </div>
                        ) : (isMultiTask || isErrorTask) ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-1 text-[10px] text-[#AEB2BA]">
                              <span>Célok ({taskTargetIds.length} db):</span>
                              {activeTaskSelectableIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setProject((prev) => ({
                                      ...prev,
                                      interactiveTasks: updateInteractiveTask(
                                        prev.interactiveTasks ?? [],
                                        task.id,
                                        {
                                          targetObjectIds: Array.from(
                                            new Set([...taskTargetIds, ...activeTaskSelectableIds]),
                                          ),
                                        },
                                      ),
                                    }))
                                  }
                                  className="text-[#397FE0] hover:underline font-semibold shrink-0 cursor-pointer"
                                >
                                  + Kijelöltek ({activeTaskSelectableIds.length})
                                </button>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {taskTargetIds.map((tid) => {
                                const obj = project.objects.find((o) => o.id === tid);
                                const minTargets = isErrorTask ? 1 : 2;
                                return (
                                  <span
                                    key={tid}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                                  >
                                    <span className="truncate max-w-[105px]">
                                      {obj ? obj.name : tid}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={taskTargetIds.length <= minTargets}
                                      title={
                                        taskTargetIds.length <= minTargets
                                          ? `Legalább ${minTargets} objektum szükséges`
                                          : 'Eltávolítás'
                                      }
                                      onClick={() =>
                                        setProject((prev) => ({
                                          ...prev,
                                          interactiveTasks: updateInteractiveTask(
                                            prev.interactiveTasks ?? [],
                                            task.id,
                                            {
                                              targetObjectIds: taskTargetIds.filter(
                                                (x) => x !== tid,
                                              ),
                                            },
                                          ),
                                        }))
                                      }
                                      className="text-[#AEB2BA] hover:text-[#E05252] disabled:opacity-30 cursor-pointer"
                                    >
                                      ×
                                    </button>
                                  </span>
                                );
                              })}
                            </div>
                            <label className="flex items-center justify-between gap-2 text-[10px] text-[#AEB2BA] cursor-pointer">
                              <span>Részpontszám</span>
                              <input
                                type="checkbox"
                                checked={Boolean(task.allowPartialCredit)}
                                onChange={(e) =>
                                  setProject((prev) => ({
                                    ...prev,
                                    interactiveTasks: updateInteractiveTask(
                                      prev.interactiveTasks ?? [],
                                      task.id,
                                      { allowPartialCredit: e.target.checked },
                                    ),
                                  }))
                                }
                                className="accent-[#397FE0]"
                              />
                            </label>
                            {isErrorTask && (
                              <div className="space-y-1.5 pt-1 border-t border-[#55575E]/60">
                                <select
                                  aria-label={`Hiba kategóriája (${idx + 1})`}
                                  value={task.errorCategory ?? ''}
                                  onChange={(e) => {
                                    const val = e.target.value as
                                      | 'structural'
                                      | 'execution'
                                      | 'safety'
                                      | 'material'
                                      | '';
                                    setProject((prev) => ({
                                      ...prev,
                                      interactiveTasks: updateInteractiveTask(
                                        prev.interactiveTasks ?? [],
                                        task.id,
                                        { errorCategory: val || undefined },
                                      ),
                                    }));
                                  }}
                                  className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8] focus:border-[#397FE0] focus:outline-none"
                                >
                                  <option value="">Kategória: nincs megadva</option>
                                  <option value="structural">Szerkezeti hiba</option>
                                  <option value="execution">Kivitelezési hiba</option>
                                  <option value="safety">Munkavédelmi hiba</option>
                                  <option value="material">Anyag- / rétegrendi hiba</option>
                                </select>
                                <div className="space-y-1">
                                  {(task.diagnosisOptions ?? []).map((opt) => (
                                    <div key={opt.id} className="flex items-center gap-1">
                                      <input
                                        type="checkbox"
                                        aria-label={`Helyes diagnózis (${opt.label})`}
                                        checked={opt.isCorrect}
                                        onChange={(e) => {
                                          const nextOpts = (task.diagnosisOptions ?? []).map((o) =>
                                            o.id === opt.id ? { ...o, isCorrect: e.target.checked } : o,
                                          );
                                          if (!nextOpts.some((o) => o.isCorrect)) return;
                                          setProject((prev) => ({
                                            ...prev,
                                            interactiveTasks: updateInteractiveTask(
                                              prev.interactiveTasks ?? [],
                                              task.id,
                                              { diagnosisOptions: nextOpts },
                                            ),
                                          }));
                                        }}
                                        className="accent-[#35C6A0] shrink-0"
                                      />
                                      <CommitTextInput
                                        ariaLabel={`Diagnózis szövege (${opt.id})`}
                                        value={opt.label}
                                        onCommit={(nextVal) => {
                                          const nextOpts = (task.diagnosisOptions ?? []).map((o) =>
                                            o.id === opt.id ? { ...o, label: nextVal } : o,
                                          );
                                          setProject((prev) => ({
                                            ...prev,
                                            interactiveTasks: updateInteractiveTask(
                                              prev.interactiveTasks ?? [],
                                              task.id,
                                              { diagnosisOptions: nextOpts },
                                            ),
                                          }));
                                        }}
                                        className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                                      />
                                      {(task.diagnosisOptions ?? []).length > MIN_ERROR_DIAGNOSIS_OPTIONS && (
                                        <button
                                          type="button"
                                          aria-label={`Opció törlése (${opt.label})`}
                                          onClick={() => {
                                            const nextOpts = (task.diagnosisOptions ?? []).filter(
                                              (o) => o.id !== opt.id,
                                            );
                                            if (!nextOpts.some((o) => o.isCorrect)) return;
                                            setProject((prev) => ({
                                              ...prev,
                                              interactiveTasks: updateInteractiveTask(
                                                prev.interactiveTasks ?? [],
                                                task.id,
                                                { diagnosisOptions: nextOpts },
                                              ),
                                            }));
                                          }}
                                          className="text-[#AEB2BA] hover:text-[#E05252] cursor-pointer shrink-0"
                                        >
                                          <Trash2 size={10} />
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                  {(task.diagnosisOptions ?? []).length < MAX_ERROR_DIAGNOSIS_OPTIONS && (
                                    <div className="flex items-center gap-1 pt-0.5">
                                      <input
                                        type="text"
                                        placeholder="Új diagnózisválasz..."
                                        aria-label={`Új diagnózisválasz (${idx + 1})`}
                                        value={editDiagDrafts[task.id] ?? ''}
                                        onChange={(e) =>
                                          setEditDiagDrafts((prev) => ({
                                            ...prev,
                                            [task.id]: e.target.value,
                                          }))
                                        }
                                        className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[10px] text-[#E2E4E8]"
                                      />
                                      <button
                                        type="button"
                                        disabled={!(editDiagDrafts[task.id] ?? '').trim()}
                                        onClick={() => {
                                          const label = (editDiagDrafts[task.id] ?? '').trim();
                                          if (!label) return;
                                          const nextOpts = [
                                            ...(task.diagnosisOptions ?? []),
                                            {
                                              id: `diag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                                              label,
                                              isCorrect: false,
                                            },
                                          ];
                                          setProject((prev) => ({
                                            ...prev,
                                            interactiveTasks: updateInteractiveTask(
                                              prev.interactiveTasks ?? [],
                                              task.id,
                                              { diagnosisOptions: nextOpts },
                                            ),
                                          }));
                                          setEditDiagDrafts((prev) => ({ ...prev, [task.id]: '' }));
                                        }}
                                        className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#397FE0] text-white disabled:opacity-40 cursor-pointer shrink-0"
                                      >
                                        + Opció
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-1 text-[10px] text-[#AEB2BA]">
                            <span className="font-mono truncate">ID: {task.targetObjectId}</span>
                            {activeSingleTaskTargetId && activeSingleTaskTargetId !== task.targetObjectId && (
                              <button
                                type="button"
                                onClick={() =>
                                  setProject((prev) => ({
                                    ...prev,
                                    interactiveTasks: updateInteractiveTask(
                                      prev.interactiveTasks ?? [],
                                      task.id,
                                      { targetObjectId: activeSingleTaskTargetId },
                                    ),
                                  }))
                                }
                                className="text-[#397FE0] hover:underline font-semibold shrink-0 cursor-pointer"
                              >
                                Kijelölt beállítása célként
                              </button>
                            )}
                          </div>
                        )}

                        <input
                          type="text"
                          placeholder="Cím (opcionális)"
                          aria-label={`Feladat címe (${idx + 1})`}
                          value={task.title ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setProject((prev) => ({
                              ...prev,
                              interactiveTasks: updateInteractiveTask(
                                prev.interactiveTasks ?? [],
                                task.id,
                                { title: val },
                              ),
                            }));
                          }}
                          className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                        />

                        <CommitTextInput
                          ariaLabel={`Feladat szövege (${idx + 1})`}
                          value={task.prompt}
                          onCommit={(val) => {
                            setProject((prev) => ({
                              ...prev,
                              interactiveTasks: updateInteractiveTask(
                                prev.interactiveTasks ?? [],
                                task.id,
                                { prompt: val },
                              ),
                            }));
                          }}
                          className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] focus:border-[#397FE0] focus:outline-none"
                        />

                        <input
                          type="text"
                          placeholder="Magyarázat (opcionális)"
                          aria-label={`Feladat magyarázata (${idx + 1})`}
                          value={task.explanation ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setProject((prev) => ({
                              ...prev,
                              interactiveTasks: updateInteractiveTask(
                                prev.interactiveTasks ?? [],
                                task.id,
                                { explanation: val },
                              ),
                            }));
                          }}
                          className="w-full px-2 py-1 rounded bg-[#282A2F] border border-[#55575E] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA]/70 focus:border-[#397FE0] focus:outline-none"
                        />

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] text-[#AEB2BA] font-semibold">Pont:</span>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              aria-label={`Feladat pontértéke (${idx + 1})`}
                              value={task.points ?? ''}
                              onChange={(e) => {
                                const rawVal = e.target.value;
                                const parsed = rawVal.trim() === '' ? undefined : Number(rawVal);
                                if (parsed !== undefined && (!Number.isFinite(parsed) || parsed < 0)) {
                                  return;
                                }
                                setProject((prev) => ({
                                  ...prev,
                                  interactiveTasks: updateInteractiveTask(
                                    prev.interactiveTasks ?? [],
                                    task.id,
                                    { points: parsed },
                                  ),
                                }));
                              }}
                              className="w-16 px-2 py-0.5 rounded bg-[#282A2F] border border-[#55575E] text-[11px] font-mono text-[#E2E4E8] text-right focus:border-[#397FE0] focus:outline-none"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (isPreviewingThis) {
                                resetTaskPreview();
                              } else {
                                setTaskPreviewId(task.id);
                                setTaskPreviewFeedback(null);
                                setTaskPreviewMultiIds([]);
                                setTaskPreviewMultiEval(null);
                                setTaskPreviewSequenceIds(
                                  task.type === 'execution_sequence'
                                    ? createShuffledSequenceOrder(
                                        task.sequenceItems ?? [],
                                        task.id,
                                      )
                                    : [],
                                );
                                setTaskPreviewSequenceEval(null);
                                setTaskPreviewErrorObjectEval(null);
                                setTaskPreviewErrorDiagnosisIds([]);
                                setTaskPreviewErrorFinalEval(null);
                                setTaskPreviewDecisionIds([]);
                                setTaskPreviewDecisionEval(null);
                                if (task.type === 'process_decision') {
                                  const matchedView = task.viewId
                                    ? sortedViews.find((v) => v.id === task.viewId)
                                    : undefined;
                                  if (matchedView) {
                                    cameraApiRef.current?.setCameraPose(matchedView.camera, true);
                                  } else if (task.animationStepId) {
                                    const matchedStep = sortedAnimationSteps.find(
                                      (s) => s.id === task.animationStepId,
                                    );
                                    if (matchedStep?.camera) {
                                      cameraApiRef.current?.setCameraPose(matchedStep.camera, true);
                                    }
                                  }
                                }
                              }
                            }}
                            className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition-colors ${
                              isPreviewingThis
                                ? 'bg-[#397FE0] text-white'
                                : 'bg-[#282A2F] border border-[#55575E] text-[#E2E4E8] hover:border-[#397FE0]'
                            }`}
                          >
                            {isPreviewingThis ? 'Előnézet aktív' : 'Kipróbálás'}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : rightPanelTab === 'process' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[#35C6A0]">Animált folyamat</p>
                  <p className="text-[10px] text-[#AEB2BA]">
                    Lépések ({sortedAnimationSteps.length}/{MAX_ANIMATION_STEPS})
                  </p>
                </div>
                <button
                  type="button"
                  title="Aktuális 3D jelenetállapot rögzítése új lépésként"
                  disabled={sortedAnimationSteps.length >= MAX_ANIMATION_STEPS || previewState.active}
                  onClick={() => {
                    const pose = cameraApiRef.current?.getCameraPose() ?? null;
                    setProject((prev) => {
                      const nextStep = captureAnimationStepFromScene(prev, pose);
                      if (!nextStep) return prev;
                      setSelectedStepId(nextStep.id);
                      return {
                        ...prev,
                        animationSteps: [...(prev.animationSteps ?? []), nextStep],
                      };
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0"
                >
                  <Plus size={12} />
                  <span>Új lépés rögzítése</span>
                </button>
              </div>

              {sortedAnimationSteps.length > 0 && (
                <div className="rounded-xl border border-[#35C6A0]/50 bg-[#383A40] p-2.5 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#35C6A0]">
                      Előnézeti lejátszó
                    </span>
                    <span className="text-[10px] font-mono text-[#AEB2BA]">
                      {previewState.active
                        ? `${previewState.stepIndex + 1} / ${sortedAnimationSteps.length}`
                        : `0 / ${sortedAnimationSteps.length}`}
                    </span>
                  </div>

                  {activePreviewStep && (
                    <div className="rounded-lg bg-[#282A2F] border border-[#55575E]/70 px-2 py-1.5 space-y-0.5">
                      <p className="text-[11px] font-bold text-white truncate">
                        {activePreviewStep.title}
                      </p>
                      {activePreviewStep.description && (
                        <p className="text-[10px] text-[#AEB2BA] line-clamp-2">
                          {activePreviewStep.description}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      title="Előző lépés"
                      aria-label="Előző lépés"
                      disabled={
                        sortedAnimationSteps.length === 0 ||
                        (previewState.active && previewState.stepIndex <= 0)
                      }
                      onClick={() => {
                        const prevIdx = previewState.active ? previewState.stepIndex - 1 : 0;
                        enterPreviewAtStep(prevIdx, { play: false, animate: true });
                      }}
                      className="p-1.5 rounded-md border border-[#55575E] bg-white/5 hover:bg-white/10 text-[#E2E4E8] disabled:opacity-35 cursor-pointer"
                    >
                      <SkipBack size={12} />
                    </button>
                    <button
                      type="button"
                      title={previewState.isPlaying ? 'Szünet' : 'Lejátszás'}
                      aria-label={previewState.isPlaying ? 'Szünet' : 'Lejátszás'}
                      onClick={() => {
                        if (previewState.isPlaying) {
                          setPreviewState((prev) => ({ ...prev, isPlaying: false }));
                        } else {
                          const startIdx =
                            previewState.active &&
                            previewState.stepIndex < sortedAnimationSteps.length - 1
                              ? previewState.stepIndex
                              : 0;
                          enterPreviewAtStep(startIdx, { play: true, animate: true });
                        }
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] cursor-pointer"
                    >
                      {previewState.isPlaying ? <Pause size={12} /> : <Play size={12} />}
                      <span>{previewState.isPlaying ? 'Szünet' : 'Lejátszás'}</span>
                    </button>
                    <button
                      type="button"
                      title="Következő lépés"
                      aria-label="Következő lépés"
                      disabled={
                        sortedAnimationSteps.length === 0 ||
                        (previewState.active &&
                          previewState.stepIndex >= sortedAnimationSteps.length - 1)
                      }
                      onClick={() => {
                        const nextIdx = previewState.active ? previewState.stepIndex + 1 : 0;
                        enterPreviewAtStep(nextIdx, { play: false, animate: true });
                      }}
                      className="p-1.5 rounded-md border border-[#55575E] bg-white/5 hover:bg-white/10 text-[#E2E4E8] disabled:opacity-35 cursor-pointer"
                    >
                      <SkipForward size={12} />
                    </button>
                    <button
                      type="button"
                      title="Újraindítás az 1. lépésről"
                      aria-label="Újraindítás"
                      onClick={() => enterPreviewAtStep(0, { play: false, animate: false })}
                      className="p-1.5 rounded-md border border-[#55575E] bg-white/5 hover:bg-white/10 text-[#E2E4E8] cursor-pointer"
                    >
                      <RotateCcw size={12} />
                    </button>
                    {previewState.active && (
                      <button
                        type="button"
                        title="Előnézet leállítása és eredeti jelenet visszaállítása"
                        onClick={stopProcessPreview}
                        className="ml-auto px-2 py-1 rounded-md text-[10px] font-bold border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 cursor-pointer"
                      >
                        Alapállapot
                      </button>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#55575E]/70">
                    <span className="text-[10px] text-[#AEB2BA] font-semibold">Sebesség:</span>
                    <div className="flex items-center gap-1" role="group" aria-label="Lejátszási sebesség">
                      {([0.5, 1, 2] as const).map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => setPreviewState((prev) => ({ ...prev, speed: spd }))}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                            previewState.speed === spd
                              ? 'bg-[#397FE0] text-white'
                              : 'bg-white/5 text-[#AEB2BA] hover:bg-white/10'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {sortedAnimationSteps.length === 0 ? (
                <p className="text-xs text-[#AEB2BA] italic py-2 leading-relaxed">
                  Még nincs rögzített folyamatlépés. Állítsd be az objektumokat, a kamerát és a metszetet, majd kattints az &bdquo;Új lépés rögzítése&rdquo; gombra!
                </p>
              ) : (
                <ul className="space-y-2">
                  {sortedAnimationSteps.map((step, idx) => {
                    const isRenamingStep = renamingStepId === step.id;
                    const isCurrentPreview =
                      previewState.active && previewState.stepIndex === idx;
                    const isSelected = selectedStepId === step.id;

                    return (
                      <li
                        key={step.id}
                        className={`rounded-xl border p-2.5 space-y-2 text-xs transition-colors ${
                          isCurrentPreview
                            ? 'border-[#397FE0] bg-[#397FE0]/15'
                            : isSelected
                              ? 'border-[#397FE0] bg-[#383A40]'
                              : 'border-[#55575E]/70 bg-[#383A40]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          {isRenamingStep ? (
                            <input
                              type="text"
                              autoFocus
                              aria-label="Lépés átnevezése"
                              value={stepRenameDraft}
                              onFocus={() => {
                                stepEscapeCancelRef.current = false;
                              }}
                              onChange={(e) => setStepRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.nativeEvent.stopImmediatePropagation();
                                  setProject((prev) => ({
                                    ...prev,
                                    animationSteps:
                                      renameAnimationStep(
                                        prev.animationSteps ?? [],
                                        step.id,
                                        stepRenameDraft,
                                      ) ?? prev.animationSteps,
                                  }));
                                  setRenamingStepId(null);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.nativeEvent.stopImmediatePropagation();
                                  stepEscapeCancelRef.current = true;
                                  setRenamingStepId(null);
                                }
                              }}
                              onBlur={() => {
                                if (stepEscapeCancelRef.current) {
                                  stepEscapeCancelRef.current = false;
                                  return;
                                }
                                setProject((prev) => ({
                                  ...prev,
                                  animationSteps:
                                    renameAnimationStep(
                                      prev.animationSteps ?? [],
                                      step.id,
                                      stepRenameDraft,
                                    ) ?? prev.animationSteps,
                                }));
                                setRenamingStepId(null);
                              }}
                              className="flex-1 min-w-0 px-2 py-0.5 rounded bg-[#383A40] border border-[#397FE0] text-xs font-bold text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => enterPreviewAtStep(idx, { play: false, animate: true })}
                              className="flex-1 min-w-0 text-left font-bold text-[#E2E4E8] hover:text-[#35C6A0] truncate cursor-pointer"
                              title="Ugrás erre a lépésre az előnézetben"
                            >
                              {idx + 1}. {step.title}
                            </button>
                          )}

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              title="Lépés feljebb"
                              disabled={idx === 0 || previewState.active}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  animationSteps: moveAnimationStepOrder(
                                    prev.animationSteps ?? [],
                                    step.id,
                                    'up',
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              title="Lépés lejjebb"
                              disabled={
                                idx === sortedAnimationSteps.length - 1 || previewState.active
                              }
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  animationSteps: moveAnimationStepOrder(
                                    prev.animationSteps ?? [],
                                    step.id,
                                    'down',
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              title="Lépés átnevezése"
                              onClick={() => {
                                setRenamingStepId(step.id);
                                setStepRenameDraft(step.title);
                              }}
                              className="p-1 rounded text-[#AEB2BA] hover:text-white cursor-pointer"
                            >
                              <Edit2 size={11} />
                            </button>
                            <button
                              type="button"
                              title="Lépés törlése"
                              disabled={previewState.active}
                              onClick={() => {
                                setProject((prev) => ({
                                  ...prev,
                                  animationSteps: deleteAnimationStep(
                                    prev.animationSteps ?? [],
                                    step.id,
                                  ),
                                }));
                                if (selectedStepId === step.id) setSelectedStepId(null);
                              }}
                              className="p-1 rounded text-[#AEB2BA] hover:text-[#E05252] disabled:opacity-30 cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-1.5">
                          <input
                            type="text"
                            placeholder="Rövid szakmai leírás..."
                            aria-label={`Lépés leírása (${step.title})`}
                            value={step.description ?? ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProject((prev) => ({
                                ...prev,
                                animationSteps: updateAnimationStep(
                                  prev.animationSteps ?? [],
                                  step.id,
                                  { description: val },
                                ),
                              }));
                            }}
                            className="w-full px-2 py-1 rounded bg-[#383A40] border border-[#55575E]/70 text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA] focus:border-[#397FE0] focus:outline-none"
                          />

                          <div className="flex items-center justify-between gap-2">
                            <label className="text-[10px] text-[#AEB2BA] font-semibold">
                              Időtartam (ms):
                            </label>
                            <DurationMsInput
                              value={step.durationMs}
                              ariaLabel={`Lépés időtartama ms (${step.title})`}
                              onCommit={(nextMs) => {
                                setProject((prev) => ({
                                  ...prev,
                                  animationSteps: updateAnimationStep(
                                    prev.animationSteps ?? [],
                                    step.id,
                                    { durationMs: nextMs },
                                  ),
                                }));
                              }}
                            />
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : rightPanelTab === 'views' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[#E2E4E8]">Oktatási nézetek</p>
                  <p className="text-[10px] text-[#AEB2BA]">
                    Kamera, robbantás és metszet ({sortedViews.length}/{MAX_EDUCATIONAL_VIEWS})
                  </p>
                </div>
                <button
                  type="button"
                  title="Aktuális kameraállás mentése új nézetként"
                  disabled={sortedViews.length >= MAX_EDUCATIONAL_VIEWS}
                  onClick={() => {
                    const pose = cameraApiRef.current?.getCameraPose() ?? {
                      position: { x: 5.5, y: 4.2, z: 6.5 },
                      target: { x: 0, y: 0.5, z: 0 },
                    };
                    setProject((prev) => {
                      const current = prev.educationalViews ?? [];
                      if (current.length >= MAX_EDUCATIONAL_VIEWS) return prev;
                      const newView = createEducationalView(current.length, pose, {
                        explodeConfig: prev.explodeConfig,
                        clippingPlanes: prev.clippingPlanes,
                      });
                      return {
                        ...prev,
                        educationalViews: [...current, newView],
                      };
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0"
                >
                  <Plus size={12} />
                  <span>Új nézet</span>
                </button>
              </div>

              {sortedViews.length === 0 ? (
                <p className="text-xs text-[#AEB2BA] italic py-2 leading-relaxed">
                  Még nincs mentett oktatási nézet. Állítsd be a kamerát, a robbantást vagy a metszetet, majd kattints az &bdquo;Új nézet&rdquo; gombra!
                </p>
              ) : (
                <ul className="space-y-2">
                  {sortedViews.map((view, idx) => {
                    const isRenamingView = renamingViewId === view.id;
                    const activateView = () => {
                      cameraApiRef.current?.setCameraPose(view.camera, true);
                      setProject((prev) => ({
                        ...prev,
                        explodeConfig: view.explodeConfig
                          ? { ...view.explodeConfig }
                          : { ...DEFAULT_EXPLODE_CONFIG },
                        clippingPlanes: view.clippingPlanes
                          ? view.clippingPlanes.map((p) => ({ ...p }))
                          : [],
                      }));
                    };

                    return (
                      <li
                        key={view.id}
                        className="rounded-xl border border-[#55575E]/70 bg-[#383A40] p-2.5 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          {isRenamingView ? (
                            <input
                              type="text"
                              autoFocus
                              aria-label="Nézet átnevezése"
                              value={viewRenameDraft}
                              onFocus={() => {
                                viewEscapeCancelRef.current = false;
                              }}
                              onChange={(e) => setViewRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.nativeEvent.stopImmediatePropagation();
                                  handleCommitViewRename(view.id);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.nativeEvent.stopImmediatePropagation();
                                  viewEscapeCancelRef.current = true;
                                  setRenamingViewId(null);
                                }
                              }}
                              onBlur={() => handleCommitViewRename(view.id)}
                              className="w-full px-1.5 py-0.5 rounded bg-[#383A40] border border-[#397FE0] text-xs text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={activateView}
                              onDoubleClick={() => {
                                setRenamingViewId(view.id);
                                setViewRenameDraft(view.name);
                              }}
                              title="Kattintás: nézet aktiválása · Dupla kattintás: átnevezés"
                              className="font-bold text-[#E2E4E8] truncate text-left flex-1 cursor-pointer hover:text-[#E2E4E8]"
                            >
                              {idx + 1}. {view.name}
                            </button>
                          )}

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              title="Feljebb a sorrendben"
                              disabled={idx === 0}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  educationalViews: moveEducationalViewOrder(
                                    prev.educationalViews ?? [],
                                    view.id,
                                    'up',
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              title="Lejjebb a sorrendben"
                              disabled={idx === sortedViews.length - 1}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  educationalViews: moveEducationalViewOrder(
                                    prev.educationalViews ?? [],
                                    view.id,
                                    'down',
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              title="Nézet átnevezése"
                              onClick={() => {
                                setRenamingViewId(view.id);
                                setViewRenameDraft(view.name);
                              }}
                              className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Edit2 size={11} />
                            </button>
                            <button
                              type="button"
                              title="Nézet törlése"
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  educationalViews: deleteEducationalView(
                                    prev.educationalViews ?? [],
                                    view.id,
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        <textarea
                          rows={2}
                          aria-label={`Nézet leírása: ${view.name}`}
                          placeholder="Rövid magyarázat a tanulónak (opcionális)..."
                          value={view.description ?? ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setProject((prev) => ({
                              ...prev,
                              educationalViews: updateEducationalViewDescription(
                                prev.educationalViews ?? [],
                                view.id,
                                val,
                              ),
                            }));
                          }}
                          className="w-full px-2 py-1 rounded-lg border border-[#55575E]/70 bg-[#383A40] text-[11px] text-[#E2E4E8] placeholder:text-[#AEB2BA] resize-none focus:outline-none focus:ring-1 focus:ring-[#397FE0]"
                        />

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={activateView}
                            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-[#383A40] text-[#35C6A0] border border-[#35C6A0]/50 hover:bg-[#397FE0]/20 cursor-pointer"
                          >
                            <Eye size={11} />
                            <span>Előnézet</span>
                          </button>
                          <button
                            type="button"
                            title="Nézet frissítése az aktuális kamera-, robbantás- és metszetállapottal"
                            onClick={() => {
                              const pose = cameraApiRef.current?.getCameraPose();
                              if (!pose) return;
                              setProject((prev) => ({
                                ...prev,
                                educationalViews: updateEducationalViewState(
                                  prev.educationalViews ?? [],
                                  view.id,
                                  {
                                    camera: pose,
                                    explodeConfig: prev.explodeConfig,
                                    clippingPlanes: prev.clippingPlanes,
                                  },
                                ),
                              }));
                            }}
                            className="inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-[#383A40] text-[#AEB2BA] border border-[#55575E] hover:border-[#397FE0] hover:text-white cursor-pointer"
                          >
                            <RefreshCw size={11} />
                            <span>Frissítés</span>
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : rightPanelTab === 'clipping' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-[#35C6A0]">Metszetsíkok</p>
                  <p className="text-[10px] text-[#AEB2BA]">
                    Valós idejű GPU metszet ({(project.clippingPlanes ?? []).length}/{MAX_CLIPPING_PLANES})
                  </p>
                </div>
                <button
                  type="button"
                  title="Új metszetsík hozzáadása"
                  disabled={(project.clippingPlanes ?? []).length >= MAX_CLIPPING_PLANES}
                  onClick={() =>
                    setProject((prev) => {
                      const current = prev.clippingPlanes ?? [];
                      if (current.length >= MAX_CLIPPING_PLANES) return prev;
                      return {
                        ...prev,
                        clippingPlanes: [...current, createClippingPlaneConfig(current.length)],
                      };
                    })
                  }
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-[#35C6A0] hover:bg-[#2BAE8B] text-[#0D2820] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors shrink-0"
                >
                  <Plus size={12} />
                  <span>Új metszet</span>
                </button>
              </div>

              {(project.clippingPlanes ?? []).length === 0 ? (
                <p className="text-xs text-[#AEB2BA] italic py-2 leading-relaxed">
                  Még nincs metszetsík. Kattints az &bdquo;Új metszet&rdquo; gombra a szerkezet belsejének megtekintéséhez!
                </p>
              ) : (
                <ul className="space-y-2">
                  {(project.clippingPlanes ?? []).map((plane) => {
                    const isRenamingPlane = renamingClipId === plane.id;
                    const displayPos = Math.round(fromMeters(plane.position, project.unit) * 100) / 100;
                    const minDisplay = fromMeters(-clippingExtentMeters, project.unit);
                    const maxDisplay = fromMeters(clippingExtentMeters, project.unit);
                    const stepDisplay = project.unit === 'mm' ? 10 : project.unit === 'cm' ? 1 : 0.05;

                    return (
                      <li
                        key={plane.id}
                        className={`rounded-xl border border-[#55575E]/70 bg-[#383A40] p-2.5 space-y-2 text-xs ${
                          !plane.enabled ? 'opacity-60' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          {isRenamingPlane ? (
                            <input
                              type="text"
                              autoFocus
                              aria-label="Metszetsík átnevezése"
                              value={clipRenameDraft}
                              onFocus={() => {
                                clipEscapeCancelRef.current = false;
                              }}
                              onChange={(e) => setClipRenameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.nativeEvent.stopImmediatePropagation();
                                  handleCommitClipRename(plane.id);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  e.nativeEvent.stopImmediatePropagation();
                                  clipEscapeCancelRef.current = true;
                                  setRenamingClipId(null);
                                }
                              }}
                              onBlur={() => handleCommitClipRename(plane.id)}
                              className="w-full px-1.5 py-0.5 rounded bg-[#383A40] border border-[#397FE0] text-xs text-white focus:outline-none"
                            />
                          ) : (
                            <button
                              type="button"
                              onDoubleClick={() => {
                                setRenamingClipId(plane.id);
                                setClipRenameDraft(plane.name);
                              }}
                              className="font-bold text-[#E2E4E8] truncate text-left flex-1 cursor-pointer hover:text-[#35C6A0]"
                              title="Dupla kattintás az átnevezéshez"
                            >
                              {plane.name}
                            </button>
                          )}

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              title="Metszetsík átnevezése"
                              onClick={() => {
                                setRenamingClipId(plane.id);
                                setClipRenameDraft(plane.name);
                              }}
                              className="p-1 rounded text-[#AEB2BA] hover:text-white hover:bg-white/10 cursor-pointer"
                            >
                              <Edit2 size={11} />
                            </button>
                            <button
                              type="button"
                              title={plane.enabled ? 'Metszet kikapcsolása' : 'Metszet bekapcsolása'}
                              aria-pressed={plane.enabled}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  clippingPlanes: updateClippingPlane(
                                    prev.clippingPlanes ?? [],
                                    plane.id,
                                    { enabled: !plane.enabled },
                                  ),
                                }))
                              }
                              className={`p-1 rounded hover:bg-white/10 cursor-pointer ${
                                plane.enabled ? 'text-[#35C6A0]' : 'text-[#AEB2BA]'
                              }`}
                            >
                              {plane.enabled ? <Eye size={11} /> : <EyeOff size={11} />}
                            </button>
                            <button
                              type="button"
                              title="Metszetsík törlése"
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  clippingPlanes: deleteClippingPlane(
                                    prev.clippingPlanes ?? [],
                                    plane.id,
                                  ),
                                }))
                              }
                              className="p-1 rounded text-[#AEB2BA] hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1" role="group" aria-label={`Tengely: ${plane.name}`}>
                          {(['x', 'y', 'z'] as Model3DClippingAxis[]).map((ax) => (
                            <button
                              key={ax}
                              type="button"
                              aria-pressed={plane.axis === ax}
                              onClick={() =>
                                setProject((prev) => ({
                                  ...prev,
                                  clippingPlanes: updateClippingPlane(
                                    prev.clippingPlanes ?? [],
                                    plane.id,
                                    { axis: ax },
                                  ),
                                }))
                              }
                              className={`py-1 rounded-md text-[11px] font-bold border cursor-pointer transition-colors ${
                                plane.axis === ax
                                  ? 'bg-[#397FE0] text-white border-[#397FE0]'
                                  : 'bg-[#383A40] text-[#AEB2BA] border-[#55575E] hover:border-[#35C6A0]/60'
                              }`}
                            >
                              {ax.toUpperCase()}
                            </button>
                          ))}
                        </div>

                        <label className="block space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#AEB2BA] font-semibold">
                              Pozíció ({project.unit})
                            </span>
                            <span className="font-mono text-[#35C6A0]">
                              {displayPos} {project.unit}
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label={`Metszet pozíció (${plane.name})`}
                            min={minDisplay}
                            max={maxDisplay}
                            step={stepDisplay}
                            value={Math.min(maxDisplay, Math.max(minDisplay, displayPos))}
                            onChange={(e) => {
                              const nextMeters = toMeters(Number(e.target.value), project.unit);
                              setProject((prev) => ({
                                ...prev,
                                clippingPlanes: updateClippingPlane(
                                  prev.clippingPlanes ?? [],
                                  plane.id,
                                  { position: nextMeters },
                                ),
                              }));
                            }}
                            className="w-full accent-[#397FE0] cursor-pointer"
                          />
                        </label>
                        <NumericAxisInput
                          label={`Pontos érték (${project.unit})`}
                          value={displayPos}
                          step={stepDisplay}
                          onCommit={(val) => {
                            const nextMeters = toMeters(val, project.unit);
                            setProject((prev) => ({
                              ...prev,
                              clippingPlanes: updateClippingPlane(
                                prev.clippingPlanes ?? [],
                                plane.id,
                                { position: nextMeters },
                              ),
                            }));
                          }}
                        />

                        <button
                          type="button"
                          aria-pressed={plane.inverted}
                          onClick={() =>
                            setProject((prev) => ({
                              ...prev,
                              clippingPlanes: updateClippingPlane(
                                prev.clippingPlanes ?? [],
                                plane.id,
                                { inverted: !plane.inverted },
                              ),
                            }))
                          }
                          className={`w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                            plane.inverted
                              ? 'bg-[#397FE0]/25 text-[#E2E4E8] border-[#397FE0]/60'
                              : 'bg-[#383A40] text-[#AEB2BA] border-[#55575E] hover:border-[#397FE0]'
                          }`}
                        >
                          <ArrowLeftRight size={11} />
                          <span>
                            {plane.inverted ? 'Irány: megfordítva' : 'Irány megfordítása'}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : rightPanelTab === 'explode' ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-[#55575E] bg-[#303238] p-3 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#E2E4E8]">Robbantott nézet</p>
                    <p className="text-[10px] text-[#AEB2BA]">
                      Rétegek és elemek nem-destruktív szétválasztása
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={isExplodedActive}
                    onClick={() =>
                      updateExplodeConfig({
                        enabled: !isExplodedActive,
                        factor:
                          !isExplodedActive && explodeConfig.factor === 0
                            ? 1
                            : explodeConfig.factor,
                      })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
                      isExplodedActive
                        ? 'bg-[#397FE0] text-white'
                        : 'bg-white/10 text-[#AEB2BA] hover:text-white'
                    }`}
                  >
                    {isExplodedActive ? 'Bekapcsolva' : 'Kikapcsolva'}
                  </button>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#35C6A0]">Szétválasztás iránya</p>
                  <div className="grid grid-cols-4 gap-1" role="group" aria-label="Robbantás iránya">
                    {(
                      [
                        { dir: 'x', label: 'X' },
                        { dir: 'y', label: 'Y' },
                        { dir: 'z', label: 'Z' },
                        { dir: 'radial', label: 'Radiális' },
                      ] as Array<{ dir: Model3DExplodeDirection; label: string }>
                    ).map(({ dir, label }) => (
                      <button
                        key={dir}
                        type="button"
                        aria-pressed={explodeConfig.direction === dir}
                        onClick={() => updateExplodeConfig({ direction: dir })}
                        className={`px-1.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          explodeConfig.direction === dir
                            ? 'bg-[#397FE0] text-white border-[#397FE0]'
                            : 'bg-[#383A40] text-[#AEB2BA] border-[#55575E] hover:border-[#35C6A0]/60'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#AEB2BA] font-semibold">Mérték</span>
                    <span className="font-mono text-[#35C6A0]">
                      {Math.round(explodeConfig.factor * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Robbantás mértéke"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(explodeConfig.factor * 100)}
                    onChange={(e) =>
                      updateExplodeConfig({
                        enabled: true,
                        factor: Number(e.target.value) / 100,
                      })
                    }
                    className="w-full accent-[#397FE0] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] text-[#AEB2BA] font-semibold">
                    Max. távolság (m / lépésköz)
                  </span>
                  <input
                    type="number"
                    aria-label="Robbantási távolság"
                    min={0}
                    step={0.5}
                    value={explodeConfig.distanceMeters}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val >= 0) {
                        updateExplodeConfig({ distanceMeters: val });
                      }
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#55575E] bg-[#383A40] text-xs font-mono text-[#E2E4E8] focus:outline-none focus:ring-2 focus:ring-[#397FE0]"
                  />
                </label>

                <button
                  type="button"
                  onClick={() =>
                    updateExplodeConfig({
                      enabled: false,
                      factor: 0,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-[#55575E] bg-[#383A40] text-[#E2E4E8] hover:border-[#397FE0] cursor-pointer transition-colors"
                >
                  <RotateCcw size={12} />
                  <span>Alaphelyzet visszaállítása</span>
                </button>
              </div>

              {isExplodedActive && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 p-2.5 text-[11px] text-amber-200 leading-relaxed">
                  Robbantott nézet aktív: az eredeti objektumpozíciók védve vannak, a gizmo és a transzformációs mezők szünetelnek.
                </div>
              )}
            </div>
          ) : (
            <>
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#AEB2BA]">
              Kijelölt elem
            </p>
            {(selectedObject || selectedExternalObjectId) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedObjectIds([]);
                  setSelectedExternalObjectIds([]);
                }}
                className="text-[11px] font-semibold text-[#AEB2BA] hover:text-white cursor-pointer"
              >
                Kijelölés törlése
              </button>
            )}
          </div>

          {isExplodedActive && (
            <div className="rounded-lg border border-amber-500/35 bg-amber-950/30 px-2.5 py-1.5 text-[11px] text-amber-200">
              Robbantott nézet aktív: a transzformáció szerkesztéséhez állítsd vissza az alaphelyzetet.
            </div>
          )}

          {selectedObject ? (
            <div className="space-y-3">
              {selectedObjectIds.length > 1 && (
                <div className="rounded-lg border border-[#55575E] bg-[#383A40]/70 px-2.5 py-2 space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#35C6A0]">
                    {selectedObjectIds.length} objektum kijelölve (csoportos szerkesztés)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setProject((prev) => ({
                          ...prev,
                          objects: prev.objects.map((o) =>
                            selectedObjectIds.includes(o.id) ? { ...o, visible: false } : o,
                          ),
                        }))
                      }
                      className="px-2 py-1 rounded text-[10px] font-bold border border-[#55575E] bg-[#303238] text-[#E2E4E8] hover:border-[#35C6A0] cursor-pointer"
                    >
                      Kijelöltek elrejtése
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setProject((prev) => ({
                          ...prev,
                          objects: prev.objects.map((o) =>
                            selectedObjectIds.includes(o.id) ? { ...o, visible: true } : o,
                          ),
                        }))
                      }
                      className="px-2 py-1 rounded text-[10px] font-bold border border-[#55575E] bg-[#303238] text-[#E2E4E8] hover:border-[#35C6A0] cursor-pointer"
                    >
                      Kijelöltek megjelenítése
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-[#55575E] bg-[#383A40] p-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: selectedObject.material.color }}
                  />
                  <span className="text-xs font-bold truncate">{selectedObject.name}</span>
                </div>
                {getEffectiveObjectLocked(selectedObject, project.layers) && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 shrink-0">
                    <Lock size={11} /> Zárolt
                  </span>
                )}
              </div>

              <div className="rounded-xl border border-[#55575E]/70 bg-[#383A40] p-2.5 space-y-1.5">
                <label className="block text-[11px] font-bold text-[#35C6A0]">
                  Réteg-hozzárendelés
                  <select
                    aria-label="Objektum rétege"
                    value={selectedObject.layerId ?? ''}
                    onChange={(e) => {
                      const nextLayerId = e.target.value ? e.target.value : null;
                      setProject((prev) =>
                        assignObjectToLayer(prev, selectedObject.id, nextLayerId),
                      );
                    }}
                    className="mt-1 w-full px-2 py-1.5 rounded-lg border border-[#55575E] bg-[#383A40] text-xs text-[#E2E4E8] focus:outline-none focus:ring-2 focus:ring-[#397FE0]"
                  >
                    <option value="">Réteg nélküli</option>
                    {sortedLayers.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="rounded-xl border border-[#55575E]/70 bg-[#383A40] p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-[#35C6A0]">
                  Pozíció ({project.unit})
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <NumericAxisInput
                      key={`pos-${selectedObject.id}-${axis}`}
                      label={axis.toUpperCase()}
                      disabled={isExplodedActive || getEffectiveObjectLocked(selectedObject, project.layers)}
                      value={fromMeters(selectedObject.position[axis], project.unit)}
                      step={project.unit === 'mm' ? 10 : project.unit === 'cm' ? 1 : 0.1}
                      onCommit={(val) =>
                        setProject((prev) => {
                          const primary = prev.objects.find((o) => o.id === selectedObject.id);
                          if (!primary) return prev;
                          const updatedPrimary = updateObjectPositionField(primary, axis, val, prev.unit);
                          if (!updatedPrimary) return prev;
                          const delta = updatedPrimary.position[axis] - primary.position[axis];
                          return {
                            ...prev,
                            objects: prev.objects.map((o) => {
                              if (o.id === selectedObject.id) return updatedPrimary;
                              if (
                                selectedObjectIds.length <= 1 ||
                                !selectedObjectIds.includes(o.id) ||
                                getEffectiveObjectLocked(o, prev.layers)
                              ) {
                                return o;
                              }
                              return {
                                ...o,
                                position: {
                                  ...o.position,
                                  [axis]: o.position[axis] + delta,
                                },
                              };
                            }),
                          };
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#55575E]/70 bg-[#383A40] p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-[#35C6A0]">
                  Forgatás (°)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <NumericAxisInput
                      key={`rot-${selectedObject.id}-${axis}`}
                      label={axis.toUpperCase()}
                      disabled={isExplodedActive || getEffectiveObjectLocked(selectedObject, project.layers)}
                      value={radiansToDegrees(selectedObject.rotation[axis])}
                      step={5}
                      onCommit={(val) =>
                        setProject((prev) => {
                          const primary = prev.objects.find((o) => o.id === selectedObject.id);
                          if (!primary) return prev;
                          const updatedPrimary = updateObjectRotationField(primary, axis, val);
                          if (!updatedPrimary) return prev;
                          const delta = updatedPrimary.rotation[axis] - primary.rotation[axis];
                          return {
                            ...prev,
                            objects: prev.objects.map((o) => {
                              if (o.id === selectedObject.id) return updatedPrimary;
                              if (
                                selectedObjectIds.length <= 1 ||
                                !selectedObjectIds.includes(o.id) ||
                                getEffectiveObjectLocked(o, prev.layers)
                              ) {
                                return o;
                              }
                              return {
                                ...o,
                                rotation: {
                                  ...o.rotation,
                                  [axis]: o.rotation[axis] + delta,
                                },
                              };
                            }),
                          };
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#55575E]/70 bg-[#383A40] p-2.5 space-y-2">
                <p className="text-[11px] font-bold text-[#35C6A0]">
                  Méretezés (szorzó)
                </p>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['x', 'y', 'z'] as const).map((axis) => (
                    <NumericAxisInput
                      key={`scale-${selectedObject.id}-${axis}`}
                      label={axis.toUpperCase()}
                      disabled={isExplodedActive || getEffectiveObjectLocked(selectedObject, project.layers)}
                      value={Math.round(selectedObject.scale[axis] * 1000) / 1000}
                      step={0.1}
                      min={MIN_GEOMETRY_SIZE_METERS}
                      onCommit={(val) =>
                        setProject((prev) => {
                          const primary = prev.objects.find((o) => o.id === selectedObject.id);
                          if (!primary) return prev;
                          const updatedPrimary = updateObjectScaleField(primary, axis, val);
                          if (!updatedPrimary) return prev;
                          const ratio =
                            primary.scale[axis] !== 0
                              ? updatedPrimary.scale[axis] / primary.scale[axis]
                              : 1;
                          return {
                            ...prev,
                            objects: prev.objects.map((o) => {
                              if (o.id === selectedObject.id) return updatedPrimary;
                              if (
                                selectedObjectIds.length <= 1 ||
                                !selectedObjectIds.includes(o.id) ||
                                getEffectiveObjectLocked(o, prev.layers)
                              ) {
                                return o;
                              }
                              return {
                                ...o,
                                scale: {
                                  ...o.scale,
                                  [axis]: Math.max(MIN_GEOMETRY_SIZE_METERS, o.scale[axis] * ratio),
                                },
                              };
                            }),
                          };
                        })
                      }
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[#55575E]/70 bg-[#383A40] p-2.5 space-y-2.5">
                <p className="text-[11px] font-bold text-[#35C6A0]">
                  Anyag és szín
                </p>

                <HexColorInput
                  key={`color-${selectedObject.id}`}
                  color={selectedObject.material.color}
                  onCommit={(hex) =>
                    setProject((prev) => ({
                      ...prev,
                      objects: prev.objects.map((o) => {
                        if (o.id !== selectedObject.id) return o;
                        return updateObjectMaterialField(o, { color: hex }) ?? o;
                      }),
                    }))
                  }
                />

                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Anyagtípus">
                  {(
                    [
                      { type: 'standard', label: 'Standard' },
                      { type: 'metal', label: 'Metal' },
                    ] as Array<{ type: Model3DMaterialType; label: string }>
                  ).map(({ type, label }) => {
                    const active = (selectedObject.material.materialType ?? 'standard') === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() =>
                          setProject((prev) => ({
                            ...prev,
                            objects: prev.objects.map((o) => {
                              if (o.id !== selectedObject.id) return o;
                              return updateObjectMaterialField(o, { materialType: type }) ?? o;
                            }),
                          }))
                        }
                        className={`px-2 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#397FE0] text-white border-[#397FE0]'
                            : 'bg-[#383A40] text-[#AEB2BA] border-[#55575E] hover:border-[#397FE0]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#AEB2BA] font-semibold">Érdesség (Roughness)</span>
                    <span className="font-mono text-[#35C6A0]">
                      {selectedObject.material.roughness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Roughness"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedObject.material.roughness}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setProject((prev) => ({
                        ...prev,
                        objects: prev.objects.map((o) => {
                          if (o.id !== selectedObject.id) return o;
                          return updateObjectMaterialField(o, { roughness: val }) ?? o;
                        }),
                      }));
                    }}
                    className="w-full accent-[#397FE0] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#AEB2BA] font-semibold">Fémesség (Metalness)</span>
                    <span className="font-mono text-[#35C6A0]">
                      {selectedObject.material.metalness.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Metalness"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedObject.material.metalness}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setProject((prev) => ({
                        ...prev,
                        objects: prev.objects.map((o) => {
                          if (o.id !== selectedObject.id) return o;
                          return updateObjectMaterialField(o, { metalness: val }) ?? o;
                        }),
                      }));
                    }}
                    className="w-full accent-[#397FE0] cursor-pointer"
                  />
                </label>

                <label className="block space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#AEB2BA] font-semibold">Átlátszóság (Opacity)</span>
                    <span className="font-mono text-[#35C6A0]">
                      {selectedObject.material.opacity.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Opacity"
                    min={0}
                    max={1}
                    step={0.01}
                    value={selectedObject.material.opacity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setProject((prev) => ({
                        ...prev,
                        objects: prev.objects.map((o) => {
                          if (o.id !== selectedObject.id) return o;
                          return updateObjectMaterialField(o, { opacity: val }) ?? o;
                        }),
                      }));
                    }}
                    className="w-full accent-[#397FE0] cursor-pointer"
                  />
                </label>
              </div>
            </div>
          ) : selectedExternalObjectId && project.objects.length === 0 ? (() => {
            const extState = externalNodeOverrides[selectedExternalObjectId] ??
              externalNodeBaselines[selectedExternalObjectId] ?? {
                position: { x: 0, y: 0, z: 0 },
                rotation: { x: 0, y: 0, z: 0 },
                scale: { x: 1, y: 1, z: 1 },
                visible: true,
              };
            const updateExternalTransform = (
              updater: (cur: Model3DExternalNodeTransform) => Model3DExternalNodeTransform,
            ) => {
              updateExternalNodeOverrides((prev) => {
                const defaultSpec: Model3DExternalNodeTransform = {
                  position: { x: 0, y: 0, z: 0 },
                  rotation: { x: 0, y: 0, z: 0 },
                  scale: { x: 1, y: 1, z: 1 },
                  visible: true,
                };
                const primaryCur =
                  prev[selectedExternalObjectId] ??
                  externalNodeBaselines[selectedExternalObjectId] ??
                  defaultSpec;
                const primaryNext = updater(primaryCur);

                if (
                  selectedExternalObjectId === WHOLE_EXTERNAL_MODEL_ID ||
                  selectedExternalObjectIds.length <= 1
                ) {
                  return {
                    ...prev,
                    [selectedExternalObjectId]: primaryNext,
                  };
                }

                const dx = primaryNext.position.x - primaryCur.position.x;
                const dy = primaryNext.position.y - primaryCur.position.y;
                const dz = primaryNext.position.z - primaryCur.position.z;
                const drx = primaryNext.rotation.x - primaryCur.rotation.x;
                const dry = primaryNext.rotation.y - primaryCur.rotation.y;
                const drz = primaryNext.rotation.z - primaryCur.rotation.z;
                const sxRatio =
                  primaryCur.scale.x !== 0 ? primaryNext.scale.x / primaryCur.scale.x : 1;
                const syRatio =
                  primaryCur.scale.y !== 0 ? primaryNext.scale.y / primaryCur.scale.y : 1;
                const szRatio =
                  primaryCur.scale.z !== 0 ? primaryNext.scale.z / primaryCur.scale.z : 1;
                const visChanged = primaryNext.visible !== primaryCur.visible;

                const next = { ...prev, [selectedExternalObjectId]: primaryNext };
                selectedExternalObjectIds.forEach((id) => {
                  if (id === selectedExternalObjectId || id === WHOLE_EXTERNAL_MODEL_ID) return;
                  const cur = prev[id] ?? externalNodeBaselines[id] ?? defaultSpec;
                  next[id] = {
                    position: {
                      x: cur.position.x + dx,
                      y: cur.position.y + dy,
                      z: cur.position.z + dz,
                    },
                    rotation: {
                      x: cur.rotation.x + drx,
                      y: cur.rotation.y + dry,
                      z: cur.rotation.z + drz,
                    },
                    scale: {
                      x: Math.max(MIN_GEOMETRY_SIZE_METERS, cur.scale.x * sxRatio),
                      y: Math.max(MIN_GEOMETRY_SIZE_METERS, cur.scale.y * syRatio),
                      z: Math.max(MIN_GEOMETRY_SIZE_METERS, cur.scale.z * szRatio),
                    },
                    visible: visChanged ? primaryNext.visible : cur.visible,
                  };
                });
                return next;
              });
            };
            const isWholeModel = selectedExternalObjectId === WHOLE_EXTERNAL_MODEL_ID;
            const isMultiExternal = selectedExternalObjectIds.length > 1;
            const hasExtOverride = selectedExternalObjectIds.some((id) => Boolean(externalNodeOverrides[id]));

            return (
              <div className="space-y-3">
                {isMultiExternal && (
                  <div className="rounded-lg border border-[#55575E] bg-[#383A40]/70 p-2 space-y-1.5">
                    <div className="text-[11px] font-bold text-[#35C6A0]">
                      {selectedExternalObjectIds.length} külső GLB elem kijelölve
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          updateExternalNodeOverrides((prev) => {
                            const next = { ...prev };
                            selectedExternalObjectIds.forEach((id) => {
                              const cur = next[id] ?? externalNodeBaselines[id] ?? {
                                position: { x: 0, y: 0, z: 0 },
                                rotation: { x: 0, y: 0, z: 0 },
                                scale: { x: 1, y: 1, z: 1 },
                                visible: true,
                              };
                              next[id] = { ...cur, visible: false };
                            });
                            return next;
                          });
                        }}
                        className="px-2 py-1 rounded text-[10px] font-bold border border-[#55575E] bg-[#303238] text-[#E2E4E8] hover:border-[#35C6A0] cursor-pointer"
                      >
                        Kijelöltek elrejtése
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          updateExternalNodeOverrides((prev) => {
                            const next = { ...prev };
                            selectedExternalObjectIds.forEach((id) => {
                              const cur = next[id] ?? externalNodeBaselines[id] ?? {
                                position: { x: 0, y: 0, z: 0 },
                                rotation: { x: 0, y: 0, z: 0 },
                                scale: { x: 1, y: 1, z: 1 },
                                visible: true,
                              };
                              next[id] = { ...cur, visible: true };
                            });
                            return next;
                          });
                        }}
                        className="px-2 py-1 rounded text-[10px] font-bold border border-[#55575E] bg-[#303238] text-[#E2E4E8] hover:border-[#35C6A0] cursor-pointer"
                      >
                        Kijelöltek megjelenítése
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-xl border border-[#35C6A0]/40 bg-[#383A40] p-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#35C6A0]">
                        {isWholeModel ? 'Teljes GLB modell' : 'Külső GLB elem'}
                      </span>
                      <p className="text-xs font-bold text-[#E2E4E8] truncate" title={isWholeModel ? 'Teljes GLB modell' : selectedExternalObjectId}>
                        {isWholeModel ? 'Teljes modell (minden alkatrész)' : selectedExternalObjectId}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        updateExternalTransform((cur) => ({ ...cur, visible: !cur.visible }))
                      }
                      title={extState.visible ? 'Objektum elrejtése' : 'Objektum megjelenítése'}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer shrink-0 ${
                        extState.visible
                          ? 'bg-[#303238] border-[#55575E] text-[#E2E4E8] hover:border-[#35C6A0]'
                          : 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {extState.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                      <span>{extState.visible ? 'Látható' : 'Rejtett'}</span>
                    </button>
                  </div>
                  {!isWholeModel && (
                    <button
                      type="button"
                      onClick={() => handleSelectExternalObject(WHOLE_EXTERNAL_MODEL_ID)}
                      className="w-full inline-flex items-center justify-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold border border-[#55575E] bg-[#303238] text-[#E2E4E8] hover:border-[#397FE0] cursor-pointer"
                    >
                      <Box size={11} />
                      <span>Teljes modell kijelölése és forgatása</span>
                    </button>
                  )}
                </div>

                {/* Position */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#AEB2BA]">
                    Pozíció ({project.unit})
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <NumericAxisInput
                        key={`ext-pos-${selectedExternalObjectId}-${axis}`}
                        label={axis.toUpperCase()}
                        value={fromMeters(extState.position[axis], project.unit)}
                        step={project.unit === 'm' ? 0.1 : 1}
                        onCommit={(num) => {
                          const meters = toMeters(num, project.unit);
                          updateExternalTransform((cur) => ({
                            ...cur,
                            position: { ...cur.position, [axis]: meters },
                          }));
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Rotation */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#AEB2BA]">Forgatás (°)</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <NumericAxisInput
                        key={`ext-rot-${selectedExternalObjectId}-${axis}`}
                        label={axis.toUpperCase()}
                        value={radiansToDegrees(extState.rotation[axis])}
                        step={5}
                        onCommit={(deg) => {
                          const rad = degreesToRadians(deg);
                          updateExternalTransform((cur) => ({
                            ...cur,
                            rotation: { ...cur.rotation, [axis]: rad },
                          }));
                        }}
                      />
                    ))}
                  </div>
                </div>

                {/* Scale */}
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[#AEB2BA]">Méretezés (arány)</p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['x', 'y', 'z'] as const).map((axis) => (
                      <NumericAxisInput
                        key={`ext-scale-${selectedExternalObjectId}-${axis}`}
                        label={axis.toUpperCase()}
                        value={Math.round(extState.scale[axis] * 1000) / 1000}
                        step={0.1}
                        onCommit={(val) => {
                          const clamped = Math.max(MIN_GEOMETRY_SIZE_METERS, val);
                          updateExternalTransform((cur) => ({
                            ...cur,
                            scale: { ...cur.scale, [axis]: clamped },
                          }));
                        }}
                      />
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!hasExtOverride}
                  onClick={() => {
                    updateExternalNodeOverrides((prev) => {
                      const next = { ...prev };
                      selectedExternalObjectIds.forEach((id) => {
                        delete next[id];
                      });
                      return next;
                    });
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-[#55575E] bg-[#383A40] text-[#E2E4E8] hover:border-[#35C6A0] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  <RotateCcw size={12} />
                  <span>
                    {isMultiExternal ? 'Kijelöltek visszaállítása' : 'Eredeti állapot visszaállítása'}
                  </span>
                </button>

                <p className="text-[10px] leading-relaxed text-[#AEB2BA]">
                  Külső GLB elem: a pozíció, forgatás, méretezés és láthatóság szerkeszthető; az eredeti geometria és anyag változatlan marad.
                </p>
              </div>
            );
          })() : (
            <div className="rounded-xl border border-[#397FE0]/25 bg-[#303238] p-3 space-y-2 text-xs text-[#AEB2BA]">
              <div className="flex items-center gap-1.5 text-[#35C6A0] font-bold">
                <Info size={14} />
                <span>Nincs kijelölt objektum</span>
              </div>
              <p className="text-[11px] leading-relaxed text-[#AEB2BA]">
                Kattints egy objektumra a 3D vásznon vagy a bal oldali listában a pozíció, forgatás és méretezés szerkesztéséhez.
              </p>
              <p className="text-[11px] text-[#AEB2BA]">
                Kamera: bal gomb / 1 ujj = forgatás, görgő / 2 ujj = zoom, középső gomb vagy Shift + bal gomb = mozgatás. A jobb gombos húzást ne használd: a böngésző egérgesztusai (vissza, frissítés, új lap) elfoghatják.
              </p>
            </div>
          )}
          </>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDeleteObject)}
        title="Objektum törlése"
        message={
          pendingDeleteAffectedTaskCount > 0
            ? `Biztosan törlöd a(z) "${pendingDeleteObject?.name || 'objektum'}" elemet a jelenetből? Figyelem: ${pendingDeleteAffectedTaskCount} oktatási feladat hivatkozik erre az objektumra – ezek mentéskor módosulhatnak vagy törlődhetnek!`
            : `Biztosan törlöd a(z) "${pendingDeleteObject?.name || 'objektum'}" elemet a jelenetből?`
        }
        confirmLabel="Törlés"
        cancelLabel="Mégse"
        destructive
        onCancel={() => setPendingDeleteId(null)}
        onConfirm={() => {
          if (!pendingDeleteObject) return;
          const deleteId = pendingDeleteObject.id;
          setProject((prev) => removeSceneObject(prev, deleteId));
          setSelectedObjectIds((prev) => prev.filter((id) => id !== deleteId));
          if (lastClickedIdRef.current === deleteId) {
            lastClickedIdRef.current = null;
          }
          setPendingDeleteId(null);
        }}
      />

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Nem mentett 3D változtatások"
        message={
          localGlbFile && !uploadedGlbUrl
            ? isDirty
              ? 'A 3D jelenetben át nem adott módosítások vannak, és a megnyitott helyi GLB modell még nincs feltöltve az R2 tárhelyre. Biztosan bezárod a szerkesztőt?'
              : 'A megnyitott helyi GLB modell még nincs feltöltve az R2 tárhelyre (GLB exportálása -> Feltöltés R2 tárhelyre). Biztosan bezárod a szerkesztőt?'
            : 'A 3D jelenetben vannak még át nem adott módosítások. Biztosan bezárod a szerkesztőt mentés nélkül?'
        }
        confirmLabel="Bezárás mentés nélkül"
        cancelLabel="Maradok"
        destructive
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
      />
    </div>
  );

  return createPortal(modalContent, document.body);
}
