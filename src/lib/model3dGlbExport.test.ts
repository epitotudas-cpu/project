import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  applyObjectTransformMeters,
  createDefaultSceneObject,
  createEmptySceneProject,
  createSceneGroupFromSelection,
  degreesToRadians,
  renameSceneObject,
  toggleSceneObjectVisibility,
  updateObjectMaterialField,
  createSceneLayer,
  assignObjectToLayer,
  toggleSceneLayerVisibility,
  createClippingPlaneConfig,
} from './model3dScene';
import {
  exportExternalObject3DToGlb,
  exportSceneToGlb,
  validateSceneForGlbExport,
} from './model3dGlbExport';

let prevFileReader: typeof globalThis.FileReader | undefined;

beforeAll(() => {
  prevFileReader = globalThis.FileReader;
  if (typeof globalThis.FileReader === 'undefined') {
    class NodeFileReaderPolyfill {
      result: ArrayBuffer | null = null;
      onloadend: (() => void) | null = null;
      onload: (() => void) | null = null;
      onerror: ((err: unknown) => void) | null = null;

      readAsArrayBuffer(blob: Blob) {
        blob
          .arrayBuffer()
          .then((buf) => {
            this.result = buf;
            this.onload?.();
            this.onloadend?.();
          })
          .catch((err) => {
            this.onerror?.(err);
            this.onloadend?.();
          });
      }
    }
    globalThis.FileReader = NodeFileReaderPolyfill as unknown as typeof FileReader;
  }
});

afterAll(() => {
  if (prevFileReader === undefined) {
    delete (globalThis as { FileReader?: typeof FileReader }).FileReader;
  } else {
    globalThis.FileReader = prevFileReader;
  }
});

function extractGlbJsonChunk(bytes: Uint8Array): Record<string, unknown> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const jsonChunkLength = view.getUint32(12, true);
  const jsonChunkType = view.getUint32(16, true);
  expect(jsonChunkType).toBe(0x4e4f534a); // 'JSON'
  const jsonBytes = bytes.slice(20, 20 + jsonChunkLength);
  const jsonText = new TextDecoder().decode(jsonBytes).trim();
  return JSON.parse(jsonText) as Record<string, unknown>;
}

