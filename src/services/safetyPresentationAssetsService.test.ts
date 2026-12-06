import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  storageFromMock,
  functionsInvokeMock,
  getUserMock,
  rpcMock,
  compressImageToWebPMock,
  getSafetyPresentationMock,
  fetchMock,
} = vi.hoisted(() => ({
  storageFromMock: vi.fn(),
  functionsInvokeMock: vi.fn(),
  getUserMock: vi.fn(),
  rpcMock: vi.fn(),
  compressImageToWebPMock: vi.fn(),
  getSafetyPresentationMock: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: getUserMock,
    },
    rpc: rpcMock,
    functions: {
      invoke: functionsInvokeMock,
    },
    storage: {
      from: storageFromMock,
    },
  },
}));

vi.mock('../lib/imageCompression', async () => {
  const actual = await vi.importActual<typeof import('../lib/imageCompression')>(
    '../lib/imageCompression'
  );
  return {
    ...actual,
    compressImageToWebP: compressImageToWebPMock,
  };
});

vi.mock('./safetyPresentationsService', async () => {
  const actual = await vi.importActual<typeof import('./safetyPresentationsService')>(
    './safetyPresentationsService'
  );
  return {
    ...actual,
    getSafetyPresentation: getSafetyPresentationMock,
  };
});

import {
  SAFETY_PRESENTATION_ASSETS_BUCKET,
  SAFETY_PRESENTATION_IMAGES_FUNCTION,
  MAX_RAW_IMAGE_BYTES,
  validateSafePresentationStoragePath,
  uploadSafetyPresentationImage,
  getSafetyPresentationImageUrl,
  deleteSafetyPresentationImage,
  getPartnerSharedPresentationImageUrl,
  downloadPartnerSharedPresentationImageBytes,
  SafetyAssetPermissionError,
  SafetyAssetValidationError,
  SafetyAssetBucketNotConfiguredError,
  SafetyAssetStorageError,
} from './safetyPresentationAssetsService';
import { MAX_COMPRESSED_IMAGE_BYTES } from '../lib/imageCompression';
import { SafetyPresentationNotFoundError } from './safetyPresentationsService';

