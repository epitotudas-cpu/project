import type * as THREE from 'three';
import {
  MAX_LEARNING_3D_MODEL_BYTES,
  validateGlbHeaderClient,
} from '../services/learning3dModelService';
import {
  MIN_GEOMETRY_SIZE_METERS,
  getEffectiveObjectVisibility,
  normalizeHexColor,
  serializeSceneProject,
  type Model3DAnimationStep,
  type Model3DSceneObject,
  type Model3DSceneProject,
} from './model3dScene';

export interface GlbExportSuccess {
  ok: true;
  blob: Blob;
  file: File;
  bytes: Uint8Array;
  sizeBytes: number;
  sizeMbText: string;
  objectCount: number;
  dracoCompressed: false;
  sceneSnapshot: Model3DSceneProject;
}

export interface GlbExportFailure {
  ok: false;
  error: string;
  sizeBytes?: number;
  sizeMbText?: string;
}

export type GlbExportResult = GlbExportSuccess | GlbExportFailure;

const VALID_PRIMITIVES = new Set(['box', 'sphere', 'cylinder', 'cone', 'plane']);

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function formatBytesAsMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(2);
}

function isObjectVisibleInAnyAnimationStep(
  objectId: string,
  steps?: Model3DAnimationStep[],
): boolean {
  return Array.isArray(steps) && steps.some((step) => step.objectStates?.[objectId]?.visible === true);
}

function isObjectExportable(
  obj: Model3DSceneObject,
  project: Pick<Model3DSceneProject, 'layers' | 'animationSteps'>,
): boolean {
  return (
    getEffectiveObjectVisibility(obj, project.layers) ||
    isObjectVisibleInAnyAnimationStep(obj.id, project.animationSteps)
  );
}

export function validateSceneForGlbExport(
  project: Model3DSceneProject,
): { ok: true; visibleObjects: Model3DSceneObject[] } | { ok: false; error: string } {
  if (!project || !Array.isArray(project.objects) || project.objects.length === 0) {
    return {
      ok: false,
      error: 'A jelenet üres. Adj hozzá legalább egy 3D objektumot az exportáláshoz.',
    };
  }

  const visibleObjects = project.objects.filter(
    (o) => o && isObjectExportable(o, project),
  );
  if (visibleObjects.length === 0) {
    return {
      ok: false,
      error: 'Nincs exportálható (látható) 3D objektum a jelenetben.',
    };
  }

  for (const obj of visibleObjects) {
    if (!VALID_PRIMITIVES.has(obj.primitiveType)) {
      return {
        ok: false,
        error: `Nem exportálható objektumtípus (${obj.name || obj.id}).`,
      };
    }

    const d = obj.dimensions;
    if (
      !d ||
      !isFiniteNum(d.width) ||
      !isFiniteNum(d.height) ||
      !isFiniteNum(d.depth) ||
      d.width < MIN_GEOMETRY_SIZE_METERS ||
      d.height < MIN_GEOMETRY_SIZE_METERS ||
      d.depth < MIN_GEOMETRY_SIZE_METERS
    ) {
      return {
        ok: false,
        error: `Érvénytelen geometria méretek az objektumnál: ${obj.name || obj.id}.`,
      };
    }

    const p = obj.position;
    const r = obj.rotation;
    const s = obj.scale;
    if (
      !p ||
      !isFiniteNum(p.x) ||
      !isFiniteNum(p.y) ||
      !isFiniteNum(p.z) ||
      !r ||
      !isFiniteNum(r.x) ||
      !isFiniteNum(r.y) ||
      !isFiniteNum(r.z) ||
      !s ||
      !isFiniteNum(s.x) ||
      !isFiniteNum(s.y) ||
      !isFiniteNum(s.z) ||
      s.x < MIN_GEOMETRY_SIZE_METERS ||
      s.y < MIN_GEOMETRY_SIZE_METERS ||
      s.z < MIN_GEOMETRY_SIZE_METERS
    ) {
      return {
        ok: false,
        error: `Érvénytelen transzformációs értékek az objektumnál: ${obj.name || obj.id}.`,
      };
    }

    const m = obj.material;
    if (
      !m ||
      !normalizeHexColor(m.color) ||
      !isFiniteNum(m.roughness) ||
      m.roughness < 0 ||
      m.roughness > 1 ||
      !isFiniteNum(m.metalness) ||
      m.metalness < 0 ||
      m.metalness > 1 ||
      !isFiniteNum(m.opacity) ||
      m.opacity < 0 ||
      m.opacity > 1
    ) {
      return {
        ok: false,
        error: `Érvénytelen anyagbeállítások az objektumnál: ${obj.name || obj.id}.`,
      };
    }
  }

  return { ok: true, visibleObjects };
}

