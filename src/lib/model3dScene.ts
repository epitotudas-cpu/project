export type Model3DUnit = 'mm' | 'cm' | 'm';

export type Model3DPrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane';

export type Model3DObjectPreset = 'cube' | 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane';

export type Model3DTransformMode = 'translate' | 'rotate' | 'scale';

export type Model3DMaterialType = 'standard' | 'metal';

export type Model3DExplodeDirection = 'x' | 'y' | 'z' | 'radial';

export interface Model3DExplodeConfig {
  enabled: boolean;
  factor: number;
  direction: Model3DExplodeDirection;
  distanceMeters: number;
  customOffsets?: Record<string, Model3DVec3>;
}

export const DEFAULT_EXPLODE_CONFIG: Model3DExplodeConfig = {
  enabled: false,
  factor: 0,
  direction: 'y',
  distanceMeters: 2,
};

export type Model3DClippingAxis = 'x' | 'y' | 'z';

export interface Model3DClippingPlaneConfig {
  id: string;
  name: string;
  axis: Model3DClippingAxis;
  /** Metszetsík pozíciója méterben (m). */
  position: number;
  inverted: boolean;
  enabled: boolean;
}

export const MAX_CLIPPING_PLANES = 6;

export interface Model3DCameraPose {
  position: Model3DVec3;
  target: Model3DVec3;
}

export interface Model3DEducationalView {
  id: string;
  name: string;
  description?: string;
  order: number;
  camera: Model3DCameraPose;
  explodeConfig?: Model3DExplodeConfig;
  clippingPlanes?: Model3DClippingPlaneConfig[];
}

export const MAX_EDUCATIONAL_VIEWS = 20;

export interface Model3DAnimationObjectState {
  position?: Model3DVec3;
  rotation?: Model3DVec3;
  scale?: Model3DVec3;
  visible?: boolean;
}

export interface Model3DAnimationStep {
  id: string;
  title: string;
  description?: string;
  order: number;
  durationMs: number;
  camera?: Model3DCameraPose;
  objectStates?: Record<string, Model3DAnimationObjectState>;
  clippingPlanes?: Model3DClippingPlaneConfig[];
}

export type Model3DInteractiveTaskType =
  | 'object_recognition'
  | 'multi_object_recognition'
  | 'execution_sequence'
  | 'error_identification'
  | 'process_decision';

export interface Model3DDecisionOption {
  id: string;
  label: string;
  isCorrect: boolean;
  feedback?: string;
}

export const MIN_DECISION_OPTIONS = 2;
export const MAX_DECISION_OPTIONS = 6;

export type Model3DErrorCategory = 'structural' | 'execution' | 'safety' | 'material';

export interface Model3DErrorDiagnosisOption {
  id: string;
  label: string;
  isCorrect: boolean;
}

export const MIN_ERROR_DIAGNOSIS_OPTIONS = 2;
export const MAX_ERROR_DIAGNOSIS_OPTIONS = 8;

export interface Model3DSequenceItem {
  id: string;
  label: string;
  description?: string;
  animationStepId?: string;
}

export const MIN_SEQUENCE_ITEMS = 2;
export const MAX_SEQUENCE_ITEMS = 15;

export interface Model3DInteractiveTask {
  id: string;
  type: Model3DInteractiveTaskType;
  title?: string;
  prompt: string;
  targetObjectId: string;
  targetObjectIds?: string[];
  sequenceItems?: Model3DSequenceItem[];
  errorCategory?: Model3DErrorCategory;
  diagnosisOptions?: Model3DErrorDiagnosisOption[];
  decisionOptions?: Model3DDecisionOption[];
  viewId?: string;
  animationStepId?: string;
  allowPartialCredit?: boolean;
  explanation?: string;
  points?: number;
  active: boolean;
  order: number;
}

export const MAX_INTERACTIVE_TASKS = 50;

export const MAX_ANIMATION_STEPS = 50;
export const DEFAULT_ANIMATION_STEP_DURATION_MS = 1200;
export const MIN_ANIMATION_STEP_DURATION_MS = 100;
export const MAX_ANIMATION_STEP_DURATION_MS = 30000;

export interface Model3DVec3 {
  x: number;
  y: number;
  z: number;
}

export interface Model3DDimensions {
  width: number;
  height: number;
  depth: number;
}

export interface Model3DMaterialSpec {
  color: string;
  materialType?: Model3DMaterialType;
  metalness: number;
  roughness: number;
  opacity: number;
  transparent: boolean;
}

export const DEFAULT_MATERIAL_SPEC: Model3DMaterialSpec = {
  color: '#8B9AAF',
  materialType: 'standard',
  roughness: 0.65,
  metalness: 0,
  opacity: 1,
  transparent: false,
};

/**
 * 3D objektum belső adatmodellje.
 * - `dimensions` és `position`: méterben (m) tárolva.
 * - `rotation`: radiánban tárolva (a felületen fokban jeleníthető meg).
 * - `scale`: dimenziómentes szorzó (>= MIN_GEOMETRY_SIZE_METERS).
 */
export interface Model3DLayer {
  id: string;
  name: string;
  order: number;
  color: string;
  visible: boolean;
  locked: boolean;
}

export interface Model3DSceneObject {
  id: string;
  name: string;
  primitiveType: Model3DPrimitiveType;
  dimensions: Model3DDimensions;
  position: Model3DVec3;
  rotation: Model3DVec3;
  scale: Model3DVec3;
  material: Model3DMaterialSpec;
  visible: boolean;
  locked: boolean;
  groupId: string | null;
  layerId?: string | null;
}

export interface Model3DSceneGroup {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  objectIds?: string[];
}

export interface Model3DSceneSettings {
  showGrid: boolean;
  showAxes: boolean;
  gridSizeMeters: number;
  gridDivisions: number;
}

export const WHOLE_EXTERNAL_MODEL_ID = '__WHOLE_EXTERNAL_MODEL__';

export interface Model3DExternalNodeOverride {
  position: Model3DVec3;
  rotation: Model3DVec3;
  scale: Model3DVec3;
  visible: boolean;
}

export interface Model3DSceneProject {
  version: 1;
  unit: Model3DUnit;
  objects: Model3DSceneObject[];
  groups: Model3DSceneGroup[];
  layers?: Model3DLayer[];
  explodeConfig?: Model3DExplodeConfig;
  clippingPlanes?: Model3DClippingPlaneConfig[];
  educationalViews?: Model3DEducationalView[];
  animationSteps?: Model3DAnimationStep[];
  interactiveTasks?: Model3DInteractiveTask[];
  externalObjectIds?: string[];
  externalNodeOverrides?: Record<string, Model3DExternalNodeOverride>;
  settings: Model3DSceneSettings;
}

export const MAX_SCENE_OBJECTS = 100;
export const MIN_GEOMETRY_SIZE_METERS = 0.001;

export const UNIT_TO_METERS: Record<Model3DUnit, number> = {
  mm: 0.001,
  cm: 0.01,
  m: 1,
};

const VALID_PRIMITIVES = new Set<Model3DPrimitiveType>([
  'box',
  'sphere',
  'cylinder',
  'cone',
  'plane',
]);

const VALID_UNITS = new Set<Model3DUnit>(['mm', 'cm', 'm']);
const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHexColor(raw: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = trimmed.match(HEX_COLOR_RE);
  if (!match) return null;
  const hex = match[1];
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toUpperCase();
  }
  return `#${hex.toUpperCase()}`;
}

export function toMeters(value: number, unit: Model3DUnit): number {
  return value * UNIT_TO_METERS[unit];
}

export function fromMeters(meters: number, unit: Model3DUnit): number {
  const factor = UNIT_TO_METERS[unit];
  const raw = meters / factor;
  return Math.round(raw * 1000) / 1000;
}

export function degreesToRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radiansToDegrees(rad: number): number {
  return Math.round(((rad * 180) / Math.PI) * 100) / 100;
}

export function updateObjectPositionField(
  obj: Model3DSceneObject,
  axis: keyof Model3DVec3,
  displayValue: number,
  unit: Model3DUnit,
): Model3DSceneObject | null {
  if (obj.locked || !Number.isFinite(displayValue)) return null;
  const meters = toMeters(displayValue, unit);
  if (!Number.isFinite(meters)) return null;
  return {
    ...obj,
    position: {
      ...obj.position,
      [axis]: meters,
    },
  };
}

export function updateObjectRotationField(
  obj: Model3DSceneObject,
  axis: keyof Model3DVec3,
  degreesValue: number,
): Model3DSceneObject | null {
  if (obj.locked || !Number.isFinite(degreesValue)) return null;
  const rad = degreesToRadians(degreesValue);
  if (!Number.isFinite(rad)) return null;
  return {
    ...obj,
    rotation: {
      ...obj.rotation,
      [axis]: rad,
    },
  };
}

export function updateObjectScaleField(
  obj: Model3DSceneObject,
  axis: keyof Model3DVec3,
  scaleValue: number,
): Model3DSceneObject | null {
  if (obj.locked || !Number.isFinite(scaleValue) || scaleValue < MIN_GEOMETRY_SIZE_METERS) {
    return null;
  }
  return {
    ...obj,
    scale: {
      ...obj.scale,
      [axis]: scaleValue,
    },
  };
}

export function applyObjectTransformMeters(
  obj: Model3DSceneObject,
  transform: {
    position: Model3DVec3;
    rotation: Model3DVec3;
    scale: Model3DVec3;
  },
): Model3DSceneObject {
  if (obj.locked) return obj;
  const safeNum = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);
  const safeScale = (v: number, fallback: number) =>
    Number.isFinite(v) ? Math.max(v, MIN_GEOMETRY_SIZE_METERS) : fallback;

  return {
    ...obj,
    position: {
      x: safeNum(transform.position.x, obj.position.x),
      y: safeNum(transform.position.y, obj.position.y),
      z: safeNum(transform.position.z, obj.position.z),
    },
    rotation: {
      x: safeNum(transform.rotation.x, obj.rotation.x),
      y: safeNum(transform.rotation.y, obj.rotation.y),
      z: safeNum(transform.rotation.z, obj.rotation.z),
    },
    scale: {
      x: safeScale(transform.scale.x, obj.scale.x),
      y: safeScale(transform.scale.y, obj.scale.y),
      z: safeScale(transform.scale.z, obj.scale.z),
    },
  };
}

export function updateObjectMaterialField(
  obj: Model3DSceneObject,
  updates: Partial<Model3DMaterialSpec>,
): Model3DSceneObject | null {
  let nextColor = obj.material.color;
  if (updates.color !== undefined) {
    const normalized = normalizeHexColor(updates.color);
    if (!normalized) return null;
    nextColor = normalized;
  }

  const nextMaterialType: Model3DMaterialType =
    updates.materialType ?? obj.material.materialType ?? 'standard';

  let nextMetalness = obj.material.metalness;
  if (updates.metalness !== undefined) {
    if (!isFiniteNumber(updates.metalness)) return null;
    nextMetalness = Math.max(0, Math.min(1, updates.metalness));
  } else if (updates.materialType === 'metal' && nextMetalness < 0.5) {
    nextMetalness = 0.85;
  } else if (updates.materialType === 'standard' && nextMetalness > 0.5) {
    nextMetalness = 0;
  }

  let nextRoughness = obj.material.roughness;
  if (updates.roughness !== undefined) {
    if (!isFiniteNumber(updates.roughness)) return null;
    nextRoughness = Math.max(0, Math.min(1, updates.roughness));
  }

  let nextOpacity = obj.material.opacity;
  if (updates.opacity !== undefined) {
    if (!isFiniteNumber(updates.opacity)) return null;
    nextOpacity = Math.max(0, Math.min(1, updates.opacity));
  }

  return {
    ...obj,
    material: {
      color: nextColor,
      materialType: nextMaterialType,
      metalness: Math.round(nextMetalness * 100) / 100,
      roughness: Math.round(nextRoughness * 100) / 100,
      opacity: Math.round(nextOpacity * 100) / 100,
      transparent: nextOpacity < 1,
    },
  };
}

export function createEmptySceneProject(unit: Model3DUnit = 'cm'): Model3DSceneProject {
  return {
    version: 1,
    unit,
    objects: [],
    groups: [],
    settings: {
      showGrid: true,
      showAxes: true,
      gridSizeMeters: 10,
      gridDivisions: 20,
    },
  };
}

