import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const { getSessionMock, invokeMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  invokeMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: getSessionMock,
    },
    functions: {
      invoke: invokeMock,
    },
  },
}));

import {
  MAX_LEARNING_3D_MODEL_BYTES,
  uploadLearning3dModel,
  validateGlbHeaderClient,
} from './learning3dModelService';

function createValidGlbBytes(totalSize = 32): Uint8Array {
  const bytes = new Uint8Array(totalSize);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true); // version 2
  view.setUint32(8, totalSize, true); // total length
  return bytes;
}

function makeGlbFile(bytes: Uint8Array, name = 'test.glb', type = 'model/gltf-binary'): File {
  return new File([bytes.buffer as ArrayBuffer], name, { type });
}

describe('learning3dModelService', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_SUPABASE_URL', '');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', '');
    getSessionMock.mockResolvedValue({
      data: { session: { access_token: 'valid-jwt' } },
      error: null,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('validates a standard GLB v2 header and rejects invalid magic bytes, version, and length mismatch', () => {
    const valid = createValidGlbBytes(64);
    expect(validateGlbHeaderClient(valid, 64)).toBeNull();

    const badMagic = createValidGlbBytes(64);
    badMagic[0] = 0x00;
    expect(validateGlbHeaderClient(badMagic, 64)).toContain('magic bytes');

    const badVersion = createValidGlbBytes(64);
    new DataView(badVersion.buffer).setUint32(4, 1, true);
    expect(validateGlbHeaderClient(badVersion, 64)).toContain('GLB v2');

    expect(validateGlbHeaderClient(valid, 128)).toContain('nem egyezik');
  });

  it('rejects non-glb extensions, invalid MIME types, empty files, and files over 20 MB', async () => {
    await expect(uploadLearning3dModel(new File([], 'empty.glb'))).rejects.toThrow('Üres');
    await expect(
      uploadLearning3dModel(makeGlbFile(createValidGlbBytes(32), 'model.gltf', 'model/gltf+json')),
    ).rejects.toThrow('.glb');
    await expect(
      uploadLearning3dModel(makeGlbFile(createValidGlbBytes(32), 'fake.glb', 'text/html')),
    ).rejects.toThrow('MIME-típus');

    const oversized = {
      name: 'huge.glb',
      type: 'model/gltf-binary',
      size: MAX_LEARNING_3D_MODEL_BYTES + 1,
    } as File;
    Object.setPrototypeOf(oversized, File.prototype);
    await expect(uploadLearning3dModel(oversized)).rejects.toThrow('20 MB');
  });

  it('completes presign -> R2 PUT -> confirm for a valid GLB (including Draco GLB)', async () => {
    const dracoBytes = createValidGlbBytes(128);
    // Simulate KHR_draco_mesh_compression marker inside payload
    const marker = new TextEncoder().encode('KHR_draco_mesh_compression');
    dracoBytes.set(marker, 20);
    const file = makeGlbFile(dracoBytes, 'draco-model.glb');

    invokeMock
      .mockResolvedValueOnce({
        data: {
          success: true,
          uploadUrl: 'https://acct.r2.cloudflarestorage.com/epitotudas-3d-models/models/admin/u1/uuid.glb?X-Amz-Signature=sig',
          objectKey: 'models/admin/u1/uuid.glb',
          publicUrl: 'https://models.epitotudas.hu/models/admin/u1/uuid.glb',
          contentType: 'model/gltf-binary',
          cacheControl: 'public, max-age=31536000, immutable',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          url: 'https://models.epitotudas.hu/models/admin/u1/uuid.glb',
          key: 'models/admin/u1/uuid.glb',
          mime: 'model/gltf-binary',
          size: 128,
          scope: 'admin',
        },
        error: null,
      });

    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await uploadLearning3dModel(file);
    expect(res).toEqual({
      url: 'https://models.epitotudas.hu/models/admin/u1/uuid.glb',
      key: 'models/admin/u1/uuid.glb',
      mime: 'model/gltf-binary',
      size: 128,
      scope: 'admin',
    });
    expect(invokeMock).toHaveBeenCalledTimes(2);
    expect(invokeMock).toHaveBeenNthCalledWith(1, 'learning-3d-models', {
      body: expect.objectContaining({ action: 'presign', fileName: 'draco-model.glb' }),
    });
    expect(invokeMock).toHaveBeenNthCalledWith(2, 'learning-3d-models', {
      body: expect.objectContaining({ action: 'confirm', objectKey: 'models/admin/u1/uuid.glb' }),
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