function createExportGeometry(
  THREEModule: typeof THREE,
  item: Model3DSceneObject,
): THREE.BufferGeometry {
  const { width, height, depth } = item.dimensions;
  switch (item.primitiveType) {
    case 'sphere':
      return new THREEModule.SphereGeometry(Math.max(width / 2, 0.05), 24, 16);
    case 'cylinder':
      return new THREEModule.CylinderGeometry(
        Math.max(width / 2, 0.05),
        Math.max(depth / 2, 0.05),
        height,
        24,
      );
    case 'cone':
      return new THREEModule.ConeGeometry(Math.max(width / 2, 0.05), height, 24);
    case 'plane': {
      const geo = new THREEModule.PlaneGeometry(width, depth);
      geo.rotateX(-Math.PI / 2);
      return geo;
    }
    case 'box':
    default:
      return new THREEModule.BoxGeometry(width, height, depth);
  }
}

function createExportMesh(
  THREEModule: typeof THREE,
  item: Model3DSceneObject,
  initialVisible: boolean,
): THREE.Mesh {
  const geometry = createExportGeometry(THREEModule, item);
  const opacity = item.material.opacity;
  const isTransparent = opacity < 1 || Boolean(item.material.transparent);

  const material = new THREEModule.MeshStandardMaterial({
    color: new THREEModule.Color(item.material.color),
    metalness: item.material.metalness,
    roughness: item.material.roughness,
    opacity,
    transparent: isTransparent,
    depthWrite: !isTransparent,
    side: item.primitiveType === 'plane' ? THREEModule.DoubleSide : THREEModule.FrontSide,
  });

  const mesh = new THREEModule.Mesh(geometry, material);
  mesh.name = item.name;
  mesh.visible = initialVisible;
  mesh.userData = initialVisible
    ? { objectId: item.id }
    : { objectId: item.id, initialVisible: false };
  mesh.position.set(item.position.x, item.position.y, item.position.z);
  mesh.rotation.set(item.rotation.x, item.rotation.y, item.rotation.z);
  mesh.scale.set(item.scale.x, item.scale.y, item.scale.z);
  return mesh;
}

function disposeTemporarySceneResources(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.geometry && typeof mesh.geometry.dispose === 'function') {
      mesh.geometry.dispose();
    }
    if (mesh.material) {
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((mat) => mat.dispose());
      } else if (typeof mesh.material.dispose === 'function') {
        mesh.material.dispose();
      }
    }
  });
}

export async function exportSceneToGlb(
  project: Model3DSceneProject,
  options?: { maxBytes?: number },
): Promise<GlbExportResult> {
  const validation = validateSceneForGlbExport(project);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const maxBytes = options?.maxBytes ?? MAX_LEARNING_3D_MODEL_BYTES;
  const sceneSnapshot = serializeSceneProject(project);
  const visibleObjects = sceneSnapshot.objects.filter((o) =>
    isObjectExportable(o, sceneSnapshot),
  );

  const [THREEModule, { GLTFExporter }] = await Promise.all([
    import('three'),
    import('three/examples/jsm/exporters/GLTFExporter.js'),
  ]);

  const exportScene = new THREEModule.Scene();
  exportScene.name = 'EpitotudasScene';

  const groupMap = new Map<string, THREE.Group>();
  for (const grp of sceneSnapshot.groups) {
    const hasVisibleMember = visibleObjects.some((o) => o.groupId === grp.id);
    if (!hasVisibleMember) continue;
    const threeGroup = new THREEModule.Group();
    threeGroup.name = grp.name;
    exportScene.add(threeGroup);
    groupMap.set(grp.id, threeGroup);
  }

  for (const obj of visibleObjects) {
    const initialVisible = getEffectiveObjectVisibility(obj, sceneSnapshot.layers);
    const mesh = createExportMesh(THREEModule, obj, initialVisible);
    const parentGroup = obj.groupId ? groupMap.get(obj.groupId) : undefined;
    if (parentGroup) {
      parentGroup.add(mesh);
    } else {
      exportScene.add(mesh);
    }
  }

  try {
    const exporter = new GLTFExporter();
    const result = await exporter.parseAsync(exportScene, {
      binary: true,
      onlyVisible: false,
    });

    if (!(result instanceof ArrayBuffer)) {
      return {
        ok: false,
        error: 'A GLB export nem bináris formátumot adott vissza.',
      };
    }

    const bytes = new Uint8Array(result);
    const sizeBytes = bytes.byteLength;
    const sizeMbText = formatBytesAsMb(sizeBytes);

    const headerError = validateGlbHeaderClient(bytes, sizeBytes);
    if (headerError) {
      return {
        ok: false,
        error: headerError,
        sizeBytes,
        sizeMbText,
      };
    }

    if (sizeBytes > maxBytes) {
      const limitMb = formatBytesAsMb(maxBytes);
      return {
        ok: false,
        error: `Az exportált GLB fájl mérete (${sizeMbText} MB) meghaladja a megengedett ${limitMb} MB korlátot. Csökkentsd az objektumok számát!`,
        sizeBytes,
        sizeMbText,
      };
    }

    const blob = new Blob([result], { type: 'model/gltf-binary' });
    const file = new File([blob], `epitotudas-scene-${Date.now()}.glb`, {
      type: 'model/gltf-binary',
    });

    return {
      ok: true,
      blob,
      file,
      bytes,
      sizeBytes,
      sizeMbText,
      objectCount: visibleObjects.length,
      dracoCompressed: false,
      sceneSnapshot,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `GLB exportálási hiba: ${err.message}`
          : 'Váratlan hiba történt a GLB exportálása közben.',
    };
  } finally {
    disposeTemporarySceneResources(exportScene);
  }
}