export function createDefaultSceneObject(
  preset: Model3DObjectPreset,
  index: number,
  existingCount = 0,
): Model3DSceneObject {
  const offsetIndex = existingCount;
  const xOffset = (offsetIndex % 5) * 1.4 - ((Math.min(offsetIndex, 4) * 1.4) / 2) * 0;
  const zOffset = Math.floor(offsetIndex / 5) * 1.4;
  const id = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  switch (preset) {
    case 'cube':
      return {
        id,
        name: `Kocka #${index}`,
        primitiveType: 'box',
        dimensions: { width: 1, height: 1, depth: 1 },
        position: { x: xOffset, y: 0.5, z: zOffset },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        material: {
          color: '#14b8a6',
          metalness: 0.15,
          roughness: 0.55,
          opacity: 1,
          transparent: false,
        },
        visible: true,
        locked: false,
        groupId: null,
      };
    case 'box':
      return {
        id,
        name: `Téglatest #${index}`,
        primitiveType: 'box',
        dimensions: { width: 1.6, height: 0.8, depth: 0.6 },
        position: { x: xOffset, y: 0.4, z: zOffset },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        material: {
          color: '#38bdf8',
          metalness: 0.1,
          roughness: 0.65,
          opacity: 1,
          transparent: false,
        },
        visible: true,
        locked: false,
        groupId: null,
      };
    case 'sphere':
      return {
        id,
        name: `Gömb #${index}`,
        primitiveType: 'sphere',
        dimensions: { width: 1, height: 1, depth: 1 },
        position: { x: xOffset, y: 0.5, z: zOffset },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        material: {
          color: '#3b82f6',
          metalness: 0.2,
          roughness: 0.4,
          opacity: 1,
          transparent: false,
        },
        visible: true,
        locked: false,
        groupId: null,
      };
    case 'cylinder':
      return {
        id,
        name: `Henger #${index}`,
        primitiveType: 'cylinder',
        dimensions: { width: 0.7, height: 1.4, depth: 0.7 },
        position: { x: xOffset, y: 0.7, z: zOffset },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        material: {
          color: '#f59e0b',
          metalness: 0.25,
          roughness: 0.45,
          opacity: 1,
          transparent: false,
        },
        visible: true,
        locked: false,
        groupId: null,
      };
    case 'cone':
      return {
        id,
        name: `Kúp #${index}`,
        primitiveType: 'cone',
        dimensions: { width: 0.9, height: 1.3, depth: 0.9 },
        position: { x: xOffset, y: 0.65, z: zOffset },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        material: {
          color: '#a855f7',
          metalness: 0.15,
          roughness: 0.5,
          opacity: 1,
          transparent: false,
        },
        visible: true,
        locked: false,
        groupId: null,
      };
    case 'plane':
      return {
        id,
        name: `Sík #${index}`,
        primitiveType: 'plane',
        dimensions: { width: 2.4, height: 0.01, depth: 2.4 },
        position: { x: xOffset, y: 0.01, z: zOffset },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        material: {
          color: '#94a3b8',
          metalness: 0.05,
          roughness: 0.85,
          opacity: 1,
          transparent: false,
        },
        visible: true,
        locked: false,
        groupId: null,
      };
  }
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isValidVec3(raw: unknown, minValue?: number): raw is Model3DVec3 {
  if (!raw || typeof raw !== 'object') return false;
  const v = raw as Record<string, unknown>;
  if (!isFiniteNumber(v.x) || !isFiniteNumber(v.y) || !isFiniteNumber(v.z)) return false;
  if (typeof minValue === 'number') {
    return v.x >= minValue && v.y >= minValue && v.z >= minValue;
  }
  return true;
}

export function validateSceneObject(
  raw: unknown,
): { ok: true; value: Model3DSceneObject } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Érvénytelen 3D objektum adat.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || !obj.id.trim()) {
    return { ok: false, error: 'Hiányzó objektumazonosító.' };
  }
  if (typeof obj.name !== 'string' || !obj.name.trim()) {
    return { ok: false, error: 'Hiányzó objektumnév.' };
  }
  if (!VALID_PRIMITIVES.has(obj.primitiveType as Model3DPrimitiveType)) {
    return { ok: false, error: `Ismeretlen primitívtípus: ${String(obj.primitiveType)}` };
  }

  const dims = obj.dimensions as Record<string, unknown> | undefined;
  if (
    !dims ||
    !isFiniteNumber(dims.width) ||
    !isFiniteNumber(dims.height) ||
    !isFiniteNumber(dims.depth) ||
    dims.width < MIN_GEOMETRY_SIZE_METERS ||
    dims.height < MIN_GEOMETRY_SIZE_METERS ||
    dims.depth < MIN_GEOMETRY_SIZE_METERS
  ) {
    return {
      ok: false,
      error: `Érvénytelen méretek (minimum ${MIN_GEOMETRY_SIZE_METERS} m szükséges).`,
    };
  }

  if (!isValidVec3(obj.position)) {
    return { ok: false, error: 'Érvénytelen pozíciókoordináták.' };
  }
  if (!isValidVec3(obj.rotation)) {
    return { ok: false, error: 'Érvénytelen forgatási értékek.' };
  }
  if (!isValidVec3(obj.scale, MIN_GEOMETRY_SIZE_METERS)) {
    return { ok: false, error: 'Érvénytelen skálázási értékek.' };
  }

  const rawMat = obj.material as Record<string, unknown> | undefined;
  let validatedMaterial: Model3DMaterialSpec;

  if (rawMat === undefined || rawMat === null) {
    validatedMaterial = { ...DEFAULT_MATERIAL_SPEC };
  } else if (typeof rawMat !== 'object') {
    return { ok: false, error: 'Érvénytelen anyagbeállítások.' };
  } else {
    const normalizedColor =
      typeof rawMat.color === 'string' ? normalizeHexColor(rawMat.color) : null;
    if (!normalizedColor) {
      return { ok: false, error: 'Érvénytelen HEX színkód az anyagbeállításban.' };
    }
    const roughness = rawMat.roughness ?? DEFAULT_MATERIAL_SPEC.roughness;
    const metalness = rawMat.metalness ?? DEFAULT_MATERIAL_SPEC.metalness;
    const opacity = rawMat.opacity ?? DEFAULT_MATERIAL_SPEC.opacity;
    if (
      !isFiniteNumber(metalness) ||
      metalness < 0 ||
      metalness > 1 ||
      !isFiniteNumber(roughness) ||
      roughness < 0 ||
      roughness > 1 ||
      !isFiniteNumber(opacity) ||
      opacity < 0 ||
      opacity > 1
    ) {
      return { ok: false, error: 'Érvénytelen anyagbeállítások.' };
    }
    const materialType: Model3DMaterialType =
      rawMat.materialType === 'metal' ? 'metal' : 'standard';
    validatedMaterial = {
      color: normalizedColor,
      materialType,
      metalness,
      roughness,
      opacity,
      transparent: opacity < 1 || Boolean(rawMat.transparent),
    };
  }

  return {
    ok: true,
    value: {
      id: obj.id.trim(),
      name: obj.name.trim(),
      primitiveType: obj.primitiveType as Model3DPrimitiveType,
      dimensions: {
        width: dims.width,
        height: dims.height,
        depth: dims.depth,
      },
      position: { ...obj.position },
      rotation: { ...obj.rotation },
      scale: { ...obj.scale },
      material: validatedMaterial,
      visible: obj.visible !== false,
      locked: Boolean(obj.locked),
      groupId: typeof obj.groupId === 'string' && obj.groupId.trim() ? obj.groupId.trim() : null,
    },
  };
}

export function validateSceneProject(
  raw: unknown,
): { ok: true; value: Model3DSceneProject } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Érvénytelen 3D projekt struktúra.' };
  }
  const proj = raw as Record<string, unknown>;
  if (proj.version !== 1) {
    return { ok: false, error: 'Nem támogatott 3D projekt verzió.' };
  }
  if (!VALID_UNITS.has(proj.unit as Model3DUnit)) {
    return { ok: false, error: 'Érvénytelen mértékegység.' };
  }
  if (!Array.isArray(proj.objects)) {
    return { ok: false, error: 'Hiányzó objektumlista.' };
  }
  if (proj.objects.length > MAX_SCENE_OBJECTS) {
    return {
      ok: false,
      error: `Túl sok objektum (maximum ${MAX_SCENE_OBJECTS} engedélyezett).`,
    };
  }

  const objects: Model3DSceneObject[] = [];
  for (const item of proj.objects) {
    const res = validateSceneObject(item);
    if (!res.ok) return res;
    objects.push(res.value);
  }

  const groups: Model3DSceneGroup[] = Array.isArray(proj.groups)
    ? proj.groups
        .filter((g): g is Record<string, unknown> => Boolean(g) && typeof g === 'object')
        .map((g, idx) => ({
          id: typeof g.id === 'string' && g.id.trim() ? g.id.trim() : `grp-${idx + 1}`,
          name: typeof g.name === 'string' && g.name.trim() ? g.name.trim() : `Csoport ${idx + 1}`,
          visible: g.visible !== false,
          locked: Boolean(g.locked),
        }))
    : [];

  const rawSettings = (proj.settings && typeof proj.settings === 'object'
    ? proj.settings
    : {}) as Record<string, unknown>;

  return {
    ok: true,
    value: {
      version: 1,
      unit: proj.unit as Model3DUnit,
      objects,
      groups,
      settings: {
        showGrid: rawSettings.showGrid !== false,
        showAxes: rawSettings.showAxes !== false,
        gridSizeMeters:
          isFiniteNumber(rawSettings.gridSizeMeters) && rawSettings.gridSizeMeters >= 1
            ? rawSettings.gridSizeMeters
            : 10,
        gridDivisions:
          isFiniteNumber(rawSettings.gridDivisions) && rawSettings.gridDivisions >= 2
            ? Math.round(rawSettings.gridDivisions)
            : 20,
      },
    },
  };
}

export function parseSceneProjectJson(
  json: string,
): { ok: true; value: Model3DSceneProject } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(json);
    return validateSceneProject(parsed);
  } catch {
    return { ok: false, error: 'Hibás JSON formátum a 3D projektadatokban.' };
  }
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clampUnitInterval(v: unknown, fallback: number): number {
  const n = finiteOr(v, fallback);
  return Math.min(1, Math.max(0, n));
}

function sanitizeVec3(raw: unknown, fallback: Model3DVec3, minVal?: number): Model3DVec3 {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  let x = finiteOr(obj.x, fallback.x);
  let y = finiteOr(obj.y, fallback.y);
  let z = finiteOr(obj.z, fallback.z);
  if (typeof minVal === 'number') {
    x = Math.max(minVal, x);
    y = Math.max(minVal, y);
    z = Math.max(minVal, z);
  }
  return { x, y, z };
}

function sanitizeMaterialSpec(raw: unknown): Model3DMaterialSpec {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_MATERIAL_SPEC };
  }
  const m = raw as Record<string, unknown>;
  const color =
    (typeof m.color === 'string' ? normalizeHexColor(m.color) : null) ??
    DEFAULT_MATERIAL_SPEC.color;
  const materialType: Model3DMaterialType = m.materialType === 'metal' ? 'metal' : 'standard';
  const roughness = clampUnitInterval(m.roughness, DEFAULT_MATERIAL_SPEC.roughness);
  const metalness = clampUnitInterval(m.metalness, DEFAULT_MATERIAL_SPEC.metalness);
  const opacity = clampUnitInterval(m.opacity, DEFAULT_MATERIAL_SPEC.opacity);
  const transparent = opacity < 1 || Boolean(m.transparent);
  return {
    color,
    materialType,
    roughness,
    metalness,
    opacity,
    transparent,
  };
}

const VALID_EXPLODE_DIRECTIONS = new Set<Model3DExplodeDirection>([
  'x',
  'y',
  'z',
  'radial',
]);

function sanitizeExplodeConfig(
  raw: unknown,
  validObjectIds: Set<string>,
): Model3DExplodeConfig | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const direction: Model3DExplodeDirection = VALID_EXPLODE_DIRECTIONS.has(
    r.direction as Model3DExplodeDirection,
  )
    ? (r.direction as Model3DExplodeDirection)
    : DEFAULT_EXPLODE_CONFIG.direction;
  const factor = clampUnitInterval(r.factor, DEFAULT_EXPLODE_CONFIG.factor);
  const distanceMeters = Math.max(0, finiteOr(r.distanceMeters, DEFAULT_EXPLODE_CONFIG.distanceMeters));

  let customOffsets: Record<string, Model3DVec3> | undefined;
  if (r.customOffsets && typeof r.customOffsets === 'object' && !Array.isArray(r.customOffsets)) {
    const cleaned: Record<string, Model3DVec3> = {};
    for (const [objId, rawVec] of Object.entries(r.customOffsets as Record<string, unknown>)) {
      if (!validObjectIds.has(objId)) continue;
      if (!rawVec || typeof rawVec !== 'object' || Array.isArray(rawVec)) continue;
      const v = rawVec as Record<string, unknown>;
      if (!isFiniteNumber(v.x) || !isFiniteNumber(v.y) || !isFiniteNumber(v.z)) continue;
      cleaned[objId] = { x: v.x, y: v.y, z: v.z };
    }
    if (Object.keys(cleaned).length > 0) {
      customOffsets = cleaned;
    }
  }

  return {
    enabled: Boolean(r.enabled),
    factor,
    direction,
    distanceMeters,
    ...(customOffsets ? { customOffsets } : {}),
  };
}

