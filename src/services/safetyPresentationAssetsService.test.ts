import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  storageFromMock,
  uploadMock,
  createSignedUrlMock,
  downloadMock,
  removeMock,
  getPublicUrlMock,
  getUserMock,
  rpcMock,
  compressImageToWebPMock,
  getSafetyPresentationMock,
} = vi.hoisted(() => ({
  storageFromMock: vi.fn(),
  uploadMock: vi.fn(),
  createSignedUrlMock: vi.fn(),
  downloadMock: vi.fn(),
  removeMock: vi.fn(),
  getPublicUrlMock: vi.fn(),
  getUserMock: vi.fn(),
  rpcMock: vi.fn(),
  compressImageToWebPMock: vi.fn(),
  getSafetyPresentationMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: getUserMock,
    },
    rpc: rpcMock,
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
  SIGNED_URL_EXPIRES_IN_SECONDS,
  PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS,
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
import { SafetyPresentationNotFoundError } from './safetyPresentationsService';

describe('safetyPresentationAssetsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
    storageFromMock.mockReturnValue({
      upload: uploadMock,
      createSignedUrl: createSignedUrlMock,
      download: downloadMock,
      remove: removeMock,
      getPublicUrl: getPublicUrlMock,
    });
  });

  it('compresses and uploads image to private bucket under owner/presentation/unique.webp with upsert=false', async () => {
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
    uploadMock.mockResolvedValueOnce({ data: { path: 'ok' }, error: null });

    const inputFile = new File([new Uint8Array(4096)], '../../eredeti nev.jpg', {
      type: 'image/jpeg',
    });

    const result = await uploadSafetyPresentationImage('pres-1', inputFile);

    expect(compressImageToWebPMock).toHaveBeenCalledTimes(1);
    expect(storageFromMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_ASSETS_BUCKET);
    expect(result.bucket).toBe('safety-presentation-assets');
    expect(result.storage_path).toMatch(/^expert-1\/pres-1\/[a-zA-Z0-9-]+\.webp$/);
    expect(result.storage_path).not.toContain('eredeti');
    expect(result.storage_path).not.toContain('..');
    expect(uploadMock).toHaveBeenCalledWith(result.storage_path, compressedFile, {
      contentType: 'image/webp',
      upsert: false,
    });
    expect(getPublicUrlMock).not.toHaveBeenCalled();
  });

  it('rejects unsupported MIME types and oversized files with SafetyAssetValidationError', async () => {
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

  it('creates short-lived signed URL (<= 300s) and never calls getPublicUrl', async () => {
    createSignedUrlMock.mockResolvedValueOnce({
      data: { signedUrl: 'https://olmavxcmkvvcebgqxohe.supabase.co/storage/v1/object/sign/...' },
      error: null,
    });

    const res = await getSafetyPresentationImageUrl('expert-1/pres-1/slide-img.webp');

    expect(storageFromMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_ASSETS_BUCKET);
    expect(createSignedUrlMock).toHaveBeenCalledWith(
      'expert-1/pres-1/slide-img.webp',
      SIGNED_URL_EXPIRES_IN_SECONDS
    );
    expect(res.expiresIn).toBe(300);
    expect(res.signedUrl).toContain('supabase.co');
    expect(getPublicUrlMock).not.toHaveBeenCalled();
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

  it('deletes owned presentation image from private bucket without deleting DB records', async () => {
    removeMock.mockResolvedValueOnce({ data: [{ name: 'img.webp' }], error: null });

    await expect(
      deleteSafetyPresentationImage('expert-1/pres-1/img.webp')
    ).resolves.toBeUndefined();

    expect(getSafetyPresentationMock).toHaveBeenCalledWith('pres-1');
    expect(storageFromMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_ASSETS_BUCKET);
    expect(removeMock).toHaveBeenCalledWith(['expert-1/pres-1/img.webp']);
  });

  it('maps unconfigured bucket to SafetyAssetBucketNotConfiguredError and generic storage failures to SafetyAssetStorageError', async () => {
    createSignedUrlMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'Bucket not found', statusCode: '404' },
    });
    await expect(
      getSafetyPresentationImageUrl('expert-1/pres-1/img.webp')
    ).rejects.toThrow(SafetyAssetBucketNotConfiguredError);

    removeMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'Storage network timeout', statusCode: '500' },
    });
    await expect(
      deleteSafetyPresentationImage('expert-1/pres-1/img.webp')
    ).rejects.toThrow(SafetyAssetStorageError);
  });

  describe('partner shared presentation image access', () => {
    const validPartnerPath =
      '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/slide_01.webp';

    it('validates valid partner storage path where owner UUID differs from current user', () => {
      const parsed = validateSafePresentationStoragePath(`  ${validPartnerPath}  `);
      expect(parsed).toEqual({
        cleanPath: validPartnerPath,
        ownerId: '11111111-1111-4111-8111-111111111111',
        presentationId: '22222222-2222-4222-8222-222222222222',
        fileName: 'slide_01.webp',
      });
    });

    it('rejects invalid UUIDs, wrong segment count, path traversal, and forbidden filenames', () => {
      expect(() =>
        validateSafePresentationStoragePath(
          'not-a-uuid/22222222-2222-4222-8222-222222222222/slide.webp'
        )
      ).toThrow(SafetyAssetValidationError);

      expect(() =>
        validateSafePresentationStoragePath(
          '11111111-1111-4111-8111-111111111111/bad-pres-id/slide.webp'
        )
      ).toThrow(SafetyAssetValidationError);

      expect(() =>
        validateSafePresentationStoragePath(
          '11111111-1111-4111-8111-111111111111/slide.webp'
        )
      ).toThrow(SafetyAssetValidationError);

      expect(() =>
        validateSafePresentationStoragePath(
          '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/../secret.webp'
        )
      ).toThrow(SafetyAssetValidationError);

      expect(() =>
        validateSafePresentationStoragePath(
          '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/script.svg'
        )
      ).toThrow(SafetyAssetValidationError);
    });

    it('rejects unauthenticated requests for partner signed URL and download', async () => {
      getUserMock.mockResolvedValue({ data: { user: null }, error: null });

      await expect(getPartnerSharedPresentationImageUrl(validPartnerPath)).rejects.toThrow(
        SafetyAssetPermissionError
      );
      await expect(downloadPartnerSharedPresentationImageBytes(validPartnerPath)).rejects.toThrow(
        SafetyAssetPermissionError
      );
      expect(createSignedUrlMock).not.toHaveBeenCalled();
      expect(downloadMock).not.toHaveBeenCalled();
    });

    it('creates 60-second signed URL with expiresAt for authenticated partner user', async () => {
      getUserMock.mockResolvedValueOnce({
        data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
        error: null,
      });
      createSignedUrlMock.mockResolvedValueOnce({
        data: { signedUrl: 'https://olmavxcmkvvcebgqxohe.supabase.co/storage/v1/object/sign/partner' },
        error: null,
      });

      const before = Date.now();
      const res = await getPartnerSharedPresentationImageUrl(validPartnerPath);
      const after = Date.now();

      expect(PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS).toBe(60);
      expect(storageFromMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_ASSETS_BUCKET);
      expect(createSignedUrlMock).toHaveBeenCalledWith(validPartnerPath, 60);
      expect(res.expiresIn).toBe(60);
      expect(res.expiresAt).toBeGreaterThanOrEqual(before + 60_000);
      expect(res.expiresAt).toBeLessThanOrEqual(after + 60_000);
      expect(getPublicUrlMock).not.toHaveBeenCalled();
    });

    it('downloads partner image bytes as Blob via Storage download() without signed or public URLs', async () => {
      getUserMock.mockResolvedValueOnce({
        data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
        error: null,
      });
      const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' });
      downloadMock.mockResolvedValueOnce({ data: blob, error: null });

      const result = await downloadPartnerSharedPresentationImageBytes(validPartnerPath);

      expect(storageFromMock).toHaveBeenCalledWith(SAFETY_PRESENTATION_ASSETS_BUCKET);
      expect(downloadMock).toHaveBeenCalledWith(validPartnerPath);
      expect(createSignedUrlMock).not.toHaveBeenCalled();
      expect(getPublicUrlMock).not.toHaveBeenCalled();
      expect(result).toBe(blob);
    });

    it('propagates Storage RLS permission errors and missing object errors', async () => {
      getUserMock.mockResolvedValue({
        data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
        error: null,
      });

      createSignedUrlMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'new row violates row-level security policy', statusCode: '403' },
      });
      await expect(getPartnerSharedPresentationImageUrl(validPartnerPath)).rejects.toThrow(
        SafetyAssetPermissionError
      );

      downloadMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'new row violates row-level security policy', statusCode: '403' },
      });
      await expect(downloadPartnerSharedPresentationImageBytes(validPartnerPath)).rejects.toThrow(
        SafetyAssetPermissionError
      );

      downloadMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'Object not found', statusCode: '404' },
      });
      await expect(downloadPartnerSharedPresentationImageBytes(validPartnerPath)).rejects.toThrow(
        SafetyAssetStorageError
      );
    });
  });
});
