import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  sanitizeModel3dUrl,
  ModelFetchError,
  mapModelLoadError,
  buildUniqueObjectNodeMap,
  applyExternalNodeOverridesToLoadedGltf,
  applyViewerExplodeToNodes,
  applyViewerAnimationPoseToNodes,
  createViewerPointerPickTracker,
  resolveUniqueObjectIdFromHitObject,
  pickViewerObjectIdAtClientPoint,
  evaluateInteractiveTaskPick,
  computeInteractiveTaskMaxPoints,
  applyViewerTaskHighlightToNodes,
} from './Model3DViewer';
import * as THREE from 'three';
import fs from 'node:fs';
import {
  WHOLE_EXTERNAL_MODEL_ID,
  assignObjectToLayer,
  captureAnimationStepFromScene,
  createDefaultSceneObject,
  createEmptySceneProject,
  createSceneLayer,
  deserializeSceneProject,
  evaluateMultiObjectTaskSelection,
  createInteractiveTask,
  moveSequenceItemOrder,
  createShuffledSequenceOrder,
  evaluateExecutionSequenceTask,
  evaluateErrorIdentificationTask,
  evaluateProcessDecisionTask,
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

  it('evaluates student interactive task picks and computes active max points (7F-2)', () => {
    const activeTask = {
      id: 'task-1',
      type: 'object_recognition' as const,
      prompt: 'Kattints a pillérre!',
      targetObjectId: 'obj-pillar',
      points: 10,
      active: true,
      order: 0,
    };
    const inactiveTask = {
      id: 'task-2',
      type: 'object_recognition' as const,
      prompt: 'Inaktív feladat',
      targetObjectId: 'obj-slab',
      points: 20,
      active: false,
      order: 1,
    };
    const secondActiveTask = {
      id: 'task-3',
      type: 'object_recognition' as const,
      prompt: 'Kattints az alapra!',
      targetObjectId: 'obj-footing',
      points: 15,
      active: true,
      order: 2,
    };

    expect(evaluateInteractiveTaskPick(activeTask, 'obj-pillar')).toBe('correct');
    expect(evaluateInteractiveTaskPick(activeTask, 'obj-other')).toBe('incorrect');
    expect(evaluateInteractiveTaskPick(activeTask, null)).toBe('ignored');
    expect(evaluateInteractiveTaskPick(inactiveTask, 'obj-slab')).toBe('ignored');

    expect(computeInteractiveTaskMaxPoints([activeTask, inactiveTask, secondActiveTask])).toBe(25);
    expect(computeInteractiveTaskMaxPoints([inactiveTask])).toBe(0);
  });

  it('evaluates multi_object_recognition selections, partial credit and clamping bounds (7F-3/A)', () => {
    const partialTask = {
      type: 'multi_object_recognition' as const,
      targetObjectId: 'a',
      targetObjectIds: ['a', 'b', 'c', 'd'],
      points: 20,
      allowPartialCredit: true,
    };

    // Exact match -> full points
    const exact = evaluateMultiObjectTaskSelection(partialTask, ['a', 'b', 'c', 'd']);
    expect(exact.isExactMatch).toBe(true);
    expect(exact.missingIds).toEqual([]);
    expect(exact.wrongSelectedIds).toEqual([]);
    expect(exact.earnedPoints).toBe(20);

    // Missing one -> 3/4 * 20 = 15
    const missingOne = evaluateMultiObjectTaskSelection(partialTask, ['a', 'b', 'c']);
    expect(missingOne.isExactMatch).toBe(false);
    expect(missingOne.missingIds).toEqual(['d']);
    expect(missingOne.earnedPoints).toBe(15);

    // 2 correct, 1 wrong -> (2 - 1) / 4 * 20 = 5
    const withWrong = evaluateMultiObjectTaskSelection(partialTask, ['a', 'b', 'x']);
    expect(withWrong.correctSelectedIds).toEqual(['a', 'b']);
    expect(withWrong.wrongSelectedIds).toEqual(['x']);
    expect(withWrong.earnedPoints).toBe(5);

    // Too many wrong -> clamped at 0 (never negative)
    const allWrong = evaluateMultiObjectTaskSelection(partialTask, ['x', 'y', 'z']);
    expect(allWrong.earnedPoints).toBe(0);

    // Duplicate selection IDs deduplicated -> never exceeds maxPoints
    const dupSelected = evaluateMultiObjectTaskSelection(partialTask, ['a', 'a', 'b', 'c', 'd']);
    expect(dupSelected.earnedPoints).toBe(20);

    // Partial credit disabled -> 0 unless exact match
    const strictTask = { ...partialTask, allowPartialCredit: false };
    expect(evaluateMultiObjectTaskSelection(strictTask, ['a', 'b', 'c']).earnedPoints).toBe(0);
    expect(evaluateMultiObjectTaskSelection(strictTask, ['a', 'b', 'c', 'd']).earnedPoints).toBe(
      20,
    );

    // Visual highlight on matched nodes (select -> emissive 0x397fe0, deselect -> restored)
    const box1 = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff }),
    );
    box1.userData = { objectId: 'a' };
    const box2 = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0xffffff }),
    );
    box2.userData = { objectId: 'b' };
    const hlRoot = new THREE.Group();
    hlRoot.add(box1, box2);
    const hlMap = buildUniqueObjectNodeMap(hlRoot, [
      { ...createDefaultSceneObject('box', 1, 0), id: 'a' },
      { ...createDefaultSceneObject('box', 2, 1), id: 'b' },
    ]);

    applyViewerTaskHighlightToNodes(hlMap, ['a']);
    expect((box1.material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0x397fe0);
    expect((box2.material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0x000000);

    applyViewerTaskHighlightToNodes(hlMap, []);
    expect((box1.material as THREE.MeshStandardMaterial).emissive.getHex()).toBe(0x000000);

    box1.geometry.dispose();
    (box1.material as THREE.Material).dispose();
    box2.geometry.dispose();
    (box2.material as THREE.Material).dispose();
  });
});