export function computeExplodeOffsets(
  project: Pick<Model3DSceneProject, 'objects' | 'layers' | 'explodeConfig'>,
): Record<string, Model3DVec3> {
  const objects = Array.isArray(project.objects) ? project.objects : [];
  if (objects.length === 0) return {};

  const config = project.explodeConfig ?? DEFAULT_EXPLODE_CONFIG;
  const distance = Math.max(0, finiteOr(config.distanceMeters, DEFAULT_EXPLODE_CONFIG.distanceMeters));
  const direction: Model3DExplodeDirection = VALID_EXPLODE_DIRECTIONS.has(config.direction)
    ? config.direction
    : 'y';
  const sortedLayers = Array.isArray(project.layers)
    ? [...project.layers].sort((a, b) => a.order - b.order)
    : [];
  const hasLayers = sortedLayers.length > 0;

  const layerIndexMap = new Map<string, number>();
  sortedLayers.forEach((l, idx) => layerIndexMap.set(l.id, idx));
  const hasUnlayered = objects.some((o) => !o.layerId || !layerIndexMap.has(o.layerId));
  const totalLayerSlots = sortedLayers.length + (hasUnlayered ? 1 : 0);

  let sumX = 0;
  let sumY = 0;
  let sumZ = 0;
  for (const o of objects) {
    sumX += o.position.x;
    sumY += o.position.y;
    sumZ += o.position.z;
  }
  const cx = sumX / objects.length;
  const cy = sumY / objects.length;
  const cz = sumZ / objects.length;

  const layerCentroids = new Map<string, Model3DVec3>();
  if (hasLayers && direction === 'radial') {
    for (const layer of sortedLayers) {
      const members = objects.filter((o) => o.layerId === layer.id);
      if (members.length === 0) continue;
      let lx = 0;
      let ly = 0;
      let lz = 0;
      for (const m of members) {
        lx += m.position.x;
        ly += m.position.y;
        lz += m.position.z;
      }
      layerCentroids.set(layer.id, {
        x: lx / members.length,
        y: ly / members.length,
        z: lz / members.length,
      });
    }
  }

  const result: Record<string, Model3DVec3> = {};
  objects.forEach((obj, objIdx) => {
    const custom = config.customOffsets?.[obj.id];
    const cxOff = custom && isFiniteNumber(custom.x) ? custom.x : 0;
    const cyOff = custom && isFiniteNumber(custom.y) ? custom.y : 0;
    const czOff = custom && isFiniteNumber(custom.z) ? custom.z : 0;

    let bx = 0;
    let by = 0;
    let bz = 0;

    if (direction === 'radial') {
      const refPos =
        obj.layerId && layerCentroids.has(obj.layerId)
          ? layerCentroids.get(obj.layerId)!
          : obj.position;
      const dx = refPos.x - cx;
      const dy = refPos.y - cy;
      const dz = refPos.z - cz;
      const len = Math.hypot(dx, dy, dz);
      if (len > 1e-5) {
        bx = (dx / len) * distance;
        by = (dy / len) * distance;
        bz = (dz / len) * distance;
      } else {
        const slotIdx =
          obj.layerId && layerIndexMap.has(obj.layerId)
            ? layerIndexMap.get(obj.layerId)!
            : objIdx;
        const total = hasLayers ? Math.max(totalLayerSlots, 1) : Math.max(objects.length, 1);
        const angle = (slotIdx * 2 * Math.PI) / total;
        const rx = Math.cos(angle);
        const ry = 0.35;
        const rz = Math.sin(angle);
        const rLen = Math.hypot(rx, ry, rz);
        bx = (rx / rLen) * distance;
        by = (ry / rLen) * distance;
        bz = (rz / rLen) * distance;
      }
    } else {
      let slot = 0;
      if (hasLayers) {
        const layerIdx =
          obj.layerId && layerIndexMap.has(obj.layerId)
            ? layerIndexMap.get(obj.layerId)!
            : sortedLayers.length;
        slot = layerIdx - (totalLayerSlots - 1) / 2;
      } else {
        slot = objIdx - (objects.length - 1) / 2;
      }
      const offsetVal = slot * distance;
      if (direction === 'x') bx = offsetVal;
      else if (direction === 'y') by = offsetVal;
      else bz = offsetVal;
    }

    result[obj.id] = {
      x: bx + cxOff,
      y: by + cyOff,
      z: bz + czOff,
    };
  });

  return result;
}

export function getDisplayPosition(
  obj: Pick<Model3DSceneObject, 'position'>,
  explodeOffset: Model3DVec3 | undefined,
  effectiveFactor: number,
): Model3DVec3 {
  const factor = clampUnitInterval(effectiveFactor, 0);
  if (factor <= 0 || !explodeOffset) {
    return { ...obj.position };
  }
  return {
    x: obj.position.x + explodeOffset.x * factor,
    y: obj.position.y + explodeOffset.y * factor,
    z: obj.position.z + explodeOffset.z * factor,
  };
}

const VALID_CLIPPING_AXES = new Set<Model3DClippingAxis>(['x', 'y', 'z']);

export function sanitizeClippingPlanes(raw: unknown): Model3DClippingPlaneConfig[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const result: Model3DClippingPlaneConfig[] = [];
  for (let i = 0; i < raw.length && result.length < MAX_CLIPPING_PLANES; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `clip-${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const axis: Model3DClippingAxis = VALID_CLIPPING_AXES.has(r.axis as Model3DClippingAxis)
      ? (r.axis as Model3DClippingAxis)
      : 'y';
    result.push({
      id,
      name:
        typeof r.name === 'string' && r.name.trim()
          ? r.name.trim()
          : `Metszet #${result.length + 1}`,
      axis,
      position: finiteOr(r.position, 0),
      inverted: Boolean(r.inverted),
      enabled: r.enabled !== false,
    });
  }
  return result.length > 0 ? result : undefined;
}

export function createClippingPlaneConfig(
  existingCount: number,
  axis: Model3DClippingAxis = 'y',
  rawName?: string,
): Model3DClippingPlaneConfig {
  const trimmed = typeof rawName === 'string' ? rawName.trim() : '';
  return {
    id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed || `Metszet #${existingCount + 1}`,
    axis,
    position: 0,
    inverted: false,
    enabled: true,
  };
}

export function renameClippingPlane(
  planes: Model3DClippingPlaneConfig[],
  planeId: string,
  rawName: string,
): Model3DClippingPlaneConfig[] | null {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  if (!planes.some((p) => p.id === planeId)) return null;
  return planes.map((p) => (p.id === planeId ? { ...p, name: trimmed } : p));
}

export function updateClippingPlane(
  planes: Model3DClippingPlaneConfig[],
  planeId: string,
  patch: Partial<Pick<Model3DClippingPlaneConfig, 'axis' | 'position' | 'inverted' | 'enabled'>>,
): Model3DClippingPlaneConfig[] {
  return planes.map((p) => {
    if (p.id !== planeId) return p;
    const axis =
      patch.axis && VALID_CLIPPING_AXES.has(patch.axis) ? patch.axis : p.axis;
    const position =
      patch.position !== undefined && isFiniteNumber(patch.position)
        ? patch.position
        : p.position;
    return {
      ...p,
      axis,
      position,
      inverted: patch.inverted !== undefined ? Boolean(patch.inverted) : p.inverted,
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : p.enabled,
    };
  });
}

export function deleteClippingPlane(
  planes: Model3DClippingPlaneConfig[],
  planeId: string,
): Model3DClippingPlaneConfig[] {
  return planes.filter((p) => p.id !== planeId);
}

export function getClippingPlaneNormalAndConstant(
  cfg: Pick<Model3DClippingPlaneConfig, 'axis' | 'position' | 'inverted'>,
): { normal: Model3DVec3; constant: number } {
  const pos = finiteOr(cfg.position, 0);
  const sign = cfg.inverted ? 1 : -1;
  const constant = cfg.inverted ? -pos : pos;
  return {
    normal: {
      x: cfg.axis === 'x' ? sign : 0,
      y: cfg.axis === 'y' ? sign : 0,
      z: cfg.axis === 'z' ? sign : 0,
    },
    constant,
  };
}

export function sanitizeCameraPose(raw: unknown): Model3DCameraPose | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!isValidVec3(r.position) || !isValidVec3(r.target)) return null;
  return {
    position: { x: r.position.x, y: r.position.y, z: r.position.z },
    target: { x: r.target.x, y: r.target.y, z: r.target.z },
  };
}

export function applyCameraPoseOffset(
  pose: Model3DCameraPose,
  offset: Model3DVec3,
): Model3DCameraPose {
  const ox = finiteOr(offset.x, 0);
  const oy = finiteOr(offset.y, 0);
  const oz = finiteOr(offset.z, 0);
  return {
    position: {
      x: pose.position.x + ox,
      y: pose.position.y + oy,
      z: pose.position.z + oz,
    },
    target: {
      x: pose.target.x + ox,
      y: pose.target.y + oy,
      z: pose.target.z + oz,
    },
  };
}

export function sanitizeEducationalViews(
  raw: unknown,
  validObjectIds: Set<string>,
): Model3DEducationalView[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const collected: Model3DEducationalView[] = [];
  const sortedRaw = [...raw]
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v))
    .sort((a, b) => finiteOr(a.order, 0) - finiteOr(b.order, 0));

  for (let i = 0; i < sortedRaw.length && collected.length < MAX_EDUCATIONAL_VIEWS; i++) {
    const r = sortedRaw[i];
    const camera = sanitizeCameraPose(r.camera);
    if (!camera) continue;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `view-${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const description =
      typeof r.description === 'string' && r.description.trim()
        ? r.description.trim()
        : undefined;
    const explodeConfig = sanitizeExplodeConfig(r.explodeConfig, validObjectIds);
    const clippingPlanes = sanitizeClippingPlanes(r.clippingPlanes);

    collected.push({
      id,
      name:
        typeof r.name === 'string' && r.name.trim()
          ? r.name.trim()
          : `Nézet #${collected.length + 1}`,
      ...(description ? { description } : {}),
      order: collected.length,
      camera,
      ...(explodeConfig ? { explodeConfig } : {}),
      ...(clippingPlanes ? { clippingPlanes } : {}),
    });
  }

  return collected.length > 0 ? collected : undefined;
}

export function sanitizeAnimationSteps(
  raw: unknown,
  validObjectIds: Set<string>,
): Model3DAnimationStep[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const collected: Model3DAnimationStep[] = [];
  const sortedRaw = [...raw]
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v))
    .sort((a, b) => finiteOr(a.order, 0) - finiteOr(b.order, 0));

  for (let i = 0; i < sortedRaw.length && collected.length < MAX_ANIMATION_STEPS; i++) {
    const r = sortedRaw[i];
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `anim-step-${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const title =
      typeof r.title === 'string' && r.title.trim()
        ? r.title.trim()
        : `Lépés #${collected.length + 1}`;
    const description =
      typeof r.description === 'string' && r.description.trim()
        ? r.description.trim()
        : undefined;
    const rawDuration = finiteOr(r.durationMs, DEFAULT_ANIMATION_STEP_DURATION_MS);
    const durationMs = Math.max(
      MIN_ANIMATION_STEP_DURATION_MS,
      Math.min(MAX_ANIMATION_STEP_DURATION_MS, Math.round(rawDuration)),
    );
    const camera = sanitizeCameraPose(r.camera) ?? undefined;
    const clippingPlanes = sanitizeClippingPlanes(r.clippingPlanes);

    let sanitizedObjectStates: Record<string, Model3DAnimationObjectState> | undefined;
    if (r.objectStates && typeof r.objectStates === 'object' && !Array.isArray(r.objectStates)) {
      const nextStates: Record<string, Model3DAnimationObjectState> = {};
      for (const [objId, rawState] of Object.entries(r.objectStates as Record<string, unknown>)) {
        if (!validObjectIds.has(objId)) continue;
        if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) continue;
        const s = rawState as Record<string, unknown>;
        const state: Model3DAnimationObjectState = {};
        if (isValidVec3(s.position)) {
          state.position = { x: s.position.x, y: s.position.y, z: s.position.z };
        }
        if (isValidVec3(s.rotation)) {
          state.rotation = { x: s.rotation.x, y: s.rotation.y, z: s.rotation.z };
        }
        if (isValidVec3(s.scale)) {
          state.scale = {
            x: Math.max(MIN_GEOMETRY_SIZE_METERS, s.scale.x),
            y: Math.max(MIN_GEOMETRY_SIZE_METERS, s.scale.y),
            z: Math.max(MIN_GEOMETRY_SIZE_METERS, s.scale.z),
          };
        }
        if (typeof s.visible === 'boolean') {
          state.visible = s.visible;
        }
        if (
          state.position !== undefined ||
          state.rotation !== undefined ||
          state.scale !== undefined ||
          state.visible !== undefined
        ) {
          nextStates[objId] = state;
        }
      }
      if (Object.keys(nextStates).length > 0) {
        sanitizedObjectStates = nextStates;
      }
    }

    collected.push({
      id,
      title,
      ...(description ? { description } : {}),
      order: collected.length,
      durationMs,
      ...(camera ? { camera } : {}),
      ...(sanitizedObjectStates ? { objectStates: sanitizedObjectStates } : {}),
      ...(clippingPlanes ? { clippingPlanes } : {}),
    });
  }

  return collected.length > 0 ? collected : undefined;
}