function isEffectivelyVisibleInHierarchy(obj: THREE.Object3D, stopAt?: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (curr.visible === false) return false;
    if (stopAt && curr === stopAt) break;
    curr = curr.parent;
  }
  return true;
}

export async function exportExternalObject3DToGlb(
  externalRoot: THREE.Object3D,
  project: Model3DSceneProject,
  options?: { maxBytes?: number },
): Promise<GlbExportResult> {
  const maxBytes = options?.maxBytes ?? MAX_LEARNING_3D_MODEL_BYTES;

  let visibleMeshCount = 0;
  const nameCounts = new Map<string, number>();
  const nameOrder: string[] = [];

  externalRoot.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!isEffectivelyVisibleInHierarchy(mesh, externalRoot)) return;
    visibleMeshCount += 1;
    if (typeof mesh.name === 'string') {
      const trimmed = mesh.name.trim();
      if (trimmed && trimmed !== 'world') {
        const nextCount = (nameCounts.get(trimmed) ?? 0) + 1;
        nameCounts.set(trimmed, nextCount);
        if (nextCount === 1) {
          nameOrder.push(trimmed);
        }
      }
    }
  });

  if (visibleMeshCount === 0) {
    return {
      ok: false,
      error: 'Nincs exportálható (látható) 3D elem a betöltött GLB modellben.',
    };
  }

  const visibleUniqueNames = nameOrder.filter((name) => nameCounts.get(name) === 1);
  const savedMaterials: Array<{
    mat: THREE.Material;
    clippingPlanes: THREE.Plane[] | null;
    side: THREE.Side;
    hadOrigSide: boolean;
  }> = [];
  const seenMats = new Set<THREE.Material>();

  externalRoot.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat || seenMats.has(mat)) continue;
      seenMats.add(mat);
      const userData = mat.userData as Record<string, unknown> | undefined;
      const hadOrigSide = Boolean(userData && userData.__origSide !== undefined);
      savedMaterials.push({
        mat,
        clippingPlanes: mat.clippingPlanes ?? null,
        side: mat.side,
        hadOrigSide,
      });
      if (mat.clippingPlanes && mat.clippingPlanes.length > 0) {
        mat.clippingPlanes = [];
      }
      if (hadOrigSide && userData) {
        mat.side = userData.__origSide as THREE.Side;
      }
    }
  });

  try {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const exporter = new GLTFExporter();
    const result = await exporter.parseAsync(externalRoot, {
      binary: true,
      onlyVisible: true,
    });

    if (!(result instanceof ArrayBuffer)) {
      return {
        ok: false,
        error: 'A GLB export nem bináris formátumot adott vissza.',
      };
    }

    const bytes = new Uint8Array(result);
    const sizeBytes = bytes.byteLength;
    const sizeMbText = formatBytesAsMb(sizeBytes);

    const headerError = validateGlbHeaderClient(bytes, sizeBytes);
    if (headerError) {
      return {
        ok: false,
        error: headerError,
        sizeBytes,
        sizeMbText,
      };
    }

    if (sizeBytes > maxBytes) {
      const limitMb = formatBytesAsMb(maxBytes);
      return {
        ok: false,
        error: `Az exportált GLB fájl mérete (${sizeMbText} MB) meghaladja a megengedett ${limitMb} MB korlátot.`,
        sizeBytes,
        sizeMbText,
      };
    }

    const blob = new Blob([result], { type: 'model/gltf-binary' });
    const file = new File([blob], `epitotudas-scene-${Date.now()}.glb`, {
      type: 'model/gltf-binary',
    });

    const sceneSnapshot = serializeSceneProject({
      ...project,
      externalObjectIds: visibleUniqueNames,
      externalNodeOverrides: undefined,
    });

    return {
      ok: true,
      blob,
      file,
      bytes,
      sizeBytes,
      sizeMbText,
      objectCount: visibleMeshCount,
      dracoCompressed: false,
      sceneSnapshot,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `GLB exportálási hiba: ${err.message}`
          : 'Váratlan hiba történt a GLB exportálása közben.',
    };
  } finally {
    for (const entry of savedMaterials) {
      entry.mat.clippingPlanes = entry.clippingPlanes;
      if (entry.hadOrigSide) {
        entry.mat.side = entry.side;
      }
    }
  }
}