describe('Model3DViewer 7F-3/B execution_sequence logic', () => {
  const sampleItems = [
    { id: 'step-1', label: 'Alaptest kijelölése' },
    { id: 'step-2', label: 'Zsaluzat összeállítása' },
    { id: 'step-3', label: 'Vasalás elhelyezése' },
    { id: 'step-4', label: 'Betonozás' },
    { id: 'step-5', label: 'Utókezelés' },
  ];

  it('shuffles initial student order deterministically without mutating original sequenceItems', () => {
    const task = createInteractiveTask([], '', {
      title: 'Zsaluzás folyamata',
      prompt: 'Állítsd helyes sorrendbe a lépéseket!',
      type: 'execution_sequence',
      sequenceItems: sampleItems,
      points: 25,
    })!;

    const shuffled = createShuffledSequenceOrder(task.sequenceItems!, `${task.id}:0`);

    expect(shuffled).toHaveLength(5);
    expect(shuffled).not.toEqual(sampleItems.map((i) => i.id));
    // Original canonical order remains untouched
    expect(task.sequenceItems!.map((i) => i.id)).toEqual(sampleItems.map((i) => i.id));
  });

  it('supports reordering steps and evaluates exact, swapped, and partial credit cases within 0..maxPoints', () => {
    const task = createInteractiveTask([], '', {
      title: 'Zsaluzás folyamata',
      prompt: 'Állítsd helyes sorrendbe a lépéseket!',
      type: 'execution_sequence',
      sequenceItems: sampleItems,
      allowPartialCredit: true,
      points: 20,
    })!;

    // Exact match
    const exact = evaluateExecutionSequenceTask(
      task,
      sampleItems.map((i) => i.id)
    );
    expect(exact).toEqual({
      isCorrect: true,
      correctPositions: 5,
      totalItems: 5,
      earnedPoints: 20,
      maxPoints: 20,
    });

    // 1 adjacent swap -> 3 of 5 in right place -> 12 / 20 partial credit
    const oneSwapped = evaluateExecutionSequenceTask(task, [
      'step-1',
      'step-3',
      'step-2',
      'step-4',
      'step-5',
    ]);
    expect(oneSwapped.isCorrect).toBe(false);
    expect(oneSwapped.correctPositions).toBe(3);
    expect(oneSwapped.earnedPoints).toBe(12);
    expect(oneSwapped.earnedPoints).toBeGreaterThanOrEqual(0);
    expect(oneSwapped.earnedPoints).toBeLessThanOrEqual(oneSwapped.maxPoints);

    // Strict mode -> 0 points if not all in right order
    const strictTask = { ...task, allowPartialCredit: false };
    const strictResult = evaluateExecutionSequenceTask(strictTask, [
      'step-1',
      'step-3',
      'step-2',
      'step-4',
      'step-5',
    ]);
    expect(strictResult.isCorrect).toBe(false);
    expect(strictResult.earnedPoints).toBe(0);

    // Reordering helper moves items cleanly
    const reordered = moveSequenceItemOrder(task.sequenceItems!, 'step-2', 'up');
    expect(reordered.map((i) => i.id).slice(0, 2)).toEqual(['step-2', 'step-1']);
  });

  it('works even when sceneData has no 3D objects (e.g. legacy GLB without objectId)', () => {
    const emptyScene = createEmptySceneProject();
    expect(emptyScene.objects).toHaveLength(0);

    const task = createInteractiveTask([], '', {
      title: 'GLB nélküli sorrend',
      prompt: 'Rendezd a lépéseket!',
      type: 'execution_sequence',
      sequenceItems: sampleItems,
      points: 10,
    })!;

    expect(task.type).toBe('execution_sequence');
    const result = evaluateExecutionSequenceTask(
      task,
      sampleItems.map((i) => i.id)
    );
    expect(result.isCorrect).toBe(true);
    expect(result.earnedPoints).toBe(10);
  });
});