export function createAnimationStep(
  existingSteps: Model3DAnimationStep[],
  opts?: {
    title?: string;
    description?: string;
    durationMs?: number;
    camera?: Model3DCameraPose;
    objectStates?: Record<string, Model3DAnimationObjectState>;
    clippingPlanes?: Model3DClippingPlaneConfig[];
  },
): Model3DAnimationStep | null {
  if (existingSteps.length >= MAX_ANIMATION_STEPS) return null;
  const order = existingSteps.length;
  const title = opts?.title?.trim() || `Lépés #${order + 1}`;
  const description = opts?.description?.trim() || undefined;
  const rawDuration = finiteOr(opts?.durationMs, DEFAULT_ANIMATION_STEP_DURATION_MS);
  const durationMs = Math.max(
    MIN_ANIMATION_STEP_DURATION_MS,
    Math.min(MAX_ANIMATION_STEP_DURATION_MS, Math.round(rawDuration)),
  );
  const camera = opts?.camera ? sanitizeCameraPose(opts.camera) ?? undefined : undefined;
  const clippingPlanes = opts?.clippingPlanes ? sanitizeClippingPlanes(opts.clippingPlanes) : undefined;
  const id = `anim-step-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  return {
    id,
    title,
    ...(description ? { description } : {}),
    order,
    durationMs,
    ...(camera ? { camera } : {}),
    ...(opts?.objectStates && Object.keys(opts.objectStates).length > 0
      ? { objectStates: opts.objectStates }
      : {}),
    ...(clippingPlanes ? { clippingPlanes } : {}),
  };
}

export function updateAnimationStep(
  steps: Model3DAnimationStep[],
  stepId: string,
  patch: Partial<Omit<Model3DAnimationStep, 'id' | 'order'>>,
): Model3DAnimationStep[] {
  return steps.map((step) => {
    if (step.id !== stepId) return step;
    const nextTitle =
      patch.title !== undefined
        ? patch.title.trim() || step.title
        : step.title;
    const nextDescription =
      patch.description !== undefined
        ? patch.description.trim() || undefined
        : step.description;
    const nextDuration =
      patch.durationMs !== undefined
        ? Math.max(
            MIN_ANIMATION_STEP_DURATION_MS,
            Math.min(MAX_ANIMATION_STEP_DURATION_MS, Math.round(finiteOr(patch.durationMs, step.durationMs))),
          )
        : step.durationMs;
    const nextCamera =
      patch.camera !== undefined
        ? (patch.camera ? sanitizeCameraPose(patch.camera) ?? undefined : undefined)
        : step.camera;
    const nextObjectStates =
      patch.objectStates !== undefined ? patch.objectStates : step.objectStates;
    const nextClippingPlanes =
      patch.clippingPlanes !== undefined
        ? (patch.clippingPlanes ? sanitizeClippingPlanes(patch.clippingPlanes) : undefined)
        : step.clippingPlanes;

    return {
      ...step,
      title: nextTitle,
      ...(nextDescription ? { description: nextDescription } : { description: undefined }),
      durationMs: nextDuration,
      ...(nextCamera ? { camera: nextCamera } : { camera: undefined }),
      ...(nextObjectStates && Object.keys(nextObjectStates).length > 0
        ? { objectStates: nextObjectStates }
        : { objectStates: undefined }),
      ...(nextClippingPlanes ? { clippingPlanes: nextClippingPlanes } : { clippingPlanes: undefined }),
    };
  });
}

export function renameAnimationStep(
  steps: Model3DAnimationStep[],
  stepId: string,
  rawTitle: string,
): Model3DAnimationStep[] | null {
  if (typeof rawTitle !== 'string') return null;
  const trimmed = rawTitle.trim();
  if (!trimmed) return null;
  return steps.map((step) => (step.id === stepId ? { ...step, title: trimmed } : step));
}

export function deleteAnimationStep(
  steps: Model3DAnimationStep[],
  stepId: string,
): Model3DAnimationStep[] {
  return steps
    .filter((step) => step.id !== stepId)
    .sort((a, b) => a.order - b.order)
    .map((step, idx) => ({ ...step, order: idx }));
}

export function moveAnimationStepOrder(
  steps: Model3DAnimationStep[],
  stepId: string,
  direction: 'up' | 'down',
): Model3DAnimationStep[] {
  const sorted = [...steps].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((step) => step.id === stepId);
  if (idx < 0) return steps;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return steps;
  const tmp = sorted[idx];
  sorted[idx] = sorted[swapIdx];
  sorted[swapIdx] = tmp;
  return sorted.map((step, order) => ({ ...step, order }));
}

export function captureAnimationStepFromScene(
  project: Model3DSceneProject,
  cameraPose: Model3DCameraPose | null,
  opts?: {
    title?: string;
    description?: string;
    durationMs?: number;
  },
): Model3DAnimationStep | null {
  const explodeActive = Boolean(
    project.explodeConfig?.enabled && (project.explodeConfig?.factor ?? 0) > 0,
  );
  const explodeOffsets = explodeActive ? computeExplodeOffsets(project) : null;
  const explodeFactor = explodeActive ? (project.explodeConfig?.factor ?? 0) : 0;

  const objectStates: Record<string, Model3DAnimationObjectState> = {};
  for (const obj of project.objects) {
    const pos =
      explodeActive && explodeOffsets
        ? getDisplayPosition(obj, explodeOffsets[obj.id], explodeFactor)
        : { x: obj.position.x, y: obj.position.y, z: obj.position.z };
    objectStates[obj.id] = {
      position: pos,
      rotation: { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z },
      scale: { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z },
      visible: getEffectiveObjectVisibility(obj, project.layers),
    };
  }
  const camera = cameraPose ? sanitizeCameraPose(cameraPose) ?? undefined : undefined;
  const clippingPlanes = project.clippingPlanes
    ? sanitizeClippingPlanes(project.clippingPlanes)
    : undefined;

  return createAnimationStep(project.animationSteps ?? [], {
    title: opts?.title,
    description: opts?.description,
    durationMs: opts?.durationMs,
    camera,
    objectStates,
    clippingPlanes,
  });
}

export function resolveAnimationStepObjectTarget(
  baseObject: Model3DSceneObject,
  layers: Model3DLayer[] | undefined,
  step: Model3DAnimationStep | null | undefined,
): {
  position: Model3DVec3;
  rotation: Model3DVec3;
  scale: Model3DVec3;
  visible: boolean;
} {
  const state = step?.objectStates?.[baseObject.id];
  return {
    position: state?.position
      ? { x: state.position.x, y: state.position.y, z: state.position.z }
      : { x: baseObject.position.x, y: baseObject.position.y, z: baseObject.position.z },
    rotation: state?.rotation
      ? { x: state.rotation.x, y: state.rotation.y, z: state.rotation.z }
      : { x: baseObject.rotation.x, y: baseObject.rotation.y, z: baseObject.rotation.z },
    scale: state?.scale
      ? { x: state.scale.x, y: state.scale.y, z: state.scale.z }
      : { x: baseObject.scale.x, y: baseObject.scale.y, z: baseObject.scale.z },
    visible:
      state?.visible !== undefined
        ? state.visible
        : getEffectiveObjectVisibility(baseObject, layers),
  };
}

const VALID_INTERACTIVE_TASK_TYPES = new Set<Model3DInteractiveTaskType>([
  'object_recognition',
  'multi_object_recognition',
  'execution_sequence',
  'error_identification',
  'process_decision',
]);

const VALID_ERROR_CATEGORIES = new Set<Model3DErrorCategory>([
  'structural',
  'execution',
  'safety',
  'material',
]);

export function sanitizeDiagnosisOptions(raw: unknown): Model3DErrorDiagnosisOption[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const collected: Model3DErrorDiagnosisOption[] = [];

  for (let i = 0; i < raw.length && collected.length < MAX_ERROR_DIAGNOSIS_OPTIONS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const label = typeof r.label === 'string' ? r.label.trim() : '';
    if (!label) continue;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `diag-${i + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    collected.push({
      id,
      label,
      isCorrect: Boolean(r.isCorrect),
    });
  }

  if (collected.length < MIN_ERROR_DIAGNOSIS_OPTIONS) return undefined;
  if (!collected.some((opt) => opt.isCorrect)) return undefined;
  return collected;
}

export function sanitizeDecisionOptions(raw: unknown): Model3DDecisionOption[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const collected: Model3DDecisionOption[] = [];

  for (let i = 0; i < raw.length && collected.length < MAX_DECISION_OPTIONS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const label = typeof r.label === 'string' ? r.label.trim() : '';
    if (!label) continue;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `dec-${i + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const feedback =
      typeof r.feedback === 'string' && r.feedback.trim() ? r.feedback.trim() : undefined;

    collected.push({
      id,
      label,
      isCorrect: Boolean(r.isCorrect),
      ...(feedback ? { feedback } : {}),
    });
  }

  if (collected.length < MIN_DECISION_OPTIONS) return undefined;
  if (!collected.some((opt) => opt.isCorrect)) return undefined;
  return collected;
}

export function sanitizeSequenceItems(raw: unknown): Model3DSequenceItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seenIds = new Set<string>();
  const collected: Model3DSequenceItem[] = [];

  for (let i = 0; i < raw.length && collected.length < MAX_SEQUENCE_ITEMS; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const r = item as Record<string, unknown>;
    const label = typeof r.label === 'string' ? r.label.trim() : '';
    if (!label) continue;
    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `seq-${i + 1}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const description =
      typeof r.description === 'string' && r.description.trim()
        ? r.description.trim()
        : undefined;
    const animationStepId =
      typeof r.animationStepId === 'string' && r.animationStepId.trim()
        ? r.animationStepId.trim()
        : undefined;

    collected.push({
      id,
      label,
      ...(description ? { description } : {}),
      ...(animationStepId ? { animationStepId } : {}),
    });
  }

  return collected.length >= MIN_SEQUENCE_ITEMS ? collected : undefined;
}

