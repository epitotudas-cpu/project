import { describe, it, expect } from 'vitest';
import {
  MAX_SCENE_OBJECTS,
  MIN_GEOMETRY_SIZE_METERS,
  createDefaultSceneObject,
  createEmptySceneProject,
  degreesToRadians,
  fromMeters,
  parseSceneProjectJson,
  radiansToDegrees,
  toMeters,
  validateSceneObject,
  validateSceneProject,
  updateObjectPositionField,
  updateObjectRotationField,
  updateObjectScaleField,
  applyObjectTransformMeters,
  DEFAULT_MATERIAL_SPEC,
  normalizeHexColor,
  updateObjectMaterialField,
  renameSceneObject,
  duplicateSceneObject,
  removeSceneObject,
  toggleSceneObjectVisibility,
  toggleSceneObjectLock,
  createSceneGroupFromSelection,
  removeObjectFromGroup,
  dissolveSceneGroup,
  serializeSceneProject,
  serializeSceneProjectToJson,
  deserializeSceneProject,
  createSceneLayer,
  renameSceneLayer,
  deleteSceneLayer,
  moveSceneLayerOrder,
  MAX_ANIMATION_STEPS,
  MIN_ANIMATION_STEP_DURATION_MS,
  MAX_ANIMATION_STEP_DURATION_MS,
  createAnimationStep,
  updateAnimationStep,
  renameAnimationStep,
  deleteAnimationStep,
  moveAnimationStepOrder,
  sanitizeAnimationSteps,
  captureAnimationStepFromScene,
  resolveAnimationStepObjectTarget,
  MAX_INTERACTIVE_TASKS,
  sanitizeInteractiveTasks,
  createInteractiveTask,
  updateInteractiveTask,
  deleteInteractiveTask,
  moveInteractiveTaskOrder,
  MIN_SEQUENCE_ITEMS,
  MAX_SEQUENCE_ITEMS,
  sanitizeSequenceItems,
  addSequenceItemToTask,
  updateSequenceItemInTask,
  deleteSequenceItemFromTask,
  moveSequenceItemOrder,
  createShuffledSequenceOrder,
  evaluateExecutionSequenceTask,
  evaluateErrorIdentificationTask,
  evaluateProcessDecisionTask,
  sanitizeDiagnosisOptions,
  sanitizeDecisionOptions,
  sanitizeExternalObjectIds,
  sanitizeExternalNodeOverrides,
  WHOLE_EXTERNAL_MODEL_ID,
  extractUniqueGlbMeshNodeNames,
  serializeSceneProject,
  setSceneLayerColor,
  toggleSceneLayerVisibility,
  toggleSceneLayerLock,
  assignObjectToLayer,
  assignObjectsToLayer,
  getEffectiveObjectVisibility,
  getEffectiveObjectLocked,
  getObjectIdsInLayer,
  computeExplodeOffsets,
  getDisplayPosition,
  MAX_CLIPPING_PLANES,
  createClippingPlaneConfig,
  renameClippingPlane,
  updateClippingPlane,
  deleteClippingPlane,
  getClippingPlaneNormalAndConstant,
  sanitizeClippingPlanes,
  MAX_EDUCATIONAL_VIEWS,
  createEducationalView,
  renameEducationalView,
  updateEducationalViewDescription,
  updateEducationalViewState,
  deleteEducationalView,
  moveEducationalViewOrder,
  sanitizeCameraPose,
  sanitizeEducationalViews,
  applyCameraPoseOffset,
} from './model3dScene';
import { parseBlocksFromContent } from '../components/EditArticleModal';

