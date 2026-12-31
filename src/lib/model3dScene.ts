export type Model3DUnit = 'mm' | 'cm' | 'm';

export type Model3DPrimitiveType = 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane';

export type Model3DObjectPreset = 'cube' | 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane';

export type Model3DTransformMode = 'translate' | 'rotate' | 'scale';

export type Model3DMaterialType = 'standard' | 'metal';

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
}

export interface Model3DSceneGroup {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
}

export interface Model3DSceneSettings {
  showGrid: boolean;
  showAxes: boolean;
  gridSizeMeters: number;
  gridDivisions: number;
}

export interface Model3DSceneProject {
  version: 1;
  unit: Model3DUnit;
  objects: Model3DSceneObject[];
  groups: Model3DSceneGroup[];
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