function dedupeValidObjectIds(rawIds: unknown, validObjectIds?: Set<string>): string[] {
  if (!Array.isArray(rawIds)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawIds) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    if (validObjectIds && !validObjectIds.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export function sanitizeExternalObjectIds(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed === 'world' || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result.length > 0 ? result : undefined;
}

export function sanitizeExternalNodeOverrides(
  raw: unknown,
  validExternalIds?: Set<string>,
): Record<string, Model3DExternalNodeOverride> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const cleaned: Record<string, Model3DExternalNodeOverride> = {};
  const enforceSet = validExternalIds && validExternalIds.size > 0;
  for (const [rawKey, rawVal] of Object.entries(raw as Record<string, unknown>)) {
    const key = typeof rawKey === 'string' ? rawKey.trim() : '';
    if (!key || key === 'world') continue;
    if (enforceSet && key !== WHOLE_EXTERNAL_MODEL_ID && !validExternalIds.has(key)) continue;
    if (!rawVal || typeof rawVal !== 'object' || Array.isArray(rawVal)) continue;
    const v = rawVal as Record<string, unknown>;
    cleaned[key] = {
      position: sanitizeVec3(v.position, { x: 0, y: 0, z: 0 }),
      rotation: sanitizeVec3(v.rotation, { x: 0, y: 0, z: 0 }),
      scale: sanitizeVec3(v.scale, { x: 1, y: 1, z: 1 }, MIN_GEOMETRY_SIZE_METERS),
      visible: v.visible !== false,
    };
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function extractUniqueGlbMeshNodeNames(root: {
  traverse: (cb: (obj: { name?: string; isMesh?: boolean }) => void) => void;
}): string[] {
  const counts = new Map<string, number>();
  const order: string[] = [];

  root.traverse((obj) => {
    if (!obj.isMesh || typeof obj.name !== 'string') return;
    const trimmed = obj.name.trim();
    if (!trimmed || trimmed === 'world') return;
    const nextCount = (counts.get(trimmed) ?? 0) + 1;
    counts.set(trimmed, nextCount);
    if (nextCount === 1) {
      order.push(trimmed);
    }
  });

  return order.filter((name) => counts.get(name) === 1);
}

export function sanitizeInteractiveTasks(
  raw: unknown,
  validObjectIds: Set<string>,
): Model3DInteractiveTask[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const collected: Model3DInteractiveTask[] = [];
  const sortedRaw = [...raw]
    .filter((v): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v))
    .sort((a, b) => finiteOr(a.order, 0) - finiteOr(b.order, 0));

  for (let i = 0; i < sortedRaw.length && collected.length < MAX_INTERACTIVE_TASKS; i++) {
    const r = sortedRaw[i];
    const taskType = r.type as Model3DInteractiveTaskType;
    if (!VALID_INTERACTIVE_TASK_TYPES.has(taskType)) continue;
    const prompt = typeof r.prompt === 'string' ? r.prompt.trim() : '';
    if (!prompt) continue;

    let resolvedTargetId = '';
    let resolvedTargetIds: string[] | undefined;
    let resolvedSequenceItems: Model3DSequenceItem[] | undefined;
    let resolvedErrorCategory: Model3DErrorCategory | undefined;
    let resolvedDiagnosisOptions: Model3DErrorDiagnosisOption[] | undefined;
    let resolvedDecisionOptions: Model3DDecisionOption[] | undefined;
    let resolvedViewId: string | undefined;
    let resolvedAnimationStepId: string | undefined;

    if (taskType === 'execution_sequence') {
      const seq = sanitizeSequenceItems(r.sequenceItems);
      if (!seq || seq.length < MIN_SEQUENCE_ITEMS) continue;
      resolvedSequenceItems = seq;
      resolvedTargetId = '';
    } else if (taskType === 'process_decision') {
      const dec = sanitizeDecisionOptions(r.decisionOptions);
      if (!dec) continue;
      resolvedDecisionOptions = dec;
      resolvedTargetId = '';
      if (typeof r.viewId === 'string' && r.viewId.trim()) {
        resolvedViewId = r.viewId.trim();
      }
      if (typeof r.animationStepId === 'string' && r.animationStepId.trim()) {
        resolvedAnimationStepId = r.animationStepId.trim();
      }
    } else if (taskType === 'error_identification') {
      const rawIds =
        Array.isArray(r.targetObjectIds) && r.targetObjectIds.length > 0
          ? r.targetObjectIds
          : [r.targetObjectId];
      const deduped = dedupeValidObjectIds(rawIds, validObjectIds);
      if (deduped.length < 1) continue;
      const diag = sanitizeDiagnosisOptions(r.diagnosisOptions);
      if (!diag) continue;
      resolvedTargetIds = deduped;
      resolvedTargetId = deduped[0];
      resolvedDiagnosisOptions = diag;
      if (
        typeof r.errorCategory === 'string' &&
        VALID_ERROR_CATEGORIES.has(r.errorCategory as Model3DErrorCategory)
      ) {
        resolvedErrorCategory = r.errorCategory as Model3DErrorCategory;
      }
    } else if (taskType === 'multi_object_recognition') {
      const deduped = dedupeValidObjectIds(r.targetObjectIds, validObjectIds);
      if (deduped.length < 2) continue;
      resolvedTargetIds = deduped;
      resolvedTargetId = deduped[0];
    } else {
      const targetObjectId =
        typeof r.targetObjectId === 'string' ? r.targetObjectId.trim() : '';
      if (!targetObjectId || !validObjectIds.has(targetObjectId)) continue;
      resolvedTargetId = targetObjectId;
    }

    const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : `task-${i + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const title =
      typeof r.title === 'string' && r.title.trim() ? r.title.trim() : undefined;
    const explanation =
      typeof r.explanation === 'string' && r.explanation.trim()
        ? r.explanation.trim()
        : undefined;
    const points =
      typeof r.points === 'number' && Number.isFinite(r.points) && r.points >= 0
        ? r.points
        : undefined;
    const allowPartialCredit =
      (taskType === 'multi_object_recognition' ||
        taskType === 'execution_sequence' ||
        taskType === 'error_identification' ||
        taskType === 'process_decision') &&
      typeof r.allowPartialCredit === 'boolean'
        ? r.allowPartialCredit
        : undefined;

    collected.push({
      id,
      type: taskType,
      ...(title ? { title } : {}),
      prompt,
      targetObjectId: resolvedTargetId,
      ...(resolvedTargetIds ? { targetObjectIds: resolvedTargetIds } : {}),
      ...(resolvedSequenceItems ? { sequenceItems: resolvedSequenceItems } : {}),
      ...(resolvedErrorCategory ? { errorCategory: resolvedErrorCategory } : {}),
      ...(resolvedDiagnosisOptions ? { diagnosisOptions: resolvedDiagnosisOptions } : {}),
      ...(resolvedDecisionOptions ? { decisionOptions: resolvedDecisionOptions } : {}),
      ...(resolvedViewId ? { viewId: resolvedViewId } : {}),
      ...(resolvedAnimationStepId ? { animationStepId: resolvedAnimationStepId } : {}),
      ...(allowPartialCredit !== undefined ? { allowPartialCredit } : {}),
      ...(explanation ? { explanation } : {}),
      ...(points !== undefined ? { points } : {}),
      active: r.active !== false,
      order: collected.length,
    });
  }

  return collected.length > 0 ? collected : undefined;
}

export function createInteractiveTask(
  existingTasks: Model3DInteractiveTask[],
  targetObjectIdOrIds: string | string[],
  opts: {
    title?: string;
    prompt: string;
    type?: Model3DInteractiveTaskType;
    targetObjectIds?: string[];
    sequenceItems?: Model3DSequenceItem[];
    errorCategory?: Model3DErrorCategory;
    diagnosisOptions?: Model3DErrorDiagnosisOption[];
    decisionOptions?: Model3DDecisionOption[];
    viewId?: string;
    animationStepId?: string;
    allowPartialCredit?: boolean;
    explanation?: string;
    points?: number;
    active?: boolean;
  },
): Model3DInteractiveTask | null {
  if (existingTasks.length >= MAX_INTERACTIVE_TASKS) return null;
  const trimmedPrompt = typeof opts.prompt === 'string' ? opts.prompt.trim() : '';
  if (!trimmedPrompt) return null;

  const taskType: Model3DInteractiveTaskType =
    opts.type && VALID_INTERACTIVE_TASK_TYPES.has(opts.type) ? opts.type : 'object_recognition';

  let resolvedTargetId = '';
  let resolvedTargetIds: string[] | undefined;
  let resolvedSequenceItems: Model3DSequenceItem[] | undefined;
  let resolvedErrorCategory: Model3DErrorCategory | undefined;
  let resolvedDiagnosisOptions: Model3DErrorDiagnosisOption[] | undefined;
  let resolvedDecisionOptions: Model3DDecisionOption[] | undefined;
  let resolvedViewId: string | undefined;
  let resolvedAnimationStepId: string | undefined;

  if (taskType === 'execution_sequence') {
    const seq = sanitizeSequenceItems(opts.sequenceItems);
    if (!seq || seq.length < MIN_SEQUENCE_ITEMS) return null;
    resolvedSequenceItems = seq;
    resolvedTargetId = '';
  } else if (taskType === 'process_decision') {
    const dec = sanitizeDecisionOptions(opts.decisionOptions);
    if (!dec) return null;
    resolvedDecisionOptions = dec;
    resolvedTargetId = '';
    resolvedViewId = opts.viewId?.trim() || undefined;
    resolvedAnimationStepId = opts.animationStepId?.trim() || undefined;
  } else if (taskType === 'error_identification') {
    const rawList = Array.isArray(targetObjectIdOrIds)
      ? targetObjectIdOrIds
      : opts.targetObjectIds && opts.targetObjectIds.length > 0
        ? opts.targetObjectIds
        : [targetObjectIdOrIds];
    const deduped = dedupeValidObjectIds(rawList);
    if (deduped.length < 1) return null;
    const diag = sanitizeDiagnosisOptions(opts.diagnosisOptions);
    if (!diag) return null;
    resolvedTargetIds = deduped;
    resolvedTargetId = deduped[0];
    resolvedDiagnosisOptions = diag;
    if (opts.errorCategory && VALID_ERROR_CATEGORIES.has(opts.errorCategory)) {
      resolvedErrorCategory = opts.errorCategory;
    }
  } else if (taskType === 'multi_object_recognition') {
    const rawList = Array.isArray(targetObjectIdOrIds)
      ? targetObjectIdOrIds
      : opts.targetObjectIds ?? [targetObjectIdOrIds];
    const deduped = dedupeValidObjectIds(rawList);
    if (deduped.length < 2) return null;
    resolvedTargetIds = deduped;
    resolvedTargetId = deduped[0];
  } else {
    const singleId = Array.isArray(targetObjectIdOrIds)
      ? targetObjectIdOrIds[0] ?? ''
      : targetObjectIdOrIds;
    const trimmedTarget = typeof singleId === 'string' ? singleId.trim() : '';
    if (!trimmedTarget) return null;
    resolvedTargetId = trimmedTarget;
  }

  const title = opts.title?.trim() || undefined;
  const explanation = opts.explanation?.trim() || undefined;
  const points =
    typeof opts.points === 'number' && Number.isFinite(opts.points) && opts.points >= 0
      ? opts.points
      : undefined;

  return {
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: taskType,
    ...(title ? { title } : {}),
    prompt: trimmedPrompt,
    targetObjectId: resolvedTargetId,
    ...(resolvedTargetIds ? { targetObjectIds: resolvedTargetIds } : {}),
    ...(resolvedSequenceItems ? { sequenceItems: resolvedSequenceItems } : {}),
    ...(resolvedErrorCategory ? { errorCategory: resolvedErrorCategory } : {}),
    ...(resolvedDiagnosisOptions ? { diagnosisOptions: resolvedDiagnosisOptions } : {}),
    ...(resolvedDecisionOptions ? { decisionOptions: resolvedDecisionOptions } : {}),
    ...(resolvedViewId ? { viewId: resolvedViewId } : {}),
    ...(resolvedAnimationStepId ? { animationStepId: resolvedAnimationStepId } : {}),
    ...(taskType === 'multi_object_recognition' ||
    taskType === 'execution_sequence' ||
    taskType === 'error_identification' ||
    taskType === 'process_decision'
      ? { allowPartialCredit: Boolean(opts.allowPartialCredit) }
      : {}),
    ...(explanation ? { explanation } : {}),
    ...(points !== undefined ? { points } : {}),
    active: opts.active !== false,
    order: existingTasks.length,
  };
}

export function updateInteractiveTask(
  tasks: Model3DInteractiveTask[],
  taskId: string,
  patch: Partial<Omit<Model3DInteractiveTask, 'id' | 'order'>>,
): Model3DInteractiveTask[] {
  return tasks.map((task) => {
    if (task.id !== taskId) return task;
    const nextTitle =
      patch.title !== undefined ? patch.title.trim() || undefined : task.title;
    const nextPrompt =
      patch.prompt !== undefined ? patch.prompt.trim() || task.prompt : task.prompt;
    const nextType =
      patch.type && VALID_INTERACTIVE_TASK_TYPES.has(patch.type) ? patch.type : task.type;

    let nextTarget =
      patch.targetObjectId !== undefined
        ? patch.targetObjectId.trim() || task.targetObjectId
        : task.targetObjectId;
    let nextTargetIds =
      patch.targetObjectIds !== undefined
        ? dedupeValidObjectIds(patch.targetObjectIds)
        : task.targetObjectIds;
    let nextSequenceItems =
      patch.sequenceItems !== undefined
        ? sanitizeSequenceItems(patch.sequenceItems) ?? task.sequenceItems
        : task.sequenceItems;
    let nextErrorCategory =
      patch.errorCategory !== undefined
        ? VALID_ERROR_CATEGORIES.has(patch.errorCategory)
          ? patch.errorCategory
          : undefined
        : task.errorCategory;
    let nextDiagnosisOptions =
      patch.diagnosisOptions !== undefined
        ? sanitizeDiagnosisOptions(patch.diagnosisOptions) ?? task.diagnosisOptions
        : task.diagnosisOptions;
    let nextDecisionOptions =
      patch.decisionOptions !== undefined
        ? sanitizeDecisionOptions(patch.decisionOptions) ?? task.decisionOptions
        : task.decisionOptions;
    let nextViewId =
      patch.viewId !== undefined ? patch.viewId.trim() || undefined : task.viewId;
    let nextAnimationStepId =
      patch.animationStepId !== undefined
        ? patch.animationStepId.trim() || undefined
        : task.animationStepId;

    if (nextType === 'execution_sequence') {
      nextTarget = '';
      nextTargetIds = undefined;
      nextErrorCategory = undefined;
      nextDiagnosisOptions = undefined;
      nextDecisionOptions = undefined;
      nextViewId = undefined;
      nextAnimationStepId = undefined;
    } else if (nextType === 'process_decision') {
      nextTarget = '';
      nextTargetIds = undefined;
      nextSequenceItems = undefined;
      nextErrorCategory = undefined;
      nextDiagnosisOptions = undefined;
    } else if (nextType === 'error_identification') {
      nextSequenceItems = undefined;
      nextDecisionOptions = undefined;
      nextViewId = undefined;
      nextAnimationStepId = undefined;
      if (nextTargetIds && nextTargetIds.length > 0) {
        nextTarget = nextTargetIds[0];
      }
    } else if (nextType === 'multi_object_recognition') {
      nextSequenceItems = undefined;
      nextErrorCategory = undefined;
      nextDiagnosisOptions = undefined;
      nextDecisionOptions = undefined;
      nextViewId = undefined;
      nextAnimationStepId = undefined;
      if (nextTargetIds && nextTargetIds.length > 0) {
        nextTarget = nextTargetIds[0];
      }
    } else {
      nextTargetIds = undefined;
      nextSequenceItems = undefined;
      nextErrorCategory = undefined;
      nextDiagnosisOptions = undefined;
      nextDecisionOptions = undefined;
      nextViewId = undefined;
      nextAnimationStepId = undefined;
    }

    const nextAllowPartial =
      nextType === 'multi_object_recognition' ||
      nextType === 'execution_sequence' ||
      nextType === 'error_identification' ||
      nextType === 'process_decision'
        ? patch.allowPartialCredit !== undefined
          ? Boolean(patch.allowPartialCredit)
          : Boolean(task.allowPartialCredit)
        : undefined;

    const nextExplanation =
      patch.explanation !== undefined ? patch.explanation.trim() || undefined : task.explanation;
    const nextPoints =
      patch.points !== undefined
        ? typeof patch.points === 'number' &&
          Number.isFinite(patch.points) &&
          patch.points >= 0
          ? patch.points
          : undefined
        : task.points;
    const nextActive = patch.active !== undefined ? Boolean(patch.active) : task.active;

    return {
      ...task,
      type: nextType,
      ...(nextTitle ? { title: nextTitle } : { title: undefined }),
      prompt: nextPrompt,
      targetObjectId: nextTarget,
      ...(nextTargetIds ? { targetObjectIds: nextTargetIds } : { targetObjectIds: undefined }),
      ...(nextSequenceItems
        ? { sequenceItems: nextSequenceItems }
        : { sequenceItems: undefined }),
      ...(nextErrorCategory ? { errorCategory: nextErrorCategory } : { errorCategory: undefined }),
      ...(nextDiagnosisOptions
        ? { diagnosisOptions: nextDiagnosisOptions }
        : { diagnosisOptions: undefined }),
      ...(nextDecisionOptions
        ? { decisionOptions: nextDecisionOptions }
        : { decisionOptions: undefined }),
      ...(nextViewId ? { viewId: nextViewId } : { viewId: undefined }),
      ...(nextAnimationStepId
        ? { animationStepId: nextAnimationStepId }
        : { animationStepId: undefined }),
      ...(nextAllowPartial !== undefined
        ? { allowPartialCredit: nextAllowPartial }
        : { allowPartialCredit: undefined }),
      ...(nextExplanation ? { explanation: nextExplanation } : { explanation: undefined }),
      ...(nextPoints !== undefined ? { points: nextPoints } : { points: undefined }),
      active: nextActive,
    };
  });
}

export interface MultiObjectTaskEvaluation {
  isExactMatch: boolean;
  correctSelectedIds: string[];
  missingIds: string[];
  wrongSelectedIds: string[];
  earnedPoints: number;
  maxPoints: number;
}

export function evaluateMultiObjectTaskSelection(
  task: Pick<
    Model3DInteractiveTask,
    'type' | 'targetObjectId' | 'targetObjectIds' | 'points' | 'allowPartialCredit'
  >,
  rawSelectedIds: string[],
): MultiObjectTaskEvaluation {
  const expectedIds =
    task.type === 'multi_object_recognition' && Array.isArray(task.targetObjectIds)
      ? dedupeValidObjectIds(task.targetObjectIds)
      : dedupeValidObjectIds([task.targetObjectId]);
  const expectedSet = new Set(expectedIds);
  const selectedIds = dedupeValidObjectIds(rawSelectedIds);
  const selectedSet = new Set(selectedIds);

  const correctSelectedIds = selectedIds.filter((id) => expectedSet.has(id));
  const missingIds = expectedIds.filter((id) => !selectedSet.has(id));
  const wrongSelectedIds = selectedIds.filter((id) => !expectedSet.has(id));
  const isExactMatch =
    expectedIds.length > 0 && missingIds.length === 0 && wrongSelectedIds.length === 0;

  const maxPoints =
    typeof task.points === 'number' && Number.isFinite(task.points) && task.points >= 0
      ? task.points
      : 0;

  let earnedPoints = 0;
  if (maxPoints > 0 && expectedIds.length > 0) {
    if (isExactMatch) {
      earnedPoints = maxPoints;
    } else if (task.allowPartialCredit) {
      const ratio = (correctSelectedIds.length - wrongSelectedIds.length) / expectedIds.length;
      const clampedRatio = Math.max(0, Math.min(1, ratio));
      earnedPoints = Math.round(maxPoints * clampedRatio * 100) / 100;
    }
  }

  return {
    isExactMatch,
    correctSelectedIds,
    missingIds,
    wrongSelectedIds,
    earnedPoints,
    maxPoints,
  };
}

export function addSequenceItemToTask(
  items: readonly Model3DSequenceItem[],
  opts: { label: string; description?: string; animationStepId?: string },
): Model3DSequenceItem[] | null {
  if (items.length >= MAX_SEQUENCE_ITEMS) return null;
  const label = typeof opts.label === 'string' ? opts.label.trim() : '';
  if (!label) return null;
  const description = opts.description?.trim() || undefined;
  const animationStepId = opts.animationStepId?.trim() || undefined;
  const existingIds = new Set(items.map((i) => i.id));
  let candidateId = `seq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  while (existingIds.has(candidateId)) {
    candidateId = `seq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }
  return [
    ...items,
    {
      id: candidateId,
      label,
      ...(description ? { description } : {}),
      ...(animationStepId ? { animationStepId } : {}),
    },
  ];
}

export function updateSequenceItemInTask(
  items: readonly Model3DSequenceItem[],
  itemId: string,
  patch: { label?: string; description?: string; animationStepId?: string },
): Model3DSequenceItem[] {
  return items.map((item) => {
    if (item.id !== itemId) return item;
    const nextLabel =
      patch.label !== undefined ? patch.label.trim() || item.label : item.label;
    const nextDesc =
      patch.description !== undefined ? patch.description.trim() || undefined : item.description;
    const nextAnimId =
      patch.animationStepId !== undefined
        ? patch.animationStepId.trim() || undefined
        : item.animationStepId;
    return {
      ...item,
      label: nextLabel,
      ...(nextDesc ? { description: nextDesc } : { description: undefined }),
      ...(nextAnimId ? { animationStepId: nextAnimId } : { animationStepId: undefined }),
    };
  });
}

export function deleteSequenceItemFromTask(
  items: readonly Model3DSequenceItem[],
  itemId: string,
): Model3DSequenceItem[] {
  return items.filter((i) => i.id !== itemId);
}

export function moveSequenceItemOrder(
  items: readonly Model3DSequenceItem[],
  itemId: string,
  direction: 'up' | 'down',
): Model3DSequenceItem[] {
  const next = [...items];
  const idx = next.findIndex((i) => i.id === itemId);
  if (idx < 0) return next;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= next.length) return next;
  const tmp = next[idx];
  next[idx] = next[swapIdx];
  next[swapIdx] = tmp;
  return next;
}

export function createShuffledSequenceOrder(
  items: readonly Model3DSequenceItem[],
  seedKey = '',
): string[] {
  const original = items.map((i) => i.id);
  if (original.length <= 1) return [...original];

  const shuffled = [...original];
  let hash = 2166136261;
  const seedStr = `${seedKey}:${original.join('|')}`;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let i = shuffled.length - 1; i > 0; i--) {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    const j = hash % (i + 1);
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }

  const isSameAsOriginal = shuffled.every((id, idx) => id === original[idx]);
  if (isSameAsOriginal) {
    const first = shuffled[0];
    shuffled[0] = shuffled[1];
    shuffled[1] = first;
  }
  return shuffled;
}

export interface ExecutionSequenceEvaluation {
  isCorrect: boolean;
  correctPositions: number;
  totalItems: number;
  earnedPoints: number;
  maxPoints: number;
}

export function evaluateExecutionSequenceTask(
  task: Pick<Model3DInteractiveTask, 'sequenceItems' | 'points' | 'allowPartialCredit'>,
  submittedItemIds: readonly string[],
): ExecutionSequenceEvaluation {
  const expectedItems = Array.isArray(task.sequenceItems) ? task.sequenceItems : [];
  const totalItems = expectedItems.length;
  const maxPoints =
    typeof task.points === 'number' && Number.isFinite(task.points) && task.points >= 0
      ? task.points
      : 0;

  if (totalItems < MIN_SEQUENCE_ITEMS) {
    return {
      isCorrect: false,
      correctPositions: 0,
      totalItems,
      earnedPoints: 0,
      maxPoints,
    };
  }

  let correctPositions = 0;
  for (let i = 0; i < totalItems; i++) {
    if (submittedItemIds[i] === expectedItems[i].id) {
      correctPositions += 1;
    }
  }

  const isCorrect = correctPositions === totalItems;
  let earnedPoints = 0;
  if (maxPoints > 0) {
    if (isCorrect) {
      earnedPoints = maxPoints;
    } else if (task.allowPartialCredit) {
      const raw = (correctPositions / totalItems) * maxPoints;
      earnedPoints = Math.max(0, Math.min(maxPoints, Math.round(raw * 100) / 100));
    }
  }

  return {
    isCorrect,
    correctPositions,
    totalItems,
    earnedPoints,
    maxPoints,
  };
}

export interface ErrorIdentificationObjectEvaluation {
  isExactMatch: boolean;
  correctSelectedIds: string[];
  missingIds: string[];
  wrongSelectedIds: string[];
  earnedPoints: number;
  maxPoints: number;
}

export interface ErrorIdentificationEvaluation {
  objectEval: ErrorIdentificationObjectEvaluation;
  isDiagnosisExactMatch: boolean;
  correctDiagnosisIds: string[];
  missingDiagnosisIds: string[];
  wrongDiagnosisIds: string[];
  diagnosisEarnedPoints: number;
  diagnosisMaxPoints: number;
  isFullyCorrect: boolean;
  earnedPoints: number;
  maxPoints: number;
}

function roundScore2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function evaluateErrorIdentificationObjectSelection(
  task: Pick<
    Model3DInteractiveTask,
    'targetObjectId' | 'targetObjectIds' | 'points' | 'allowPartialCredit'
  >,
  rawSelectedIds: unknown,
): ErrorIdentificationObjectEvaluation {
  const maxPoints =
    typeof task.points === 'number' && Number.isFinite(task.points) && task.points >= 0
      ? task.points
      : 0;
  const objectMax = roundScore2(maxPoints / 2);

  const expectedIds =
    Array.isArray(task.targetObjectIds) && task.targetObjectIds.length > 0
      ? dedupeValidObjectIds(task.targetObjectIds)
      : dedupeValidObjectIds([task.targetObjectId]);
  const expectedSet = new Set(expectedIds);
  const selectedIds = dedupeValidObjectIds(rawSelectedIds);
  const selectedSet = new Set(selectedIds);

  const correctSelectedIds = selectedIds.filter((id) => expectedSet.has(id));
  const missingIds = expectedIds.filter((id) => !selectedSet.has(id));
  const wrongSelectedIds = selectedIds.filter((id) => !expectedSet.has(id));
  const isExactMatch =
    expectedIds.length > 0 && missingIds.length === 0 && wrongSelectedIds.length === 0;

  let earnedPoints = 0;
  if (objectMax > 0 && expectedIds.length > 0 && selectedIds.length > 0) {
    if (isExactMatch) {
      earnedPoints = objectMax;
    } else if (task.allowPartialCredit) {
      const ratio = (correctSelectedIds.length - wrongSelectedIds.length) / expectedIds.length;
      const clampedRatio = Math.max(0, Math.min(1, ratio));
      earnedPoints = roundScore2(objectMax * clampedRatio);
    }
  }

  return {
    isExactMatch,
    correctSelectedIds,
    missingIds,
    wrongSelectedIds,
    earnedPoints,
    maxPoints: objectMax,
  };
}

export function evaluateErrorIdentificationTask(
  task: Pick<
    Model3DInteractiveTask,
    'targetObjectId' | 'targetObjectIds' | 'diagnosisOptions' | 'points' | 'allowPartialCredit'
  >,
  rawSelectedObjectIds: unknown,
  rawSelectedDiagnosisIds: unknown,
): ErrorIdentificationEvaluation {
  const maxPoints =
    typeof task.points === 'number' && Number.isFinite(task.points) && task.points >= 0
      ? task.points
      : 0;
  const objectEval = evaluateErrorIdentificationObjectSelection(task, rawSelectedObjectIds);
  const diagnosisMaxPoints = roundScore2(Math.max(0, maxPoints - objectEval.maxPoints));

  const validOptions = sanitizeDiagnosisOptions(task.diagnosisOptions) ?? [];
  const validOptionIds = new Set(validOptions.map((o) => o.id));
  const expectedDiagnosisIds = validOptions.filter((o) => o.isCorrect).map((o) => o.id);
  const expectedDiagSet = new Set(expectedDiagnosisIds);

  const selectedDiagnosisIds = dedupeValidObjectIds(rawSelectedDiagnosisIds, validOptionIds);
  const selectedDiagSet = new Set(selectedDiagnosisIds);

  const correctDiagnosisIds = selectedDiagnosisIds.filter((id) => expectedDiagSet.has(id));
  const wrongDiagnosisIds = selectedDiagnosisIds.filter((id) => !expectedDiagSet.has(id));
  const missingDiagnosisIds = expectedDiagnosisIds.filter((id) => !selectedDiagSet.has(id));
  const isDiagnosisExactMatch =
    expectedDiagnosisIds.length > 0 &&
    missingDiagnosisIds.length === 0 &&
    wrongDiagnosisIds.length === 0;

  let diagnosisEarnedPoints = 0;
  if (
    diagnosisMaxPoints > 0 &&
    expectedDiagnosisIds.length > 0 &&
    selectedDiagnosisIds.length > 0 &&
    wrongDiagnosisIds.length === 0
  ) {
    if (isDiagnosisExactMatch) {
      diagnosisEarnedPoints = diagnosisMaxPoints;
    } else if (task.allowPartialCredit) {
      const diagRatio = Math.max(0, Math.min(1, correctDiagnosisIds.length / expectedDiagnosisIds.length));
      diagnosisEarnedPoints = roundScore2(diagnosisMaxPoints * diagRatio);
    }
  }

  const earnedPoints = Math.min(
    maxPoints,
    roundScore2(objectEval.earnedPoints + diagnosisEarnedPoints),
  );
  const isFullyCorrect = objectEval.isExactMatch && isDiagnosisExactMatch;

  return {
    objectEval,
    isDiagnosisExactMatch,
    correctDiagnosisIds,
    missingDiagnosisIds,
    wrongDiagnosisIds,
    diagnosisEarnedPoints,
    diagnosisMaxPoints,
    isFullyCorrect,
    earnedPoints,
    maxPoints,
  };
}

export interface ProcessDecisionEvaluation {
  isCorrect: boolean;
  correctSelectedIds: string[];
  missingIds: string[];
  wrongSelectedIds: string[];
  earnedPoints: number;
  maxPoints: number;
}

export function evaluateProcessDecisionTask(
  task: Pick<Model3DInteractiveTask, 'decisionOptions' | 'points' | 'allowPartialCredit'>,
  rawSelectedOptionIds: unknown,
): ProcessDecisionEvaluation {
  const maxPoints =
    typeof task.points === 'number' && Number.isFinite(task.points) && task.points >= 0
      ? task.points
      : 0;
  const validOptions = sanitizeDecisionOptions(task.decisionOptions) ?? [];
  const validOptionIds = new Set(validOptions.map((o) => o.id));
  const expectedIds = validOptions.filter((o) => o.isCorrect).map((o) => o.id);
  const expectedSet = new Set(expectedIds);

  const selectedIds = dedupeValidObjectIds(rawSelectedOptionIds, validOptionIds);
  const selectedSet = new Set(selectedIds);

  const correctSelectedIds = selectedIds.filter((id) => expectedSet.has(id));
  const wrongSelectedIds = selectedIds.filter((id) => !expectedSet.has(id));
  const missingIds = expectedIds.filter((id) => !selectedSet.has(id));
  const isCorrect =
    expectedIds.length > 0 && missingIds.length === 0 && wrongSelectedIds.length === 0;

  let earnedPoints = 0;
  if (
    maxPoints > 0 &&
    expectedIds.length > 0 &&
    selectedIds.length > 0 &&
    wrongSelectedIds.length === 0
  ) {
    if (isCorrect) {
      earnedPoints = maxPoints;
    } else if (task.allowPartialCredit) {
      const ratio = Math.max(0, Math.min(1, correctSelectedIds.length / expectedIds.length));
      earnedPoints = roundScore2(maxPoints * ratio);
    }
  }

  return {
    isCorrect,
    correctSelectedIds,
    missingIds,
    wrongSelectedIds,
    earnedPoints,
    maxPoints,
  };
}

export function deleteInteractiveTask(
  tasks: Model3DInteractiveTask[],
  taskId: string,
): Model3DInteractiveTask[] {
  return tasks
    .filter((t) => t.id !== taskId)
    .sort((a, b) => a.order - b.order)
    .map((t, idx) => ({ ...t, order: idx }));
}

export function moveInteractiveTaskOrder(
  tasks: Model3DInteractiveTask[],
  taskId: string,
  direction: 'up' | 'down',
): Model3DInteractiveTask[] {
  const sorted = [...tasks].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((t) => t.id === taskId);
  if (idx < 0) return tasks;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return tasks;
  const tmp = sorted[idx];
  sorted[idx] = sorted[swapIdx];
  sorted[swapIdx] = tmp;
  return sorted.map((t, order) => ({ ...t, order }));
}

export function createEducationalView(
  existingCount: number,
  camera: Model3DCameraPose,
  opts?: {
    name?: string;
    description?: string;
    explodeConfig?: Model3DExplodeConfig;
    clippingPlanes?: Model3DClippingPlaneConfig[];
  },
): Model3DEducationalView {
  const trimmedName = typeof opts?.name === 'string' ? opts.name.trim() : '';
  const trimmedDesc = typeof opts?.description === 'string' ? opts.description.trim() : '';
  return {
    id: `view-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmedName || `Nézet #${existingCount + 1}`,
    ...(trimmedDesc ? { description: trimmedDesc } : {}),
    order: existingCount,
    camera: {
      position: { ...camera.position },
      target: { ...camera.target },
    },
    ...(opts?.explodeConfig
      ? {
          explodeConfig: {
            ...opts.explodeConfig,
            ...(opts.explodeConfig.customOffsets
              ? { customOffsets: { ...opts.explodeConfig.customOffsets } }
              : {}),
          },
        }
      : {}),
    ...(opts?.clippingPlanes && opts.clippingPlanes.length > 0
      ? { clippingPlanes: opts.clippingPlanes.map((p) => ({ ...p })) }
      : {}),
  };
}

export function renameEducationalView(
  views: Model3DEducationalView[],
  viewId: string,
  rawName: string,
): Model3DEducationalView[] | null {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  if (!views.some((v) => v.id === viewId)) return null;
  return views.map((v) => (v.id === viewId ? { ...v, name: trimmed } : v));
}

export function updateEducationalViewDescription(
  views: Model3DEducationalView[],
  viewId: string,
  description: string,
): Model3DEducationalView[] {
  const raw = typeof description === 'string' ? description : '';
  return views.map((v) => {
    if (v.id !== viewId) return v;
    if (!raw.trim()) {
      const rest = { ...v };
      delete rest.description;
      return rest;
    }
    return { ...v, description: raw };
  });
}

export function updateEducationalViewState(
  views: Model3DEducationalView[],
  viewId: string,
  patch: Partial<Pick<Model3DEducationalView, 'camera' | 'explodeConfig' | 'clippingPlanes'>>,
): Model3DEducationalView[] {
  return views.map((v) => {
    if (v.id !== viewId) return v;
    const next: Model3DEducationalView = {
      ...v,
      ...(patch.camera
        ? {
            camera: {
              position: { ...patch.camera.position },
              target: { ...patch.camera.target },
            },
          }
        : {}),
    };
    if ('explodeConfig' in patch) {
      if (patch.explodeConfig) {
        next.explodeConfig = { ...patch.explodeConfig };
      } else {
        delete next.explodeConfig;
      }
    }
    if ('clippingPlanes' in patch) {
      if (patch.clippingPlanes && patch.clippingPlanes.length > 0) {
        next.clippingPlanes = patch.clippingPlanes.map((p) => ({ ...p }));
      } else {
        delete next.clippingPlanes;
      }
    }
    return next;
  });
}

export function deleteEducationalView(
  views: Model3DEducationalView[],
  viewId: string,
): Model3DEducationalView[] {
  return views
    .filter((v) => v.id !== viewId)
    .sort((a, b) => a.order - b.order)
    .map((v, idx) => ({ ...v, order: idx }));
}

export function moveEducationalViewOrder(
  views: Model3DEducationalView[],
  viewId: string,
  direction: 'up' | 'down',
): Model3DEducationalView[] {
  const sorted = [...views].sort((a, b) => a.order - b.order);
  const idx = sorted.findIndex((v) => v.id === viewId);
  if (idx < 0) return views;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return views;
  const tmp = sorted[idx];
  sorted[idx] = sorted[swapIdx];
  sorted[swapIdx] = tmp;
  return sorted.map((v, order) => ({ ...v, order }));
}

export function serializeSceneProject(project: Model3DSceneProject): Model3DSceneProject {
  const unit: Model3DUnit = VALID_UNITS.has(project.unit) ? project.unit : 'cm';
  const rawObjects = Array.isArray(project.objects) ? project.objects.slice(0, MAX_SCENE_OBJECTS) : [];
  const rawGroups = Array.isArray(project.groups) ? project.groups : [];
  const rawLayers = Array.isArray(project.layers) ? project.layers : [];

  const validLayerIds = new Set<string>();
  const normalizedLayers: Model3DLayer[] = [];
  const sortedRawLayers = [...rawLayers].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0));
  for (let i = 0; i < sortedRawLayers.length; i++) {
    const l = sortedRawLayers[i];
    if (!l || typeof l !== 'object' || typeof l.id !== 'string' || !l.id.trim()) continue;
    const lid = l.id.trim();
    if (validLayerIds.has(lid)) continue;
    validLayerIds.add(lid);
    normalizedLayers.push({
      id: lid,
      name: typeof l.name === 'string' && l.name.trim() ? l.name.trim() : `Réteg #${normalizedLayers.length + 1}`,
      order: normalizedLayers.length,
      color: (typeof l.color === 'string' ? normalizeHexColor(l.color) : null) ?? DEFAULT_LAYER_COLORS[normalizedLayers.length % DEFAULT_LAYER_COLORS.length],
      visible: l.visible !== false,
      locked: Boolean(l.locked),
    });
  }

  const validGroupIds = new Set<string>();
  const baseGroups: Model3DSceneGroup[] = [];
  for (let i = 0; i < rawGroups.length; i++) {
    const g = rawGroups[i];
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id.trim()) continue;
    const gid = g.id.trim();
    if (validGroupIds.has(gid)) continue;
    validGroupIds.add(gid);
    baseGroups.push({
      id: gid,
      name: typeof g.name === 'string' && g.name.trim() ? g.name.trim() : `Csoport #${baseGroups.length + 1}`,
      visible: g.visible !== false,
      locked: Boolean(g.locked),
    });
  }

  const seenObjIds = new Set<string>();
  const objects: Model3DSceneObject[] = [];
  for (let i = 0; i < rawObjects.length; i++) {
    const o = rawObjects[i];
    if (!o || typeof o !== 'object' || typeof o.id !== 'string' || !o.id.trim()) continue;
    const oid = o.id.trim();
    if (seenObjIds.has(oid)) continue;
    if (!VALID_PRIMITIVES.has(o.primitiveType)) continue;
    seenObjIds.add(oid);

    const dims = o.dimensions && typeof o.dimensions === 'object' ? o.dimensions : { width: 1, height: 1, depth: 1 };
    const gid = typeof o.groupId === 'string' && validGroupIds.has(o.groupId.trim()) ? o.groupId.trim() : null;
    const lid = typeof o.layerId === 'string' && validLayerIds.has(o.layerId.trim()) ? o.layerId.trim() : null;

    objects.push({
      id: oid,
      name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : `Objektum #${objects.length + 1}`,
      primitiveType: o.primitiveType,
      dimensions: {
        width: Math.max(MIN_GEOMETRY_SIZE_METERS, finiteOr(dims.width, 1)),
        height: Math.max(MIN_GEOMETRY_SIZE_METERS, finiteOr(dims.height, 1)),
        depth: Math.max(MIN_GEOMETRY_SIZE_METERS, finiteOr(dims.depth, 1)),
      },
      position: sanitizeVec3(o.position, { x: 0, y: 0, z: 0 }),
      rotation: sanitizeVec3(o.rotation, { x: 0, y: 0, z: 0 }),
      scale: sanitizeVec3(o.scale, { x: 1, y: 1, z: 1 }, MIN_GEOMETRY_SIZE_METERS),
      material: sanitizeMaterialSpec(o.material),
      visible: o.visible !== false,
      locked: Boolean(o.locked),
      groupId: gid,
      ...(lid ? { layerId: lid } : {}),
    });
  }

  const groups: Model3DSceneGroup[] = baseGroups.map((g) => ({
    ...g,
    objectIds: objects.filter((o) => o.groupId === g.id).map((o) => o.id),
  }));

  const s = project.settings && typeof project.settings === 'object' ? project.settings : ({} as Partial<Model3DSceneSettings>);
  const externalObjectIds =
    objects.length === 0 ? sanitizeExternalObjectIds(project.externalObjectIds) : undefined;
  const externalNodeOverrides =
    objects.length === 0
      ? sanitizeExternalNodeOverrides(
          project.externalNodeOverrides,
          externalObjectIds ? new Set(externalObjectIds) : undefined,
        )
      : undefined;
  const validTaskObjectIds = externalObjectIds
    ? new Set([...seenObjIds, ...externalObjectIds])
    : seenObjIds;
  const explodeConfig = sanitizeExplodeConfig(project.explodeConfig, seenObjIds);
  const clippingPlanes = sanitizeClippingPlanes(project.clippingPlanes);
  const educationalViews = sanitizeEducationalViews(project.educationalViews, seenObjIds);
  const animationSteps = sanitizeAnimationSteps(project.animationSteps, seenObjIds);
  const interactiveTasks = sanitizeInteractiveTasks(project.interactiveTasks, validTaskObjectIds);
  return {
    version: 1,
    unit,
    objects,
    groups,
    ...(normalizedLayers.length > 0 ? { layers: normalizedLayers } : {}),
    ...(explodeConfig ? { explodeConfig } : {}),
    ...(clippingPlanes ? { clippingPlanes } : {}),
    ...(educationalViews ? { educationalViews } : {}),
    ...(animationSteps ? { animationSteps } : {}),
    ...(interactiveTasks ? { interactiveTasks } : {}),
    ...(externalObjectIds ? { externalObjectIds } : {}),
    ...(externalNodeOverrides ? { externalNodeOverrides } : {}),
    settings: {
      showGrid: s.showGrid !== false,
      showAxes: s.showAxes !== false,
      gridSizeMeters: Math.max(1, finiteOr(s.gridSizeMeters, 10)),
      gridDivisions: Math.max(2, Math.round(finiteOr(s.gridDivisions, 20))),
    },
  };
}

