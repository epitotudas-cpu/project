import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  Box,
  RotateCcw,
  Maximize2,
  Minimize2,
  Play,
  Pause,
  Lock,
  Unlock,
  AlertTriangle,
  RefreshCw,
  Scissors,
  ChevronLeft,
  ChevronRight,
  Camera,
  SkipBack,
  SkipForward,
  Film,
  CheckCircle2,
  MousePointerClick,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import type * as THREE from 'three';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  MIN_GEOMETRY_SIZE_METERS,
  WHOLE_EXTERNAL_MODEL_ID,
  applyCameraPoseOffset,
  computeExplodeOffsets,
  createShuffledSequenceOrder,
  evaluateErrorIdentificationObjectSelection,
  evaluateErrorIdentificationTask,
  evaluateExecutionSequenceTask,
  evaluateMultiObjectTaskSelection,
  evaluateProcessDecisionTask,
  getClippingPlaneNormalAndConstant,
  getDisplayPosition,
  sanitizeAnimationSteps,
  sanitizeClippingPlanes,
  sanitizeEducationalViews,
  sanitizeInteractiveTasks,
  type ErrorIdentificationEvaluation,
  type ErrorIdentificationObjectEvaluation,
  type ExecutionSequenceEvaluation,
  type ProcessDecisionEvaluation,
  type Model3DAnimationStep,
  type Model3DCameraPose,
  type Model3DExplodeConfig,
  type Model3DExternalNodeOverride,
  type Model3DInteractiveTask,
  type Model3DSceneObject,
  type Model3DSceneProject,
  type Model3DVec3,
  type MultiObjectTaskEvaluation,
} from '../lib/model3dScene';

const ALLOWED_MODEL_HOST = 'models.epitotudas.hu';
const DRACO_DECODER_PATH = '/draco/gltf/';
const MODEL_FETCH_TIMEOUT_MS = 30_000;

export class ModelFetchError extends Error {
  status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ModelFetchError';
    this.status = status;
  }
}

export function mapModelLoadError(err: unknown): string {
  if (err instanceof ModelFetchError) {
    if (err.status === 403) {
      return 'A 3D modell nem érhető el (HTTP 403 hozzáférés megtagadva).';
    }
    if (err.status === 404) {
      return 'A 3D modell nem található a tárhelyen (HTTP 404).';
    }
    return err.message;
  }
  if (err instanceof Error && err.name === 'AbortError') {
    return 'A 3D modell letöltése időtúllépés miatt megszakadt. Próbáld újra.';
  }
  return 'A 3D modell betöltése sikertelen. Ellenőrizd a GLB fájl érvényességét és a hálózati kapcsolatot.';
}

export interface Model3DViewerProps {
  modelUrl?: string;
  modelFormat?: 'glb';
  title?: string;
  description?: string;
  posterUrl?: string;
  cameraControls?: boolean;
  autoRotate?: boolean;
  sceneData?: Model3DSceneProject;
  onObjectPick?: (objectId: string | null) => void;
}

export function sanitizeModel3dUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() !== ALLOWED_MODEL_HOST) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function disposeMaterial(material: THREE.Material) {
  const texKeys = [
    'map',
    'normalMap',
    'roughnessMap',
    'metalnessMap',
    'emissiveMap',
    'aoMap',
    'alphaMap',
    'bumpMap',
    'envMap',
    'lightMap',
  ] as const;
  const record = material as unknown as Record<string, unknown>;
  for (const key of texKeys) {
    const tex = record[key];
    if (tex && typeof (tex as THREE.Texture).dispose === 'function') {
      (tex as THREE.Texture).dispose();
    }
  }
  material.dispose();
}

function disposeObject3D(root: THREE.Object3D) {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach(disposeMaterial);
      } else {
        disposeMaterial(mesh.material);
      }
    }
  });
}

export interface MatchedViewerNodeEntry {
  node: {
    position: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => unknown };
    rotation?: { x: number; y: number; z: number; set?: (x: number, y: number, z: number) => unknown };
    quaternion?: { copy: (q: unknown) => unknown };
    scale?: { x: number; y: number; z: number; set?: (x: number, y: number, z: number) => unknown };
    visible?: boolean;
    material?: unknown;
    userData?: Record<string, unknown>;
    traverse?: (cb: (child: { material?: unknown; userData?: Record<string, unknown> }) => void) => void;
  };
  originalPosition: Model3DVec3;
  originalRotation: Model3DVec3;
  originalScale: Model3DVec3;
  originalVisible: boolean;
}

export function applyExternalNodeOverridesToLoadedGltf(
  gltfScene: THREE.Object3D,
  overrides: Record<string, Model3DExternalNodeOverride> | undefined,
  THREEModule: Pick<typeof THREE, 'Group'>,
): THREE.Object3D {
  if (!overrides || typeof overrides !== 'object') return gltfScene;

  gltfScene.traverse((obj) => {
    const nodeName = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!nodeName || nodeName === WHOLE_EXTERNAL_MODEL_ID) return;
    const spec = overrides[nodeName];
    if (!spec) return;
    obj.position.set(spec.position.x, spec.position.y, spec.position.z);
    obj.rotation.set(spec.rotation.x, spec.rotation.y, spec.rotation.z);
    obj.scale.set(
      Math.max(spec.scale.x, MIN_GEOMETRY_SIZE_METERS),
      Math.max(spec.scale.y, MIN_GEOMETRY_SIZE_METERS),
      Math.max(spec.scale.z, MIN_GEOMETRY_SIZE_METERS),
    );
    obj.visible = spec.visible !== false;
  });

  const wholeSpec = overrides[WHOLE_EXTERNAL_MODEL_ID];
  if (!wholeSpec) return gltfScene;

  const wrapper = new THREEModule.Group();
  wrapper.name = 'ExternalModelWrapper';
  wrapper.add(gltfScene);
  wrapper.position.set(wholeSpec.position.x, wholeSpec.position.y, wholeSpec.position.z);
  wrapper.rotation.set(wholeSpec.rotation.x, wholeSpec.rotation.y, wholeSpec.rotation.z);
  wrapper.scale.set(
    Math.max(wholeSpec.scale.x, MIN_GEOMETRY_SIZE_METERS),
    Math.max(wholeSpec.scale.y, MIN_GEOMETRY_SIZE_METERS),
    Math.max(wholeSpec.scale.z, MIN_GEOMETRY_SIZE_METERS),
  );
  wrapper.visible = wholeSpec.visible !== false;
  return wrapper;
}

export function buildUniqueObjectNodeMap(
  root: {
    traverse: (
      cb: (obj: {
        name?: string;
        isMesh?: boolean;
        userData?: Record<string, unknown>;
        position?: { x: number; y: number; z: number; set: (x: number, y: number, z: number) => unknown };
        rotation?: { x: number; y: number; z: number; set?: (x: number, y: number, z: number) => unknown };
        scale?: { x: number; y: number; z: number; set?: (x: number, y: number, z: number) => unknown };
        visible?: boolean;
      }) => void,
    ) => void;
  },
  sceneObjects: Model3DSceneObject[],
  allowAllNamedMeshes = false,
): Map<string, MatchedViewerNodeEntry> {
  const validIds = new Set(
    Array.isArray(sceneObjects) ? sceneObjects.map((o) => o.id).filter(Boolean) : [],
  );
  if (validIds.size === 0 && !allowAllNamedMeshes) return new Map();

  const counts = new Map<string, number>();
  const candidates = new Map<string, MatchedViewerNodeEntry>();

  root.traverse((obj) => {
    const rawUserDataId = obj.userData?.objectId;
    const rawNameId = obj.name;
    const rawId =
      typeof rawUserDataId === 'string' && rawUserDataId.trim()
        ? rawUserDataId
        : typeof rawNameId === 'string' &&
            rawNameId.trim() &&
            (validIds.has(rawNameId.trim()) || (allowAllNamedMeshes && Boolean(obj.isMesh)))
          ? rawNameId
          : '';
    if (!rawId) return;
    const objectId = rawId.trim();
    if (!objectId || (validIds.size > 0 && !validIds.has(objectId))) return;
    if (!obj.position || typeof obj.position.set !== 'function') return;

    const nextCount = (counts.get(objectId) ?? 0) + 1;
    counts.set(objectId, nextCount);
    if (nextCount === 1) {
      const originalVisible =
        obj.userData?.initialVisible === false ? false : obj.visible !== false;
      candidates.set(objectId, {
        node: obj as MatchedViewerNodeEntry['node'],
        originalPosition: {
          x: obj.position.x,
          y: obj.position.y,
          z: obj.position.z,
        },
        originalRotation: {
          x: obj.rotation?.x ?? 0,
          y: obj.rotation?.y ?? 0,
          z: obj.rotation?.z ?? 0,
        },
        originalScale: {
          x: obj.scale?.x ?? 1,
          y: obj.scale?.y ?? 1,
          z: obj.scale?.z ?? 1,
        },
        originalVisible,
      });
    } else {
      // Duplicate objectId in GLB is ambiguous -> exclude completely
      candidates.delete(objectId);
    }
  });

  return candidates;
}

export function applyViewerExplodeToNodes(
  nodeMap: Map<string, MatchedViewerNodeEntry>,
  sceneData: Model3DSceneProject | undefined,
  explodeConfig: Model3DExplodeConfig | undefined,
): boolean {
  if (nodeMap.size === 0 || !sceneData) return false;

  if (!explodeConfig || !explodeConfig.enabled || explodeConfig.factor <= 0) {
    for (const entry of nodeMap.values()) {
      entry.node.position.set(
        entry.originalPosition.x,
        entry.originalPosition.y,
        entry.originalPosition.z,
      );
    }
    return false;
  }

  const offsets = computeExplodeOffsets({
    objects: sceneData.objects,
    layers: sceneData.layers,
    explodeConfig,
  });

  for (const [objectId, entry] of nodeMap.entries()) {
    const disp = getDisplayPosition(
      { position: entry.originalPosition },
      offsets[objectId],
      explodeConfig.factor,
    );
    entry.node.position.set(disp.x, disp.y, disp.z);
  }
  return true;
}

export interface RaycastHitObjectLike {
  name?: string;
  visible?: boolean;
  userData?: Record<string, unknown>;
  parent?: RaycastHitObjectLike | null;
}

export function isRaycastObjectVisible(obj: RaycastHitObjectLike | null | undefined): boolean {
  let curr: RaycastHitObjectLike | null | undefined = obj;
  while (curr) {
    if (curr.visible === false) return false;
    curr = curr.parent;
  }
  return true;
}

export function resolveUniqueObjectIdFromHitObject(
  hitObject: RaycastHitObjectLike | null | undefined,
  nodeMap: Map<string, MatchedViewerNodeEntry>,
): string | null {
  if (!hitObject || nodeMap.size === 0) return null;
  let curr: RaycastHitObjectLike | null | undefined = hitObject;
  while (curr) {
    const rawUserDataId = curr.userData?.objectId;
    const rawId =
      typeof rawUserDataId === 'string' && rawUserDataId.trim()
        ? rawUserDataId
        : typeof curr.name === 'string'
          ? curr.name
          : '';
    if (rawId) {
      const trimmed = rawId.trim();
      if (trimmed && nodeMap.has(trimmed)) {
        return trimmed;
      }
    }
    curr = curr.parent;
  }
  return null;
}

export interface ViewerPointerPickTracker {
  onPointerDown: (pointerId: number, x: number, y: number, pointerType: string) => void;
  onPointerCancel: (pointerId: number) => void;
  onPointerUp: (pointerId: number, x: number, y: number, pointerType: string) => boolean;
  reset: () => void;
}

export function createViewerPointerPickTracker(): ViewerPointerPickTracker {
  const activePointers = new Map<number, { x: number; y: number; pointerType: string }>();
  let multiTouch = false;

  return {
    onPointerDown(pointerId, x, y, pointerType) {
      if (activePointers.size > 0 && !activePointers.has(pointerId)) {
        multiTouch = true;
      }
      activePointers.set(pointerId, { x, y, pointerType });
    },
    onPointerCancel(pointerId) {
      activePointers.delete(pointerId);
      if (activePointers.size === 0) {
        multiTouch = false;
      }
    },
    onPointerUp(pointerId, x, y, pointerType) {
      const start = activePointers.get(pointerId);
      activePointers.delete(pointerId);
      const wasMultiTouch = multiTouch || activePointers.size > 0;
      if (activePointers.size === 0) {
        multiTouch = false;
      }
      if (wasMultiTouch || !start) return false;
      const effectiveType = pointerType || start.pointerType;
      const maxMovePx = effectiveType === 'touch' ? 8 : 5;
      return Math.hypot(x - start.x, y - start.y) <= maxMovePx;
    },
    reset() {
      activePointers.clear();
      multiTouch = false;
    },
  };
}