describe('model3dScene (7C-0)', () => {
  it('converts units deterministically between mm, cm, m and degrees/radians', () => {
    expect(toMeters(1000, 'mm')).toBe(1);
    expect(toMeters(250, 'cm')).toBe(2.5);
    expect(toMeters(3.5, 'm')).toBe(3.5);
    expect(fromMeters(1.25, 'mm')).toBe(1250);
    expect(fromMeters(1.25, 'cm')).toBe(125);
    expect(fromMeters(1.25, 'm')).toBe(1.25);

    expect(radiansToDegrees(degreesToRadians(90))).toBe(90);
    expect(radiansToDegrees(degreesToRadians(45))).toBe(45);
  });

  it('creates valid default primitive objects and validates a complete project', () => {
    const project = createEmptySceneProject('cm');
    project.objects.push(
      createDefaultSceneObject('cube', 1, 0),
      createDefaultSceneObject('box', 2, 1),
      createDefaultSceneObject('sphere', 3, 2),
      createDefaultSceneObject('cylinder', 4, 3),
      createDefaultSceneObject('cone', 5, 4),
      createDefaultSceneObject('plane', 6, 5),
    );

    const validated = validateSceneProject(project);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.value.objects).toHaveLength(6);
    }

    const roundTrip = parseSceneProjectJson(JSON.stringify(project));
    expect(roundTrip.ok).toBe(true);
  });

  it('rejects NaN, Infinity, undersized dimensions, unknown primitives, bad JSON, and >100 objects', () => {
    const base = createDefaultSceneObject('cube', 1, 0);

    expect(
      validateSceneObject({
        ...base,
        position: { x: Number.NaN, y: 0, z: 0 },
      }).ok,
    ).toBe(false);

    expect(
      validateSceneObject({
        ...base,
        position: { x: Number.POSITIVE_INFINITY, y: 0, z: 0 },
      }).ok,
    ).toBe(false);

    expect(
      validateSceneObject({
        ...base,
        dimensions: { width: MIN_GEOMETRY_SIZE_METERS / 2, height: 1, depth: 1 },
      }).ok,
    ).toBe(false);

    expect(
      validateSceneObject({
        ...base,
        primitiveType: 'torus',
      }).ok,
    ).toBe(false);

    expect(parseSceneProjectJson('{invalid json')).toEqual({
      ok: false,
      error: 'Hibás JSON formátum a 3D projektadatokban.',
    });

    const tooMany = createEmptySceneProject('m');
    for (let i = 0; i < MAX_SCENE_OBJECTS + 1; i += 1) {
      tooMany.objects.push(createDefaultSceneObject('cube', i + 1, i));
    }
    const overLimit = validateSceneProject(tooMany);
    expect(overLimit.ok).toBe(false);
  });

  it('updates position, rotation (deg->rad), and scale safely while rejecting invalid numbers', () => {
    const obj = createDefaultSceneObject('cube', 1, 0);

    const moved = updateObjectPositionField(obj, 'x', 250, 'cm');
    expect(moved?.position.x).toBe(2.5);
    expect(updateObjectPositionField(obj, 'y', Number.NaN, 'cm')).toBeNull();
    expect(updateObjectPositionField(obj, 'z', Number.POSITIVE_INFINITY, 'm')).toBeNull();

    const rotated = updateObjectRotationField(obj, 'y', 90);
    expect(rotated?.rotation.y).toBeCloseTo(Math.PI / 2, 5);
    expect(radiansToDegrees(rotated!.rotation.y)).toBe(90);
    expect(updateObjectRotationField(obj, 'x', Number.NaN)).toBeNull();

    const scaled = updateObjectScaleField(obj, 'z', 2.5);
    expect(scaled?.scale.z).toBe(2.5);
    expect(updateObjectScaleField(obj, 'x', 0)).toBeNull();
    expect(updateObjectScaleField(obj, 'y', -1)).toBeNull();

    const applied = applyObjectTransformMeters(obj, {
      position: { x: 1.2, y: 0.5, z: -0.4 },
      rotation: { x: 0, y: Math.PI, z: 0 },
      scale: { x: 0, y: 2, z: 1.5 },
    });
    expect(applied.position.x).toBe(1.2);
    expect(applied.scale.x).toBe(MIN_GEOMETRY_SIZE_METERS);
    expect(applied.scale.y).toBe(2);
  });

  it('validates and updates per-object materials, HEX colors, and backward compatibility', () => {
    expect(normalizeHexColor('#abc')).toBe('#AABBCC');
    expect(normalizeHexColor('#14b8a6')).toBe('#14B8A6');
    expect(normalizeHexColor('not-a-color')).toBeNull();
    expect(normalizeHexColor('#12345')).toBeNull();

    const obj1 = createDefaultSceneObject('cube', 1, 0);
    const obj2 = createDefaultSceneObject('sphere', 2, 1);

    // Legacy object without material property falls back safely to DEFAULT_MATERIAL_SPEC
    const legacyRaw = { ...obj1, material: undefined };
    const legacyValidated = validateSceneObject(legacyRaw);
    expect(legacyValidated.ok).toBe(true);
    if (legacyValidated.ok) {
      expect(legacyValidated.value.material).toEqual(DEFAULT_MATERIAL_SPEC);
    }

    // Per-object material update does not affect another object
    const updated1 = updateObjectMaterialField(obj1, {
      color: '#ff5500',
      materialType: 'metal',
      roughness: 0.25,
      opacity: 0.5,
    });
    expect(updated1).not.toBeNull();
    expect(updated1!.material.color).toBe('#FF5500');
    expect(updated1!.material.materialType).toBe('metal');
    expect(updated1!.material.metalness).toBe(0.85);
    expect(updated1!.material.roughness).toBe(0.25);
    expect(updated1!.material.opacity).toBe(0.5);
    expect(updated1!.material.transparent).toBe(true);
    expect(obj2.material.color).toBe('#3b82f6');

    // Switching back to standard preserves color and lowers default metalness
    const backToStandard = updateObjectMaterialField(updated1!, { materialType: 'standard' });
    expect(backToStandard!.material.color).toBe('#FF5500');
    expect(backToStandard!.material.metalness).toBe(0);

    // Invalid inputs rejected
    expect(updateObjectMaterialField(obj1, { color: 'bad' })).toBeNull();
    expect(updateObjectMaterialField(obj1, { roughness: Number.NaN })).toBeNull();
    expect(updateObjectMaterialField(obj1, { opacity: Number.POSITIVE_INFINITY })).toBeNull();
  });

  it('supports rename, duplicate (with offset, unique ID, material clone, limit), delete, visibility, lock, and groups (7C-4)', () => {
    let project = createEmptySceneProject('cm');
    const cube = createDefaultSceneObject('cube', 1, 0);
    const sphere = createDefaultSceneObject('sphere', 2, 1);
    project.objects.push(cube, sphere);

    // Rename
    expect(renameSceneObject(cube, '   ')).toBeNull();
    const renamed = renameSceneObject(cube, '  Tartóoszlop  ');
    expect(renamed).not.toBeNull();
    expect(renamed!.id).toBe(cube.id);
    expect(renamed!.name).toBe('Tartóoszlop');

    // Duplicate
    const styled = updateObjectMaterialField(renamed!, {
      color: '#FF5500',
      roughness: 0.3,
      metalness: 0.8,
      opacity: 0.7,
    })!;
    const dup = duplicateSceneObject(styled, project.objects.length, 'cm');
    expect(dup).not.toBeNull();
    expect(dup!.id).not.toBe(styled.id);
    expect(dup!.name).toBe('Tartóoszlop (másolat)');
    expect(dup!.position.x).toBeCloseTo(styled.position.x + 0.25, 5);
    expect(dup!.position.z).toBeCloseTo(styled.position.z + 0.25, 5);
    expect(dup!.material).toEqual(styled.material);
    expect(dup!.material).not.toBe(styled.material);
    expect(duplicateSceneObject(styled, MAX_SCENE_OBJECTS, 'cm')).toBeNull();

    // Visibility & Lock
    const hidden = toggleSceneObjectVisibility(styled);
    expect(hidden.visible).toBe(false);
    expect(toggleSceneObjectVisibility(hidden).visible).toBe(true);

    const locked = toggleSceneObjectLock(styled);
    expect(locked.locked).toBe(true);
    expect(updateObjectPositionField(locked, 'x', 500, 'cm')).toBeNull();
    expect(updateObjectRotationField(locked, 'y', 45)).toBeNull();
    expect(updateObjectScaleField(locked, 'z', 2)).toBeNull();
    expect(applyObjectTransformMeters(locked, {
      position: { x: 9, y: 9, z: 9 },
      rotation: { x: 1, y: 1, z: 1 },
      scale: { x: 2, y: 2, z: 2 },
    })).toBe(locked);

    // Grouping & Dissolve
    const grouped = createSceneGroupFromSelection(project, [cube.id, sphere.id], 'Födém');
    expect(grouped).not.toBeNull();
    project = grouped!.project;
    expect(project.groups).toHaveLength(1);
    expect(project.objects.every((o) => o.groupId === grouped!.group.id)).toBe(true);

    project = removeObjectFromGroup(project, cube.id);
    expect(project.objects.find((o) => o.id === cube.id)?.groupId).toBeNull();

    project = dissolveSceneGroup(project, grouped!.group.id);
    expect(project.groups).toHaveLength(0);
    expect(project.objects.every((o) => o.groupId === null)).toBe(true);

    // Delete
    project = removeSceneObject(project, cube.id);
    expect(project.objects).toHaveLength(1);
    expect(project.objects[0].id).toBe(sphere.id);
  });

  it('serializes and deserializes full scene data preserving objects, materials, transforms, visibility, lock, and groups (7C-5)', () => {
    let project = createEmptySceneProject('mm');
    project.settings = { showGrid: false, showAxes: true, gridSizeMeters: 15, gridDivisions: 30 };

    const cube = createDefaultSceneObject('cube', 1, 0);
    const sphere = createDefaultSceneObject('sphere', 2, 1);

    const movedCube = applyObjectTransformMeters(
      updateObjectMaterialField(renameSceneObject(cube, 'Pillér A')!, {
        color: '#22C55E',
        materialType: 'metal',
        roughness: 0.2,
        opacity: 0.75,
      })!,
      {
        position: { x: 1.5, y: 2.0, z: -0.5 },
        rotation: { x: 0.1, y: degreesToRadians(45), z: 0 },
        scale: { x: 1.2, y: 2.5, z: 1.2 },
      },
    );
    const hiddenLockedCube = toggleSceneObjectLock(toggleSceneObjectVisibility(movedCube));
    project.objects.push(hiddenLockedCube, sphere);

    const grouped = createSceneGroupFromSelection(project, [hiddenLockedCube.id, sphere.id], 'Tartószerkezet');
    expect(grouped).not.toBeNull();
    project = grouped!.project;

    // Inject non-JSON / runtime fields to ensure serialization strips them
    const noisyProject = {
      ...project,
      objects: project.objects.map((o) => ({ ...o, isMesh: true, geometry: { uuid: 'runtime' } })),
    } as unknown as typeof project;

    const json = serializeSceneProjectToJson(noisyProject);
    expect(json).not.toContain('isMesh');
    expect(json).not.toContain('geometry');
    expect(json).not.toContain('NaN');
    expect(json).not.toContain('Infinity');

    const serialized = serializeSceneProject(noisyProject);
    expect(serialized.groups[0].objectIds).toEqual([hiddenLockedCube.id, sphere.id]);

    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;

    expect(restored.value.version).toBe(1);
    expect(restored.value.unit).toBe('mm');
    expect(restored.value.settings).toEqual({
      showGrid: false,
      showAxes: true,
      gridSizeMeters: 15,
      gridDivisions: 30,
    });
    expect(restored.value.objects).toHaveLength(2);

    const rCube = restored.value.objects[0];
    expect(rCube.id).toBe(hiddenLockedCube.id);
    expect(rCube.name).toBe('Pillér A');
    expect(rCube.primitiveType).toBe('box');
    expect(rCube.position).toEqual({ x: 1.5, y: 2.0, z: -0.5 });
    expect(rCube.rotation.y).toBeCloseTo(degreesToRadians(45), 6);
    expect(rCube.scale).toEqual({ x: 1.2, y: 2.5, z: 1.2 });
    expect(rCube.material).toEqual({
      color: '#22C55E',
      materialType: 'metal',
      metalness: 0.85,
      roughness: 0.2,
      opacity: 0.75,
      transparent: true,
    });
    expect(rCube.visible).toBe(false);
    expect(rCube.locked).toBe(true);
    expect(rCube.groupId).toBe(grouped!.group.id);
    expect(restored.value.groups[0].objectIds).toEqual([hiddenLockedCube.id, sphere.id]);
  });

  it('gracefully deserializes legacy, partial, and partially corrupt scene payloads without failing valid objects (7C-5)', () => {
    const legacyPayload = {
      // missing version, unit, settings, visible, locked, material
      objects: [
        {
          id: 'obj-legacy-1',
          name: 'Régi gerenda',
          primitiveType: 'box',
          dimensions: { width: 2, height: 0.3, depth: 0.4 },
          position: { x: 0, y: 1, z: 0 },
          groupId: 'missing-group-id',
        },
        {
          id: 'obj-broken-shape',
          name: 'Hibás',
          primitiveType: 'invalid_primitive',
        },
        {
          id: '',
          primitiveType: 'box',
        },
      ],
      groups: [
        {
          id: 'grp-1',
          name: 'Üres csoport',
          objectIds: ['obj-nonexistent'],
        },
      ],
    };

    const res = deserializeSceneProject(legacyPayload);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.value.version).toBe(1);
    expect(res.value.unit).toBe('cm');
    expect(res.value.objects).toHaveLength(1);
    expect(res.value.objects[0].id).toBe('obj-legacy-1');
    expect(res.value.objects[0].material).toEqual(DEFAULT_MATERIAL_SPEC);
    expect(res.value.objects[0].visible).toBe(true);
    expect(res.value.objects[0].locked).toBe(false);
    expect(res.value.objects[0].groupId).toBeNull();
    expect(res.value.groups[0].objectIds).toEqual([]);
    expect(res.warnings.length).toBeGreaterThan(0);

    // Enforces MAX_SCENE_OBJECTS limit
    const tooMany = Array.from({ length: MAX_SCENE_OBJECTS + 5 }, (_, idx) =>
      createDefaultSceneObject('cube', idx + 1, idx),
    );
    const capped = deserializeSceneProject({ version: 1, unit: 'm', objects: tooMany, groups: [] });
    expect(capped.ok).toBe(true);
    if (capped.ok) {
      expect(capped.value.objects).toHaveLength(MAX_SCENE_OBJECTS);
    }

    // Rejects invalid JSON string or unsupported future version
    expect(deserializeSceneProject('{invalid-json').ok).toBe(false);
    expect(deserializeSceneProject({ version: 99, unit: 'm', objects: [] }).ok).toBe(false);
  });

  it('preserves legacy model_3d blocks without sceneData and round-trips blocks with sceneData in parseBlocksFromContent (7C-5)', () => {
    const legacyBlock = {
      id: 'blk-3d-legacy',
      type: 'model_3d',
      modelUrl: 'https://models.epitotudas.hu/test.glb',
      modelFormat: 'glb',
      title: 'Régi GLB modell',
      description: 'Leírás',
      posterUrl: '',
      cameraControls: true,
      autoRotate: false,
    };
    const legacyContent = `### 3D modell: Régi GLB modell\n\n[EPITOTUDAS_BLOCKS_DATA:${JSON.stringify({ blocks: [legacyBlock] })}]`;
    const parsedLegacy = parseBlocksFromContent(legacyContent);
    expect(parsedLegacy.blocks).toHaveLength(1);
    expect(parsedLegacy.blocks[0].modelUrl).toBe('https://models.epitotudas.hu/test.glb');
    expect(parsedLegacy.blocks[0].sceneData).toBeUndefined();

    const project = createEmptySceneProject('cm');
    project.objects.push(createDefaultSceneObject('cube', 1, 0));
    const withSceneBlock = {
      ...legacyBlock,
      id: 'blk-3d-scene',
      sceneData: serializeSceneProject(project),
    };
    const sceneContent = `### 3D modell: Régi GLB modell\n\n[EPITOTUDAS_BLOCKS_DATA:${JSON.stringify({ blocks: [withSceneBlock] })}]`;
    const parsedWithScene = parseBlocksFromContent(sceneContent);
    expect(parsedWithScene.blocks).toHaveLength(1);
    expect(parsedWithScene.blocks[0].modelUrl).toBe('https://models.epitotudas.hu/test.glb');
    expect(parsedWithScene.blocks[0].sceneData).toBeDefined();
    expect(parsedWithScene.blocks[0].sceneData?.objects).toHaveLength(1);
    expect(parsedWithScene.blocks[0].sceneData?.objects[0].id).toBe(project.objects[0].id);
  });

  it('supports layer CRUD, ordering, color, effective visibility/lock, bulk assignment, delete preservation, and serialization round-trip (7D-1)', () => {
    let project = createEmptySceneProject('cm');
    const wall = createDefaultSceneObject('box', 1, 0);
    const insulation = createDefaultSceneObject('box', 2, 1);
    const plaster = createDefaultSceneObject('plane', 3, 2);
    project.objects.push(wall, insulation, plaster);

    // Group wall + insulation to verify deleteSceneLayer preserves groupId
    const grouped = createSceneGroupFromSelection(project, [wall.id, insulation.id], 'Falcsoport');
    expect(grouped).not.toBeNull();
    project = grouped!.project;

    // Create layers
    const l1 = createSceneLayer(project, 'Alapfalazat', '#3b82f6');
    project = l1.project;
    const l2 = createSceneLayer(project, 'Hőszigetelés', '#f59e0b');
    project = l2.project;
    expect(project.layers).toHaveLength(2);
    expect(l1.layer.order).toBe(0);
    expect(l2.layer.order).toBe(1);

    // Rename & empty reject
    expect(renameSceneLayer(project, l1.layer.id, '   ')).toBeNull();
    project = renameSceneLayer(project, l1.layer.id, 'Teherhordó fal')!;
    expect(project.layers![0].name).toBe('Teherhordó fal');

    // Reorder
    project = moveSceneLayerOrder(project, l2.layer.id, 'up');
    expect(project.layers![0].id).toBe(l2.layer.id);
    expect(project.layers![0].order).toBe(0);
    expect(project.layers![1].order).toBe(1);

    // Color
    expect(setSceneLayerColor(project, l2.layer.id, 'invalid')).toBeNull();
    project = setSceneLayerColor(project, l2.layer.id, '#22c55e')!;
    expect(project.layers![0].color).toBe('#22C55E');

    // Single & bulk assignment
    project = assignObjectToLayer(project, wall.id, l1.layer.id);
    project = assignObjectsToLayer(project, [insulation.id, plaster.id], l2.layer.id);
    expect(getObjectIdsInLayer(project, l2.layer.id)).toEqual([insulation.id, plaster.id]);

    // Effective visibility & lock without mutating object's own visible/locked
    project = toggleSceneLayerVisibility(project, l2.layer.id);
    expect(getEffectiveObjectVisibility(project.objects[1], project.layers)).toBe(false);
    expect(project.objects[1].visible).toBe(true);
    expect(getObjectIdsInLayer(project, l2.layer.id, true)).toEqual([]);

    project = toggleSceneLayerLock(project, l1.layer.id);
    expect(getEffectiveObjectLocked(project.objects[0], project.layers)).toBe(true);
    expect(project.objects[0].locked).toBe(false);

    // Round-trip save & load
    const json = serializeSceneProjectToJson(project);
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.layers).toHaveLength(2);
    expect(restored.value.objects.find((o) => o.id === wall.id)?.layerId).toBe(l1.layer.id);
    expect(getEffectiveObjectVisibility(restored.value.objects[1], restored.value.layers)).toBe(false);
    expect(getEffectiveObjectLocked(restored.value.objects[0], restored.value.layers)).toBe(true);

    // Delete layer: objects stay intact, layerId becomes null, groupId preserved
    project = deleteSceneLayer(restored.value, l2.layer.id);
    expect(project.layers).toHaveLength(1);
    expect(project.objects).toHaveLength(3);
    expect(project.objects.find((o) => o.id === insulation.id)?.layerId).toBeNull();
    expect(project.objects.find((o) => o.id === insulation.id)?.groupId).toBe(grouped!.group.id);
  });

  it('computes non-destructive X/Y/Z/radial explode offsets, preserves original positions, and handles invalid/missing explodeConfig (7D-2)', () => {
    let project = createEmptySceneProject('cm');
    const objA = createDefaultSceneObject('box', 1, 0);
    const objB = createDefaultSceneObject('box', 2, 1);
    const objC = createDefaultSceneObject('box', 3, 2);
    const origPosA = { ...objA.position };
    const origPosB = { ...objB.position };
    project.objects.push(objA, objB, objC);

    // Without layers: deterministic object-based separation on X, Y, Z
    for (const dir of ['x', 'y', 'z'] as const) {
      const offsets = computeExplodeOffsets({
        ...project,
        explodeConfig: { enabled: true, factor: 1, direction: dir, distanceMeters: 2 },
      });
      expect(offsets[objA.id][dir]).toBe(-2);
      expect(offsets[objB.id][dir]).toBe(0);
      expect(offsets[objC.id][dir]).toBe(2);
    }

    // With 3 layers + unlayered object: same-layer objects move together, unlayered still gets deterministic offset
    const l1 = createSceneLayer(project, 'Alapfalazat');
    project = l1.project;
    const l2 = createSceneLayer(project, 'Hőszigetelés');
    project = l2.project;
    project = assignObjectToLayer(project, objA.id, l1.layer.id);
    project = assignObjectToLayer(project, objB.id, l2.layer.id);

    const layeredOffsets = computeExplodeOffsets({
      ...project,
      explodeConfig: {
        enabled: true,
        factor: 0.5,
        direction: 'y',
        distanceMeters: 2,
        customOffsets: { [objB.id]: { x: 0.5, y: 0, z: 0 } },
      },
    });
    expect(layeredOffsets[objA.id].y).toBe(-2);
    expect(layeredOffsets[objB.id]).toEqual({ x: 0.5, y: 0, z: 0 });
    expect(layeredOffsets[objC.id].y).toBe(2);

    // Display position at factor 0, 0.5, 1, and out-of-range clamping
    expect(getDisplayPosition(objA, layeredOffsets[objA.id], 0)).toEqual(origPosA);
    expect(getDisplayPosition(objA, layeredOffsets[objA.id], -0.5)).toEqual(origPosA);
    expect(getDisplayPosition(objA, layeredOffsets[objA.id], 0.5).y).toBeCloseTo(origPosA.y - 1, 6);
    expect(getDisplayPosition(objA, layeredOffsets[objA.id], 2).y).toBeCloseTo(origPosA.y - 2, 6);
    expect(getDisplayPosition(objB, layeredOffsets[objB.id], 1).x).toBeCloseTo(origPosB.x + 0.5, 6);

    // Original positions never mutated
    expect(objA.position).toEqual(origPosA);
    expect(objB.position).toEqual(origPosB);

    // Radial offsets are finite and non-zero
    const radialOffsets = computeExplodeOffsets({
      ...project,
      explodeConfig: { enabled: true, factor: 1, direction: 'radial', distanceMeters: 3 },
    });
    expect(Math.hypot(radialOffsets[objA.id].x, radialOffsets[objA.id].y, radialOffsets[objA.id].z)).toBeCloseTo(3, 4);

    // Serialize/deserialize preserves explodeConfig and strips invalid customOffsets/out-of-range values
    const withExplode: typeof project = {
      ...project,
      explodeConfig: {
        enabled: true,
        factor: 1.5 as number,
        direction: 'bad' as 'y',
        distanceMeters: -5,
        customOffsets: {
          [objA.id]: { x: 1, y: 2, z: 3 },
          'nonexistent-id': { x: 9, y: 9, z: 9 },
        },
      },
    };
    const json = serializeSceneProjectToJson(withExplode);
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.explodeConfig).toEqual({
      enabled: true,
      factor: 1,
      direction: 'y',
      distanceMeters: 0,
      customOffsets: { [objA.id]: { x: 1, y: 2, z: 3 } },
    });
    expect(restored.value.objects.find((o) => o.id === objA.id)?.position).toEqual(origPosA);

    // Missing explodeConfig in legacy payload stays undefined
    const legacy = deserializeSceneProject({ version: 1, unit: 'cm', objects: [objA], groups: [] });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.value.explodeConfig).toBeUndefined();
    }
  });

  it('supports clipping plane CRUD, axis/position/inversion math, multi-plane limits, corrupt data handling, and round-trip persistence (7D-3)', () => {
    const p1 = createClippingPlaneConfig(0, 'y', 'Födémmetszet');
    expect(p1.axis).toBe('y');
    expect(p1.position).toBe(0);
    expect(p1.inverted).toBe(false);
    expect(p1.enabled).toBe(true);

    // Normal & constant math (non-inverted keeps <= position, inverted keeps >= position)
    expect(getClippingPlaneNormalAndConstant({ axis: 'y', position: 1.5, inverted: false })).toEqual({
      normal: { x: 0, y: -1, z: 0 },
      constant: 1.5,
    });
    expect(getClippingPlaneNormalAndConstant({ axis: 'y', position: 1.5, inverted: true })).toEqual({
      normal: { x: 0, y: 1, z: 0 },
      constant: -1.5,
    });
    expect(getClippingPlaneNormalAndConstant({ axis: 'x', position: -2, inverted: false })).toEqual({
      normal: { x: -1, y: 0, z: 0 },
      constant: -2,
    });

    // Rename, update, disable, delete
    expect(renameClippingPlane([p1], p1.id, '   ')).toBeNull();
    let planes = renameClippingPlane([p1], p1.id, 'Vízszintes metszet')!;
    planes = updateClippingPlane(planes, p1.id, { axis: 'z', position: 0.75, inverted: true, enabled: false });
    expect(planes[0]).toMatchObject({
      name: 'Vízszintes metszet',
      axis: 'z',
      position: 0.75,
      inverted: true,
      enabled: false,
    });

    const p2 = createClippingPlaneConfig(1, 'x', 'Hosszmetszet');
    planes = [...planes, p2];
    expect(planes).toHaveLength(2);

    // Round-trip save & load
    const project = createEmptySceneProject('cm');
    project.objects.push(createDefaultSceneObject('box', 1, 0));
    project.clippingPlanes = planes;

    const json = serializeSceneProjectToJson(project);
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.clippingPlanes).toHaveLength(2);
    expect(restored.value.clippingPlanes![0]).toMatchObject({
      id: p1.id,
      name: 'Vízszintes metszet',
      axis: 'z',
      position: 0.75,
      inverted: true,
      enabled: false,
    });

    // Delete plane
    const afterDelete = deleteClippingPlane(restored.value.clippingPlanes!, p1.id);
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe(p2.id);

    // Legacy sceneData without clippingPlanes
    const legacy = deserializeSceneProject({ version: 1, unit: 'cm', objects: [project.objects[0]], groups: [] });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.value.clippingPlanes).toBeUndefined();
    }

    // Corrupt entries & MAX_CLIPPING_PLANES cap
    const corruptSanitized = sanitizeClippingPlanes([
      null,
      { id: 'c1', axis: 'bad_axis', position: Number.NaN, name: '' },
      ...Array.from({ length: MAX_CLIPPING_PLANES + 3 }, (_, i) =>
        createClippingPlaneConfig(i, 'x'),
      ),
    ]);
    expect(corruptSanitized).toHaveLength(MAX_CLIPPING_PLANES);
    expect(corruptSanitized![0]).toMatchObject({
      id: 'c1',
      axis: 'y',
      position: 0,
      inverted: false,
      enabled: true,
    });
  });

  it('supports educational view CRUD, ordering, camera pose validation/offset, corrupt data filtering, and round-trip persistence (7D-4)', () => {
    const pose1 = { position: { x: 5, y: 4, z: 6 }, target: { x: 0, y: 0.5, z: 0 } };
    const pose2 = { position: { x: -3, y: 2, z: 4 }, target: { x: 1, y: 0, z: -1 } };

    // Offset applies consistently to both camera.position and camera.target
    expect(applyCameraPoseOffset(pose1, { x: -1, y: -0.5, z: 2 })).toEqual({
      position: { x: 4, y: 3.5, z: 8 },
      target: { x: -1, y: 0, z: 2 },
    });

    expect(sanitizeCameraPose({ position: { x: Number.NaN, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } })).toBeNull();

    const clip = createClippingPlaneConfig(0, 'y', 'Födém');
    const v1 = createEducationalView(0, pose1, {
      name: 'Külső nézet',
      description: 'Teljes szerkezet',
      explodeConfig: { enabled: true, factor: 0.5, direction: 'y', distanceMeters: 2 },
      clippingPlanes: [clip],
    });
    const v2 = createEducationalView(1, pose2, { name: 'Belső metszet' });

    // Rename, description, state update, reorder, delete
    expect(renameEducationalView([v1, v2], v1.id, '   ')).toBeNull();
    let views = renameEducationalView([v1, v2], v1.id, 'Homlokzati nézet')!;
    views = updateEducationalViewDescription(views, v1.id, 'Frissített magyarázat');
    views = updateEducationalViewState(views, v2.id, { camera: pose1 });
    views = moveEducationalViewOrder(views, v2.id, 'up');
    expect(views[0].id).toBe(v2.id);
    expect(views[0].order).toBe(0);
    expect(views[1].order).toBe(1);

    // Round-trip save & load
    const project = createEmptySceneProject('cm');
    project.objects.push(createDefaultSceneObject('box', 1, 0));
    project.educationalViews = views;
    const json = serializeSceneProjectToJson(project);
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.educationalViews).toHaveLength(2);
    expect(restored.value.educationalViews![1].name).toBe('Homlokzati nézet');
    expect(restored.value.educationalViews![1].description).toBe('Frissített magyarázat');
    expect(restored.value.educationalViews![1].explodeConfig?.factor).toBe(0.5);
    expect(restored.value.educationalViews![1].clippingPlanes).toHaveLength(1);

    // Delete re-indexes order
    const afterDelete = deleteEducationalView(restored.value.educationalViews!, v2.id);
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe(v1.id);
    expect(afterDelete[0].order).toBe(0);

    // Corrupt views filtered without crashing, capped at MAX_EDUCATIONAL_VIEWS
    const validIds = new Set([project.objects[0].id]);
    const sanitized = sanitizeEducationalViews(
      [
        null,
        { id: 'bad-cam', name: 'Hibás', camera: { position: { x: Number.NaN, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } } },
        ...Array.from({ length: MAX_EDUCATIONAL_VIEWS + 2 }, (_, i) =>
          createEducationalView(i, pose1, { name: `Nézet ${i + 1}` }),
        ),
      ],
      validIds,
    );
    expect(sanitized).toHaveLength(MAX_EDUCATIONAL_VIEWS);

    // Legacy sceneData without educationalViews
    const legacy = deserializeSceneProject({ version: 1, unit: 'cm', objects: [project.objects[0]], groups: [] });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.value.educationalViews).toBeUndefined();
    }
  });

  it('creates, updates, reorders, deletes, sanitizes and round-trips animationSteps (7E-1)', () => {
    const project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    const obj2 = createDefaultSceneObject('cylinder', 2, 1);
    project.objects.push(obj1, obj2);

    const step1 = createAnimationStep([], {
      title: 'Alapozás',
      description: 'Vasbeton sávalap megjelenítése',
      durationMs: 1500,
      camera: { position: { x: 4, y: 3, z: 5 }, target: { x: 0, y: 0, z: 0 } },
      objectStates: {
        [obj1.id]: { position: { x: 0, y: 1, z: 0 }, visible: true },
      },
    });
    expect(step1).not.toBeNull();
    if (!step1) return;

    const step2 = createAnimationStep([step1], {
      title: 'Falazás',
      durationMs: 900,
      objectStates: {
        [obj2.id]: { rotation: { x: 0, y: 1.57, z: 0 }, scale: { x: 1, y: 2, z: 1 }, visible: true },
      },
      clippingPlanes: [createClippingPlaneConfig(0, 'y', 'Metszet')],
    });
    expect(step2).not.toBeNull();
    if (!step2) return;

    let steps = [step1, step2];
    steps = renameAnimationStep(steps, step2.id, 'Főfalak') ?? steps;
    expect(steps[1].title).toBe('Főfalak');
    expect(renameAnimationStep(steps, step2.id, '   ')).toBeNull();

    steps = updateAnimationStep(steps, step1.id, { durationMs: 2200, description: 'Frissített leírás' });
    expect(steps[0].durationMs).toBe(2200);
    expect(steps[0].description).toBe('Frissített leírás');

    steps = moveAnimationStepOrder(steps, step2.id, 'up');
    expect(steps[0].id).toBe(step2.id);
    expect(steps[0].order).toBe(0);
    expect(steps[1].order).toBe(1);

    // Round-trip serialize/deserialize
    project.animationSteps = steps;
    const json = serializeSceneProjectToJson(project);
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;

    expect(restored.value.version).toBe(1);
    expect(restored.value.animationSteps).toHaveLength(2);
    expect(restored.value.animationSteps![0].title).toBe('Főfalak');
    expect(restored.value.animationSteps![0].clippingPlanes).toHaveLength(1);
    expect(restored.value.animationSteps![1].durationMs).toBe(2200);
    expect(restored.value.animationSteps![1].camera?.position.x).toBe(4);
    expect(restored.value.animationSteps![1].objectStates?.[obj1.id]?.position?.y).toBe(1);

    // Delete re-indexes order
    const afterDelete = deleteAnimationStep(restored.value.animationSteps!, step2.id);
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe(step1.id);
    expect(afterDelete[0].order).toBe(0);

    // Sanitizer drops unknown objectIds, clamps durationMs, caps at MAX_ANIMATION_STEPS
    const validIds = new Set([obj1.id]);
    const sanitized = sanitizeAnimationSteps(
      [
        null,
        {
          id: 's-clamp',
          title: '  Teszt  ',
          order: 0,
          durationMs: 999999,
          objectStates: {
            [obj1.id]: { visible: false },
            'non-existent-id': { visible: true },
          },
        },
        {
          id: 's-min',
          title: 'Min',
          order: 1,
          durationMs: 1,
          objectStates: {
            [obj1.id]: {
              position: { x: Number.NaN, y: 0, z: 0 },
              rotation: { x: Number.POSITIVE_INFINITY, y: 0, z: 0 },
              scale: { x: 0, y: -2, z: 1.5 },
            },
          },
        },
        {
          id: 's-min',
          title: 'Duplikált ID',
          order: 1.5,
          durationMs: 500,
        },
        ...Array.from({ length: MAX_ANIMATION_STEPS + 5 }, (_, idx) => ({
          id: `extra-${idx}`,
          title: `Extra ${idx}`,
          order: idx + 2,
          durationMs: 1000,
        })),
      ],
      validIds,
    );
    expect(sanitized).toHaveLength(MAX_ANIMATION_STEPS);
    expect(sanitized![0].durationMs).toBe(MAX_ANIMATION_STEP_DURATION_MS);
    expect(sanitized![0].objectStates).toEqual({ [obj1.id]: { visible: false } });
    expect(sanitized![1].durationMs).toBe(MIN_ANIMATION_STEP_DURATION_MS);
    expect(sanitized![1].objectStates?.[obj1.id]?.position).toBeUndefined();
    expect(sanitized![1].objectStates?.[obj1.id]?.rotation).toBeUndefined();
    expect(sanitized![1].objectStates?.[obj1.id]?.scale).toEqual({
      x: MIN_GEOMETRY_SIZE_METERS,
      y: MIN_GEOMETRY_SIZE_METERS,
      z: 1.5,
    });
    expect(sanitized!.filter((s) => s.id === 's-min')).toHaveLength(1);
    expect(sanitized!.some((s) => s.title === 'Duplikált ID')).toBe(false);

    // Legacy sceneData without animationSteps
    const legacy = deserializeSceneProject({ version: 1, unit: 'cm', objects: [obj1], groups: [] });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.value.animationSteps).toBeUndefined();
    }
  });

  it('captures pure JSON animation steps from scene without mutating base objects and resolves targets (7E-2)', () => {
    let project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    obj1.position = { x: 1, y: 2, z: 3 };
    obj1.rotation = { x: 0.1, y: 0.2, z: 0.3 };
    obj1.scale = { x: 1, y: 1.5, z: 2 };
    const obj2 = createDefaultSceneObject('cylinder', 2, 1);
    project.objects.push(obj1, obj2);

    const layerRes = createSceneLayer(project, 'Rejtett réteg');
    project = toggleSceneLayerVisibility(layerRes.project, layerRes.layer.id);
    project = assignObjectToLayer(project, obj2.id, layerRes.layer.id);
    project.clippingPlanes = [createClippingPlaneConfig(0, 'y', 'Alap metszet')];

    const camPose = { position: { x: 5, y: 4, z: 6 }, target: { x: 0, y: 1, z: 0 } };
    const captured = captureAnimationStepFromScene(project, camPose, {
      title: 'Zsaluzat összeállítása',
      description: 'Zsaluelemek és vasalás pozícionálása',
      durationMs: 1800,
    });
    expect(captured).not.toBeNull();
    if (!captured) return;

    expect(captured.title).toBe('Zsaluzat összeállítása');
    expect(captured.description).toBe('Zsaluelemek és vasalás pozícionálása');
    expect(captured.durationMs).toBe(1800);
    expect(captured.camera).toEqual(camPose);
    expect(captured.clippingPlanes).toHaveLength(1);
    expect(captured.objectStates?.[obj1.id]).toEqual({
      position: { x: 1, y: 2, z: 3 },
      rotation: { x: 0.1, y: 0.2, z: 0.3 },
      scale: { x: 1, y: 1.5, z: 2 },
      visible: true,
    });
    expect(captured.objectStates?.[obj2.id]?.visible).toBe(false);

    // Mutating captured step must NOT mutate base project objects, camera or clippingPlanes
    captured.objectStates![obj1.id].position!.x = 999;
    captured.camera!.position.x = 999;
    captured.clippingPlanes![0].position = 999;
    expect(project.objects[0].position.x).toBe(1);
    expect(camPose.position.x).toBe(5);
    expect(project.clippingPlanes[0].position).toBe(0);

    // Target resolution falls back to base state when step or objectState is missing
    const resolvedFallback = resolveAnimationStepObjectTarget(obj1, project.layers, null);
    expect(resolvedFallback).toEqual({
      position: { x: 1, y: 2, z: 3 },
      rotation: { x: 0.1, y: 0.2, z: 0.3 },
      scale: { x: 1, y: 1.5, z: 2 },
      visible: true,
    });

    const partialStep = {
      id: 'partial',
      title: 'Részleges',
      order: 0,
      durationMs: 1000,
      objectStates: {
        [obj1.id]: { position: { x: 4, y: 5, z: 6 }, visible: false },
      },
    };
    const resolvedPartial = resolveAnimationStepObjectTarget(obj1, project.layers, partialStep);
    expect(resolvedPartial).toEqual({
      position: { x: 4, y: 5, z: 6 },
      rotation: { x: 0.1, y: 0.2, z: 0.3 },
      scale: { x: 1, y: 1.5, z: 2 },
      visible: false,
    });
  });

  it('creates, updates, reorders, deletes, sanitizes and round-trips interactiveTasks (7F-1)', () => {
    const project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    const obj2 = createDefaultSceneObject('cylinder', 2, 1);
    project.objects.push(obj1, obj2);

    // Legacy sceneData without interactiveTasks
    const legacy = deserializeSceneProject({ version: 1, unit: 'cm', objects: [obj1], groups: [] });
    expect(legacy.ok).toBe(true);
    if (legacy.ok) {
      expect(legacy.value.version).toBe(1);
      expect(legacy.value.interactiveTasks).toBeUndefined();
    }

    // Create tasks
    const t1 = createInteractiveTask([], obj1.id, {
      prompt: 'Válaszd ki a vasbeton sávalapot!',
      explanation: 'Az alaptest adja át a terhet a talajnak.',
      points: 10,
    });
    expect(t1).not.toBeNull();
    if (!t1) return;

    const t2 = createInteractiveTask([t1], obj2.id, {
      prompt: 'Kattints a tartóoszlopra!',
      points: 5,
      active: false,
    });
    expect(t2).not.toBeNull();
    if (!t2) return;

    // Empty prompt or empty targetObjectId rejected
    expect(createInteractiveTask([t1], obj1.id, { prompt: '   ' })).toBeNull();
    expect(createInteractiveTask([t1], '  ', { prompt: 'Érvényes kérdés' })).toBeNull();

    // Update, reorder, delete
    let tasks = updateInteractiveTask([t1, t2], t1.id, {
      prompt: 'Jelöld ki a sávalapot!',
      points: 15,
    });
    expect(tasks[0].prompt).toBe('Jelöld ki a sávalapot!');
    expect(tasks[0].points).toBe(15);

    tasks = moveInteractiveTaskOrder(tasks, t2.id, 'up');
    expect(tasks[0].id).toBe(t2.id);
    expect(tasks[0].order).toBe(0);
    expect(tasks[1].order).toBe(1);

    // Round-trip serialize/deserialize
    project.interactiveTasks = tasks;
    const restored = deserializeSceneProject(serializeSceneProjectToJson(project));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.version).toBe(1);
    expect(restored.value.interactiveTasks).toHaveLength(2);
    expect(restored.value.interactiveTasks![0].active).toBe(false);
    expect(restored.value.interactiveTasks![1].explanation).toBe(
      'Az alaptest adja át a terhet a talajnak.',
    );

    const afterDelete = deleteInteractiveTask(restored.value.interactiveTasks!, t2.id);
    expect(afterDelete).toHaveLength(1);
    expect(afterDelete[0].id).toBe(t1.id);
    expect(afterDelete[0].order).toBe(0);

    // Sanitization: non-existent objectId, duplicate task ID, empty prompt, bad type, negative/NaN points
    const validIds = new Set([obj1.id]);
    const sanitized = sanitizeInteractiveTasks(
      [
        null,
        { id: 'bad-type', type: 'unknown', prompt: 'Kérdés', targetObjectId: obj1.id, active: true, order: 0 },
        { id: 'empty-prompt', type: 'object_recognition', prompt: '   ', targetObjectId: obj1.id, active: true, order: 1 },
        { id: 'missing-obj', type: 'object_recognition', prompt: 'Kérdés', targetObjectId: 'does-not-exist', active: true, order: 2 },
        { id: 'dup-1', type: 'object_recognition', prompt: 'Első', targetObjectId: obj1.id, points: -5, active: true, order: 3 },
        { id: 'dup-1', type: 'object_recognition', prompt: 'Duplikált ID', targetObjectId: obj1.id, points: 10, active: true, order: 4 },
        { id: 'nan-pts', type: 'object_recognition', prompt: 'Második', targetObjectId: obj1.id, points: Number.NaN, active: false, order: 5 },
      ],
      validIds,
    );
    expect(sanitized).toHaveLength(2);
    expect(sanitized![0].id).toBe('dup-1');
    expect(sanitized![0].prompt).toBe('Első');
    expect(sanitized![0].points).toBeUndefined();
    expect(sanitized![1].id).toBe('nan-pts');
    expect(sanitized![1].points).toBeUndefined();
    expect(sanitized![1].active).toBe(false);

    // Empty list -> undefined; corrupt interactiveTasks field does not break sceneData loading
    expect(sanitizeInteractiveTasks([], validIds)).toBeUndefined();
    expect(sanitizeInteractiveTasks('invalid' as unknown, validIds)).toBeUndefined();
    const corruptTasksScene = deserializeSceneProject({
      version: 1,
      unit: 'cm',
      objects: [obj1],
      groups: [],
      interactiveTasks: 'not-an-array',
    });
    expect(corruptTasksScene.ok).toBe(true);
    if (corruptTasksScene.ok) {
      expect(corruptTasksScene.value.interactiveTasks).toBeUndefined();
    }
    expect(MAX_INTERACTIVE_TASKS).toBe(50);
  });

  it('supports multi_object_recognition tasks with deduplication, min-2 rule and round-trip (7F-3/A)', () => {
    const project = createEmptySceneProject('cm');
    const obj1 = createDefaultSceneObject('box', 1, 0);
    const obj2 = createDefaultSceneObject('cylinder', 2, 1);
    const obj3 = createDefaultSceneObject('sphere', 3, 2);
    project.objects.push(obj1, obj2, obj3);

    // Less than 2 unique IDs -> rejected
    expect(
      createInteractiveTask([], [obj1.id], {
        type: 'multi_object_recognition',
        prompt: 'Jelöld ki!',
      }),
    ).toBeNull();
    expect(
      createInteractiveTask([], [obj1.id, obj1.id, '  '], {
        type: 'multi_object_recognition',
        prompt: 'Jelöld ki!',
      }),
    ).toBeNull();

    const multi = createInteractiveTask([], [obj1.id, obj2.id, obj1.id], {
      type: 'multi_object_recognition',
      title: 'Támaszok',
      prompt: 'Jelöld ki a zsaluzat támaszait!',
      explanation: 'Az 1-es és 2-es elem a függőleges támasz.',
      points: 20,
      allowPartialCredit: true,
    });
    expect(multi).not.toBeNull();
    if (!multi) return;
    expect(multi.targetObjectIds).toEqual([obj1.id, obj2.id]);
    expect(multi.allowPartialCredit).toBe(true);
    expect(multi.title).toBe('Támaszok');

    // Keep legacy single-object task alongside multi-object task
    const single = createInteractiveTask([multi], obj3.id, {
      prompt: 'Kattints a gömbre!',
      points: 10,
    });
    expect(single).not.toBeNull();
    if (!single) return;

    project.interactiveTasks = [multi, single];
    const restored = deserializeSceneProject(serializeSceneProjectToJson(project));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.version).toBe(1);
    expect(restored.value.interactiveTasks).toHaveLength(2);
    expect(restored.value.interactiveTasks![0].type).toBe('multi_object_recognition');
    expect(restored.value.interactiveTasks![0].targetObjectIds).toEqual([obj1.id, obj2.id]);
    expect(restored.value.interactiveTasks![0].allowPartialCredit).toBe(true);
    expect(restored.value.interactiveTasks![1].type).toBe('object_recognition');

    // Sanitizer drops multi-object tasks if non-existent IDs drop count below 2
    const validIds = new Set([obj1.id, obj2.id]);
    const sanitized = sanitizeInteractiveTasks(
      [
        {
          id: 'm-drop',
          type: 'multi_object_recognition',
          prompt: 'Csak 1 létező marad',
          targetObjectId: obj1.id,
          targetObjectIds: [obj1.id, 'missing-id'],
          active: true,
          order: 0,
        },
        {
          id: 'm-keep',
          type: 'multi_object_recognition',
          prompt: '2 létező marad',
          targetObjectId: obj1.id,
          targetObjectIds: [obj1.id, 'missing-id', obj2.id, obj1.id],
          allowPartialCredit: false,
          active: true,
          order: 1,
        },
      ],
      validIds,
    );
    expect(sanitized).toHaveLength(1);
    expect(sanitized![0].id).toBe('m-keep');
    expect(sanitized![0].targetObjectIds).toEqual([obj1.id, obj2.id]);
    expect(sanitized![0].allowPartialCredit).toBe(false);
  });

  it('sanitizes and round-trips externalNodeOverrides for external GLB scenes and captures exploded positions in animation steps', () => {
    const validIds = new Set(['node_a', 'node_b']);
    const cleaned = sanitizeExternalNodeOverrides(
      {
        ' node_a ': {
          position: { x: 1, y: 2, z: 3 },
          rotation: { x: 0.1, y: 0.2, z: 0.3 },
          scale: { x: 0, y: 2, z: -1 },
          visible: false,
        },
        [WHOLE_EXTERNAL_MODEL_ID]: {
          position: { x: 0, y: 1, z: 0 },
          rotation: { x: 0, y: 0.5, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          visible: true,
        },
        world: {
          position: { x: 9, y: 9, z: 9 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          visible: true,
        },
        unknown_node: {
          position: { x: 5, y: 5, z: 5 },
          rotation: { x: 0, y: 0, z: 0 },
          scale: { x: 1, y: 1, z: 1 },
          visible: true,
        },
      },
      validIds,
    );

    expect(cleaned).toBeDefined();
    expect(Object.keys(cleaned!).sort()).toEqual([WHOLE_EXTERNAL_MODEL_ID, 'node_a'].sort());
    expect(cleaned!['node_a'].scale).toEqual({
      x: MIN_GEOMETRY_SIZE_METERS,
      y: 2,
      z: MIN_GEOMETRY_SIZE_METERS,
    });
    expect(cleaned!['node_a'].visible).toBe(false);
    expect(cleaned![WHOLE_EXTERNAL_MODEL_ID].rotation.y).toBeCloseTo(0.5, 4);

    // Round-trip inside Model3DSceneProject (objects=[])
    const extProject = createEmptySceneProject('cm');
    extProject.externalObjectIds = ['node_a', 'node_b'];
    extProject.externalNodeOverrides = cleaned;
    const restored = deserializeSceneProject(serializeSceneProjectToJson(extProject));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.externalNodeOverrides).toEqual(cleaned);

    // When primitive objects are present, externalNodeOverrides are omitted
    const primProject = createEmptySceneProject('cm');
    primProject.objects.push(createDefaultSceneObject('cube', 1, 0));
    primProject.externalNodeOverrides = cleaned;
    expect(serializeSceneProject(primProject).externalNodeOverrides).toBeUndefined();

    // When exploded view is active, captureAnimationStepFromScene records displayed (exploded) position
    const explodeProject = createEmptySceneProject('cm');
    const c1 = createDefaultSceneObject('cube', 1, 0);
    c1.position = { x: 0, y: 0, z: 0 };
    const c2 = createDefaultSceneObject('cube', 2, 1);
    c2.position = { x: 0, y: 0, z: 0 };
    explodeProject.objects.push(c1, c2);
    explodeProject.explodeConfig = {
      enabled: true,
      factor: 1,
      direction: 'y',
      distanceMeters: 2,
    };
    const offsets = computeExplodeOffsets(explodeProject);
    const step = captureAnimationStepFromScene(explodeProject, null, { title: 'Robbantott' });
    expect(step).not.toBeNull();
    expect(step!.objectStates?.[c1.id]?.position).toEqual(
      getDisplayPosition(c1, offsets[c1.id], 1),
    );
    expect(step!.objectStates?.[c2.id]?.position).toEqual(
      getDisplayPosition(c2, offsets[c2.id], 1),
    );
    expect(step!.objectStates?.[c1.id]?.position?.y).not.toBe(0);
  });
});