export function serializeSceneProjectToJson(project: Model3DSceneProject): string {
  return JSON.stringify(serializeSceneProject(project));
}

export function deserializeSceneProject(
  raw: unknown,
): { ok: true; value: Model3DSceneProject; warnings: string[] } | { ok: false; error: string } {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'Hibás JSON formátum a 3D jelenetadatokban.' };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Érvénytelen 3D jelenet struktúra.' };
  }

  const proj = parsed as Record<string, unknown>;
  const warnings: string[] = [];

  if (
    proj.version !== undefined &&
    proj.version !== null &&
    proj.version !== 1 &&
    proj.version !== 0
  ) {
    return { ok: false, error: `Nem támogatott 3D jelenet verzió: ${String(proj.version)}` };
  }
  if (proj.version !== 1) {
    warnings.push('Régi vagy hiányzó jelenetverzió: 1-es verzióra frissítve.');
  }

  const unit: Model3DUnit = VALID_UNITS.has(proj.unit as Model3DUnit)
    ? (proj.unit as Model3DUnit)
    : 'cm';
  if (!VALID_UNITS.has(proj.unit as Model3DUnit)) {
    warnings.push('Hiányzó vagy érvénytelen mértékegység, alapértelmezett (cm) használva.');
  }

  const rawObjects = Array.isArray(proj.objects) ? proj.objects : [];
  if (!Array.isArray(proj.objects)) {
    warnings.push('Hiányzó objektumlista, üres lista betöltve.');
  }
  if (rawObjects.length > MAX_SCENE_OBJECTS) {
    warnings.push(`Az objektumok száma meghaladta a limitet (${MAX_SCENE_OBJECTS}), a többlet levágva.`);
  }

  const rawGroups = Array.isArray(proj.groups) ? proj.groups : [];
  const validGroupIds = new Set<string>();
  const groupMemberHints = new Map<string, string>();
  const baseGroups: Model3DSceneGroup[] = [];

  const rawLayers = Array.isArray(proj.layers) ? proj.layers : [];
  const validLayerIds = new Set<string>();
  const normalizedLayers: Model3DLayer[] = [];
  const sortedRawLayers = [...rawLayers]
    .filter((l): l is Record<string, unknown> => Boolean(l) && typeof l === 'object')
    .sort((a, b) => finiteOr(a.order, 0) - finiteOr(b.order, 0));
  for (let i = 0; i < sortedRawLayers.length; i++) {
    const l = sortedRawLayers[i];
    const lid = typeof l.id === 'string' && l.id.trim() ? l.id.trim() : `layer-${i + 1}`;
    if (validLayerIds.has(lid)) continue;
    validLayerIds.add(lid);
    normalizedLayers.push({
      id: lid,
      name: typeof l.name === 'string' && l.name.trim() ? l.name.trim() : `Réteg #${normalizedLayers.length + 1}`,
      order: normalizedLayers.length,
      color: (typeof l.color === 'string' ? normalizeHexColor(l.color) : null) ?? DEFAULT_LAYER_COLORS[normalizedLayers.length % DEFAULT_LAYER_COLORS.length],
      visible: l.visible !== false,
      locked: Boolean(l.locked),
    });
  }

  for (let i = 0; i < rawGroups.length; i++) {
    const g = rawGroups[i];
    if (!g || typeof g !== 'object') continue;
    const gr = g as Record<string, unknown>;
    const gid = typeof gr.id === 'string' && gr.id.trim() ? gr.id.trim() : `grp-${i + 1}`;
    if (validGroupIds.has(gid)) continue;
    validGroupIds.add(gid);
    if (Array.isArray(gr.objectIds)) {
      for (const memberId of gr.objectIds) {
        if (typeof memberId === 'string' && memberId.trim()) {
          groupMemberHints.set(memberId.trim(), gid);
        }
      }
    }
    baseGroups.push({
      id: gid,
      name: typeof gr.name === 'string' && gr.name.trim() ? gr.name.trim() : `Csoport #${baseGroups.length + 1}`,
      visible: gr.visible !== false,
      locked: Boolean(gr.locked),
    });
  }

  const seenIds = new Set<string>();
  const objects: Model3DSceneObject[] = [];
  const cappedObjects = rawObjects.slice(0, MAX_SCENE_OBJECTS);

  for (let i = 0; i < cappedObjects.length; i++) {
    const item = cappedObjects[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      warnings.push(`Hibás objektum kihagyva (index: ${i}).`);
      continue;
    }
    const o = item as Record<string, unknown>;
    const oid = typeof o.id === 'string' ? o.id.trim() : '';
    if (!oid) {
      warnings.push(`Hiányzó azonosítójú objektum kihagyva (index: ${i}).`);
      continue;
    }
    if (seenIds.has(oid)) {
      warnings.push(`Duplikált objektumazonosító kihagyva: ${oid}.`);
      continue;
    }
    const primitiveRaw = (o.primitiveType ?? o.type) as Model3DPrimitiveType;
    if (!VALID_PRIMITIVES.has(primitiveRaw)) {
      warnings.push(`Ismeretlen típusú objektum kihagyva (${oid}).`);
      continue;
    }
    seenIds.add(oid);

    const dims = (o.dimensions && typeof o.dimensions === 'object' ? o.dimensions : {}) as Record<string, unknown>;
    const rawGroupId = typeof o.groupId === 'string' && o.groupId.trim() ? o.groupId.trim() : null;
    let resolvedGroupId: string | null = null;
    if (rawGroupId) {
      if (validGroupIds.has(rawGroupId)) {
        resolvedGroupId = rawGroupId;
      } else {
        warnings.push(`Érvénytelen csoporthivatkozás eltávolítva (${oid} -> ${rawGroupId}).`);
      }
    } else if (groupMemberHints.has(oid)) {
      resolvedGroupId = groupMemberHints.get(oid) ?? null;
    }

    const rawLayerId = typeof o.layerId === 'string' && o.layerId.trim() ? o.layerId.trim() : null;
    let resolvedLayerId: string | null = null;
    if (rawLayerId) {
      if (validLayerIds.has(rawLayerId)) {
        resolvedLayerId = rawLayerId;
      } else {
        warnings.push(`Érvénytelen réteghivatkozás eltávolítva (${oid} -> ${rawLayerId}).`);
      }
    }

    objects.push({
      id: oid,
      name: typeof o.name === 'string' && o.name.trim() ? o.name.trim() : `Objektum #${objects.length + 1}`,
      primitiveType: primitiveRaw,
      dimensions: {
        width: Math.max(MIN_GEOMETRY_SIZE_METERS, finiteOr(dims.width, 1)),
        height: Math.max(MIN_GEOMETRY_SIZE_METERS, finiteOr(dims.height, 1)),
        depth: Math.max(MIN_GEOMETRY_SIZE_METERS, finiteOr(dims.depth, 1)),
      },
      position: sanitizeVec3(o.position, { x: 0, y: 0, z: 0 }),
      rotation: sanitizeVec3(o.rotation, { x: 0, y: 0, z: 0 }),
      scale: sanitizeVec3(o.scale, { x: 1, y: 1, z: 1 }, MIN_GEOMETRY_SIZE_METERS),
      material: sanitizeMaterialSpec(o.material),
      visible: o.visible !== false,
      locked: Boolean(o.locked),
      groupId: resolvedGroupId,
      ...(resolvedLayerId ? { layerId: resolvedLayerId } : {}),
    });
  }

  const groups: Model3DSceneGroup[] = baseGroups.map((g) => ({
    ...g,
    objectIds: objects.filter((o) => o.groupId === g.id).map((o) => o.id),
  }));

  const rawSettings = (proj.settings && typeof proj.settings === 'object' ? proj.settings : {}) as Record<string, unknown>;
  const externalObjectIds =
    objects.length === 0 ? sanitizeExternalObjectIds(proj.externalObjectIds) : undefined;
  const externalNodeOverrides =
    objects.length === 0
      ? sanitizeExternalNodeOverrides(
          proj.externalNodeOverrides,
          externalObjectIds ? new Set(externalObjectIds) : undefined,
        )
      : undefined;
  const validTaskObjectIds = externalObjectIds
    ? new Set([...seenIds, ...externalObjectIds])
    : seenIds;
  const explodeConfig = sanitizeExplodeConfig(proj.explodeConfig, seenIds);
  const clippingPlanes = sanitizeClippingPlanes(proj.clippingPlanes);
  const educationalViews = sanitizeEducationalViews(proj.educationalViews, seenIds);
  const animationSteps = sanitizeAnimationSteps(proj.animationSteps, seenIds);
  const interactiveTasks = sanitizeInteractiveTasks(proj.interactiveTasks, validTaskObjectIds);

  return {
    ok: true,
    warnings,
    value: {
      version: 1,
      unit,
      objects,
      groups,
      ...(normalizedLayers.length > 0 ? { layers: normalizedLayers } : {}),
      ...(explodeConfig ? { explodeConfig } : {}),
      ...(clippingPlanes ? { clippingPlanes } : {}),
      ...(educationalViews ? { educationalViews } : {}),
      ...(animationSteps ? { animationSteps } : {}),
      ...(interactiveTasks ? { interactiveTasks } : {}),
      ...(externalObjectIds ? { externalObjectIds } : {}),
      ...(externalNodeOverrides ? { externalNodeOverrides } : {}),
      settings: {
        showGrid: rawSettings.showGrid !== false,
        showAxes: rawSettings.showAxes !== false,
        gridSizeMeters: Math.max(1, finiteOr(rawSettings.gridSizeMeters, 10)),
        gridDivisions: Math.max(2, Math.round(finiteOr(rawSettings.gridDivisions, 20))),
      },
    },
  };
}