describe('Model3DViewer 7F-4/A error_identification & perTaskPoints', () => {
  it('evaluates two-stage error_identification and preserves best score across retries without double counting', () => {
    const task = createInteractiveTask([], ['obj-a', 'obj-b'], {
      type: 'error_identification',
      title: 'Állványzat hiba',
      prompt: 'Keresd meg a hibás elemeket és válaszd ki a hiba okát!',
      errorCategory: 'safety',
      diagnosisOptions: [
        { id: 'd-ok', label: 'Hiányzó védőkorlát és lábdeszka', isCorrect: true },
        { id: 'd-bad', label: 'Túl világos festés', isCorrect: false },
      ],
      allowPartialCredit: true,
      points: 100,
    })!;

    const perTaskPoints: Record<string, number> = {};

    // Attempt 1: 1/2 object + wrong diag -> 25 + 0 = 25
    const attempt1 = evaluateErrorIdentificationTask(task, ['obj-a'], ['d-bad']);
    perTaskPoints[task.id] = Math.max(perTaskPoints[task.id] ?? 0, attempt1.earnedPoints);
    expect(perTaskPoints[task.id]).toBe(25);

    // Attempt 2: both objects + right diag -> 50 + 50 = 100
    const attempt2 = evaluateErrorIdentificationTask(task, ['obj-a', 'obj-b'], ['d-ok']);
    perTaskPoints[task.id] = Math.max(perTaskPoints[task.id] ?? 0, attempt2.earnedPoints);
    expect(perTaskPoints[task.id]).toBe(100);

    // Attempt 3: empty/worse attempt -> best score 100 preserved
    const attempt3 = evaluateErrorIdentificationTask(task, [], []);
    perTaskPoints[task.id] = Math.max(perTaskPoints[task.id] ?? 0, attempt3.earnedPoints);
    expect(perTaskPoints[task.id]).toBe(100);
  });
});

describe('Model3DViewer 7F-4/B process_decision & objectId-less GLB compatibility', () => {
  it('works without 3D objects and preserves best score in perTaskPoints across retries', () => {
    const emptyScene = createEmptySceneProject();
    expect(emptyScene.objects).toHaveLength(0);

    const task = createInteractiveTask([], '', {
      type: 'process_decision',
      title: 'Födémbetonozás',
      prompt: 'Mi a következő helyes lépés betonozás előtt?',
      decisionOptions: [
        { id: 'p1', label: 'Vasalás és betonfedés ellenőrzése', isCorrect: true },
        { id: 'p2', label: 'Zsaluzat azonnali bontása', isCorrect: false },
      ],
      points: 30,
    })!;

    const perTaskPoints: Record<string, number> = {};
    const wrong = evaluateProcessDecisionTask(task, ['p2']);
    perTaskPoints[task.id] = Math.max(perTaskPoints[task.id] ?? 0, wrong.earnedPoints);
    expect(perTaskPoints[task.id]).toBe(0);

    const right = evaluateProcessDecisionTask(task, ['p1']);
    perTaskPoints[task.id] = Math.max(perTaskPoints[task.id] ?? 0, right.earnedPoints);
    expect(perTaskPoints[task.id]).toBe(30);

    const worseRetry = evaluateProcessDecisionTask(task, []);
    perTaskPoints[task.id] = Math.max(perTaskPoints[task.id] ?? 0, worseRetry.earnedPoints);
    expect(perTaskPoints[task.id]).toBe(30);
  });
});

