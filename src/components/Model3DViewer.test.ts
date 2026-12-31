import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  sanitizeModel3dUrl,
  ModelFetchError,
  mapModelLoadError,
  buildUniqueObjectNodeMap,
  applyViewerExplodeToNodes,
  applyViewerAnimationPoseToNodes,
  createViewerPointerPickTracker,
  resolveUniqueObjectIdFromHitObject,
  pickViewerObjectIdAtClientPoint,
} from './Model3DViewer';
import * as THREE from 'three';
import {
  assignObjectToLayer,
  captureAnimationStepFromScene,
  createDefaultSceneObject,
  createEmptySceneProject,
  createSceneLayer,
  deserializeSceneProject,
  renameSceneObject,
  serializeSceneProjectToJson,
  type Model3DAnimationStep,
  type Model3DPrimitiveType,
} from '../lib/model3dScene';
import { exportSceneToGlb } from '../lib/model3dGlbExport';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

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

function makeMockNode(position: { x: number; y: number; z: number }, objectId?: unknown) {
  const pos = {
    x: position.x,
    y: position.y,
    z: position.z,
    set(nx: number, ny: number, nz: number) {
      this.x = nx;
      this.y = ny;
      this.z = nz;
      return this;
    },
  };
  return {
    userData: objectId !== undefined ? { objectId } : {},
    position: pos,
  };
}

function makeMockRoot(nodes: Array<ReturnType<typeof makeMockNode>>) {
  return {
    traverse(cb: (obj: ReturnType<typeof makeMockNode>) => void) {
      for (const n of nodes) cb(n);
    },
  };
}