export function pickViewerObjectIdAtClientPoint(params: {
  clientX: number;
  clientY: number;
  rect: { left: number; top: number; width: number; height: number };
  camera: THREE.Camera;
  loadedRoot: THREE.Object3D | null;
  nodeMap: Map<string, MatchedViewerNodeEntry>;
  raycaster: {
    setFromCamera: (coords: { x: number; y: number }, camera: THREE.Camera) => void;
    intersectObjects: (
      objects: THREE.Object3D[],
      recursive?: boolean,
    ) => Array<{ object: RaycastHitObjectLike }>;
  };
}): string | null {
  const { clientX, clientY, rect, camera, loadedRoot, nodeMap, raycaster } = params;
  if (!loadedRoot || nodeMap.size === 0 || rect.width <= 0 || rect.height <= 0) {
    return null;
  }
  const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
  const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
  const hits = raycaster.intersectObjects([loadedRoot], true);
  for (const hit of hits) {
    if (!isRaycastObjectVisible(hit.object)) continue;
    const matchedId = resolveUniqueObjectIdFromHitObject(hit.object, nodeMap);
    if (matchedId) return matchedId;
  }
  return null;
}

export type InteractiveTaskPickOutcome = 'ignored' | 'correct' | 'incorrect';

export function evaluateInteractiveTaskPick(
  task: Pick<Model3DInteractiveTask, 'targetObjectId' | 'active'>,
  pickedObjectId: string | null,
): InteractiveTaskPickOutcome {
  if (!task.active || !pickedObjectId) return 'ignored';
  return pickedObjectId === task.targetObjectId ? 'correct' : 'incorrect';
}

export function computeInteractiveTaskMaxPoints(
  tasks: ReadonlyArray<Pick<Model3DInteractiveTask, 'points' | 'active'>>,
): number {
  let total = 0;
  for (const t of tasks) {
    if (!t.active) continue;
    if (typeof t.points === 'number' && Number.isFinite(t.points) && t.points >= 0) {
      total += t.points;
    }
  }
  return total;
}

export function applyViewerTaskHighlightToNodes(
  nodeMap: Map<string, MatchedViewerNodeEntry>,
  selectedIds: string[],
): void {
  if (nodeMap.size === 0) return;
  const selectedSet = new Set(selectedIds);

  const applyToMaterial = (mat: unknown, isSelected: boolean) => {
    const m = mat as {
      emissive?: { getHex?: () => number; setHex?: (hex: number) => void };
      emissiveIntensity?: number;
      userData?: Record<string, unknown>;
    } | null;
    if (!m || !m.emissive || typeof m.emissive.setHex !== 'function') return;
    if (!m.userData) m.userData = {};
    if (m.userData.__origEmissiveHex === undefined && typeof m.emissive.getHex === 'function') {
      m.userData.__origEmissiveHex = m.emissive.getHex();
      m.userData.__origEmissiveIntensity =
        typeof m.emissiveIntensity === 'number' ? m.emissiveIntensity : 1;
    }
    if (isSelected) {
      m.emissive.setHex(0x397fe0);
      if (typeof m.emissiveIntensity === 'number') {
        m.emissiveIntensity = 0.55;
      }
    } else if (typeof m.userData.__origEmissiveHex === 'number') {
      m.emissive.setHex(m.userData.__origEmissiveHex);
      if (
        typeof m.emissiveIntensity === 'number' &&
        typeof m.userData.__origEmissiveIntensity === 'number'
      ) {
        m.emissiveIntensity = m.userData.__origEmissiveIntensity;
      }
    }
  };

  for (const [objectId, entry] of nodeMap.entries()) {
    const isSelected = selectedSet.has(objectId);
    const applyOnMesh = (meshLike: { material?: unknown }) => {
      if (!meshLike.material) return;
      if (Array.isArray(meshLike.material)) {
        meshLike.material.forEach((mat) => applyToMaterial(mat, isSelected));
      } else {
        applyToMaterial(meshLike.material, isSelected);
      }
    };
    if (typeof entry.node.traverse === 'function') {
      entry.node.traverse(applyOnMesh);
    } else {
      applyOnMesh(entry.node);
    }
  }
}

export interface ViewerQuaternionMath {
  Quaternion: new (x?: number, y?: number, z?: number, w?: number) => {
    setFromEuler: (euler: unknown) => unknown;
    slerpQuaternions: (qa: unknown, qb: unknown, t: number) => unknown;
  };
  Euler: new (x?: number, y?: number, z?: number) => unknown;
}

export function applyViewerAnimationPoseToNodes(
  nodeMap: Map<string, MatchedViewerNodeEntry>,
  fromStep: Model3DAnimationStep | null,
  toStep: Model3DAnimationStep | null,
  progress: number,
  threeMath?: ViewerQuaternionMath | null,
): boolean {
  if (nodeMap.size === 0) return false;

  if (!toStep) {
    for (const entry of nodeMap.values()) {
      entry.node.position.set(
        entry.originalPosition.x,
        entry.originalPosition.y,
        entry.originalPosition.z,
      );
      entry.node.rotation?.set?.(
        entry.originalRotation.x,
        entry.originalRotation.y,
        entry.originalRotation.z,
      );
      entry.node.scale?.set?.(
        entry.originalScale.x,
        entry.originalScale.y,
        entry.originalScale.z,
      );
      if ('visible' in entry.node) {
        entry.node.visible = entry.originalVisible;
      }
    }
    return false;
  }

  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 1));
  const eased = clamped >= 1 ? 1 : 1 - Math.pow(1 - clamped, 3);

  for (const [objectId, entry] of nodeMap.entries()) {
    const fromState = fromStep?.objectStates?.[objectId];
    const toState = toStep.objectStates?.[objectId];

    const startPos = fromState?.position ?? entry.originalPosition;
    const endPos = toState?.position ?? entry.originalPosition;
    entry.node.position.set(
      startPos.x + (endPos.x - startPos.x) * eased,
      startPos.y + (endPos.y - startPos.y) * eased,
      startPos.z + (endPos.z - startPos.z) * eased,
    );

    const startRot = fromState?.rotation ?? entry.originalRotation;
    const endRot = toState?.rotation ?? entry.originalRotation;
    if (threeMath && entry.node.quaternion && typeof entry.node.quaternion.copy === 'function') {
      const qStart = new threeMath.Quaternion();
      qStart.setFromEuler(new threeMath.Euler(startRot.x, startRot.y, startRot.z));
      const qEnd = new threeMath.Quaternion();
      qEnd.setFromEuler(new threeMath.Euler(endRot.x, endRot.y, endRot.z));
      const qInterp = new threeMath.Quaternion();
      qInterp.slerpQuaternions(qStart, qEnd, eased);
      entry.node.quaternion.copy(qInterp);
    } else {
      entry.node.rotation?.set?.(
        startRot.x + (endRot.x - startRot.x) * eased,
        startRot.y + (endRot.y - startRot.y) * eased,
        startRot.z + (endRot.z - startRot.z) * eased,
      );
    }

    const startScale = fromState?.scale ?? entry.originalScale;
    const endScale = toState?.scale ?? entry.originalScale;
    entry.node.scale?.set?.(
      startScale.x + (endScale.x - startScale.x) * eased,
      startScale.y + (endScale.y - startScale.y) * eased,
      startScale.z + (endScale.z - startScale.z) * eased,
    );

    if ('visible' in entry.node) {
      entry.node.visible = toState?.visible ?? entry.originalVisible;
    }
  }

  return true;
}

