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
} from './model3dScene';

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
});