describe('7F-3/B execution_sequence tasks & helpers', () => {
  it('creates an execution_sequence task and manages sequenceItems CRUD', () => {
    const task = createInteractiveTask([], '', {
      title: 'Zsaluzási sorrend',
      prompt: 'Állítsd helyes sorrendbe a zsaluzás fő munkafázisait!',
      type: 'execution_sequence',
      sequenceItems: [
        { id: 's1', label: 'Alaplemez tisztítása' },
        { id: 's2', label: 'Zsalutáblák felállítása' },
      ],
      allowPartialCredit: true,
    });

    expect(task).not.toBeNull();
    expect(task!.type).toBe('execution_sequence');
    expect(task!.sequenceItems).toHaveLength(2);
    expect(task!.allowPartialCredit).toBe(true);

    // Add 3rd item
    let items = addSequenceItemToTask(task!.sequenceItems!, {
      label: 'Vasalás elhelyezése',
      description: 'Távtartókkal együtt',
    });
    expect(items).not.toBeNull();
    expect(items).toHaveLength(3);
    const thirdId = items![2].id;

    // Update 3rd item
    items = updateSequenceItemInTask(items!, thirdId, {
      label: 'Betonacél szerelése',
    });
    expect(items[2].label).toBe('Betonacél szerelése');

    // Reorder: move 3rd item up
    items = moveSequenceItemOrder(items, thirdId, 'up');
    expect(items.map((i) => i.label)).toEqual([
      'Alaplemez tisztítása',
      'Betonacél szerelése',
      'Zsalutáblák felállítása',
    ]);

    // Delete item
    items = deleteSequenceItemFromTask(items, thirdId);
    expect(items).toHaveLength(2);
  });

  it('sanitizes sequenceItems: filters empty labels, deduplicates IDs, caps at MAX_SEQUENCE_ITEMS', () => {
    const rawItems = [
      { id: 'dup', label: 'Első' },
      { id: 'dup', label: 'Második (duplikált id)' },
      { id: 'empty', label: '   ' },
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `step-${i}`,
        label: `Lépés ${i + 1}`,
      })),
    ];
    const sanitized = sanitizeSequenceItems(rawItems);
    expect(sanitized).toBeDefined();
    expect(sanitized!.length).toBe(MAX_SEQUENCE_ITEMS);
    expect(sanitized![0]).toEqual({ id: 'dup', label: 'Első' });
    expect(sanitized!.some((i) => i.label === 'Második (duplikált id)')).toBe(false);
    expect(sanitized!.some((i) => i.id === 'empty')).toBe(false);
  });

  it('sanitizeInteractiveTasks filters execution_sequence tasks with fewer than MIN_SEQUENCE_ITEMS', () => {
    const base = createEmptySceneProject();
    const sanitized = sanitizeInteractiveTasks(
      [
        {
          id: 'too-short',
          order: 1,
          title: 'Túl rövid',
          prompt: 'Csak egy lépés',
          type: 'execution_sequence',
          sequenceItems: [{ id: 'only-1', label: 'Egyetlen lépés' }],
          points: 10,
          active: true,
        },
        {
          id: 'valid-seq',
          order: 2,
          title: 'Érvényes sorrend',
          prompt: 'Rendezd sorba!',
          type: 'execution_sequence',
          sequenceItems: [
            { id: 'a', label: '1. lépés' },
            { id: 'b', label: '2. lépés' },
          ],
          points: 20,
          active: true,
        },
      ],
      base.objects
    );

    expect(MIN_SEQUENCE_ITEMS).toBe(2);
    expect(sanitized).toHaveLength(1);
    expect(sanitized![0].id).toBe('valid-seq');
    expect(sanitized![0].sequenceItems?.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('round-trips execution_sequence tasks alongside object_recognition and multi_object_recognition', () => {
    let project = createEmptySceneProject();
    const obj1 = createDefaultSceneObject('box', 0);
    const obj2 = createDefaultSceneObject('cylinder', 1);
    project = { ...project, objects: [obj1, obj2] };

    const t1 = createInteractiveTask([], obj1.id, {
      title: 'Egyobjektumos',
      prompt: 'Kattints a dobozra!',
      type: 'object_recognition',
      points: 10,
    })!;
    const t2 = createInteractiveTask([t1], [obj1.id, obj2.id], {
      title: 'Többobjektumos',
      prompt: 'Jelöld ki mindkettőt!',
      type: 'multi_object_recognition',
      targetObjectIds: [obj1.id, obj2.id],
      allowPartialCredit: true,
      points: 20,
    })!;
    const t3 = createInteractiveTask([t1, t2], '', {
      title: 'Kivitelezési sorrend',
      prompt: 'Állítsd sorrendbe!',
      type: 'execution_sequence',
      sequenceItems: [
        { id: 'seq-1', label: 'Kitűzés', description: 'Tengelyek kijelölése' },
        { id: 'seq-2', label: 'Zsaluzás' },
        { id: 'seq-3', label: 'Betonozás' },
      ],
      allowPartialCredit: false,
      points: 30,
    })!;

    project = { ...project, interactiveTasks: [t1, t2, t3] };

    const json = serializeSceneProjectToJson(project);
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.interactiveTasks).toHaveLength(3);
    expect(restored.value.interactiveTasks![0].type).toBe('object_recognition');
    expect(restored.value.interactiveTasks![1].type).toBe('multi_object_recognition');
    expect(restored.value.interactiveTasks![2].type).toBe('execution_sequence');
    expect(restored.value.interactiveTasks![2].sequenceItems).toEqual([
      { id: 'seq-1', label: 'Kitűzés', description: 'Tengelyek kijelölése' },
      { id: 'seq-2', label: 'Zsaluzás' },
      { id: 'seq-3', label: 'Betonozás' },
    ]);
    expect(restored.value.interactiveTasks![2].allowPartialCredit).toBe(false);
  });

  it('createShuffledSequenceOrder does not mutate original sequenceItems and differs for >= 2 items', () => {
    const original = [
      { id: 's1', label: 'Első' },
      { id: 's2', label: 'Második' },
      { id: 's3', label: 'Harmadik' },
      { id: 's4', label: 'Negyedik' },
    ];
    const snapshot = original.map((i) => ({ ...i }));
    const shuffled = createShuffledSequenceOrder(original, 'task-seed-1');

    expect(original).toEqual(snapshot);
    expect(shuffled).toHaveLength(4);
    expect(shuffled).not.toEqual(original.map((i) => i.id));
    expect([...shuffled].sort()).toEqual(['s1', 's2', 's3', 's4']);

    const twoItems = [
      { id: 'a', label: 'A' },
      { id: 'b', label: 'B' },
    ];
    const shuffledTwo = createShuffledSequenceOrder(twoItems, 'two-seed');
    expect(shuffledTwo).toEqual(['b', 'a']);
  });

  it('evaluateExecutionSequenceTask scores deterministically for strict and partial credit', () => {
    const baseTask = {
      id: 't1',
      order: 1,
      title: 'Sorrend',
      prompt: 'Rendezd sorba!',
      type: 'execution_sequence' as const,
      sequenceItems: [
        { id: 's1', label: '1' },
        { id: 's2', label: '2' },
        { id: 's3', label: '3' },
        { id: 's4', label: '4' },
      ],
      points: 20,
      active: true,
    };

    const perfect = evaluateExecutionSequenceTask(baseTask, ['s1', 's2', 's3', 's4']);
    expect(perfect).toEqual({
      isCorrect: true,
      correctPositions: 4,
      totalItems: 4,
      earnedPoints: 20,
      maxPoints: 20,
    });

    const partial = evaluateExecutionSequenceTask(
      { ...baseTask, allowPartialCredit: true },
      ['s1', 's3', 's2', 's4']
    );
    expect(partial).toEqual({
      isCorrect: false,
      correctPositions: 2,
      totalItems: 4,
      earnedPoints: 10,
      maxPoints: 20,
    });

    const strict = evaluateExecutionSequenceTask(
      { ...baseTask, allowPartialCredit: false },
      ['s1', 's3', 's2', 's4']
    );
    expect(strict).toEqual({
      isCorrect: false,
      correctPositions: 2,
      totalItems: 4,
      earnedPoints: 0,
      maxPoints: 20,
    });
  });
});