describe('model3dGlbExport (7C-6)', () => {
  it('exports visible objects, groups, transforms, and materials to valid binary GLB while excluding hidden objects and helpers', async () => {
    let project = createEmptySceneProject('cm');
    const cube = createDefaultSceneObject('cube', 1, 0);
    const sphere = createDefaultSceneObject('sphere', 2, 1);
    const hiddenCone = toggleSceneObjectVisibility(
      renameSceneObject(createDefaultSceneObject('cone', 3, 2), 'Rejtett Kúp')!,
    );

    const styledCube = applyObjectTransformMeters(
      updateObjectMaterialField(renameSceneObject(cube, 'Acél Oszlop')!, {
        color: '#22C55E',
        materialType: 'metal',
        roughness: 0.25,
        opacity: 0.6,
      })!,
      {
        position: { x: 1.5, y: 0.5, z: -2.0 },
        rotation: { x: 0, y: degreesToRadians(45), z: 0 },
        scale: { x: 1.2, y: 2.0, z: 1.2 },
      },
    );

    project.objects.push(styledCube, sphere, hiddenCone);
    const grouped = createSceneGroupFromSelection(project, [styledCube.id, sphere.id], 'Szerkezet');
    expect(grouped).not.toBeNull();
    project = grouped!.project;

    const beforeSnapshot = JSON.stringify(project);
    const result = await exportSceneToGlb(project);
    expect(JSON.stringify(project)).toBe(beforeSnapshot);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.objectCount).toBe(2);
    expect(result.dracoCompressed).toBe(false);
    expect(result.file.name.endsWith('.glb')).toBe(true);
    expect(result.file.type).toBe('model/gltf-binary');

    // Verify GLB v2 binary header
    const view = new DataView(result.bytes.buffer, result.bytes.byteOffset, result.bytes.byteLength);
    expect(view.getUint32(0, true)).toBe(0x46546c67); // 'glTF'
    expect(view.getUint32(4, true)).toBe(2);
    expect(view.getUint32(8, true)).toBe(result.sizeBytes);

    // Inspect embedded glTF JSON chunk
    const gltf = extractGlbJsonChunk(result.bytes);
    const nodes =
      (gltf.nodes as Array<{
        name?: string;
        translation?: number[];
        scale?: number[];
        matrix?: number[];
      }>) || [];
    const nodeNames = nodes.map((n) => n.name).filter(Boolean);

    expect(nodeNames).toContain('Szerkezet');
    expect(nodeNames.some((n) => String(n).includes('Acél'))).toBe(true);
    expect(nodeNames.some((n) => String(n).includes('Gömb'))).toBe(true);
    expect(nodeNames.some((n) => String(n).includes('Rejtett'))).toBe(false);
    expect(nodeNames.some((n) => /grid|axes|boxhelper|transformcontrols/i.test(String(n)))).toBe(false);

    const pillarNode = nodes.find((n) => String(n.name || '').includes('Acél'));
    expect(pillarNode).toBeDefined();
    if (pillarNode?.translation) {
      expect(pillarNode.translation[0]).toBeCloseTo(1.5, 4);
      expect(pillarNode.translation[1]).toBeCloseTo(0.5, 4);
      expect(pillarNode.translation[2]).toBeCloseTo(-2.0, 4);
      expect(pillarNode.scale?.[1]).toBeCloseTo(2.0, 4);
    } else {
      expect(pillarNode?.matrix).toHaveLength(16);
      expect(pillarNode?.matrix?.[12]).toBeCloseTo(1.5, 4);
      expect(pillarNode?.matrix?.[13]).toBeCloseTo(0.5, 4);
      expect(pillarNode?.matrix?.[14]).toBeCloseTo(-2.0, 4);
    }

    const materials = (gltf.materials as Array<{
      alphaMode?: string;
      pbrMetallicRoughness?: {
        baseColorFactor?: number[];
        metallicFactor?: number;
        roughnessFactor?: number;
      };
    }>) || [];
    expect(materials.length).toBeGreaterThanOrEqual(2);
    const pillarMat = materials.find((m) => m.alphaMode === 'BLEND');
    expect(pillarMat).toBeDefined();
    expect(pillarMat?.pbrMetallicRoughness?.metallicFactor).toBeCloseTo(0.85, 3);
    expect(pillarMat?.pbrMetallicRoughness?.roughnessFactor).toBeCloseTo(0.25, 3);
    expect(pillarMat?.pbrMetallicRoughness?.baseColorFactor?.[3]).toBeCloseTo(0.6, 3);
  });

  it('rejects empty scenes, all-hidden scenes, and invalid objects before export', async () => {
    const empty = createEmptySceneProject('cm');
    const emptyRes = await exportSceneToGlb(empty);
    expect(emptyRes.ok).toBe(false);

    const allHidden = createEmptySceneProject('cm');
    allHidden.objects.push(toggleSceneObjectVisibility(createDefaultSceneObject('cube', 1, 0)));
    const hiddenRes = await exportSceneToGlb(allHidden);
    expect(hiddenRes.ok).toBe(false);

    const invalidScene = createEmptySceneProject('cm');
    const broken = createDefaultSceneObject('cube', 1, 0);
    broken.position.x = Number.NaN;
    invalidScene.objects.push(broken);
    expect(validateSceneForGlbExport(invalidScene).ok).toBe(false);
    const invalidRes = await exportSceneToGlb(invalidScene);
    expect(invalidRes.ok).toBe(false);
  });

  it('rejects exported GLB when file size strictly exceeds configured maxBytes limit', async () => {
    const project = createEmptySceneProject('cm');
    project.objects.push(createDefaultSceneObject('sphere', 1, 0));

    const tooLarge = await exportSceneToGlb(project, { maxBytes: 512 });
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) {
      expect(tooLarge.sizeBytes).toBeGreaterThan(512);
      expect(tooLarge.error).toContain('MB');
    }
  });

  it('excludes objects belonging to a hidden layer from exported GLB (7D-1)', async () => {
    let project = createEmptySceneProject('cm');
    const visibleObj = renameSceneObject(createDefaultSceneObject('cube', 1, 0), 'Látható Fal')!;
    const hiddenLayerObj = renameSceneObject(createDefaultSceneObject('sphere', 2, 1), 'Rejtett Réteg Elem')!;
    project.objects.push(visibleObj, hiddenLayerObj);

    const l1 = createSceneLayer(project, 'Alapfalazat');
    project = l1.project;
    const l2 = createSceneLayer(project, 'Hőszigetelés');
    project = l2.project;

    project = assignObjectToLayer(project, visibleObj.id, l1.layer.id);
    project = assignObjectToLayer(project, hiddenLayerObj.id, l2.layer.id);
    project = toggleSceneLayerVisibility(project, l2.layer.id);

    const res = await exportSceneToGlb(project);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.objectCount).toBe(1);
    const gltf = extractGlbJsonChunk(res.bytes);
    const nodes = (gltf.nodes as Array<{ name?: string }>) || [];
    const nodeNames = nodes.map((n) => String(n.name || ''));
    expect(nodeNames.some((n) => n.includes('Látható'))).toBe(true);
    expect(nodeNames.some((n) => n.includes('Rejtett'))).toBe(false);
  });

  it('exports original object positions even when exploded view is active (7D-2)', async () => {
    let project = createEmptySceneProject('cm');
    const obj = renameSceneObject(createDefaultSceneObject('cube', 1, 0), 'Eredeti Pozíciójú Kocka')!;
    obj.position = { x: 1, y: 2, z: 3 };
    project.objects.push(obj);
    const l1 = createSceneLayer(project, 'Réteg 1');
    project = assignObjectToLayer(l1.project, obj.id, l1.layer.id);
    project.explodeConfig = {
      enabled: true,
      factor: 1,
      direction: 'y',
      distanceMeters: 5,
      customOffsets: { [obj.id]: { x: 10, y: 10, z: 10 } },
    };

    const res = await exportSceneToGlb(project);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const gltf = extractGlbJsonChunk(res.bytes);
    const nodes = (gltf.nodes as Array<{ name?: string; translation?: number[]; matrix?: number[] }>) || [];
    const node = nodes.find((n) => String(n.name || '').includes('Eredeti'));
    expect(node).toBeDefined();
    if (node?.translation) {
      expect(node.translation[0]).toBeCloseTo(1, 4);
      expect(node.translation[1]).toBeCloseTo(2, 4);
      expect(node.translation[2]).toBeCloseTo(3, 4);
    } else {
      expect(node?.matrix?.[12]).toBeCloseTo(1, 4);
      expect(node?.matrix?.[13]).toBeCloseTo(2, 4);
      expect(node?.matrix?.[14]).toBeCloseTo(3, 4);
    }
  });

  it('excludes clipping helper previews and exports intact geometry when clippingPlanes are active (7D-3)', async () => {
    const project = createEmptySceneProject('cm');
    const obj = renameSceneObject(createDefaultSceneObject('cube', 1, 0), 'Metszett Kocka')!;
    project.objects.push(obj);
    project.clippingPlanes = [createClippingPlaneConfig(0, 'y', 'Födémmetszet')];

    const res = await exportSceneToGlb(project);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.objectCount).toBe(1);
    const gltf = extractGlbJsonChunk(res.bytes);
    const nodes = (gltf.nodes as Array<{ name?: string }>) || [];
    const nodeNames = nodes.map((n) => String(n.name || ''));
    expect(nodeNames.some((n) => n.includes('Metszett'))).toBe(true);
    expect(nodeNames.some((n) => /clip|helper|plane/i.test(n))).toBe(false);
  });

  it('exports unique objectId in glTF node extras and restores node.userData.objectId via GLTFLoader (7D-5)', async () => {
    const project = createEmptySceneProject('cm');
    const obj1 = renameSceneObject(createDefaultSceneObject('cube', 1, 0), 'Elem')!;
    const obj2 = renameSceneObject(createDefaultSceneObject('sphere', 2, 1), 'Elem')!; // intentionally same name!
    project.objects.push(obj1, obj2);

    const res = await exportSceneToGlb(project);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const gltf = extractGlbJsonChunk(res.bytes);
    const nodes = (gltf.nodes as Array<{ extras?: { objectId?: string } }>) || [];
    const exportedIds = nodes
      .map((n) => n.extras?.objectId)
      .filter((id): id is string => typeof id === 'string');
    expect(exportedIds).toContain(obj1.id);
    expect(exportedIds).toContain(obj2.id);
    expect(new Set(exportedIds).size).toBe(2);

    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    const loaded = await loader.parseAsync(
      res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength),
      '',
    );
    const loadedIds: string[] = [];
    loaded.scene.traverse((node) => {
      if (typeof node.userData?.objectId === 'string') {
        loadedIds.push(node.userData.objectId);
      }
    });
    expect(loadedIds).toContain(obj1.id);
    expect(loadedIds).toContain(obj2.id);
  });

  it('exports hidden base objects if they become visible in animationSteps, and excludes permanently hidden ones (7E-1)', async () => {
    const project = createEmptySceneProject('cm');
    const baseVisible = renameSceneObject(createDefaultSceneObject('box', 1, 0), 'Alap Elem')!;
    const animRevealed = {
      ...renameSceneObject(createDefaultSceneObject('cylinder', 2, 1), 'Animált Elem')!,
      visible: false,
    };
    const alwaysHidden = {
      ...renameSceneObject(createDefaultSceneObject('sphere', 3, 2), 'Mindig Rejtett')!,
      visible: false,
    };
    project.objects.push(baseVisible, animRevealed, alwaysHidden);
    project.animationSteps = [
      {
        id: 'step-1',
        title: 'Megjelenés',
        order: 0,
        durationMs: 1000,
        objectStates: {
          [animRevealed.id]: { visible: true },
        },
      },
    ];

    const res = await exportSceneToGlb(project);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.objectCount).toBe(2);

    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    const loaded = await loader.parseAsync(
      res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength),
      '',
    );
    const loadedMap = new Map<string, Record<string, unknown>>();
    loaded.scene.traverse((node) => {
      if (typeof node.userData?.objectId === 'string') {
        loadedMap.set(node.userData.objectId, node.userData);
      }
    });

    expect(loadedMap.has(baseVisible.id)).toBe(true);
    expect(loadedMap.get(baseVisible.id)?.initialVisible).toBeUndefined();
    expect(loadedMap.has(animRevealed.id)).toBe(true);
    expect(loadedMap.get(animRevealed.id)?.initialVisible).toBe(false);
    expect(loadedMap.has(alwaysHidden.id)).toBe(false);
  });

  it('exports plane primitive as PlaneGeometry matching editor canvas', async () => {
    const project = createEmptySceneProject('cm');
    const plane = renameSceneObject(createDefaultSceneObject('plane', 1, 0), 'Padlósík')!;
    project.objects.push(plane);

    const res = await exportSceneToGlb(project);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const loader = new GLTFLoader();
    const loaded = await loader.parseAsync(
      res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength),
      '',
    );
    let planeMeshFound = false;
    loaded.scene.traverse((node) => {
      const m = node as { isMesh?: boolean; name?: string; geometry?: { attributes?: { position?: { count: number } } } };
      if (m.isMesh && m.name?.includes('Padlósík')) {
        planeMeshFound = true;
        // PlaneGeometry has 4 vertices (2 triangles), whereas BoxGeometry has 24 vertices.
        expect(m.geometry?.attributes?.position?.count).toBe(4);
      }
    });
    expect(planeMeshFound).toBe(true);
  });

  it('exports modified external Object3D to GLB, skips hidden meshes, restores material clipping, and clears overrides in snapshot', async () => {
    const THREE = await import('three');
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const root = new THREE.Group();
    const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);

    const matA = new THREE.MeshStandardMaterial({ color: 0x11aa88, side: THREE.DoubleSide });
    matA.userData.__origSide = THREE.FrontSide;
    matA.clippingPlanes = [clipPlane];
    const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matA);
    meshA.name = 'beam_main';
    meshA.position.set(2, 1, -1);
    meshA.rotation.set(0, Math.PI / 4, 0);

    const matB = new THREE.MeshStandardMaterial({ color: 0x888888 });
    const meshB = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), matB);
    meshB.name = 'hidden_bolt';
    meshB.visible = false;

    root.add(meshA, meshB);

    const project = createEmptySceneProject('cm');
    project.externalObjectIds = ['beam_main', 'hidden_bolt'];
    project.externalNodeOverrides = {
      beam_main: {
        position: { x: 2, y: 1, z: -1 },
        rotation: { x: 0, y: Math.PI / 4, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        visible: true,
      },
      hidden_bolt: {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        visible: false,
      },
    };

    const res = await exportExternalObject3DToGlb(root, project);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    // Live root materials must be restored after export and not disposed
    expect(matA.clippingPlanes).toEqual([clipPlane]);
    expect(matA.side).toBe(THREE.DoubleSide);

    // Snapshot stores only visible exported node IDs and clears baked-in overrides
    expect(res.objectCount).toBe(1);
    expect(res.sceneSnapshot.externalObjectIds).toEqual(['beam_main']);
    expect(res.sceneSnapshot.externalNodeOverrides).toBeUndefined();

    // Verify exported GLB reloads cleanly with transformed meshA and without hidden meshB
    const loader = new GLTFLoader();
    const loaded = await loader.parseAsync(
      res.bytes.buffer.slice(res.bytes.byteOffset, res.bytes.byteOffset + res.bytes.byteLength),
      '',
    );
    const loadedNames: string[] = [];
    let loadedBeamPos: { x: number; y: number; z: number } | null = null;
    loaded.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        loadedNames.push(obj.name);
        if (obj.name === 'beam_main') {
          loadedBeamPos = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
        }
      }
    });
    expect(loadedNames).toEqual(['beam_main']);
    expect(loadedBeamPos).not.toBeNull();
    expect(loadedBeamPos!.x).toBeCloseTo(2, 3);
    expect(loadedBeamPos!.y).toBeCloseTo(1, 3);
    expect(loadedBeamPos!.z).toBeCloseTo(-1, 3);

    meshA.geometry.dispose();
    matA.dispose();
    meshB.geometry.dispose();
    matB.dispose();
  });
});
