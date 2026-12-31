import { describe, it, expect } from 'vitest';
import {
  sanitizeModel3dUrl,
  ModelFetchError,
  mapModelLoadError,
  buildUniqueObjectNodeMap,
  applyViewerExplodeToNodes,
} from './Model3DViewer';
import {
  assignObjectToLayer,
  createDefaultSceneObject,
  createEmptySceneProject,
  createSceneLayer,
} from '../lib/model3dScene';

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
});