describe('sanitizeModel3dUrl', () => {
  it('accepts valid HTTPS URLs on models.epitotudas.hu', () => {
    expect(
      sanitizeModel3dUrl('https://models.epitotudas.hu/models/admin/u1/test.glb'),
    ).toBe('https://models.epitotudas.hu/models/admin/u1/test.glb');
  });

  it('rejects HTTP, external domains, substring spoofs, credentials, and invalid URLs', () => {
    expect(sanitizeModel3dUrl('http://models.epitotudas.hu/models/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('https://evil.com/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('https://models.epitotudas.hu.evil.com/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('https://evil.com/?ref=models.epitotudas.hu')).toBeNull();
    expect(sanitizeModel3dUrl('https://user:pass@models.epitotudas.hu/test.glb')).toBeNull();
    expect(sanitizeModel3dUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeModel3dUrl('')).toBeNull();
    expect(sanitizeModel3dUrl(undefined)).toBeNull();
  });
});

describe('mapModelLoadError', () => {
  it('maps HTTP 403, 404, AbortError, and generic errors cleanly without leaking URLs', () => {
    expect(mapModelLoadError(new ModelFetchError('denied', 403))).toContain('403');
    expect(mapModelLoadError(new ModelFetchError('missing', 404))).toContain('404');
    const abortErr = new Error('aborted');
    abortErr.name = 'AbortError';
    expect(mapModelLoadError(abortErr)).toContain('időtúllépés');
    const generic = mapModelLoadError(new Error('secret https://internal.example?token=abc'));
    expect(generic).not.toContain('token=abc');
    expect(generic).toContain('betöltése sikertelen');
  });
});

describe('Model3DViewer exploded view & objectId matching (7D-5)', () => {
  it('matches only unique valid objectIds and skips missing, unknown, or duplicate IDs', () => {
    const obj1 = createDefaultSceneObject('cube', 1, 0);
    const obj2 = createDefaultSceneObject('sphere', 2, 1);

    const n1 = makeMockNode({ x: 0, y: 0.5, z: 0 }, obj1.id);
    const nDupA = makeMockNode({ x: 1, y: 0.5, z: 0 }, obj2.id);
    const nDupB = makeMockNode({ x: 2, y: 0.5, z: 0 }, obj2.id);
    const nUnknown = makeMockNode({ x: 3, y: 0, z: 0 }, 'unknown-id');
    const nMissing = makeMockNode({ x: 4, y: 0, z: 0 });

    const map = buildUniqueObjectNodeMap(
      makeMockRoot([n1, nDupA, nDupB, nUnknown, nMissing]),
      [obj1, obj2],
    );

    expect(map.size).toBe(1);
    expect(map.has(obj1.id)).toBe(true);
    expect(map.has(obj2.id)).toBe(false);

    // External/legacy GLB without objectIds returns empty map and does not move nodes
    const legacyRoot = makeMockRoot([nMissing]);
    const legacyMap = buildUniqueObjectNodeMap(legacyRoot, [obj1]);
    expect(legacyMap.size).toBe(0);
    expect(
      applyViewerExplodeToNodes(legacyMap, createEmptySceneProject('cm'), {
        enabled: true,
        factor: 1,
        direction: 'y',
        distanceMeters: 2,
      }),
    ).toBe(false);
    expect(nMissing.position).toMatchObject({ x: 4, y: 0, z: 0 });
  });

  it('applies non-accumulating explode offsets across rapid view switches and restores original positions when disabled', () => {
    let project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    const obj2 = createDefaultSceneObject('box', 2, 1);
    obj1.position = { x: 0, y: 1, z: 0 };
    obj2.position = { x: 0, y: 1, z: 0 };
    project.objects.push(obj1, obj2);

    const l1 = createSceneLayer(project, 'Réteg 1');
    project = l1.project;
    const l2 = createSceneLayer(project, 'Réteg 2');
    project = l2.project;
    project = assignObjectToLayer(project, obj1.id, l1.layer.id);
    project = assignObjectToLayer(project, obj2.id, l2.layer.id);

    const n1 = makeMockNode({ ...obj1.position }, obj1.id);
    const n2 = makeMockNode({ ...obj2.position }, obj2.id);
    const nodeMap = buildUniqueObjectNodeMap(makeMockRoot([n1, n2]), project.objects);

    // Switch 1: 100% Y explode (distance 2m -> slots -0.5, +0.5 -> offsets -1, +1)
    expect(
      applyViewerExplodeToNodes(nodeMap, project, {
        enabled: true,
        factor: 1,
        direction: 'y',
        distanceMeters: 2,
      }),
    ).toBe(true);
    expect(n1.position.y).toBeCloseTo(0, 6);
    expect(n2.position.y).toBeCloseTo(2, 6);

    // Switch 2 (rapid): 50% Y explode -> must NOT accumulate on previous 0 / 2 positions!
    applyViewerExplodeToNodes(nodeMap, project, {
      enabled: true,
      factor: 0.5,
      direction: 'y',
      distanceMeters: 2,
    });
    expect(n1.position.y).toBeCloseTo(0.5, 6);
    expect(n2.position.y).toBeCloseTo(1.5, 6);

    // Switch 3: Disabled -> restores exact original positions
    expect(
      applyViewerExplodeToNodes(nodeMap, project, {
        enabled: false,
        factor: 1,
        direction: 'y',
        distanceMeters: 2,
      }),
    ).toBe(false);
    expect(n1.position).toMatchObject({ x: 0, y: 1, z: 0 });
    expect(n2.position).toMatchObject({ x: 0, y: 1, z: 0 });
  });

  it('captures originalRotation, originalScale and originalVisible in buildUniqueObjectNodeMap (7E-1)', () => {
    const project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    const obj2 = createDefaultSceneObject('cylinder', 2, 1);
    project.objects.push(obj1, obj2);

    const n1 = {
      ...makeMockNode({ x: 1, y: 2, z: 3 }, obj1.id),
      rotation: { x: 0.1, y: 0.2, z: 0.3 },
      scale: { x: 1.5, y: 2, z: 0.5 },
      visible: true,
    };
    const n2 = {
      userData: { objectId: obj2.id, initialVisible: false },
      position: makeMockNode({ x: 0, y: 0, z: 0 }, obj2.id).position,
      visible: true,
    };

    const nodeMap = buildUniqueObjectNodeMap(makeMockRoot([n1, n2]), project.objects);
    expect(nodeMap.get(obj1.id)?.originalRotation).toEqual({ x: 0.1, y: 0.2, z: 0.3 });
    expect(nodeMap.get(obj1.id)?.originalScale).toEqual({ x: 1.5, y: 2, z: 0.5 });
    expect(nodeMap.get(obj1.id)?.originalVisible).toBe(true);

    expect(nodeMap.get(obj2.id)?.originalRotation).toEqual({ x: 0, y: 0, z: 0 });
    expect(nodeMap.get(obj2.id)?.originalScale).toEqual({ x: 1, y: 1, z: 1 });
    expect(nodeMap.get(obj2.id)?.originalVisible).toBe(false);
  });

  it('interpolates position, quaternion rotation, scale, visibility and restores original state (7E-3)', () => {
    const project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    const obj2 = createDefaultSceneObject('cylinder', 2, 1);
    project.objects.push(obj1, obj2);

    const makeFullNode = (
      pos: { x: number; y: number; z: number },
      objectId: string,
      initialVisible = true,
    ) => {
      const base = makeMockNode(pos, objectId);
      const rot = {
        x: 0,
        y: 0,
        z: 0,
        set(nx: number, ny: number, nz: number) {
          this.x = nx;
          this.y = ny;
          this.z = nz;
          return this;
        },
      };
      const quat = new THREE.Quaternion();
      const scl = {
        x: 1,
        y: 1,
        z: 1,
        set(nx: number, ny: number, nz: number) {
          this.x = nx;
          this.y = ny;
          this.z = nz;
          return this;
        },
      };
      return {
        ...base,
        userData: initialVisible ? { objectId } : { objectId, initialVisible: false },
        rotation: rot,
        quaternion: quat,
        scale: scl,
        visible: initialVisible,
      };
    };

    const n1 = makeFullNode({ x: 0, y: 0, z: 0 }, obj1.id, true);
    const n2 = makeFullNode({ x: 2, y: 0, z: 0 }, obj2.id, false);
    const nodeMap = buildUniqueObjectNodeMap(makeMockRoot([n1, n2]), project.objects);

    const step1: Model3DAnimationStep = {
      id: 'step-1',
      title: '1. lépés',
      order: 0,
      durationMs: 1000,
      objectStates: {
        [obj1.id]: {
          position: { x: 4, y: 0, z: 0 },
          rotation: { x: 0, y: Math.PI / 2, z: 0 },
          scale: { x: 2, y: 2, z: 2 },
          visible: true,
        },
        [obj2.id]: {
          position: { x: 2, y: 3, z: 0 },
          visible: true,
        },
      },
    };

    // Halfway through step 1 (progress = 0.5 -> cubic ease = 0.875)
    expect(applyViewerAnimationPoseToNodes(nodeMap, null, step1, 0.5, THREE)).toBe(true);
    expect(n1.position.x).toBeCloseTo(3.5, 4);
    expect(n1.scale.x).toBeCloseTo(1.875, 4);
    expect(n2.visible).toBe(true);
    expect(n2.position.y).toBeCloseTo(2.625, 4);

    // Quaternion slerp produces non-identity quaternion toward Y=90deg
    const expectedMidQuat = new THREE.Quaternion().slerpQuaternions(
      new THREE.Quaternion(),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)),
      0.875,
    );
    expect(n1.quaternion.y).toBeCloseTo(expectedMidQuat.y, 4);
    expect(n1.quaternion.w).toBeCloseTo(expectedMidQuat.w, 4);

    // Complete step 1 (progress = 1)
    applyViewerAnimationPoseToNodes(nodeMap, null, step1, 1, THREE);
    expect(n1.position.x).toBeCloseTo(4, 5);
    expect(n1.scale.x).toBeCloseTo(2, 5);

    // Reset back to original GLB state (toStep = null)
    expect(applyViewerAnimationPoseToNodes(nodeMap, null, null, 0, THREE)).toBe(false);
    expect(n1.position).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(n1.scale).toMatchObject({ x: 1, y: 1, z: 1 });
    expect(n1.visible).toBe(true);
    expect(n2.position).toMatchObject({ x: 2, y: 0, z: 0 });
    expect(n2.visible).toBe(false);

    // Legacy GLB without objectId -> empty nodeMap safely returns false without throwing
    const legacyMap = buildUniqueObjectNodeMap(
      makeMockRoot([makeMockNode({ x: 1, y: 1, z: 1 })]),
      project.objects,
    );
    expect(legacyMap.size).toBe(0);
    expect(applyViewerAnimationPoseToNodes(legacyMap, null, step1, 1, THREE)).toBe(false);
  });

  it('maps animation states by unique objectId even when two objects share identical names across GLB export/import (7E-4)', async () => {
    const project = createEmptySceneProject('cm');
    const objA = renameSceneObject(createDefaultSceneObject('box', 1, 0), 'Pillér')!;
    const objB = {
      ...renameSceneObject(createDefaultSceneObject('cylinder', 2, 1), 'Pillér')!,
      visible: false,
    };
    objA.position = { x: -1, y: 0, z: 0 };
    objB.position = { x: 1, y: 0, z: 0 };
    project.objects.push(objA, objB);

    const step1: Model3DAnimationStep = {
      id: 'step-1',
      title: 'Első lépés',
      order: 0,
      durationMs: 1000,
      objectStates: {
        [objA.id]: { position: { x: -3, y: 2, z: 0 }, visible: true },
        [objB.id]: { position: { x: 3, y: 4, z: 0 }, visible: true },
      },
    };
    project.animationSteps = [step1];

    const glb = await exportSceneToGlb(project);
    expect(glb.ok).toBe(true);
    if (!glb.ok) return;

    const restoredJson = deserializeSceneProject(serializeSceneProjectToJson(project));
    expect(restoredJson.ok).toBe(true);
    if (!restoredJson.ok) return;

    const loader = new GLTFLoader();
    const loaded = await loader.parseAsync(
      glb.bytes.buffer.slice(glb.bytes.byteOffset, glb.bytes.byteOffset + glb.bytes.byteLength),
      '',
    );

    const nodeMap = buildUniqueObjectNodeMap(loaded.scene, restoredJson.value.objects);
    expect(nodeMap.size).toBe(2);
    expect(nodeMap.get(objA.id)?.originalVisible).toBe(true);
    expect(nodeMap.get(objB.id)?.originalVisible).toBe(false);

    applyViewerAnimationPoseToNodes(
      nodeMap,
      null,
      restoredJson.value.animationSteps![0],
      1,
      THREE,
    );
    expect(nodeMap.get(objA.id)?.node.position.x).toBeCloseTo(-3, 4);
    expect(nodeMap.get(objA.id)?.node.position.y).toBeCloseTo(2, 4);
    expect(nodeMap.get(objB.id)?.node.position.x).toBeCloseTo(3, 4);
    expect(nodeMap.get(objB.id)?.node.position.y).toBeCloseTo(4, 4);
    expect(nodeMap.get(objB.id)?.node.visible).toBe(true);
  });

  it('benchmarks 100 objects with 10 animation steps end-to-end across export, load and interpolation (7E-4)', async () => {
    const project = createEmptySceneProject('cm');
    const types: Model3DPrimitiveType[] = ['box', 'cylinder', 'sphere', 'cone', 'plane'];
    for (let i = 0; i < 100; i++) {
      const obj = createDefaultSceneObject(types[i % types.length], i + 1, i);
      obj.position = { x: (i % 10) * 1.5, y: 0, z: Math.floor(i / 10) * 1.5 };
      if (i % 5 === 0) obj.visible = false;
      project.objects.push(obj);
    }

    const steps: Model3DAnimationStep[] = [];
    for (let s = 0; s < 10; s++) {
      const snap = captureAnimationStepFromScene(
        { ...project, animationSteps: steps },
        { position: { x: 8 + s, y: 6, z: 12 }, target: { x: 5, y: 0, z: 5 } },
        { title: `Lépés ${s + 1}`, durationMs: 800 },
      )!;
      for (let i = 0; i < project.objects.length; i++) {
        const oid = project.objects[i].id;
        snap.objectStates![oid] = {
          position: { x: (i % 10) * 1.5, y: s * 0.25, z: Math.floor(i / 10) * 1.5 },
          rotation: { x: 0, y: s * 0.15, z: 0 },
          scale: { x: 1 + s * 0.02, y: 1, z: 1 },
          visible: i % 5 !== 0 || s >= 3,
        };
      }
      steps.push(snap);
    }
    project.animationSteps = steps;

    const t0 = performance.now();
    const glb = await exportSceneToGlb(project);
    const tExport = performance.now() - t0;
    expect(glb.ok).toBe(true);
    if (!glb.ok) return;
    expect(glb.objectCount).toBe(100);

    const t1 = performance.now();
    const loader = new GLTFLoader();
    const loaded = await loader.parseAsync(
      glb.bytes.buffer.slice(glb.bytes.byteOffset, glb.bytes.byteOffset + glb.bytes.byteLength),
      '',
    );
    const tLoad = performance.now() - t1;

    const nodeMap = buildUniqueObjectNodeMap(loaded.scene, project.objects);
    expect(nodeMap.size).toBe(100);

    const t2 = performance.now();
    for (let s = 0; s < steps.length; s++) {
      const prev = s > 0 ? steps[s - 1] : null;
      applyViewerAnimationPoseToNodes(nodeMap, prev, steps[s], 0.5, THREE);
      applyViewerAnimationPoseToNodes(nodeMap, prev, steps[s], 1, THREE);
    }
    const tInterp = performance.now() - t2;

    // Restore original state
    applyViewerAnimationPoseToNodes(nodeMap, null, null, 0, THREE);
    const memMb = Math.round((process.memoryUsage().heapUsed / (1024 * 1024)) * 100) / 100;

    console.info(
      `[7E-4 100-obj benchmark] glbBytes=${glb.sizeBytes}, exportMs=${tExport.toFixed(1)}, loadMs=${tLoad.toFixed(1)}, interp20FramesMs=${tInterp.toFixed(1)}, heapUsedMB=${memMb}`,
    );

    loaded.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose?.();
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => m.dispose());
      else mesh.material?.dispose?.();
    });
  });

  it('handles Raycaster picking, parent group objectId, missing/duplicate objectId and pointer thresholds (7F-1)', () => {
    const project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    const obj2 = createDefaultSceneObject('cylinder', 2, 1);
    const objDup = createDefaultSceneObject('sphere', 3, 2);
    project.objects.push(obj1, obj2, objDup);

    // Build Three.js scene with:
    // 1) direct mesh with obj1.id
    // 2) parent group with obj2.id containing child mesh without objectId
    // 3) duplicate objDup.id meshes (must be excluded!)
    // 4) mesh with no objectId
    const root = new THREE.Group();
    const m1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    m1.userData = { objectId: obj1.id };

    const g2 = new THREE.Group();
    g2.userData = { objectId: obj2.id };
    const m2Child = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    g2.add(m2Child);

    const mDup1 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    mDup1.userData = { objectId: objDup.id };
    const mDup2 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    mDup2.userData = { objectId: objDup.id };

    const mNoId = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());

    root.add(m1, g2, mDup1, mDup2, mNoId);

    const nodeMap = buildUniqueObjectNodeMap(root, project.objects);
    expect(nodeMap.has(obj1.id)).toBe(true);
    expect(nodeMap.has(obj2.id)).toBe(true);
    expect(nodeMap.has(objDup.id)).toBe(false);

    // Parent group objectId resolution
    expect(resolveUniqueObjectIdFromHitObject(m1, nodeMap)).toBe(obj1.id);
    expect(resolveUniqueObjectIdFromHitObject(m2Child, nodeMap)).toBe(obj2.id);
    expect(resolveUniqueObjectIdFromHitObject(mDup1, nodeMap)).toBeNull();
    expect(resolveUniqueObjectIdFromHitObject(mNoId, nodeMap)).toBeNull();

    // Raycaster pick with mock raycaster returning hits
    const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    const rect = { left: 0, top: 0, width: 200, height: 200 };
    expect(
      pickViewerObjectIdAtClientPoint({
        clientX: 100,
        clientY: 100,
        rect,
        camera: cam,
        loadedRoot: root,
        nodeMap,
        raycaster: {
          setFromCamera: () => {},
          intersectObjects: () => [{ object: m2Child }],
        },
      }),
    ).toBe(obj2.id);

    // Background click (empty hits) -> null
    expect(
      pickViewerObjectIdAtClientPoint({
        clientX: 10,
        clientY: 10,
        rect,
        camera: cam,
        loadedRoot: root,
        nodeMap,
        raycaster: {
          setFromCamera: () => {},
          intersectObjects: () => [],
        },
      }),
    ).toBeNull();

    // Legacy GLB without objectIds -> empty nodeMap -> null
    expect(
      pickViewerObjectIdAtClientPoint({
        clientX: 100,
        clientY: 100,
        rect,
        camera: cam,
        loadedRoot: root,
        nodeMap: new Map(),
        raycaster: {
          setFromCamera: () => {},
          intersectObjects: () => [{ object: m1 }],
        },
      }),
    ).toBeNull();

    // Pointer pick tracker: mouse <= 5px, > 5px, touch <= 8px, > 8px, multi-touch, pointercancel, rapid clicks, reset
    const tracker = createViewerPointerPickTracker();
    tracker.onPointerDown(1, 100, 100, 'mouse');
    expect(tracker.onPointerUp(1, 103, 104, 'mouse')).toBe(true); // hypot(3,4) = 5 <= 5

    tracker.onPointerDown(1, 100, 100, 'mouse');
    expect(tracker.onPointerUp(1, 104, 104, 'mouse')).toBe(false); // hypot(4,4) = 5.66 > 5 (camera drag)

    tracker.onPointerDown(2, 50, 50, 'touch');
    expect(tracker.onPointerUp(2, 56, 55, 'touch')).toBe(true); // hypot(6,5) = 7.81 <= 8

    tracker.onPointerDown(2, 50, 50, 'touch');
    expect(tracker.onPointerUp(2, 57, 56, 'touch')).toBe(false); // hypot(7,6) = 9.22 > 8

    // Multi-touch gesture -> rejected on both pointerUps
    tracker.onPointerDown(10, 10, 10, 'touch');
    tracker.onPointerDown(11, 20, 20, 'touch');
    expect(tracker.onPointerUp(10, 10, 10, 'touch')).toBe(false);
    expect(tracker.onPointerUp(11, 20, 20, 'touch')).toBe(false);

    // pointercancel clears pending click
    tracker.onPointerDown(12, 30, 30, 'mouse');
    tracker.onPointerCancel(12);
    expect(tracker.onPointerUp(12, 30, 30, 'mouse')).toBe(false);

    // Rapid consecutive clicks
    tracker.onPointerDown(1, 10, 10, 'mouse');
    expect(tracker.onPointerUp(1, 10, 10, 'mouse')).toBe(true);
    tracker.onPointerDown(1, 20, 20, 'mouse');
    expect(tracker.onPointerUp(1, 20, 20, 'mouse')).toBe(true);

    // Cleanup reset clears pending state
    tracker.onPointerDown(99, 10, 10, 'mouse');
    tracker.reset();
    expect(tracker.onPointerUp(99, 10, 10, 'mouse')).toBe(false);

    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      m.geometry?.dispose?.();
      if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
      else m.material?.dispose?.();
    });
  });
});