export default function Model3DViewer({
  modelUrl,
  modelFormat = 'glb',
  title,
  description,
  posterUrl,
  cameraControls = true,
  autoRotate = false,
  sceneData,
  onObjectPick,
}: Model3DViewerProps) {
  const safeModelUrl = sanitizeModel3dUrl(modelUrl);
  const safePosterUrl = sanitizeExternalUrl(posterUrl, {
    allowAutoHttps: true,
    allowRelative: true,
  });

  const savedClippingPlanes = useMemo(
    () => (sanitizeClippingPlanes(sceneData?.clippingPlanes) ?? []).filter((p) => p.enabled),
    [sceneData],
  );
  const savedViews = useMemo(() => {
    const validIds = new Set(
      Array.isArray(sceneData?.objects) ? sceneData.objects.map((o) => o.id) : [],
    );
    return sanitizeEducationalViews(sceneData?.educationalViews, validIds) ?? [];
  }, [sceneData]);
  const savedAnimationSteps = useMemo(() => {
    const validIds = new Set(
      Array.isArray(sceneData?.objects) ? sceneData.objects.map((o) => o.id) : [],
    );
    return sanitizeAnimationSteps(sceneData?.animationSteps, validIds) ?? [];
  }, [sceneData]);
  const activeInteractiveTasks = useMemo(() => {
    const sceneObjects = Array.isArray(sceneData?.objects) ? sceneData.objects : [];
    const validIds = new Set(sceneObjects.map((o) => o.id));
    if (validIds.size === 0 && Array.isArray(sceneData?.interactiveTasks)) {
      for (const rawTask of sceneData.interactiveTasks) {
        if (!rawTask || typeof rawTask !== 'object') continue;
        if (typeof rawTask.targetObjectId === 'string' && rawTask.targetObjectId.trim()) {
          validIds.add(rawTask.targetObjectId.trim());
        }
        if (Array.isArray(rawTask.targetObjectIds)) {
          for (const tid of rawTask.targetObjectIds) {
            if (typeof tid === 'string' && tid.trim()) validIds.add(tid.trim());
          }
        }
      }
    }
    return (sanitizeInteractiveTasks(sceneData?.interactiveTasks, validIds) ?? []).filter(
      (t) => t.active,
    );
  }, [sceneData]);
  const maxTaskPoints = useMemo(
    () => computeInteractiveTaskMaxPoints(activeInteractiveTasks),
    [activeInteractiveTasks],
  );

  const [hasRequestedLoad, setHasRequestedLoad] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAutoRotate, setIsAutoRotate] = useState(Boolean(autoRotate));
  const [isRotateEnabled, setIsRotateEnabled] = useState(cameraControls !== false);
  const [isClippingActive, setIsClippingActive] = useState(savedClippingPlanes.length > 0);
  const [activeViewIndex, setActiveViewIndex] = useState<number | null>(null);
  const [canApplyExplode, setCanApplyExplode] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [posterLoadError, setPosterLoadError] = useState(false);
  const [taskSession, setTaskSession] = useState<{
    currentIndex: number;
    completedIds: string[];
    perTaskPoints: Record<string, number>;
    earnedPoints: number;
    lastOutcome: InteractiveTaskPickOutcome | null;
    multiSelectedIds: string[];
    multiEvaluation: MultiObjectTaskEvaluation | null;
    sequenceOrderIds: string[];
    sequenceEvaluation: ExecutionSequenceEvaluation | null;
    errorObjectEval: ErrorIdentificationObjectEvaluation | null;
    errorDiagnosisIds: string[];
    errorFinalEval: ErrorIdentificationEvaluation | null;
    decisionSelectedIds: string[];
    decisionEvaluation: ProcessDecisionEvaluation | null;
    finished: boolean;
  }>({
    currentIndex: 0,
    completedIds: [],
    perTaskPoints: {},
    earnedPoints: 0,
    lastOutcome: null,
    multiSelectedIds: [],
    multiEvaluation: null,
    sequenceOrderIds: [],
    sequenceEvaluation: null,
    errorObjectEval: null,
    errorDiagnosisIds: [],
    errorFinalEval: null,
    decisionSelectedIds: [],
    decisionEvaluation: null,
    finished: false,
  });
  const [animState, setAnimState] = useState<{
    started: boolean;
    isPlaying: boolean;
    stepIndex: number;
    speed: 0.5 | 1 | 2;
  }>({
    started: false,
    isPlaying: false,
    stepIndex: 0,
    speed: 1,
  });

  const activeView = activeViewIndex !== null ? savedViews[activeViewIndex] ?? null : null;
  const activeAnimStep = animState.started ? savedAnimationSteps[animState.stepIndex] ?? null : null;
  const effectiveClippingPlanes = useMemo(() => {
    if (activeAnimStep) {
      return (sanitizeClippingPlanes(activeAnimStep.clippingPlanes) ?? []).filter((p) => p.enabled);
    }
    if (activeView) {
      return (sanitizeClippingPlanes(activeView.clippingPlanes) ?? []).filter((p) => p.enabled);
    }
    return savedClippingPlanes;
  }, [activeAnimStep, activeView, savedClippingPlanes]);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const animateCameraToPoseRef = useRef<((pose: Model3DCameraPose, durationMs?: number) => void) | null>(null);
  const animRafRef = useRef<number | null>(null);
  const animProgressRef = useRef<number>(0);
  const animPrevStepRef = useRef<Model3DAnimationStep | null>(null);
  const animStateRef = useRef(animState);
  animStateRef.current = animState;
  const savedAnimationStepsRef = useRef(savedAnimationSteps);
  savedAnimationStepsRef.current = savedAnimationSteps;
  const onObjectPickRef = useRef(onObjectPick);
  onObjectPickRef.current = onObjectPick;
  const activeInteractiveTasksRef = useRef(activeInteractiveTasks);
  activeInteractiveTasksRef.current = activeInteractiveTasks;
  const taskSessionRef = useRef(taskSession);
  taskSessionRef.current = taskSession;

  const handleStudentObjectPick = useCallback((pickedId: string | null) => {
    onObjectPickRef.current?.(pickedId);
    const tasks = activeInteractiveTasksRef.current;
    const sess = taskSessionRef.current;
    if (tasks.length === 0 || sess.finished) return;
    const currentTask = tasks[sess.currentIndex];
    if (!currentTask || !pickedId) return;
    if (currentTask.type === 'execution_sequence' || currentTask.type === 'process_decision') return;

    if (currentTask.type === 'multi_object_recognition') {
      setTaskSession((prev) => {
        if (prev.finished || prev.multiEvaluation !== null) return prev;
        const already = prev.multiSelectedIds.includes(pickedId);
        return {
          ...prev,
          multiSelectedIds: already
            ? prev.multiSelectedIds.filter((id) => id !== pickedId)
            : [...prev.multiSelectedIds, pickedId],
        };
      });
      return;
    }

    if (currentTask.type === 'error_identification') {
      setTaskSession((prev) => {
        if (prev.finished || prev.errorObjectEval !== null) return prev;
        const already = prev.multiSelectedIds.includes(pickedId);
        return {
          ...prev,
          multiSelectedIds: already
            ? prev.multiSelectedIds.filter((id) => id !== pickedId)
            : [...prev.multiSelectedIds, pickedId],
        };
      });
      return;
    }

    const outcome = evaluateInteractiveTaskPick(currentTask, pickedId);
    if (outcome === 'ignored') return;
    setTaskSession((prev) => {
      if (prev.finished) return prev;
      const task = activeInteractiveTasksRef.current[prev.currentIndex];
      if (!task) return prev;
      if (outcome === 'correct') {
        const alreadySolved = prev.completedIds.includes(task.id);
        const taskPts =
          typeof task.points === 'number' && Number.isFinite(task.points) ? task.points : 0;
        const prevBest = prev.perTaskPoints[task.id] ?? 0;
        const nextBest = Math.max(prevBest, taskPts);
        const nextMap = { ...prev.perTaskPoints, [task.id]: nextBest };
        const nextTotal =
          Math.round(Object.values(nextMap).reduce((sum, v) => sum + v, 0) * 100) / 100;
        return {
          ...prev,
          completedIds: alreadySolved ? prev.completedIds : [...prev.completedIds, task.id],
          perTaskPoints: nextMap,
          earnedPoints: nextTotal,
          lastOutcome: 'correct',
        };
      }
      return {
        ...prev,
        lastOutcome: 'incorrect',
      };
    });
  }, []);

  const handleSubmitMultiObjectTask = useCallback(() => {
    setTaskSession((prev) => {
      if (prev.finished || prev.multiEvaluation !== null) return prev;
      const task = activeInteractiveTasksRef.current[prev.currentIndex];
      if (!task || task.type !== 'multi_object_recognition') return prev;
      const evalResult = evaluateMultiObjectTaskSelection(task, prev.multiSelectedIds);
      const alreadySolved = prev.completedIds.includes(task.id);
      const prevBest = prev.perTaskPoints[task.id] ?? 0;
      const nextBest = Math.max(prevBest, evalResult.earnedPoints);
      const nextMap = { ...prev.perTaskPoints, [task.id]: nextBest };
      const nextTotal =
        Math.round(Object.values(nextMap).reduce((sum, v) => sum + v, 0) * 100) / 100;
      const markSolved = evalResult.isExactMatch || evalResult.earnedPoints > 0;
      return {
        ...prev,
        completedIds:
          markSolved && !alreadySolved ? [...prev.completedIds, task.id] : prev.completedIds,
        perTaskPoints: nextMap,
        earnedPoints: nextTotal,
        multiEvaluation: evalResult,
      };
    });
  }, []);
  const handleSubmitExecutionSequenceTask = useCallback(() => {
    setTaskSession((prev) => {
      if (prev.finished || prev.sequenceEvaluation !== null) return prev;
      const task = activeInteractiveTasksRef.current[prev.currentIndex];
      if (!task || task.type !== 'execution_sequence') return prev;
      const evalResult = evaluateExecutionSequenceTask(task, prev.sequenceOrderIds);
      const alreadySolved = prev.completedIds.includes(task.id);
      const prevBest = prev.perTaskPoints[task.id] ?? 0;
      const nextBest = Math.max(prevBest, evalResult.earnedPoints);
      const nextMap = { ...prev.perTaskPoints, [task.id]: nextBest };
      const nextTotal =
        Math.round(Object.values(nextMap).reduce((sum, v) => sum + v, 0) * 100) / 100;
      const markSolved = evalResult.isCorrect || evalResult.earnedPoints > 0;
      return {
        ...prev,
        completedIds:
          markSolved && !alreadySolved ? [...prev.completedIds, task.id] : prev.completedIds,
        perTaskPoints: nextMap,
        earnedPoints: nextTotal,
        sequenceEvaluation: evalResult,
      };
    });
  }, []);

  const handleSubmitErrorObjectStep = useCallback(() => {
    setTaskSession((prev) => {
      if (prev.finished || prev.errorObjectEval !== null) return prev;
      const task = activeInteractiveTasksRef.current[prev.currentIndex];
      if (!task || task.type !== 'error_identification') return prev;
      const objEval = evaluateErrorIdentificationObjectSelection(task, prev.multiSelectedIds);
      return {
        ...prev,
        errorObjectEval: objEval,
      };
    });
  }, []);

  const handleSubmitErrorFinalStep = useCallback(() => {
    setTaskSession((prev) => {
      if (prev.finished || prev.errorObjectEval === null || prev.errorFinalEval !== null) return prev;
      const task = activeInteractiveTasksRef.current[prev.currentIndex];
      if (!task || task.type !== 'error_identification') return prev;
      const finalEval = evaluateErrorIdentificationTask(
        task,
        prev.multiSelectedIds,
        prev.errorDiagnosisIds,
      );
      const alreadySolved = prev.completedIds.includes(task.id);
      const prevBest = prev.perTaskPoints[task.id] ?? 0;
      const nextBest = Math.max(prevBest, finalEval.earnedPoints);
      const nextMap = { ...prev.perTaskPoints, [task.id]: nextBest };
      const nextTotal =
        Math.round(Object.values(nextMap).reduce((sum, v) => sum + v, 0) * 100) / 100;
      const markSolved = finalEval.isFullyCorrect || finalEval.earnedPoints > 0;
      return {
        ...prev,
        completedIds:
          markSolved && !alreadySolved ? [...prev.completedIds, task.id] : prev.completedIds,
        perTaskPoints: nextMap,
        earnedPoints: nextTotal,
        errorFinalEval: finalEval,
      };
    });
  }, []);

  const handleSubmitProcessDecisionTask = useCallback(() => {
    setTaskSession((prev) => {
      if (prev.finished || prev.decisionEvaluation !== null) return prev;
      const task = activeInteractiveTasksRef.current[prev.currentIndex];
      if (!task || task.type !== 'process_decision') return prev;
      const evalResult = evaluateProcessDecisionTask(task, prev.decisionSelectedIds);
      const alreadySolved = prev.completedIds.includes(task.id);
      const prevBest = prev.perTaskPoints[task.id] ?? 0;
      const nextBest = Math.max(prevBest, evalResult.earnedPoints);
      const nextMap = { ...prev.perTaskPoints, [task.id]: nextBest };
      const nextTotal =
        Math.round(Object.values(nextMap).reduce((sum, v) => sum + v, 0) * 100) / 100;
      const markSolved = evalResult.isCorrect || evalResult.earnedPoints > 0;
      return {
        ...prev,
        completedIds:
          markSolved && !alreadySolved ? [...prev.completedIds, task.id] : prev.completedIds,
        perTaskPoints: nextMap,
        earnedPoints: nextTotal,
        decisionEvaluation: evalResult,
      };
    });
  }, []);

  const handleMoveStudentSequenceItem = useCallback((itemId: string, direction: 'up' | 'down') => {
    setTaskSession((prev) => {
      if (prev.finished || prev.sequenceEvaluation !== null) return prev;
      const idx = prev.sequenceOrderIds.indexOf(itemId);
      if (idx < 0) return prev;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= prev.sequenceOrderIds.length) return prev;
      const next = [...prev.sequenceOrderIds];
      const tmp = next[idx];
      next[idx] = next[swapIdx];
      next[swapIdx] = tmp;
      return {
        ...prev,
        sequenceOrderIds: next,
      };
    });
  }, []);
  const handleStudentObjectPickRef = useRef(handleStudentObjectPick);
  handleStudentObjectPickRef.current = handleStudentObjectPick;
  const threeRef = useRef<typeof THREE | null>(null);
  const loadedRootRef = useRef<THREE.Object3D | null>(null);
  const objectNodeMapRef = useRef<Map<string, MatchedViewerNodeEntry>>(new Map());
  const modelOffsetRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 0 });
  const sceneDataRef = useRef(sceneData);
  sceneDataRef.current = sceneData;
  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;
  const effectiveClippingPlanesRef = useRef(effectiveClippingPlanes);
  effectiveClippingPlanesRef.current = effectiveClippingPlanes;
  const savedClippingPlanesRef = useRef(savedClippingPlanes);
  savedClippingPlanesRef.current = savedClippingPlanes;
  const isClippingActiveRef = useRef(isClippingActive);
  isClippingActiveRef.current = isClippingActive;

  useEffect(() => {
    setActiveViewIndex(null);
    setIsClippingActive(savedClippingPlanes.length > 0);
    setAnimState((prev) => ({ ...prev, started: false, isPlaying: false, stepIndex: 0 }));
    animProgressRef.current = 0;
    animPrevStepRef.current = null;
    const firstTask = activeInteractiveTasks[0];
    setTaskSession({
      currentIndex: 0,
      completedIds: [],
      perTaskPoints: {},
      earnedPoints: 0,
      lastOutcome: null,
      multiSelectedIds: [],
      multiEvaluation: null,
      sequenceOrderIds:
        firstTask?.type === 'execution_sequence' && firstTask.sequenceItems
          ? createShuffledSequenceOrder(firstTask.sequenceItems, firstTask.id)
          : [],
      sequenceEvaluation: null,
      errorObjectEval: null,
      errorDiagnosisIds: [],
      errorFinalEval: null,
      decisionSelectedIds: [],
      decisionEvaluation: null,
      finished: false,
    });
  }, [savedClippingPlanes.length, savedViews.length, savedAnimationSteps.length, activeInteractiveTasks]);

  useEffect(() => {
    applyViewerTaskHighlightToNodes(objectNodeMapRef.current, taskSession.multiSelectedIds);
    requestRenderRef.current?.();
  }, [taskSession.multiSelectedIds]);

  const cancelStudentAnimRaf = useCallback(() => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  }, []);

  const jumpToAnimationStep = useCallback(
    (targetIdx: number, opts?: { play?: boolean; fromStep?: Model3DAnimationStep | null; startProgress?: number }) => {
      const steps = savedAnimationStepsRef.current;
      if (steps.length === 0) return;
      cancelStudentAnimRaf();
      const clampedIdx = Math.max(0, Math.min(steps.length - 1, targetIdx));
      const targetStep = steps[clampedIdx];
      const shouldPlay = Boolean(opts?.play);
      const startProg = opts?.startProgress ?? (shouldPlay ? 0 : 1);
      animProgressRef.current = startProg;

      const fromStep =
        opts?.fromStep !== undefined
          ? opts.fromStep
          : clampedIdx > 0
            ? steps[clampedIdx - 1]
            : null;
      animPrevStepRef.current = fromStep;

      setActiveViewIndex(null);
      setIsClippingActive((targetStep.clippingPlanes ?? []).some((p) => p.enabled));
      setAnimState((prev) => ({
        ...prev,
        started: true,
        isPlaying: shouldPlay,
        stepIndex: clampedIdx,
      }));

      applyViewerAnimationPoseToNodes(
        objectNodeMapRef.current,
        fromStep,
        targetStep,
        startProg,
        threeRef.current,
      );
      requestRenderRef.current?.();

      if (targetStep.camera) {
        const offsetPose = applyCameraPoseOffset(targetStep.camera, modelOffsetRef.current);
        const camDuration = shouldPlay
          ? Math.max(100, Math.round(targetStep.durationMs / animStateRef.current.speed))
          : 350;
        animateCameraToPoseRef.current?.(offsetPose, camDuration);
      }
    },
    [cancelStudentAnimRaf],
  );

  const handleAnimRestart = useCallback(() => {
    cancelStudentAnimRaf();
    animProgressRef.current = 0;
    animPrevStepRef.current = null;
    setAnimState((prev) => ({
      ...prev,
      started: false,
      isPlaying: false,
      stepIndex: 0,
    }));
    applyViewerAnimationPoseToNodes(objectNodeMapRef.current, null, null, 0, threeRef.current);
    resetViewRef.current?.();
    requestRenderRef.current?.();
  }, [cancelStudentAnimRaf]);

  useEffect(() => {
    if (!animState.started || !animState.isPlaying || savedAnimationSteps.length === 0) {
      cancelStudentAnimRaf();
      return;
    }

    const currentStep = savedAnimationSteps[animState.stepIndex];
    if (!currentStep) {
      setAnimState((prev) => ({ ...prev, isPlaying: false }));
      return;
    }

    const totalDuration = Math.max(100, Math.round(currentStep.durationMs / animState.speed));
    const initialProgress = animProgressRef.current >= 1 ? 0 : animProgressRef.current;
    const startTime = performance.now() - initialProgress * totalDuration;
    const fromStep = animPrevStepRef.current;

    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - startTime) / totalDuration));
      animProgressRef.current = progress;

      applyViewerAnimationPoseToNodes(
        objectNodeMapRef.current,
        fromStep,
        currentStep,
        progress,
        threeRef.current,
      );
      requestRenderRef.current?.();

      if (progress < 1) {
        animRafRef.current = requestAnimationFrame(tick);
      } else {
        animRafRef.current = null;
        if (animStateRef.current.stepIndex + 1 < savedAnimationStepsRef.current.length) {
          jumpToAnimationStep(animStateRef.current.stepIndex + 1, {
            play: true,
            fromStep: currentStep,
            startProgress: 0,
          });
        } else {
          setAnimState((prev) => ({ ...prev, isPlaying: false }));
        }
      }
    };

    animRafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelStudentAnimRaf();
    };
  }, [
    animState.started,
    animState.isPlaying,
    animState.stepIndex,
    animState.speed,
    savedAnimationSteps,
    cancelStudentAnimRaf,
    jumpToAnimationStep,
  ]);

  const applyViewerExplode = useCallback(() => {
    const targetConfig = activeViewRef.current
      ? activeViewRef.current.explodeConfig
      : sceneDataRef.current?.explodeConfig;
    applyViewerExplodeToNodes(
      objectNodeMapRef.current,
      sceneDataRef.current,
      targetConfig,
    );
    requestRenderRef.current?.();
  }, []);

  useEffect(() => {
    applyViewerExplode();
  }, [activeView, sceneData, applyViewerExplode]);

  const applyViewerClipping = useCallback(() => {
    const THREEModule = threeRef.current;
    const root = loadedRootRef.current;
    if (!THREEModule || !root) return;

    const activeConfigs = isClippingActiveRef.current ? effectiveClippingPlanesRef.current : [];
    const offset = modelOffsetRef.current;
    const offsetVec = new THREEModule.Vector3(offset.x, offset.y, offset.z);

    const planes = activeConfigs.map((cfg) => {
      const { normal, constant } = getClippingPlaneNormalAndConstant(cfg);
      return new THREEModule.Plane(
        new THREEModule.Vector3(normal.x, normal.y, normal.z),
        constant,
      ).translate(offsetVec);
    });

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const userData = (mat.userData ??= {});
        if (userData.__origSide === undefined) {
          userData.__origSide = mat.side;
        }
        mat.clippingPlanes = planes;
        const nextSide =
          planes.length > 0 ? THREEModule.DoubleSide : (userData.__origSide as THREE.Side);
        if (mat.side !== nextSide) {
          mat.side = nextSide;
          mat.needsUpdate = true;
        }
      }
    });

    requestRenderRef.current?.();
  }, []);

  useEffect(() => {
    applyViewerClipping();
  }, [isClippingActive, effectiveClippingPlanes, applyViewerClipping]);

  const selectEducationalView = useCallback(
    (index: number) => {
      const view = savedViews[index];
      if (!view) return;
      setActiveViewIndex(index);
      const hasViewClipping = (view.clippingPlanes ?? []).some((p) => p.enabled);
      setIsClippingActive(hasViewClipping);
      const offsetPose = applyCameraPoseOffset(view.camera, modelOffsetRef.current);
      animateCameraToPoseRef.current?.(offsetPose);
    },
    [savedViews],
  );
  const controlsRef = useRef<{
    autoRotate: boolean;
    enableRotate: boolean;
    enableZoom: boolean;
    enablePan: boolean;
    update: () => void;
  } | null>(null);
  const requestRenderRef = useRef<(() => void) | null>(null);
  const autoRotateRef = useRef(isAutoRotate);
  const rotateEnabledRef = useRef(isRotateEnabled);
  const cameraControlsRef = useRef(cameraControls !== false);

  useEffect(() => {
    setPosterLoadError(false);
  }, [safePosterUrl]);

  useEffect(() => {
    setIsAutoRotate(Boolean(autoRotate));
  }, [autoRotate]);

  useEffect(() => {
    setIsRotateEnabled(cameraControls !== false);
  }, [cameraControls]);

  useEffect(() => {
    autoRotateRef.current = isAutoRotate;
    rotateEnabledRef.current = isRotateEnabled;
    cameraControlsRef.current = cameraControls !== false;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = isAutoRotate;
      controlsRef.current.enableRotate = cameraControls !== false && isRotateEnabled;
      controlsRef.current.enableZoom = cameraControls !== false;
      controlsRef.current.enablePan = cameraControls !== false;
      requestRenderRef.current?.();
    }
  }, [isAutoRotate, isRotateEnabled, cameraControls]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(document.fullscreenElement === wrapperRef.current);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    const el = wrapperRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
      } else {
        setIsFullscreen((prev) => !prev);
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  useEffect(() => {
    if (!hasRequestedLoad || !safeModelUrl || !mountRef.current) return;

    const container = mountRef.current;
    let disposed = false;
    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let loadedRoot: THREE.Object3D | null = null;
    let controls: {
      dispose: () => void;
      update: () => void;
      autoRotate: boolean;
      enableRotate: boolean;
      enableZoom: boolean;
      enablePan: boolean;
      enableDamping: boolean;
      dampingFactor: number;
      target: THREE.Vector3;
      addEventListener: (type: string, listener: () => void) => void;
      removeEventListener: (type: string, listener: () => void) => void;
    } | null = null;
    let dracoLoader: { dispose: () => void } | null = null;
    let canvasEl: HTMLCanvasElement | null = null;
    let scheduleRenderRefLocal: (() => void) | null = null;
    let cancelCameraAnimLocal: (() => void) | null = null;
    let onPointerDownPick: ((e: PointerEvent) => void) | null = null;
    let onPointerUpPick: ((e: PointerEvent) => void) | null = null;
    let onPointerCancelPick: ((e: PointerEvent) => void) | null = null;
    const pointerPickTracker = createViewerPointerPickTracker();
    let onVisibilityChange: (() => void) | null = null;
    const abortController = new AbortController();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    let timedOut = false;

    const onContextLost = (e: Event) => {
      e.preventDefault();
      if (!disposed) {
        setLoadError('A WebGL grafikus kontextus megszakadt. Próbáld újra betölteni a modellt.');
      }
    };
    const onContextRestored = () => {
      if (!disposed) {
        setLoadError(null);
        requestRenderRef.current?.();
      }
    };

    const initAndLoad = async () => {
      setIsLoading(true);
      setLoadError(null);

      try {
        const [THREEModule, { GLTFLoader }, { DRACOLoader }, { TrackballControls }] =
          await Promise.all([
            import('three'),
            import('three/examples/jsm/loaders/GLTFLoader.js'),
            import('three/examples/jsm/loaders/DRACOLoader.js'),
            import('three/examples/jsm/controls/TrackballControls.js'),
          ]);

        if (disposed || !mountRef.current) return;

        threeRef.current = THREEModule;
        const width = Math.max(container.clientWidth, 280);
        const height = Math.max(container.clientHeight, 320);

        scene = new THREEModule.Scene();
        scene.background = new THREEModule.Color(0x051424);

        const camera = new THREEModule.PerspectiveCamera(45, width / height, 0.05, 2000);
        camera.position.set(3, 2, 4);

        renderer = new THREEModule.WebGLRenderer({
          antialias: true,
          alpha: false,
          powerPreference: 'high-performance',
        });
        renderer.localClippingEnabled = true;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
        renderer.setSize(width, height);
        renderer.outputColorSpace = THREEModule.SRGBColorSpace;
        canvasEl = renderer.domElement;
        canvasEl.style.display = 'block';
        canvasEl.style.width = '100%';
        canvasEl.style.height = '100%';
        canvasEl.style.touchAction = 'none';
        canvasEl.addEventListener('webglcontextlost', onContextLost);
        canvasEl.addEventListener('webglcontextrestored', onContextRestored);

        container.innerHTML = '';
        container.appendChild(canvasEl);

        const ambient = new THREEModule.AmbientLight(0xffffff, 0.9);
        scene.add(ambient);

        const hemi = new THREEModule.HemisphereLight(0xe2e8f0, 0x0b2a4a, 0.7);
        scene.add(hemi);

        const dirMain = new THREEModule.DirectionalLight(0xffffff, 1.3);
        dirMain.position.set(5, 10, 7);
        scene.add(dirMain);

        const dirFill = new THREEModule.DirectionalLight(0x99f6e4, 0.45);
        dirFill.position.set(-6, -3, -5);
        scene.add(dirFill);

        const trackball = new TrackballControls(camera, renderer.domElement);
        trackball.rotateSpeed = 2.6;
        trackball.zoomSpeed = 1.2;
        trackball.panSpeed = 0.8;
        trackball.staticMoving = false;
        trackball.dynamicDampingFactor = 0.14;
        trackball.noZoom = !cameraControlsRef.current;
        trackball.noPan = !cameraControlsRef.current;
        trackball.noRotate = !(cameraControlsRef.current && rotateEnabledRef.current);

        let isTrackballDragging = false;
        const onTrackballStart = () => {
          isTrackballDragging = true;
        };
        const onTrackballEnd = () => {
          isTrackballDragging = false;
        };
        trackball.addEventListener('start', onTrackballStart);
        trackball.addEventListener('end', onTrackballEnd);

        const autoRotateOffset = new THREEModule.Vector3();
        const orbit = {
          get autoRotate() {
            return autoRotateRef.current;
          },
          set autoRotate(val: boolean) {
            autoRotateRef.current = val;
          },
          get enableRotate() {
            return !trackball.noRotate;
          },
          set enableRotate(val: boolean) {
            trackball.noRotate = !val;
          },
          get enableZoom() {
            return !trackball.noZoom;
          },
          set enableZoom(val: boolean) {
            trackball.noZoom = !val;
          },
          get enablePan() {
            return !trackball.noPan;
          },
          set enablePan(val: boolean) {
            trackball.noPan = !val;
          },
          enableDamping: true,
          dampingFactor: 0.14,
          get minDistance() {
            return trackball.minDistance;
          },
          set minDistance(val: number) {
            trackball.minDistance = val;
          },
          get maxDistance() {
            return trackball.maxDistance;
          },
          set maxDistance(val: number) {
            trackball.maxDistance = val;
          },
          get target() {
            return trackball.target;
          },
          handleResize: () => trackball.handleResize(),
          update: () => {
            if (autoRotateRef.current && !isTrackballDragging) {
              autoRotateOffset.subVectors(camera.position, trackball.target);
              autoRotateOffset.applyAxisAngle(camera.up, 0.012);
              camera.position.copy(trackball.target).add(autoRotateOffset);
            }
            trackball.update();
          },
          dispose: () => {
            trackball.removeEventListener('start', onTrackballStart);
            trackball.removeEventListener('end', onTrackballEnd);
            trackball.dispose();
          },
          addEventListener: (type: string, listener: () => void) =>
            trackball.addEventListener(type as 'change' | 'start' | 'end', listener),
          removeEventListener: (type: string, listener: () => void) =>
            trackball.removeEventListener(type as 'change' | 'start' | 'end', listener),
        };
        controls = orbit;
        controlsRef.current = orbit;

        let renderNeeded = true;
        let initialCamPos = camera.position.clone();
        const initialTarget = new THREEModule.Vector3(0, 0, 0);

        const renderLoop = () => {
          if (disposed || !renderer || !scene || !controls) {
            rafId = null;
            return;
          }
          if (document.visibilityState === 'hidden') {
            rafId = null;
            return;
          }
          const needsNext = controls.autoRotate || renderNeeded;
          if (!needsNext) {
            rafId = null;
            return;
          }
          rafId = null;
          renderNeeded = false;
          controls.update();
          renderer.render(scene, camera);
          if (controls.autoRotate && rafId === null) {
            rafId = requestAnimationFrame(renderLoop);
          }
        };

        const scheduleRender = () => {
          if (disposed) return;
          renderNeeded = true;
          if (rafId === null) {
            rafId = requestAnimationFrame(renderLoop);
          }
        };
        scheduleRenderRefLocal = scheduleRender;
        requestRenderRef.current = scheduleRender;
        orbit.addEventListener('change', scheduleRender);

        onVisibilityChange = () => {
          if (document.visibilityState === 'visible' && !disposed) {
            scheduleRender();
          }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        let cameraAnimRafId: number | null = null;
        const cancelCameraAnim = () => {
          if (cameraAnimRafId !== null) {
            cancelAnimationFrame(cameraAnimRafId);
            cameraAnimRafId = null;
          }
        };
        cancelCameraAnimLocal = cancelCameraAnim;
        orbit.addEventListener('start', cancelCameraAnim);
        orbit.addEventListener('start', scheduleRender);
        canvasEl.addEventListener('pointerdown', cancelCameraAnim);
        const onPointerMoveRender = (e: PointerEvent) => {
          if (e.buttons !== 0 || e.pointerType === 'touch') {
            scheduleRender();
          }
        };
        const onWheelRender = () => scheduleRender();
        canvasEl.addEventListener('pointermove', onPointerMoveRender);
        canvasEl.addEventListener('wheel', onWheelRender, { passive: true });

        const raycaster = new THREEModule.Raycaster();
        onPointerDownPick = (e: PointerEvent) => {
          pointerPickTracker.onPointerDown(e.pointerId, e.clientX, e.clientY, e.pointerType);
        };
        onPointerCancelPick = (e: PointerEvent) => {
          pointerPickTracker.onPointerCancel(e.pointerId);
        };
        onPointerUpPick = (e: PointerEvent) => {
          const isTapOrClick = pointerPickTracker.onPointerUp(
            e.pointerId,
            e.clientX,
            e.clientY,
            e.pointerType,
          );
          if (!isTapOrClick || disposed || !canvasEl || !loadedRoot) return;
          const hasListener =
            Boolean(onObjectPickRef.current) || activeInteractiveTasksRef.current.length > 0;
          if (!hasListener || objectNodeMapRef.current.size === 0) return;
          const rect = canvasEl.getBoundingClientRect();
          const pickedId = pickViewerObjectIdAtClientPoint({
            clientX: e.clientX,
            clientY: e.clientY,
            rect,
            camera,
            loadedRoot,
            nodeMap: objectNodeMapRef.current,
            raycaster,
          });
          handleStudentObjectPickRef.current(pickedId);
        };
        canvasEl.addEventListener('pointerdown', onPointerDownPick);
        canvasEl.addEventListener('pointerup', onPointerUpPick);
        canvasEl.addEventListener('pointercancel', onPointerCancelPick);

        animateCameraToPoseRef.current = (pose: Model3DCameraPose, durationMs = 350) => {
          if (disposed) return;
          cancelCameraAnim();
          camera.up.set(0, 1, 0);
          const startPos = camera.position.clone();
          const startTarget = orbit.target.clone();
          const endPos = new THREEModule.Vector3(pose.position.x, pose.position.y, pose.position.z);
          const endTarget = new THREEModule.Vector3(pose.target.x, pose.target.y, pose.target.z);
          const startTime = performance.now();
          const step = (now: number) => {
            if (disposed) {
              cameraAnimRafId = null;
              return;
            }
            const t = Math.min(1, (now - startTime) / durationMs);
            const eased = 1 - Math.pow(1 - t, 3);
            camera.position.lerpVectors(startPos, endPos, eased);
            orbit.target.lerpVectors(startTarget, endTarget, eased);
            orbit.update();
            scheduleRender();
            if (t < 1) {
              cameraAnimRafId = requestAnimationFrame(step);
            } else {
              camera.position.copy(endPos);
              orbit.target.copy(endTarget);
              orbit.update();
              scheduleRender();
              cameraAnimRafId = null;
            }
          };
          cameraAnimRafId = requestAnimationFrame(step);
        };

        resetViewRef.current = () => {
          cancelCameraAnim();
          setActiveViewIndex(null);
          setIsClippingActive(savedClippingPlanesRef.current.length > 0);
          camera.up.set(0, 1, 0);
          camera.position.copy(initialCamPos);
          orbit.target.copy(initialTarget);
          orbit.update();
          scheduleRender();
        };

        resizeObserver = new ResizeObserver((entries) => {
          if (disposed || !renderer) return;
          const entry = entries[0];
          const nextW = Math.max(Math.round(entry?.contentRect.width || container.clientWidth), 200);
          const nextH = Math.max(Math.round(entry?.contentRect.height || container.clientHeight), 240);
          camera.aspect = nextW / nextH;
          camera.updateProjectionMatrix();
          renderer.setSize(nextW, nextH);
          orbit.handleResize();
          scheduleRender();
        });
        resizeObserver.observe(container);

        // Block any external resource URI inside GLB except the validated model URL,
        // embedded blob/data URIs, and local version-locked Draco decoders.
        const manager = new THREEModule.LoadingManager();
        manager.setURLModifier((url) => {
          if (
            url === safeModelUrl ||
            url.startsWith('blob:') ||
            url.startsWith('data:') ||
            url.startsWith(DRACO_DECODER_PATH) ||
            url.startsWith(`${window.location.origin}${DRACO_DECODER_PATH}`)
          ) {
            return url;
          }
          return 'data:,';
        });

        const draco = new DRACOLoader(manager);
        draco.setDecoderPath(DRACO_DECODER_PATH);
        dracoLoader = draco;

        const loader = new GLTFLoader(manager);
        loader.setDRACOLoader(draco);

        timeoutId = setTimeout(() => {
          timedOut = true;
          abortController.abort();
        }, MODEL_FETCH_TIMEOUT_MS);

        const response = await fetch(safeModelUrl, { signal: abortController.signal });
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (!response.ok) {
          throw new ModelFetchError(
            `A 3D modell letöltése sikertelen (HTTP ${response.status}).`,
            response.status,
          );
        }

        const buffer = await response.arrayBuffer();
        if (disposed) return;

        const gltf = await loader.parseAsync(buffer, '');
        if (disposed || !scene) {
          disposeObject3D(gltf.scene);
          return;
        }

        const rawGltfScene = gltf.scene;
        const box = new THREEModule.Box3().setFromObject(rawGltfScene);
        const center = box.getCenter(new THREEModule.Vector3());
        const size = box.getSize(new THREEModule.Vector3());
        rawGltfScene.position.sub(center);
        modelOffsetRef.current = {
          x: rawGltfScene.position.x,
          y: rawGltfScene.position.y,
          z: rawGltfScene.position.z,
        };
        const sceneObjects = sceneDataRef.current?.objects ?? [];
        loadedRoot =
          sceneObjects.length === 0 && sceneDataRef.current?.externalNodeOverrides
            ? applyExternalNodeOverridesToLoadedGltf(
                rawGltfScene,
                sceneDataRef.current.externalNodeOverrides,
                THREEModule,
              )
            : rawGltfScene;
        loadedRootRef.current = loadedRoot;
        objectNodeMapRef.current = buildUniqueObjectNodeMap(
          loadedRoot,
          sceneObjects,
          sceneObjects.length === 0 && activeInteractiveTasksRef.current.length > 0,
        );
        for (const entry of objectNodeMapRef.current.values()) {
          if (!entry.originalVisible && 'visible' in entry.node) {
            entry.node.visible = false;
          }
        }
        if (!disposed) {
          setCanApplyExplode(objectNodeMapRef.current.size > 0);
        }
        scene.add(loadedRoot);
        applyViewerExplode();
        applyViewerClipping();

        const maxDim = Math.max(size.x, size.y, size.z, 0.5);
        const fovRad = (camera.fov * Math.PI) / 180;
        const dist = (maxDim / (2 * Math.tan(fovRad / 2))) * 1.65;
        camera.near = Math.max(maxDim / 1000, 0.01);
        camera.far = Math.max(dist * 20, 500);
        camera.updateProjectionMatrix();

        initialCamPos = new THREEModule.Vector3(dist * 0.75, dist * 0.55, dist);
        camera.position.copy(initialCamPos);
        orbit.target.copy(initialTarget);
        orbit.minDistance = maxDim * 0.35;
        orbit.maxDistance = maxDim * 8;
        orbit.update();

        setIsLoading(false);
        scheduleRender();
      } catch (err) {
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (!disposed) {
          setIsLoading(false);
          if (timedOut) {
            setLoadError('A 3D modell letöltése időtúllépés miatt megszakadt. Próbáld újra.');
          } else {
            setLoadError(mapModelLoadError(err));
          }
        }
      }
    };

    void initAndLoad();

    return () => {
      disposed = true;
      const cancelCamCleanup = cancelCameraAnimLocal;
      cancelCameraAnimLocal = null;
      cancelCamCleanup?.();
      cancelStudentAnimRaf();
      threeRef.current = null;
      loadedRootRef.current = null;
      objectNodeMapRef.current.clear();
      animateCameraToPoseRef.current = null;
      abortController.abort();
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      resetViewRef.current = null;
      controlsRef.current = null;
      requestRenderRef.current = null;
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (onVisibilityChange) {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (resizeObserver) {
        resizeObserver.disconnect();
      }
      if (canvasEl) {
        canvasEl.removeEventListener('webglcontextlost', onContextLost);
        canvasEl.removeEventListener('webglcontextrestored', onContextRestored);
        if (cancelCamCleanup) {
          canvasEl.removeEventListener('pointerdown', cancelCamCleanup);
        }
        if (onPointerDownPick) {
          canvasEl.removeEventListener('pointerdown', onPointerDownPick);
        }
        if (onPointerUpPick) {
          canvasEl.removeEventListener('pointerup', onPointerUpPick);
        }
        if (onPointerCancelPick) {
          canvasEl.removeEventListener('pointercancel', onPointerCancelPick);
        }
      }
      pointerPickTracker.reset();
      if (controls) {
        if (scheduleRenderRefLocal) {
          controls.removeEventListener('change', scheduleRenderRefLocal);
        }
        if (cancelCamCleanup) {
          controls.removeEventListener('start', cancelCamCleanup);
        }
        controls.dispose();
      }
      if (loadedRoot) {
        disposeObject3D(loadedRoot);
        loadedRoot = null;
      }
      if (dracoLoader) {
        dracoLoader.dispose();
        dracoLoader = null;
      }
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
        renderer = null;
      }
    };
  }, [hasRequestedLoad, loadAttempt, safeModelUrl, applyViewerClipping, applyViewerExplode, cancelStudentAnimRaf]);

  const handleTriggerLoad = () => {
    if (isLoading) return;
    setHasRequestedLoad(true);
    setLoadAttempt((prev) => prev + 1);
  };

  return (
    <figure
      ref={wrapperRef}
      className={`my-6 rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] text-[#f8fafc] overflow-hidden shadow-lg ${
        isFullscreen ? 'fixed inset-0 z-[1200] my-0 rounded-none flex flex-col' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#0b2a4a] border-b border-[#14b8a6]/25">
        <div className="flex items-center gap-2 min-w-0">
          <Box className="w-4 h-4 text-[#2dd4bf] shrink-0" />
          <span className="text-xs font-bold tracking-wide text-[#f8fafc] truncate">
            {title?.trim() || 'Interaktív 3D modell'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#14b8a6]/15 text-[#2dd4bf] border border-[#14b8a6]/35">
            {(modelFormat || 'glb').toUpperCase()}
          </span>
          {hasRequestedLoad && !loadError && !isLoading && (
            <>
              <button
                type="button"
                onClick={() => resetViewRef.current?.()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-[#081e36] text-[#e2e8f0] border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                title="Alapnézet visszaállítása"
              >
                <RotateCcw size={12} />
                <span>Alapnézet</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAutoRotate((v) => !v)}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                  isAutoRotate
                    ? 'bg-[#14b8a6] text-[#051a2e] border-[#2dd4bf]'
                    : 'bg-[#081e36] text-[#e2e8f0] border-white/15 hover:border-[#2dd4bf]/60'
                }`}
                title="Automatikus forgatás"
              >
                {isAutoRotate ? <Pause size={12} /> : <Play size={12} />}
                <span className="hidden sm:inline">Auto</span>
              </button>
              {cameraControls !== false && (
                <button
                  type="button"
                  onClick={() => setIsRotateEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    isRotateEnabled
                      ? 'bg-[#081e36] text-[#e2e8f0] border-white/15 hover:border-[#2dd4bf]/60'
                      : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  }`}
                  title={isRotateEnabled ? 'Forgatás kikapcsolása' : 'Forgatás engedélyezése'}
                >
                  {isRotateEnabled ? <Unlock size={12} /> : <Lock size={12} />}
                  <span className="hidden sm:inline">{isRotateEnabled ? 'Forgatható' : 'Zárolt'}</span>
                </button>
              )}
              {(savedClippingPlanes.length > 0 || (activeView?.clippingPlanes ?? []).some((p) => p.enabled)) && (
                <button
                  type="button"
                  aria-pressed={isClippingActive}
                  onClick={() => setIsClippingActive((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    isClippingActive
                      ? 'bg-[#8b5cf6] text-white border-[#a78bfa]'
                      : 'bg-[#081e36] text-[#e2e8f0] border-white/15 hover:border-[#2dd4bf]/60'
                  }`}
                  title={isClippingActive ? 'Metszet kikapcsolása' : 'Metszet bekapcsolása'}
                >
                  <Scissors size={12} />
                  <span>Metszet</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleToggleFullscreen}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-[#081e36] text-[#e2e8f0] border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                title={isFullscreen ? 'Kilépés a teljes képernyőből' : 'Teljes képernyős nézet'}
              >
                {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              </button>
            </>
          )}
        </div>
      </div>

      <div
        className={`relative w-full bg-[#051424] ${
          isFullscreen ? 'flex-1 min-h-0' : 'h-[320px] sm:h-[420px]'
        }`}
      >
        {!safeModelUrl ? (
          <div className="h-full w-full flex flex-col items-center justify-center p-6 text-center gap-2">
            <AlertTriangle className="w-7 h-7 text-amber-400" />
            <p className="text-xs font-bold text-amber-200">
              Érvénytelen vagy nem engedélyezett 3D modell URL.
            </p>
            <p className="text-[11px] text-[#94a3b8]">
              Csak a biztonságos https://models.epitotudas.hu domainről származó GLB fájlok tölthetők be.
            </p>
          </div>
        ) : !hasRequestedLoad ? (
          <div className="relative h-full w-full flex flex-col items-center justify-center p-6 text-center gap-3">
            {safePosterUrl && !posterLoadError && (
              <img
                src={safePosterUrl}
                alt={title || '3D modell előnézet'}
                onError={() => setPosterLoadError(true)}
                className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
              />
            )}
            <div className="relative z-10 flex flex-col items-center gap-3 max-w-sm">
              <div className="w-12 h-12 rounded-2xl bg-[#0b2a4a]/90 border border-[#14b8a6]/40 flex items-center justify-center">
                <Box className="w-6 h-6 text-[#2dd4bf]" />
              </div>
              <p className="text-xs text-[#cbd5e1]">
                A 3D modell adatforgalom-kímélő módon csak kattintásra töltődik be.
              </p>
              <button
                type="button"
                onClick={handleTriggerLoad}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-extrabold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] transition-colors shadow-md cursor-pointer"
              >
                <Box size={15} />
                <span>3D modell betöltése</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div ref={mountRef} className="w-full h-full touch-none" />
            {isLoading && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#051424]/85 gap-2 p-4">
                <div className="w-7 h-7 rounded-full border-2 border-[#14b8a6] border-t-transparent animate-spin" />
                <p className="text-xs font-semibold text-[#e2e8f0]">3D modell betöltése...</p>
              </div>
            )}
            {loadError && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#051424]/95 gap-3 p-6 text-center">
                <AlertTriangle className="w-7 h-7 text-red-400" />
                <p className="text-xs font-semibold text-red-200 max-w-sm">{loadError}</p>
                <button
                  type="button"
                  onClick={handleTriggerLoad}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                >
                  <RefreshCw size={13} />
                  <span>Újrapróbálkozás</span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {hasRequestedLoad && !loadError && !isLoading && savedAnimationSteps.length > 0 && (
        <div
          role="region"
          aria-label="Szakmai folyamat lejátszó"
          className="px-3 py-2.5 bg-[#0b2a4a]/95 border-t border-[#14b8a6]/30 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#5eead4]">
              <Film size={13} className="text-[#14b8a6] shrink-0" />
              <span>Szakmai folyamat</span>
              <span className="px-1.5 py-0.5 rounded bg-[#14b8a6]/20 text-[10px] font-mono text-[#ccfbf1]">
                {animState.started
                  ? `${animState.stepIndex + 1} / ${savedAnimationSteps.length}`
                  : `0 / ${savedAnimationSteps.length}`}
              </span>
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Lejátszási sebesség">
              {([0.5, 1, 2] as const).map((spd) => (
                <button
                  key={spd}
                  type="button"
                  aria-pressed={animState.speed === spd}
                  onClick={() => setAnimState((prev) => ({ ...prev, speed: spd }))}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer transition-colors ${
                    animState.speed === spd
                      ? 'bg-[#8b5cf6] text-white border-[#a78bfa]'
                      : 'bg-[#081e36] text-slate-200 border-white/15 hover:border-[#8b5cf6]/60'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          <div className="w-full h-1.5 rounded-full bg-[#051424] overflow-hidden border border-white/10">
            <div
              className="h-full bg-[#14b8a6] transition-all duration-200"
              style={{
                width: `${
                  animState.started
                    ? Math.round(((animState.stepIndex + 1) / savedAnimationSteps.length) * 100)
                    : 0
                }%`,
              }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-label="Előző lépés"
              disabled={!animState.started || animState.stepIndex <= 0}
              onClick={() => {
                const prevIdx = animState.started ? animState.stepIndex - 1 : 0;
                jumpToAnimationStep(prevIdx, { play: false });
              }}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 disabled:opacity-40 cursor-pointer"
            >
              <SkipBack size={12} />
              <span>Előző</span>
            </button>

            <button
              type="button"
              aria-label={animState.isPlaying ? 'Szünet' : 'Lejátszás'}
              onClick={() => {
                if (animState.isPlaying) {
                  setAnimState((prev) => ({ ...prev, isPlaying: false }));
                } else if (!animState.started) {
                  jumpToAnimationStep(0, { play: true, fromStep: null, startProgress: 0 });
                } else if (
                  animState.stepIndex >= savedAnimationSteps.length - 1 &&
                  animProgressRef.current >= 1
                ) {
                  jumpToAnimationStep(0, { play: true, fromStep: null, startProgress: 0 });
                } else {
                  setAnimState((prev) => ({ ...prev, isPlaying: true }));
                }
              }}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
            >
              {animState.isPlaying ? <Pause size={12} /> : <Play size={12} />}
              <span>{animState.isPlaying ? 'Szünet' : 'Lejátszás'}</span>
            </button>

            <button
              type="button"
              aria-label="Következő lépés"
              disabled={
                animState.started && animState.stepIndex >= savedAnimationSteps.length - 1
              }
              onClick={() => {
                const nextIdx = animState.started ? animState.stepIndex + 1 : 0;
                jumpToAnimationStep(nextIdx, { play: false });
              }}
              className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 disabled:opacity-40 cursor-pointer"
            >
              <span>Következő</span>
              <SkipForward size={12} />
            </button>

            <button
              type="button"
              aria-label="Újraindítás"
              onClick={handleAnimRestart}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
            >
              <RotateCcw size={12} />
              <span>Újraindítás</span>
            </button>
          </div>

          {activeAnimStep && (
            <div className="rounded-lg bg-[#051424]/80 border border-white/10 px-3 py-2 space-y-0.5">
              <p className="text-xs font-bold text-white">
                {animState.stepIndex + 1}. {activeAnimStep.title}
              </p>
              {activeAnimStep.description && (
                <p className="text-xs leading-relaxed text-[#cbd5e1]">
                  {activeAnimStep.description}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {hasRequestedLoad && !loadError && !isLoading && activeInteractiveTasks.length > 0 && (
        <div
          role="region"
          aria-label="Interaktív 3D feladatok"
          className="px-3 py-2.5 bg-[#0b2a4a]/95 border-t border-[#14b8a6]/30 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#5eead4]">
              <MousePointerClick size={13} className="text-[#14b8a6] shrink-0" />
              <span>3D Feladat</span>
              <span className="px-1.5 py-0.5 rounded bg-[#14b8a6]/20 text-[10px] font-mono text-[#ccfbf1]">
                {Math.min(taskSession.currentIndex + 1, activeInteractiveTasks.length)} /{' '}
                {activeInteractiveTasks.length}
              </span>
            </div>
            {maxTaskPoints > 0 && (
              <span className="text-[11px] font-bold text-[#e2e8f0] font-mono">
                Pontszám: {taskSession.earnedPoints} / {maxTaskPoints}
              </span>
            )}
          </div>

          {taskSession.finished ? (
            <div className="rounded-lg bg-[#051424]/80 border border-[#14b8a6]/40 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-[#5eead4] inline-flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  <span>Minden feladat megoldva!</span>
                </p>
                <p className="text-xs text-[#cbd5e1]">
                  Megoldva: {taskSession.completedIds.length} / {activeInteractiveTasks.length}
                  {maxTaskPoints > 0
                    ? ` · Elért pontszám: ${taskSession.earnedPoints} / ${maxTaskPoints}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const first = activeInteractiveTasks[0];
                  setTaskSession({
                    currentIndex: 0,
                    completedIds: [],
                    perTaskPoints: {},
                    earnedPoints: 0,
                    lastOutcome: null,
                    multiSelectedIds: [],
                    multiEvaluation: null,
                    sequenceOrderIds:
                      first?.type === 'execution_sequence' && first.sequenceItems
                        ? createShuffledSequenceOrder(first.sequenceItems, first.id)
                        : [],
                    sequenceEvaluation: null,
                    errorObjectEval: null,
                    errorDiagnosisIds: [],
                    errorFinalEval: null,
                    decisionSelectedIds: [],
                    decisionEvaluation: null,
                    finished: false,
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
              >
                <RotateCcw size={12} />
                <span>Újrapróbálás</span>
              </button>
            </div>
          ) : (
            (() => {
              const currentTask = activeInteractiveTasks[taskSession.currentIndex];
              if (!currentTask) return null;
              const isSequence = currentTask.type === 'execution_sequence';
              const isDecision = currentTask.type === 'process_decision';
              if (!isSequence && !isDecision && !canApplyExplode) {
                return (
                  <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-lg px-3 py-2">
                    Ehhez a korábbi 3D modellhez nem tartoznak egyedi objektumazonosítók, ezért a kattintásos feladatok nem indíthatók.
                  </p>
                );
              }
              const isMulti = currentTask.type === 'multi_object_recognition';
              const isError = currentTask.type === 'error_identification';
              const isSolved = taskSession.lastOutcome === 'correct';
              const isLast = taskSession.currentIndex + 1 >= activeInteractiveTasks.length;

              const goNextTask = () => {
                setTaskSession((prev) => {
                  if (isLast) {
                    return {
                      ...prev,
                      finished: true,
                      lastOutcome: null,
                      multiSelectedIds: [],
                      multiEvaluation: null,
                      sequenceOrderIds: [],
                      sequenceEvaluation: null,
                      errorObjectEval: null,
                      errorDiagnosisIds: [],
                      errorFinalEval: null,
                      decisionSelectedIds: [],
                      decisionEvaluation: null,
                    };
                  }
                  const nextIdx = prev.currentIndex + 1;
                  const nextTask = activeInteractiveTasksRef.current[nextIdx];
                  return {
                    ...prev,
                    currentIndex: nextIdx,
                    lastOutcome: null,
                    multiSelectedIds: [],
                    multiEvaluation: null,
                    sequenceOrderIds:
                      nextTask?.type === 'execution_sequence' && nextTask.sequenceItems
                        ? createShuffledSequenceOrder(nextTask.sequenceItems, nextTask.id)
                        : [],
                    sequenceEvaluation: null,
                    errorObjectEval: null,
                    errorDiagnosisIds: [],
                    errorFinalEval: null,
                    decisionSelectedIds: [],
                    decisionEvaluation: null,
                  };
                });
              };

              if (isDecision) {
                const decOptions = currentTask.decisionOptions ?? [];
                const isMultiDec = decOptions.filter((o) => o.isCorrect).length > 1;
                const decEval = taskSession.decisionEvaluation;
                const selectedFeedbacks = decOptions
                  .filter((o) => taskSession.decisionSelectedIds.includes(o.id) && o.feedback)
                  .map((o) => o.feedback!);

                return (
                  <div className="rounded-lg bg-[#051424]/80 border border-white/10 px-3 py-2 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        {currentTask.title && (
                          <p className="text-[11px] font-extrabold text-[#5eead4]">
                            {currentTask.title}
                          </p>
                        )}
                        <p className="text-xs font-bold text-white leading-relaxed break-words">
                          {currentTask.prompt}
                        </p>
                      </div>
                      {typeof currentTask.points === 'number' && currentTask.points > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-[#e2e8f0] shrink-0">
                          {currentTask.points} pont
                        </span>
                      )}
                    </div>

                    <p className="text-[10px] text-[#94a3b8]">
                      {isMultiDec ? 'Több helyes válasz is jelölhető.' : 'Válaszd ki a helyes következő lépést!'}
                    </p>

                    <div className="space-y-1.5">
                      {decOptions.map((opt) => {
                        const selected = taskSession.decisionSelectedIds.includes(opt.id);
                        return (
                          <label
                            key={opt.id}
                            className={`min-h-[44px] sm:min-h-[36px] flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                              decEval
                                ? opt.isCorrect
                                  ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                                  : selected
                                    ? 'border-rose-400/50 bg-rose-500/15 text-rose-100'
                                    : 'border-white/10 bg-[#081e36]/60 text-[#94a3b8]'
                                : selected
                                  ? 'border-[#2dd4bf] bg-[#14b8a6]/15 text-white cursor-pointer'
                                  : 'border-white/15 bg-[#081e36] text-[#e2e8f0] hover:border-[#2dd4bf]/60 cursor-pointer'
                            }`}
                          >
                            <input
                              type={isMultiDec ? 'checkbox' : 'radio'}
                              name={`process-dec-${currentTask.id}`}
                              disabled={decEval !== null}
                              checked={selected}
                              onChange={() => {
                                if (decEval !== null) return;
                                setTaskSession((prev) => ({
                                  ...prev,
                                  decisionSelectedIds: isMultiDec
                                    ? prev.decisionSelectedIds.includes(opt.id)
                                      ? prev.decisionSelectedIds.filter((x) => x !== opt.id)
                                      : [...prev.decisionSelectedIds, opt.id]
                                    : [opt.id],
                                }));
                              }}
                              className="accent-[#14b8a6] shrink-0"
                            />
                            <span className="break-words leading-snug">{opt.label}</span>
                          </label>
                        );
                      })}
                    </div>

                    {!decEval ? (
                      <button
                        type="button"
                        disabled={taskSession.decisionSelectedIds.length === 0}
                        onClick={handleSubmitProcessDecisionTask}
                        className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <CheckCircle2 size={13} />
                        <span>Ellenőrzés</span>
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div
                          className={`text-xs rounded-md px-2.5 py-2 space-y-1 border ${
                            decEval.isCorrect
                              ? 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30'
                              : decEval.earnedPoints > 0
                                ? 'text-teal-100 bg-teal-500/15 border-teal-400/30'
                                : 'text-rose-200 bg-rose-500/15 border-rose-400/30'
                          }`}
                        >
                          <p className="font-bold">
                            {decEval.isCorrect
                              ? 'Helyes kivitelezési lépés!'
                              : decEval.earnedPoints > 0
                                ? `Részben helyes válasz (${decEval.earnedPoints} / ${decEval.maxPoints} pont)`
                                : 'A választott lépés nem pontos.'}
                          </p>
                          {decEval.maxPoints > 0 && (
                            <p className="text-[11px]">
                              Elért pont: {decEval.earnedPoints} / {decEval.maxPoints}
                            </p>
                          )}
                          <p className="text-[11px] text-[#e2e8f0] break-words">
                            Helyes válasz:{' '}
                            {decOptions
                              .filter((o) => o.isCorrect)
                              .map((o) => o.label)
                              .join(', ')}
                          </p>
                          {selectedFeedbacks.map((fb, fIdx) => (
                            <p key={fIdx} className="text-[11px] text-[#cbd5e1] italic break-words">
                              {fb}
                            </p>
                          ))}
                          {currentTask.explanation && (
                            <p className="text-[#e2e8f0] leading-relaxed break-words">
                              {currentTask.explanation}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setTaskSession((prev) => ({
                                ...prev,
                                decisionSelectedIds: [],
                                decisionEvaluation: null,
                              }))
                            }
                            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                          >
                            <RotateCcw size={12} />
                            <span>Újrapróbálás</span>
                          </button>
                          <button
                            type="button"
                            onClick={goNextTask}
                            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                          >
                            <span>{isLast ? 'Összegzés' : 'Következő feladat'}</span>
                            <ChevronRight size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              if (isError) {
                const diagOptions = currentTask.diagnosisOptions ?? [];
                const isMultiDiag = diagOptions.filter((o) => o.isCorrect).length > 1;
                const objEval = taskSession.errorObjectEval;
                const finalEval = taskSession.errorFinalEval;
                const categoryLabels: Record<string, string> = {
                  structural: 'Szerkezeti hiba',
                  execution: 'Kivitelezési hiba',
                  safety: 'Munkavédelmi hiba',
                  material: 'Anyag- / rétegrendi hiba',
                };

                return (
                  <div className="rounded-lg bg-[#051424]/80 border border-white/10 px-3 py-2 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {currentTask.title && (
                            <p className="text-[11px] font-extrabold text-[#5eead4]">
                              {currentTask.title}
                            </p>
                          )}
                          {currentTask.errorCategory && categoryLabels[currentTask.errorCategory] && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 text-[10px] font-semibold text-amber-200">
                              {categoryLabels[currentTask.errorCategory]}
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-white leading-relaxed break-words">
                          {currentTask.prompt}
                        </p>
                      </div>
                      {typeof currentTask.points === 'number' && currentTask.points > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-[#e2e8f0] shrink-0">
                          {currentTask.points} pont
                        </span>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-[#cbd5e1] font-semibold">
                          1. lépés – Hol a hiba? (Kijelölve: {taskSession.multiSelectedIds.length} elem)
                        </span>
                        {!objEval && taskSession.multiSelectedIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setTaskSession((prev) => ({ ...prev, multiSelectedIds: [] }))
                            }
                            className="text-[10px] text-[#94a3b8] hover:text-white underline cursor-pointer"
                          >
                            Kijelölés törlése
                          </button>
                        )}
                      </div>

                      {!objEval ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSubmitErrorObjectStep}
                            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                          >
                            <CheckCircle2 size={13} />
                            <span>Ellenőrzés</span>
                          </button>
                          <span className="text-[10px] text-[#94a3b8]">
                            Jelöld ki a hibás eleme(ke)t a 3D modellen; ismételt kattintással visszavonhatod.
                          </span>
                        </div>
                      ) : (
                        <div
                          className={`text-[11px] rounded-md px-2.5 py-1.5 border ${
                            objEval.isExactMatch
                              ? 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30'
                              : objEval.earnedPoints > 0
                                ? 'text-teal-100 bg-teal-500/15 border-teal-400/30'
                                : 'text-rose-200 bg-rose-500/15 border-rose-400/30'
                          }`}
                        >
                          1. lépés – Helyes: {objEval.correctSelectedIds.length} · Hiányzó:{' '}
                          {objEval.missingIds.length} · Téves: {objEval.wrongSelectedIds.length}
                          {objEval.maxPoints > 0
                            ? ` (${objEval.earnedPoints} / ${objEval.maxPoints} pont)`
                            : ''}
                        </div>
                      )}
                    </div>

                    {objEval && (
                      <div className="space-y-2 pt-1 border-t border-white/10">
                        <p className="text-[11px] font-semibold text-[#cbd5e1]">
                          2. lépés – Mi a hiba szakmai oka?{' '}
                          <span className="text-[10px] font-normal text-[#94a3b8]">
                            ({isMultiDiag ? 'több válasz jelölhető' : 'egy válasz jelölhető'})
                          </span>
                        </p>

                        <div className="space-y-1.5">
                          {diagOptions.map((opt) => {
                            const selected = taskSession.errorDiagnosisIds.includes(opt.id);
                            return (
                              <label
                                key={opt.id}
                                className={`min-h-[44px] sm:min-h-[36px] flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                                  finalEval
                                    ? opt.isCorrect
                                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                                      : selected
                                        ? 'border-rose-400/50 bg-rose-500/15 text-rose-100'
                                        : 'border-white/10 bg-[#081e36]/60 text-[#94a3b8]'
                                    : selected
                                      ? 'border-[#2dd4bf] bg-[#14b8a6]/15 text-white cursor-pointer'
                                      : 'border-white/15 bg-[#081e36] text-[#e2e8f0] hover:border-[#2dd4bf]/60 cursor-pointer'
                                }`}
                              >
                                <input
                                  type={isMultiDiag ? 'checkbox' : 'radio'}
                                  name={`error-diag-${currentTask.id}`}
                                  disabled={finalEval !== null}
                                  checked={selected}
                                  onChange={() => {
                                    if (finalEval !== null) return;
                                    setTaskSession((prev) => ({
                                      ...prev,
                                      errorDiagnosisIds: isMultiDiag
                                        ? prev.errorDiagnosisIds.includes(opt.id)
                                          ? prev.errorDiagnosisIds.filter((x) => x !== opt.id)
                                          : [...prev.errorDiagnosisIds, opt.id]
                                        : [opt.id],
                                    }));
                                  }}
                                  className="accent-[#14b8a6] shrink-0"
                                />
                                <span className="break-words leading-snug">{opt.label}</span>
                              </label>
                            );
                          })}
                        </div>

                        {!finalEval ? (
                          <button
                            type="button"
                            onClick={handleSubmitErrorFinalStep}
                            className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                          >
                            <CheckCircle2 size={13} />
                            <span>Végleges értékelés</span>
                          </button>
                        ) : (
                          <div className="space-y-2">
                            <div
                              className={`text-xs rounded-md px-2.5 py-2 space-y-1 border ${
                                finalEval.isFullyCorrect
                                  ? 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30'
                                  : finalEval.earnedPoints > 0
                                    ? 'text-teal-100 bg-teal-500/15 border-teal-400/30'
                                    : 'text-rose-200 bg-rose-500/15 border-rose-400/30'
                              }`}
                            >
                              <p className="font-bold">
                                {finalEval.isFullyCorrect
                                  ? 'Hibátlan hibaazonosítás és diagnózis!'
                                  : finalEval.earnedPoints > 0
                                    ? `Részben helyes válasz (${finalEval.earnedPoints} / ${finalEval.maxPoints} pont)`
                                    : 'A hibaazonosítás és diagnózis még nem pontos.'}
                              </p>
                              <p className="text-[11px]">
                                Objektum: {finalEval.objectEval.earnedPoints} /{' '}
                                {finalEval.objectEval.maxPoints} pont · Diagnózis:{' '}
                                {finalEval.diagnosisEarnedPoints} / {finalEval.diagnosisMaxPoints}{' '}
                                pont · Összesen: {finalEval.earnedPoints} / {finalEval.maxPoints}{' '}
                                pont
                              </p>
                              <p className="text-[11px] text-[#e2e8f0] break-words">
                                Helyes diagnózis:{' '}
                                {diagOptions
                                  .filter((o) => o.isCorrect)
                                  .map((o) => o.label)
                                  .join(', ')}
                              </p>
                              {currentTask.explanation && (
                                <p className="text-[#e2e8f0] leading-relaxed break-words">
                                  {currentTask.explanation}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setTaskSession((prev) => ({
                                    ...prev,
                                    multiSelectedIds: [],
                                    errorObjectEval: null,
                                    errorDiagnosisIds: [],
                                    errorFinalEval: null,
                                  }))
                                }
                                className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                              >
                                <RotateCcw size={12} />
                                <span>Újrapróbálás</span>
                              </button>
                              <button
                                type="button"
                                onClick={goNextTask}
                                className="min-h-[44px] sm:min-h-[36px] inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                              >
                                <span>{isLast ? 'Összegzés' : 'Következő feladat'}</span>
                                <ChevronRight size={12} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              if (isSequence) {
                const itemsById = new Map(
                  (currentTask.sequenceItems ?? []).map((item) => [item.id, item]),
                );
                const orderedItems = taskSession.sequenceOrderIds
                  .map((id) => itemsById.get(id))
                  .filter((item): item is NonNullable<typeof item> => Boolean(item));
                const seqEval = taskSession.sequenceEvaluation;

                return (
                  <div className="rounded-lg bg-[#051424]/80 border border-white/10 px-3 py-2 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        {currentTask.title && (
                          <p className="text-[11px] font-extrabold text-[#5eead4]">
                            {currentTask.title}
                          </p>
                        )}
                        <p className="text-xs font-bold text-white leading-relaxed">
                          {currentTask.prompt}
                        </p>
                      </div>
                      {typeof currentTask.points === 'number' && currentTask.points > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-[#e2e8f0] shrink-0">
                          {currentTask.points} pont
                        </span>
                      )}
                    </div>

                    <ul className="space-y-1.5">
                      {orderedItems.map((item, idx) => (
                        <li
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-[#081e36] px-2.5 py-1.5"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-white leading-snug break-words">
                              {idx + 1}. {item.label}
                            </p>
                            {item.description && (
                              <p className="text-[11px] text-[#94a3b8] leading-snug break-words">
                                {item.description}
                              </p>
                            )}
                          </div>
                          {!seqEval && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                aria-label={`Lépés feljebb (${item.label})`}
                                disabled={idx === 0}
                                onClick={() => handleMoveStudentSequenceItem(item.id, 'up')}
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-white/15 bg-[#051424] text-slate-200 hover:border-[#2dd4bf]/60 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp size={14} />
                              </button>
                              <button
                                type="button"
                                aria-label={`Lépés lejjebb (${item.label})`}
                                disabled={idx === orderedItems.length - 1}
                                onClick={() => handleMoveStudentSequenceItem(item.id, 'down')}
                                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-md border border-white/15 bg-[#051424] text-slate-200 hover:border-[#2dd4bf]/60 disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown size={14} />
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>

                    {!seqEval ? (
                      <button
                        type="button"
                        disabled={orderedItems.length < 2}
                        onClick={handleSubmitExecutionSequenceTask}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] disabled:opacity-40 cursor-pointer"
                      >
                        <CheckCircle2 size={13} />
                        <span>Ellenőrzés</span>
                      </button>
                    ) : (
                      <div className="space-y-2">
                        <div
                          className={`text-xs rounded-md px-2.5 py-1.5 space-y-1 border ${
                            seqEval.isCorrect
                              ? 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30'
                              : seqEval.earnedPoints > 0
                                ? 'text-teal-100 bg-teal-500/15 border-teal-400/30'
                                : 'text-rose-200 bg-rose-500/15 border-rose-400/30'
                          }`}
                        >
                          <p className="font-bold">
                            {seqEval.isCorrect
                              ? 'Helyes kivitelezési sorrend!'
                              : seqEval.earnedPoints > 0
                                ? `Részben helyes sorrend (${seqEval.earnedPoints} / ${seqEval.maxPoints} pont)`
                                : 'A sorrend még nem pontos.'}
                          </p>
                          <p className="text-[11px]">
                            Helyes pozíciók: {seqEval.correctPositions} / {seqEval.totalItems}
                            {seqEval.maxPoints > 0
                              ? ` · Elért pont: ${seqEval.earnedPoints} / ${seqEval.maxPoints}`
                              : ''}
                          </p>
                          {currentTask.explanation && (
                            <p className="text-[#e2e8f0] leading-relaxed">
                              {currentTask.explanation}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setTaskSession((prev) => ({
                                ...prev,
                                sequenceOrderIds: createShuffledSequenceOrder(
                                  currentTask.sequenceItems ?? [],
                                  currentTask.id,
                                ),
                                sequenceEvaluation: null,
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                          >
                            <RotateCcw size={12} />
                            <span>Újrapróbálás</span>
                          </button>
                          <button
                            type="button"
                            onClick={goNextTask}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                          >
                            <span>{isLast ? 'Összegzés' : 'Következő feladat'}</span>
                            <ChevronRight size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              if (isMulti) {
                const expectedCount = (currentTask.targetObjectIds ?? []).length;
                const evalRes = taskSession.multiEvaluation;

                return (
                  <div className="rounded-lg bg-[#051424]/80 border border-white/10 px-3 py-2 space-y-2">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        {currentTask.title && (
                          <p className="text-[11px] font-extrabold text-[#5eead4]">
                            {currentTask.title}
                          </p>
                        )}
                        <p className="text-xs font-bold text-white leading-relaxed">
                          {currentTask.prompt}
                        </p>
                      </div>
                      {typeof currentTask.points === 'number' && currentTask.points > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-[#e2e8f0] shrink-0">
                          {currentTask.points} pont
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#cbd5e1] font-semibold">
                        Kijelölve: {taskSession.multiSelectedIds.length} / {expectedCount} elem
                      </span>
                      {!evalRes && taskSession.multiSelectedIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTaskSession((prev) => ({ ...prev, multiSelectedIds: [] }))
                          }
                          className="text-[10px] text-[#94a3b8] hover:text-white underline cursor-pointer"
                        >
                          Kijelölés törlése
                        </button>
                      )}
                    </div>

                    {!evalRes ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={taskSession.multiSelectedIds.length === 0}
                          onClick={handleSubmitMultiObjectTask}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <CheckCircle2 size={12} />
                          <span>Ellenőrzés</span>
                        </button>
                        <span className="text-[10px] text-[#94a3b8]">
                          Kattints vagy koppints több elemre; ismételt kattintással visszavonhatod.
                        </span>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div
                          className={`text-xs rounded-md px-2.5 py-1.5 space-y-1 border ${
                            evalRes.isExactMatch
                              ? 'text-emerald-200 bg-emerald-500/15 border-emerald-400/30'
                              : evalRes.earnedPoints > 0
                                ? 'text-teal-100 bg-teal-500/15 border-teal-400/30'
                                : 'text-rose-200 bg-rose-500/15 border-rose-400/30'
                          }`}
                        >
                          <p className="font-bold">
                            {evalRes.isExactMatch
                              ? 'Minden helyes elemet megtaláltál!'
                              : evalRes.earnedPoints > 0
                                ? `Részben helyes válasz (${evalRes.earnedPoints} / ${evalRes.maxPoints} pont)`
                                : 'A kijelölés nem pontos.'}
                          </p>
                          <p className="text-[11px]">
                            Helyes: {evalRes.correctSelectedIds.length} · Hiányzó:{' '}
                            {evalRes.missingIds.length} · Téves: {evalRes.wrongSelectedIds.length}
                          </p>
                          {currentTask.explanation && (
                            <p className="text-[#e2e8f0] leading-relaxed">
                              {currentTask.explanation}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setTaskSession((prev) => ({
                                ...prev,
                                multiSelectedIds: [],
                                multiEvaluation: null,
                              }))
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
                          >
                            <RotateCcw size={12} />
                            <span>Újrapróbálás</span>
                          </button>
                          <button
                            type="button"
                            onClick={goNextTask}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                          >
                            <span>{isLast ? 'Összegzés' : 'Következő feladat'}</span>
                            <ChevronRight size={12} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div className="rounded-lg bg-[#051424]/80 border border-white/10 px-3 py-2 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      {currentTask.title && (
                        <p className="text-[11px] font-extrabold text-[#5eead4]">
                          {currentTask.title}
                        </p>
                      )}
                      <p className="text-xs font-bold text-white leading-relaxed">
                        {currentTask.prompt}
                      </p>
                    </div>
                    {typeof currentTask.points === 'number' && currentTask.points > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-[#e2e8f0] shrink-0">
                        {currentTask.points} pont
                      </span>
                    )}
                  </div>

                  {!taskSession.lastOutcome && (
                    <p className="text-[11px] text-[#94a3b8]">
                      Kattints vagy koppints a megfelelő elemre a 3D modellen!
                    </p>
                  )}

                  {taskSession.lastOutcome === 'incorrect' && (
                    <p className="text-xs font-semibold text-rose-300 bg-rose-500/15 border border-rose-400/30 rounded-md px-2.5 py-1.5">
                      Ez nem a keresett szerkezeti elem. Próbáld újra!
                    </p>
                  )}

                  {isSolved && (
                    <div className="space-y-2">
                      <div className="text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-400/30 rounded-md px-2.5 py-1.5 space-y-1">
                        <p className="font-bold inline-flex items-center gap-1">
                          <CheckCircle2 size={13} />
                          <span>Helyes válasz!</span>
                        </p>
                        {currentTask.explanation && (
                          <p className="text-[#e2e8f0] leading-relaxed">
                            {currentTask.explanation}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={goNextTask}
                        className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-[11px] font-bold bg-[#14b8a6] text-[#051a2e] hover:bg-[#2dd4bf] cursor-pointer"
                      >
                        <span>{isLast ? 'Összegzés' : 'Következő feladat'}</span>
                        <ChevronRight size={12} />
                      </button>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      )}

      {hasRequestedLoad && !loadError && !isLoading && savedViews.length > 0 && (
        <div
          role="region"
          aria-label="Oktatási nézetek"
          className="px-3 py-2.5 bg-[#0b2a4a]/90 border-t border-[#14b8a6]/25 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#ddd6fe]">
              <Camera size={13} className="text-[#a78bfa] shrink-0" />
              <span>Oktatási nézetek</span>
              {canApplyExplode && activeView?.explodeConfig?.enabled && (
                <span className="px-1.5 py-0.5 rounded bg-[#8b5cf6]/25 text-[10px] text-[#ddd6fe]">
                  Robbantott ({Math.round(activeView.explodeConfig.factor * 100)}%)
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Előző nézet"
                onClick={() => {
                  const prevIdx =
                    activeViewIndex === null
                      ? savedViews.length - 1
                      : (activeViewIndex - 1 + savedViews.length) % savedViews.length;
                  selectEducationalView(prevIdx);
                }}
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
              >
                <ChevronLeft size={12} />
                <span>Előző</span>
              </button>
              <button
                type="button"
                aria-label="Következő nézet"
                onClick={() => {
                  const nextIdx =
                    activeViewIndex === null ? 0 : (activeViewIndex + 1) % savedViews.length;
                  selectEducationalView(nextIdx);
                }}
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[11px] font-bold bg-[#081e36] text-slate-200 border border-white/15 hover:border-[#2dd4bf]/60 cursor-pointer"
              >
                <span>Következő</span>
                <ChevronRight size={12} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {savedViews.map((view, idx) => {
              const isActive = activeViewIndex === idx;
              return (
                <button
                  key={view.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => selectEducationalView(idx)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[#8b5cf6] text-white border-[#a78bfa]'
                      : 'bg-[#081e36] text-slate-200 border-white/15 hover:border-[#8b5cf6]/60'
                  }`}
                >
                  {idx + 1}. {view.name}
                </button>
              );
            })}
          </div>

          {activeView?.description && (
            <p className="text-xs leading-relaxed text-[#e2e8f0] bg-[#051424]/70 rounded-lg px-3 py-2 border border-white/10">
              {activeView.description}
            </p>
          )}
        </div>
      )}

      {description?.trim() && (
        <figcaption className="px-4 py-2.5 text-xs leading-relaxed text-[#cbd5e1] bg-[#0b2a4a]/70 border-t border-[#14b8a6]/20">
          {description.trim()}
        </figcaption>
      )}
    </figure>
  );
}