export function renameSceneObject(
  obj: Model3DSceneObject,
  rawName: string,
): Model3DSceneObject | null {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  return {
    ...obj,
    name: trimmed,
  };
}

export function duplicateSceneObject(
  obj: Model3DSceneObject,
  currentObjectCount: number,
  unit: Model3DUnit,
): Model3DSceneObject | null {
  if (currentObjectCount >= MAX_SCENE_OBJECTS) return null;
  const offsetDisplay = unit === 'mm' ? 250 : unit === 'cm' ? 25 : 0.25;
  const offsetMeters = toMeters(offsetDisplay, unit);
  const newId = `obj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  return {
    ...obj,
    id: newId,
    name: `${obj.name} (másolat)`,
    dimensions: { ...obj.dimensions },
    position: {
      x: obj.position.x + offsetMeters,
      y: obj.position.y,
      z: obj.position.z + offsetMeters,
    },
    rotation: { ...obj.rotation },
    scale: { ...obj.scale },
    material: { ...obj.material },
    visible: obj.visible,
    locked: obj.locked,
    groupId: obj.groupId,
    ...(obj.layerId ? { layerId: obj.layerId } : {}),
  };
}

export function removeSceneObject(
  project: Model3DSceneProject,
  objectId: string,
): Model3DSceneProject {
  return {
    ...project,
    objects: project.objects.filter((o) => o.id !== objectId),
  };
}

export function toggleSceneObjectVisibility(obj: Model3DSceneObject): Model3DSceneObject {
  return {
    ...obj,
    visible: !obj.visible,
  };
}

export function toggleSceneObjectLock(obj: Model3DSceneObject): Model3DSceneObject {
  return {
    ...obj,
    locked: !obj.locked,
  };
}

export function createSceneGroupFromSelection(
  project: Model3DSceneProject,
  objectIds: string[],
  rawName?: string,
): { project: Model3DSceneProject; group: Model3DSceneGroup } | null {
  const idSet = new Set(objectIds);
  if (idSet.size === 0) return null;
  const existingTargets = project.objects.filter((o) => idSet.has(o.id));
  if (existingTargets.length === 0) return null;

  const trimmed = typeof rawName === 'string' ? rawName.trim() : '';
  const group: Model3DSceneGroup = {
    id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed || `Csoport #${project.groups.length + 1}`,
    visible: true,
    locked: false,
  };

  return {
    group,
    project: {
      ...project,
      groups: [...project.groups, group],
      objects: project.objects.map((o) =>
        idSet.has(o.id) ? { ...o, groupId: group.id } : o,
      ),
    },
  };
}