describe('Model3DViewer applyExternalNodeOverridesToLoadedGltf', () => {
  it('applies per-node overrides and wraps gltfScene when WHOLE_EXTERNAL_MODEL_ID override is present', () => {
    const gltfScene = new THREE.Group();
    const meshA = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    meshA.name = '  pillar_1  ';
    const meshB = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    meshB.name = 'brace_2';
    gltfScene.add(meshA, meshB);

    // Without WHOLE_EXTERNAL_MODEL_ID override -> returns original gltfScene directly
    const directRoot = applyExternalNodeOverridesToLoadedGltf(
      gltfScene,
      {
        pillar_1: {
          position: { x: 1.5, y: 2, z: -0.5 },
          rotation: { x: 0.1, y: 0.2, z: 0.3 },
          scale: { x: 2, y: 0, z: 1.5 },
          visible: false,
        },
      },
      THREE,
    );
    expect(directRoot).toBe(gltfScene);
    expect(meshA.position.x).toBeCloseTo(1.5, 4);
    expect(meshA.position.y).toBeCloseTo(2, 4);
    expect(meshA.position.z).toBeCloseTo(-0.5, 4);
    expect(meshA.rotation.y).toBeCloseTo(0.2, 4);
    expect(meshA.scale.y).toBeGreaterThan(0);
    expect(meshA.visible).toBe(false);
    expect(meshB.visible).toBe(true);

    // With WHOLE_EXTERNAL_MODEL_ID override -> wraps in Group with transform applied
    const wrappedRoot = applyExternalNodeOverridesToLoadedGltf(
      gltfScene,
      {
        [WHOLE_EXTERNAL_MODEL_ID]: {
          position: { x: 3, y: 0, z: -2 },
          rotation: { x: 0, y: Math.PI / 2, z: 0 },
          scale: { x: 1.5, y: 1.5, z: 1.5 },
          visible: true,
        },
      },
      THREE,
    );
    expect(wrappedRoot).not.toBe(gltfScene);
    expect(wrappedRoot.children).toContain(gltfScene);
    expect(wrappedRoot.position.x).toBeCloseTo(3, 4);
    expect(wrappedRoot.position.z).toBeCloseTo(-2, 4);
    expect(wrappedRoot.rotation.y).toBeCloseTo(Math.PI / 2, 4);
    expect(wrappedRoot.scale.x).toBeCloseTo(1.5, 4);

    meshA.geometry.dispose();
    (meshA.material as THREE.Material).dispose();
    meshB.geometry.dispose();
    (meshB.material as THREE.Material).dispose();
  });
});

describe('Model3DViewer external GLB node.name objectId fallback (oszlopzsaluzat_hibas_merevites.glb)', () => {
  it('loads the real column formwork GLB, resolves 38 unique mesh node names, and matches FAULTY target via Raycaster helper', async () => {
    const glbPath =
      'C:/Users/User/.gemini/antigravity/brain/8d78cc17-2448-4a3e-81a7-ad1909408243/.user_uploaded/media_1798736150855_0506cfdc.glb';
    if (!fs.existsSync(glbPath)) return;

    const bytes = fs.readFileSync(glbPath);
    const arrayBuffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const loader = new GLTFLoader();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      loader.parse(arrayBuffer, '', resolve, reject);
    });

    const nodeMap = buildUniqueObjectNodeMap(gltf.scene, [], true);
    expect(nodeMap.size).toBe(38);
    expect(nodeMap.has('FAULTY_diagonal_brace_front_right_loose_upper_connection')).toBe(true);
    expect(nodeMap.has('diagonal_brace_front_left')).toBe(true);

    const faultyNode = nodeMap.get('FAULTY_diagonal_brace_front_right_loose_upper_connection')!.node;
    expect(resolveUniqueObjectIdFromHitObject(faultyNode as unknown as THREE.Object3D, nodeMap)).toBe(
      'FAULTY_diagonal_brace_front_right_loose_upper_connection',
    );
  });
});
