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
});