describe('7F-4/A error_identification tasks & two-stage scoring', () => {
  const diagOptionsSingle = [
    { id: 'd1', label: 'Hiányzó kengyel a sarokzónában', isCorrect: true },
    { id: 'd2', label: 'Túl világos betonfelület', isCorrect: false },
    { id: 'd3', label: 'Kisebb zsalutábla színeltérés', isCorrect: false },
  ];

  const diagOptionsMulti = [
    { id: 'm1', label: 'Hiányzó ferde támasz', isCorrect: true },
    { id: 'm2', label: 'Rögzítetlen talplemez', isCorrect: true },
    { id: 'm3', label: 'Megfelelő betonfedés', isCorrect: false },
  ];

  it('validates and round-trips error_identification tasks alongside legacy tasks', () => {
    const base = createEmptySceneProject('m');
    const o1 = createDefaultSceneObject('box', 1, 0);
    const o2 = createDefaultSceneObject('cylinder', 2, 1);
    const project = { ...base, objects: [o1, o2] };

    const tErr = createInteractiveTask([], [o1.id, o2.id], {
      type: 'error_identification',
      title: 'Zsaluhiba',
      prompt: 'Jelöld meg a hibás elemeket és okukat!',
      errorCategory: 'execution',
      diagnosisOptions: diagOptionsSingle,
      allowPartialCredit: true,
      explanation: 'A kengyel hiánya nyírási tönkremenetelt okoz.',
      points: 100,
    });
    expect(tErr).not.toBeNull();
    expect(tErr!.type).toBe('error_identification');
    expect(tErr!.targetObjectIds).toEqual([o1.id, o2.id]);
    expect(tErr!.errorCategory).toBe('execution');

    // Invalid: < 2 options or 0 correct options -> rejected
    expect(sanitizeDiagnosisOptions([{ id: 'x', label: 'Egy', isCorrect: true }])).toBeUndefined();
    expect(
      sanitizeDiagnosisOptions([
        { id: 'x1', label: 'A', isCorrect: false },
        { id: 'x2', label: 'B', isCorrect: false },
      ]),
    ).toBeUndefined();

    const json = serializeSceneProjectToJson({ ...project, interactiveTasks: [tErr!] });
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.version).toBe(1);
    expect(restored.value.interactiveTasks).toHaveLength(1);
    expect(restored.value.interactiveTasks![0].diagnosisOptions).toEqual(diagOptionsSingle);
  });

  it('scores single/multi error objects, wrong selections, diagnosis, empty answers, and partial credit', () => {
    const singleTask = {
      targetObjectId: 'obj-1',
      targetObjectIds: ['obj-1'],
      diagnosisOptions: diagOptionsSingle,
      allowPartialCredit: true,
      points: 100,
    };

    // 1. Single error object + correct diagnosis -> 100
    const fullSingle = evaluateErrorIdentificationTask(singleTask, ['obj-1'], ['d1']);
    expect(fullSingle.isFullyCorrect).toBe(true);
    expect(fullSingle.objectEval.earnedPoints).toBe(50);
    expect(fullSingle.diagnosisEarnedPoints).toBe(50);
    expect(fullSingle.earnedPoints).toBe(100);

    // 2. Correct object + wrong diagnosis -> 50 + 0 = 50
    const wrongDiag = evaluateErrorIdentificationTask(singleTask, ['obj-1'], ['d2']);
    expect(wrongDiag.objectEval.earnedPoints).toBe(50);
    expect(wrongDiag.diagnosisEarnedPoints).toBe(0);
    expect(wrongDiag.earnedPoints).toBe(50);

    // 3. Wrong object + correct diagnosis -> 0 + 50 = 50
    const wrongObj = evaluateErrorIdentificationTask(singleTask, ['obj-999'], ['d1']);
    expect(wrongObj.objectEval.earnedPoints).toBe(0);
    expect(wrongObj.diagnosisEarnedPoints).toBe(50);
    expect(wrongObj.earnedPoints).toBe(50);

    // 4. Empty object & empty diagnosis -> 0
    const emptyBoth = evaluateErrorIdentificationTask(singleTask, [], []);
    expect(emptyBoth.objectEval.earnedPoints).toBe(0);
    expect(emptyBoth.diagnosisEarnedPoints).toBe(0);
    expect(emptyBoth.earnedPoints).toBe(0);

    // 5. Multi error objects + partial credit + wrong penalty
    const multiTask = {
      targetObjectId: 'obj-1',
      targetObjectIds: ['obj-1', 'obj-2'],
      diagnosisOptions: diagOptionsMulti,
      allowPartialCredit: true,
      points: 100,
    };

    // 1 of 2 objects + 0 wrong -> 25; 1 of 2 correct diag + 0 wrong -> 25 => 50
    const partialBoth = evaluateErrorIdentificationTask(multiTask, ['obj-1'], ['m1']);
    expect(partialBoth.objectEval.earnedPoints).toBe(25);
    expect(partialBoth.diagnosisEarnedPoints).toBe(25);
    expect(partialBoth.earnedPoints).toBe(50);

    // 1 correct + 1 wrong object -> (1-1)/2 = 0; 1 correct + 1 wrong diag -> 0 (wrong diag always 0)
    const wrongPenalty = evaluateErrorIdentificationTask(
      multiTask,
      ['obj-1', 'obj-wrong'],
      ['m1', 'm3'],
    );
    expect(wrongPenalty.objectEval.earnedPoints).toBe(0);
    expect(wrongPenalty.diagnosisEarnedPoints).toBe(0);
    expect(wrongPenalty.earnedPoints).toBe(0);

    // allowPartialCredit: false -> strict 0 unless exact match
    const strictPartial = evaluateErrorIdentificationTask(
      { ...multiTask, allowPartialCredit: false },
      ['obj-1'],
      ['m1'],
    );
    expect(strictPartial.objectEval.earnedPoints).toBe(0);
    expect(strictPartial.diagnosisEarnedPoints).toBe(0);
    expect(strictPartial.earnedPoints).toBe(0);
  });
});