describe('safetyPresentationAssetsService (R2 migration)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    getUserMock.mockResolvedValue({ data: { user: { id: 'expert-1' } }, error: null });
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return { data: null, error: null };
    });
    getSafetyPresentationMock.mockResolvedValue({
      id: 'pres-1',
      owner_user_id: 'expert-1',
      title: 'Munkavédelmi oktatás',
    });
  });

  it('compresses image via compressImageToWebP, requests create-upload-url, PUTs directly to R2, verifies upload, and never calls supabase.storage.from()', async () => {
    const compressedFile = new File([new Uint8Array(1024)], 'compressed.webp', {
      type: 'image/webp',
    });
    compressImageToWebPMock.mockResolvedValueOnce({
      file: compressedFile,
      originalSize: 4096,
      compressedSize: 1024,
      width: 1280,
      height: 720,
    });

    const serverKey = 'expert-1/pres-1/uuid-1234.webp';
    const presignedPutUrl = 'https://acct.r2.cloudflarestorage.com/epitotudas-media/expert-1/pres-1/uuid-1234.webp?X-Amz-Signature=abc';

    functionsInvokeMock
      .mockResolvedValueOnce({
        data: {
          success: true,
          upload_url: presignedPutUrl,
          object_key: serverKey,
          expires_in: 120,
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          success: true,
          verified: true,
          object_key: serverKey,
          mime_type: 'image/webp',
          size_bytes: 1024,
        },
        error: null,
      });

    fetchMock.mockResolvedValueOnce({ ok: true, status: 200 });

    const inputFile = new File([new Uint8Array(4096)], '../../eredeti nev.jpg', {
      type: 'image/jpeg',
    });
    const result = await uploadSafetyPresentationImage('pres-1', inputFile);

    expect(compressImageToWebPMock).toHaveBeenCalledTimes(1);
    expect(storageFromMock).not.toHaveBeenCalled();

    expect(functionsInvokeMock).toHaveBeenNthCalledWith(1, SAFETY_PRESENTATION_IMAGES_FUNCTION, {
      body: {
        action: 'create-upload-url',
        presentation_id: 'pres-1',
        mime_type: 'image/webp',
        size_bytes: 1024,
      },
    });
    expect(fetchMock).toHaveBeenCalledWith(presignedPutUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/webp' },
      body: compressedFile,
    });
    expect(functionsInvokeMock).toHaveBeenNthCalledWith(2, SAFETY_PRESENTATION_IMAGES_FUNCTION, {
      body: {
        action: 'verify-upload',
        object_key: serverKey,
      },
    });

    expect(result).toEqual({
      bucket: SAFETY_PRESENTATION_ASSETS_BUCKET,
      storage_path: serverKey,
      mime_type: 'image/webp',
      size_bytes: 1024,
      width: 1280,
      height: 720,
    });
    expect(SAFETY_PRESENTATION_ASSETS_BUCKET).toBe('epitotudas-media');
  });

  it('rejects unsupported MIME types, >20 MB raw files, and >5 MB compressed output', async () => {
    const pdfFile = new File([new Uint8Array(512)], 'doc.pdf', { type: 'application/pdf' });
    await expect(uploadSafetyPresentationImage('pres-1', pdfFile)).rejects.toThrow(
      SafetyAssetValidationError
    );

    const hugeFile = {
      name: 'huge.png',
      type: 'image/png',
      size: MAX_RAW_IMAGE_BYTES + 1,
    } as unknown as File;
    await expect(uploadSafetyPresentationImage('pres-1', hugeFile)).rejects.toThrow(
      SafetyAssetValidationError
    );

    const validInput = new File([new Uint8Array(2048)], 'big.png', { type: 'image/png' });
    compressImageToWebPMock.mockResolvedValueOnce({
      file: new File([new Uint8Array(10)], 'still-big.webp', { type: 'image/webp' }),
      originalSize: 2048,
      compressedSize: MAX_COMPRESSED_IMAGE_BYTES + 1,
      width: 1920,
      height: 1080,
    });
    await expect(uploadSafetyPresentationImage('pres-1', validInput)).rejects.toThrow(
      SafetyAssetValidationError
    );
    expect(functionsInvokeMock).not.toHaveBeenCalled();
  });

  it('does NOT call verify-upload if direct R2 PUT fails, and throws SafetyAssetStorageError', async () => {
    const compressedFile = new File([new Uint8Array(512)], 'c.webp', { type: 'image/webp' });
    compressImageToWebPMock.mockResolvedValueOnce({
      file: compressedFile,
      originalSize: 1024,
      compressedSize: 512,
      width: 800,
      height: 600,
    });

    functionsInvokeMock.mockResolvedValueOnce({
      data: {
        success: true,
        upload_url: 'https://acct.r2.cloudflarestorage.com/epitotudas-media/expert-1/pres-1/a.webp',
        object_key: 'expert-1/pres-1/a.webp',
      },
      error: null,
    });
    fetchMock.mockResolvedValueOnce({ ok: false, status: 403 });

    const inputFile = new File([new Uint8Array(1024)], 'a.jpg', { type: 'image/jpeg' });
    await expect(uploadSafetyPresentationImage('pres-1', inputFile)).rejects.toThrow(
      SafetyAssetStorageError
    );

    expect(functionsInvokeMock).toHaveBeenCalledTimes(1);
    expect(storageFromMock).not.toHaveBeenCalled();
  });

  it('rejects inactive experts and foreign/missing presentations with SafetyAssetPermissionError', async () => {
    const imgFile = new File([new Uint8Array(1024)], 'ok.png', { type: 'image/png' });

    rpcMock.mockResolvedValueOnce({ data: false, error: null });
    await expect(uploadSafetyPresentationImage('pres-1', imgFile)).rejects.toThrow(
      SafetyAssetPermissionError
    );

    getSafetyPresentationMock.mockRejectedValueOnce(new SafetyPresentationNotFoundError());
    await expect(uploadSafetyPresentationImage('pres-foreign', imgFile)).rejects.toThrow(
      SafetyAssetPermissionError
    );

    getSafetyPresentationMock.mockResolvedValueOnce({
      id: 'pres-foreign-2',
      owner_user_id: 'other-expert',
    });
    await expect(uploadSafetyPresentationImage('pres-foreign-2', imgFile)).rejects.toThrow(
      SafetyAssetPermissionError
    );
  });

  it('creates expert short-lived R2 signed URL via Edge Function and never calls supabase.storage.from()', async () => {
    functionsInvokeMock.mockResolvedValueOnce({
      data: {
        success: true,
        signed_url: 'https://acct.r2.cloudflarestorage.com/epitotudas-media/expert-1/pres-1/slide-img.webp?X-Amz-Signature=xyz',
        expires_in: 300,
      },
      error: null,
    });

    const res = await getSafetyPresentationImageUrl('expert-1/pres-1/slide-img.webp');

    expect(storageFromMock).not.toHaveBeenCalled();
    expect(functionsInvokeMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_IMAGES_FUNCTION, {
      body: {
        action: 'create-read-url',
        mode: 'expert',
        object_key: 'expert-1/pres-1/slide-img.webp',
      },
    });
    expect(res.expiresIn).toBe(300);
    expect(res.signedUrl).toContain('r2.cloudflarestorage.com');
  });

  it('rejects invalid traversal paths and foreign owner paths', async () => {
    await expect(
      getSafetyPresentationImageUrl('expert-1/pres-1/../../secret.webp')
    ).rejects.toThrow(SafetyAssetValidationError);

    await expect(
      getSafetyPresentationImageUrl('https://media.epitotudas.hu/public/img.webp')
    ).rejects.toThrow(SafetyAssetValidationError);

    await expect(
      getSafetyPresentationImageUrl('other-expert/pres-1/img.webp')
    ).rejects.toThrow(SafetyAssetPermissionError);
  });

  it('deletes owned presentation image via Edge Function delete-object and never calls supabase.storage.from()', async () => {
    functionsInvokeMock.mockResolvedValueOnce({
      data: { success: true, deleted: true, object_key: 'expert-1/pres-1/img.webp' },
      error: null,
    });

    await expect(
      deleteSafetyPresentationImage('expert-1/pres-1/img.webp')
    ).resolves.toBeUndefined();

    expect(storageFromMock).not.toHaveBeenCalled();
    expect(getSafetyPresentationMock).toHaveBeenCalledWith('pres-1');
    expect(functionsInvokeMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_IMAGES_FUNCTION, {
      body: {
        action: 'delete-object',
        object_key: 'expert-1/pres-1/img.webp',
      },
    });
  });

  it('maps unconfigured R2 (503) to SafetyAssetBucketNotConfiguredError and generic failures to SafetyAssetStorageError', async () => {
    functionsInvokeMock.mockResolvedValueOnce({
      data: { success: false, error: 'A privát Cloudflare R2 tárhely konfigurációja hiányos a szerveren.' },
      error: null,
    });
    await expect(
      getSafetyPresentationImageUrl('expert-1/pres-1/img.webp')
    ).rejects.toThrow(SafetyAssetBucketNotConfiguredError);

    functionsInvokeMock.mockResolvedValueOnce({
      data: { success: false, error: 'Cloudflare R2 törlési hiba (HTTP 502).' },
      error: null,
    });
    await expect(
      deleteSafetyPresentationImage('expert-1/pres-1/img.webp')
    ).rejects.toThrow(SafetyAssetStorageError);
  });

  describe('partner shared presentation image access (R2)', () => {
    const validPartnerPath =
      '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/slide_01.webp';
    const validShareId = '44444444-4444-4444-8444-444444444444';

    it('validates valid partner storage path where owner UUID differs from current user', () => {
      const parsed = validateSafePresentationStoragePath(`  ${validPartnerPath}  `);
      expect(parsed).toEqual({
        cleanPath: validPartnerPath,
        ownerId: '11111111-1111-4111-8111-111111111111',
        presentationId: '22222222-2222-4222-8222-222222222222',
        fileName: 'slide_01.webp',
      });
    });

    it('rejects unauthenticated requests, missing share_id, and missing purpose at runtime', async () => {
      getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
      await expect(
        getPartnerSharedPresentationImageUrl(validPartnerPath, validShareId, 'view')
      ).rejects.toThrow(SafetyAssetPermissionError);

      getUserMock.mockResolvedValue({
        data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
        error: null,
      });

      await expect(getPartnerSharedPresentationImageUrl(validPartnerPath)).rejects.toThrow(
        SafetyAssetValidationError
      );
      await expect(
        getPartnerSharedPresentationImageUrl(validPartnerPath, 'not-a-uuid', 'view')
      ).rejects.toThrow(SafetyAssetValidationError);
      await expect(
        getPartnerSharedPresentationImageUrl(validPartnerPath, validShareId)
      ).rejects.toThrow(SafetyAssetValidationError);
      await expect(
        downloadPartnerSharedPresentationImageBytes(validPartnerPath)
      ).rejects.toThrow(SafetyAssetValidationError);

      expect(functionsInvokeMock).not.toHaveBeenCalled();
      expect(storageFromMock).not.toHaveBeenCalled();
    });

    it('creates 60-second R2 signed URL for partner view permission', async () => {
      getUserMock.mockResolvedValueOnce({
        data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
        error: null,
      });
      functionsInvokeMock.mockResolvedValueOnce({
        data: {
          success: true,
          signed_url: 'https://acct.r2.cloudflarestorage.com/epitotudas-media/partner-view?X-Amz-Signature=1',
          expires_in: 60,
        },
        error: null,
      });

      const before = Date.now();
      const res = await getPartnerSharedPresentationImageUrl(
        validPartnerPath,
        validShareId,
        'view'
      );
      const after = Date.now();

      expect(storageFromMock).not.toHaveBeenCalled();
      expect(functionsInvokeMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_IMAGES_FUNCTION, {
        body: {
          action: 'create-read-url',
          mode: 'partner',
          object_key: validPartnerPath,
          share_id: validShareId,
          purpose: 'view',
        },
      });
      expect(res.expiresIn).toBe(60);
      expect(res.expiresAt).toBeGreaterThanOrEqual(before + 60_000);
      expect(res.expiresAt).toBeLessThanOrEqual(after + 60_000);
    });

    it('downloads partner image bytes directly from R2 via presigned GET URL with purpose=download', async () => {
      getUserMock.mockResolvedValueOnce({
        data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
        error: null,
      });
      const presignedGetUrl =
        'https://acct.r2.cloudflarestorage.com/epitotudas-media/partner-dl?X-Amz-Signature=2';
      functionsInvokeMock.mockResolvedValueOnce({
        data: {
          success: true,
          signed_url: presignedGetUrl,
          expires_in: 60,
        },
        error: null,
      });

      const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' });
      fetchMock.mockResolvedValueOnce({
        ok: true,
        status: 200,
        blob: async () => blob,
      });

      const result = await downloadPartnerSharedPresentationImageBytes(
        validPartnerPath,
        validShareId
      );

      expect(storageFromMock).not.toHaveBeenCalled();
      expect(functionsInvokeMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_IMAGES_FUNCTION, {
        body: {
          action: 'create-read-url',
          mode: 'partner',
          object_key: validPartnerPath,
          share_id: validShareId,
          purpose: 'download',
        },
      });
      expect(fetchMock).toHaveBeenCalledWith(presignedGetUrl, { method: 'GET' });
      expect(result).toBe(blob);
    });

    it('propagates Edge Function permission errors on partner view/download', async () => {
      getUserMock.mockResolvedValue({
        data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
        error: null,
      });

      functionsInvokeMock.mockResolvedValueOnce({
        data: { success: false, error: 'A megosztás nem aktív vagy nem érhető el.' },
        error: null,
      });
      await expect(
        getPartnerSharedPresentationImageUrl(validPartnerPath, validShareId, 'view')
      ).rejects.toThrow(SafetyAssetPermissionError);

      functionsInvokeMock.mockResolvedValueOnce({
        data: { success: false, error: 'A megosztás nem engedélyezi ezt a hozzáférési módot.' },
        error: null,
      });
      await expect(
        downloadPartnerSharedPresentationImageBytes(validPartnerPath, validShareId)
      ).rejects.toThrow(SafetyAssetPermissionError);
    });
  });
});