export function removeObjectFromGroup(
  project: Model3DSceneProject,
  objectId: string,
): Model3DSceneProject {
  return {
    ...project,
    objects: project.objects.map((o) =>
      o.id === objectId ? { ...o, groupId: null } : o,
    ),
  };
}

export function dissolveSceneGroup(
  project: Model3DSceneProject,
  groupId: string,
): Model3DSceneProject {
  return {
    ...project,
    groups: project.groups.filter((g) => g.id !== groupId),
    objects: project.objects.map((o) =>
      o.groupId === groupId ? { ...o, groupId: null } : o,
    ),
  };
}

export const DEFAULT_LAYER_COLORS = [
  '#14B8A6',
  '#3B82F6',
  '#F59E0B',
  '#8B5CF6',
  '#EC4899',
  '#22C55E',
  '#EF4444',
  '#94A3B8',
] as const;

export function getEffectiveObjectVisibility(
  obj: Model3DSceneObject,
  layers?: Model3DLayer[],
): boolean {
  if (!obj.visible) return false;
  if (!obj.layerId || !Array.isArray(layers) || layers.length === 0) return true;
  const layer = layers.find((l) => l.id === obj.layerId);
  return layer ? layer.visible : true;
}

export function getEffectiveObjectLocked(
  obj: Model3DSceneObject,
  layers?: Model3DLayer[],
): boolean {
  if (obj.locked) return true;
  if (!obj.layerId || !Array.isArray(layers) || layers.length === 0) return false;
  const layer = layers.find((l) => l.id === obj.layerId);
  return layer ? layer.locked : false;
}

export function createSceneLayer(
  project: Model3DSceneProject,
  rawName?: string,
  rawColor?: string,
): { project: Model3DSceneProject; layer: Model3DLayer } {
  const currentLayers = Array.isArray(project.layers) ? project.layers : [];
  const trimmed = typeof rawName === 'string' ? rawName.trim() : '';
  const color =
    (typeof rawColor === 'string' ? normalizeHexColor(rawColor) : null) ??
    DEFAULT_LAYER_COLORS[currentLayers.length % DEFAULT_LAYER_COLORS.length];

  const layer: Model3DLayer = {
    id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: trimmed || `Réteg #${currentLayers.length + 1}`,
    order: currentLayers.length,
    color,
    visible: true,
    locked: false,
  };

  return {
    layer,
    project: {
      ...project,
      layers: [...currentLayers, layer],
    },
  };
}

export function renameSceneLayer(
  project: Model3DSceneProject,
  layerId: string,
  rawName: string,
): Model3DSceneProject | null {
  if (typeof rawName !== 'string') return null;
  const trimmed = rawName.trim();
  if (!trimmed) return null;
  const currentLayers = Array.isArray(project.layers) ? project.layers : [];
  if (!currentLayers.some((l) => l.id === layerId)) return null;

  return {
    ...project,
    layers: currentLayers.map((l) => (l.id === layerId ? { ...l, name: trimmed } : l)),
  };
}

export function deleteSceneLayer(
  project: Model3DSceneProject,
  layerId: string,
): Model3DSceneProject {
  const currentLayers = Array.isArray(project.layers) ? project.layers : [];
  const remaining = currentLayers
    .filter((l) => l.id !== layerId)
    .sort((a, b) => a.order - b.order)
    .map((l, idx) => ({ ...l, order: idx }));

  return {
    ...project,
    layers: remaining,
    objects: project.objects.map((o) =>
      o.layerId === layerId ? { ...o, layerId: null } : o,
    ),
  };
}

export function moveSceneLayerOrder(
  project: Model3DSceneProject,
  layerId: string,
  direction: 'up' | 'down',
): Model3DSceneProject {
  const currentLayers = Array.isArray(project.layers) ? [...project.layers] : [];
  currentLayers.sort((a, b) => a.order - b.order);
  const idx = currentLayers.findIndex((l) => l.id === layerId);
  if (idx < 0) return project;

  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= currentLayers.length) return project;

  const temp = currentLayers[idx];
  currentLayers[idx] = currentLayers[swapIdx];
  currentLayers[swapIdx] = temp;

  return {
    ...project,
    layers: currentLayers.map((l, order) => ({ ...l, order })),
  };
}

export function setSceneLayerColor(
  project: Model3DSceneProject,
  layerId: string,
  rawColor: string,
): Model3DSceneProject | null {
  const normalized = normalizeHexColor(rawColor);
  if (!normalized) return null;
  const currentLayers = Array.isArray(project.layers) ? project.layers : [];
  if (!currentLayers.some((l) => l.id === layerId)) return null;

  return {
    ...project,
    layers: currentLayers.map((l) => (l.id === layerId ? { ...l, color: normalized } : l)),
  };
}

export function toggleSceneLayerVisibility(
  project: Model3DSceneProject,
  layerId: string,
): Model3DSceneProject {
  const currentLayers = Array.isArray(project.layers) ? project.layers : [];
  return {
    ...project,
    layers: currentLayers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
  };
}

export function toggleSceneLayerLock(
  project: Model3DSceneProject,
  layerId: string,
): Model3DSceneProject {
  const currentLayers = Array.isArray(project.layers) ? project.layers : [];
  return {
    ...project,
    layers: currentLayers.map((l) => (l.id === layerId ? { ...l, locked: !l.locked } : l)),
  };
}

export function assignObjectToLayer(
  project: Model3DSceneProject,
  objectId: string,
  layerId: string | null,
): Model3DSceneProject {
  return assignObjectsToLayer(project, [objectId], layerId);
}

export function assignObjectsToLayer(
  project: Model3DSceneProject,
  objectIds: string[],
  layerId: string | null,
): Model3DSceneProject {
  const idSet = new Set(objectIds);
  if (idSet.size === 0) return project;
  const currentLayers = Array.isArray(project.layers) ? project.layers : [];
  const validLayerId =
    layerId && currentLayers.some((l) => l.id === layerId) ? layerId : null;

  return {
    ...project,
    objects: project.objects.map((o) =>
      idSet.has(o.id) ? { ...o, layerId: validLayerId } : o,
    ),
  };
}

export function getObjectIdsInLayer(
  project: Model3DSceneProject,
  layerId: string,
  visibleOnly = false,
): string[] {
  return project.objects
    .filter((o) => o.layerId === layerId)
    .filter((o) => (!visibleOnly ? true : getEffectiveObjectVisibility(o, project.layers)))
    .map((o) => o.id);
}