describe('7F-4/B process_decision tasks & scoring', () => {
  const singleDecisionOpts = [
    {
      id: 'dec-1',
      label: 'A betonacél-elhelyezés és betonfedés ellenőrzése',
      isCorrect: true,
      feedback: 'Helyes: betonozás előtt kötelező a vasalás és távtartók ellenőrzése.',
    },
    {
      id: 'dec-2',
      label: 'A zsaluzat azonnali eltávolítása',
      isCorrect: false,
      feedback: 'Hibás: a zsaluzat a beton megszilárdulásáig nem bontható el.',
    },
  ];

  const multiDecisionOpts = [
    { id: 'md-1', label: 'Betonfedés ellenőrzése', isCorrect: true },
    { id: 'md-2', label: 'Zsaluzat alátámasztásának ellenőrzése', isCorrect: true },
    { id: 'md-3', label: 'Födém azonnali terhelése', isCorrect: false },
  ];

  it('sanitizes decisionOptions (duplicate IDs, missing correct option, < 2 options) and round-trips', () => {
    expect(
      sanitizeDecisionOptions([{ id: 'only', label: 'Egy', isCorrect: true }]),
    ).toBeUndefined();
    expect(
      sanitizeDecisionOptions([
        { id: 'a', label: 'Első', isCorrect: false },
        { id: 'b', label: 'Második', isCorrect: false },
      ]),
    ).toBeUndefined();

    const deduped = sanitizeDecisionOptions([
      { id: 'dup', label: 'Első', isCorrect: true },
      { id: 'dup', label: 'Duplikált ID', isCorrect: false },
      { id: 'ok2', label: 'Második', isCorrect: false },
    ]);
    expect(deduped).toHaveLength(2);
    expect(deduped![0].label).toBe('Első');
    expect(deduped![1].label).toBe('Második');

    const base = createEmptySceneProject('m');
    const task = createInteractiveTask([], '', {
      type: 'process_decision',
      title: 'Betonozás előtti döntés',
      prompt: 'Mi a következő helyes lépés betonozás előtt?',
      decisionOptions: singleDecisionOpts,
      allowPartialCredit: true,
      points: 30,
    });
    expect(task).not.toBeNull();
    const json = serializeSceneProjectToJson({ ...base, interactiveTasks: [task!] });
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.version).toBe(1);
    expect(restored.value.interactiveTasks).toHaveLength(1);
    expect(restored.value.interactiveTasks![0].decisionOptions).toEqual(singleDecisionOpts);
  });

  it('evaluates single, multi, partial credit, wrong option, and empty answers', () => {
    const singleTask = {
      decisionOptions: singleDecisionOpts,
      allowPartialCredit: true,
      points: 20,
    };

    expect(evaluateProcessDecisionTask(singleTask, ['dec-1']).earnedPoints).toBe(20);
    expect(evaluateProcessDecisionTask(singleTask, ['dec-2']).earnedPoints).toBe(0);
    expect(evaluateProcessDecisionTask(singleTask, []).earnedPoints).toBe(0);

    const multiTask = {
      decisionOptions: multiDecisionOpts,
      allowPartialCredit: true,
      points: 20,
    };

    // Both correct -> 20
    expect(evaluateProcessDecisionTask(multiTask, ['md-1', 'md-2']).earnedPoints).toBe(20);
    // 1 of 2 correct + 0 wrong -> partial 10
    expect(evaluateProcessDecisionTask(multiTask, ['md-1']).earnedPoints).toBe(10);
    // 1 correct + 1 wrong -> 0 (wrong selection cancels partial credit)
    expect(evaluateProcessDecisionTask(multiTask, ['md-1', 'md-3']).earnedPoints).toBe(0);
    // allowPartialCredit: false -> 0 for 1 of 2
    expect(
      evaluateProcessDecisionTask({ ...multiTask, allowPartialCredit: false }, ['md-1'])
        .earnedPoints,
    ).toBe(0);
  });
});

describe('External GLB objectId support (extractUniqueGlbMeshNodeNames, sanitizeExternalObjectIds, persistence)', () => {
  it('A) extractUniqueGlbMeshNodeNames handles 38 meshes, skips world, non-mesh, empty, and duplicates', () => {
    const meshNames = Array.from({ length: 38 }, (_, i) =>
      i === 33 ? 'FAULTY_diagonal_brace_front_right_loose_upper_connection' : `brace_mesh_${i + 1}`,
    );
    const mockNodes: Array<{ name?: string; isMesh?: boolean }> = [
      { name: 'world', isMesh: false },
      { name: 'helper_group_no_geom', isMesh: false },
      { name: '   ', isMesh: true },
      { name: undefined, isMesh: true },
      { name: 'duplicate_mesh', isMesh: true },
      { name: 'duplicate_mesh', isMesh: true },
      ...meshNames.map((name) => ({ name, isMesh: true })),
    ];

    const extracted = extractUniqueGlbMeshNodeNames({
      traverse: (cb) => {
        for (const node of mockNodes) cb(node);
      },
    });

    expect(extracted).toHaveLength(38);
    expect(extracted).toEqual(meshNames);
    expect(extracted).not.toContain('world');
    expect(extracted).not.toContain('helper_group_no_geom');
    expect(extracted).not.toContain('duplicate_mesh');
    expect(extracted).toContain('FAULTY_diagonal_brace_front_right_loose_upper_connection');
  });

  it('B) sanitizeExternalObjectIds filters empty, world, duplicates, and invalid types', () => {
    expect(sanitizeExternalObjectIds(null)).toBeUndefined();
    expect(sanitizeExternalObjectIds('not-an-array')).toBeUndefined();
    expect(sanitizeExternalObjectIds(['', '  ', 'world', 123, null, {}])).toBeUndefined();

    const clean = sanitizeExternalObjectIds([
      'FAULTY_diagonal_brace_front_right_loose_upper_connection',
      '  diagonal_brace_front_left  ',
      'diagonal_brace_front_left',
      'world',
      '',
      42,
      'form_panel_front',
    ]);
    expect(clean).toEqual([
      'FAULTY_diagonal_brace_front_right_loose_upper_connection',
      'diagonal_brace_front_left',
      'form_panel_front',
    ]);
  });

  it('C) preserves external objectIds in interactiveTasks when objects=[] and rejects unknown/primitive leaks', () => {
    const base = createEmptySceneProject('m');
    const faultyId = 'FAULTY_diagonal_brace_front_right_loose_upper_connection';
    const otherId = 'diagonal_brace_front_left';

    const errTask = createInteractiveTask([], [faultyId], {
      type: 'error_identification',
      title: 'Oszlopzsaluzat hibás merevítése',
      prompt: 'Jelöld ki a hibás ferde támaszt!',
      errorCategory: 'execution',
      diagnosisOptions: [
        { id: 'd1', label: 'A ferde támasz felső csatlakozása nincs megfelelően rögzítve.', isCorrect: true },
        { id: 'd2', label: 'A talplemez színe nem megfelelő.', isCorrect: false },
      ],
      points: 100,
    })!;

    const multiTask = createInteractiveTask([errTask], [faultyId, otherId], {
      type: 'multi_object_recognition',
      prompt: 'Jelöld ki mindkét elemet!',
      points: 20,
    })!;

    const seqTask = createInteractiveTask([errTask, multiTask], '', {
      type: 'execution_sequence',
      prompt: 'Állítsd sorrendbe!',
      sequenceItems: [
        { id: 's1', label: '1. lépés' },
        { id: 's2', label: '2. lépés' },
      ],
      points: 20,
    })!;

    const unknownTask = createInteractiveTask([errTask, multiTask, seqTask], 'UNKNOWN_EXTERNAL_ID', {
      type: 'object_recognition',
      prompt: 'Ismeretlen külső elem',
      points: 10,
    })!;

    const externalProject = {
      ...base,
      objects: [],
      externalObjectIds: [faultyId, otherId],
      interactiveTasks: [errTask, multiTask, seqTask, unknownTask],
    };

    const serialized = serializeSceneProject(externalProject);
    expect(serialized.externalObjectIds).toEqual([faultyId, otherId]);
    // Unknown external ID is rejected, valid external IDs + sequence task are preserved
    expect(serialized.interactiveTasks).toHaveLength(3);
    expect(serialized.interactiveTasks![0].targetObjectId).toBe(faultyId);
    expect(serialized.interactiveTasks![0].targetObjectIds).toEqual([faultyId]);
    expect(serialized.interactiveTasks![1].targetObjectIds).toEqual([faultyId, otherId]);
    expect(serialized.interactiveTasks![2].type).toBe('execution_sequence');

    const restored = deserializeSceneProject(JSON.stringify(serialized));
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.externalObjectIds).toEqual([faultyId, otherId]);
    expect(restored.value.interactiveTasks).toHaveLength(3);
    expect(restored.value.interactiveTasks![0].targetObjectId).toBe(faultyId);

    // Primitive scene: externalObjectIds must NOT be accepted when objects.length > 0
    const primObj = createDefaultSceneObject('box', 1, 0);
    const primTask = createInteractiveTask([], primObj.id, {
      type: 'object_recognition',
      prompt: 'Primitív elem',
      points: 10,
    })!;
    const mixedProject = {
      ...base,
      objects: [primObj],
      externalObjectIds: [faultyId],
      interactiveTasks: [primTask, errTask],
    };
    const mixedSerialized = serializeSceneProject(mixedProject);
    expect(mixedSerialized.externalObjectIds).toBeUndefined();
    expect(mixedSerialized.interactiveTasks).toHaveLength(1);
    expect(mixedSerialized.interactiveTasks![0].targetObjectId).toBe(primObj.id);
  });

  it('D) regression: primitive tasks (object_recognition, error_identification, multi_object_recognition, execution_sequence) remain intact', () => {
    const base = createEmptySceneProject('cm');
    const o1 = createDefaultSceneObject('box', 1, 0);
    const o2 = createDefaultSceneObject('cylinder', 2, 1);

    const t1 = createInteractiveTask([], o1.id, {
      type: 'object_recognition',
      prompt: 'Egy',
      points: 10,
    })!;
    const t2 = createInteractiveTask([t1], [o1.id, o2.id], {
      type: 'multi_object_recognition',
      prompt: 'Több',
      points: 20,
    })!;
    const t3 = createInteractiveTask([t1, t2], [o1.id], {
      type: 'error_identification',
      prompt: 'Hiba',
      diagnosisOptions: [
        { id: 'a', label: 'Helyes', isCorrect: true },
        { id: 'b', label: 'Hibás', isCorrect: false },
      ],
      points: 30,
    })!;
    const t4 = createInteractiveTask([t1, t2, t3], '', {
      type: 'execution_sequence',
      prompt: 'Sorrend',
      sequenceItems: [
        { id: 'x1', label: 'Első' },
        { id: 'x2', label: 'Második' },
      ],
      points: 40,
    })!;

    const json = serializeSceneProjectToJson({
      ...base,
      objects: [o1, o2],
      interactiveTasks: [t1, t2, t3, t4],
    });
    const restored = deserializeSceneProject(json);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(restored.value.interactiveTasks).toHaveLength(4);
    expect(restored.value.interactiveTasks!.map((t) => t.type)).toEqual([
      'object_recognition',
      'multi_object_recognition',
      'error_identification',
      'execution_sequence',
    ]);
  });
});
