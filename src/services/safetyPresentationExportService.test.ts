import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  getSafetyPresentationMock,
  listSafetyPresentationSlidesMock,
  getSafetyPresentationImageUrlMock,
  downloadPartnerSharedPresentationImageBytesMock,
  rpcMock,
  fetchMock,
} = vi.hoisted(() => ({
  getSafetyPresentationMock: vi.fn(),
  listSafetyPresentationSlidesMock: vi.fn(),
  getSafetyPresentationImageUrlMock: vi.fn(),
  downloadPartnerSharedPresentationImageBytesMock: vi.fn(),
  rpcMock: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
  },
}));

vi.mock('./safetyPresentationsService', async () => {
  const actual = await vi.importActual<typeof import('./safetyPresentationsService')>(
    './safetyPresentationsService'
  );
  return {
    ...actual,
    getSafetyPresentation: getSafetyPresentationMock,
    listSafetyPresentationSlides: listSafetyPresentationSlidesMock,
  };
});

vi.mock('./safetyPresentationAssetsService', async () => {
  const actual = await vi.importActual<typeof import('./safetyPresentationAssetsService')>(
    './safetyPresentationAssetsService'
  );
  return {
    ...actual,
    getSafetyPresentationImageUrl: getSafetyPresentationImageUrlMock,
    downloadPartnerSharedPresentationImageBytes: downloadPartnerSharedPresentationImageBytesMock,
  };
});

import {
  prepareSafetyPresentationExport,
  preparePartnerSharedPresentationExport,
  MAX_EXPORT_IMAGE_BYTES,
  SafetyPresentationExportConflictError,
  SafetyPresentationExportAssetError,
  SafetyPresentationExportSnapshotError,
} from './safetyPresentationExportService';
import {
  SafetyPresentationPermissionError,
  type SafetyPresentation,
  type SafetyPresentationSlide,
} from './safetyPresentationsService';
import {
  SafetyAssetBucketNotConfiguredError,
  SafetyAssetPermissionError,
  SafetyAssetStorageError,
  SafetyAssetValidationError,
} from './safetyPresentationAssetsService';

function createWebPBytes(totalLength = 24): Uint8Array {
  const bytes = new Uint8Array(totalLength);
  // RIFF....WEBP
  bytes[0] = 0x52;
  bytes[1] = 0x49;
  bytes[2] = 0x46;
  bytes[3] = 0x46;
  bytes[8] = 0x57;
  bytes[9] = 0x45;
  bytes[10] = 0x42;
  bytes[11] = 0x50;
  return bytes;
}

function makePres(version = 2): SafetyPresentation {
  return {
    id: 'pres-1',
    owner_user_id: 'expert-1',
    source_package_id: null,
    source_package_version: null,
    title: 'Magasban végzett munka',
    description: 'Leírás',
    target_role_label: 'Állványozó',
    checklist: [],
    status: 'active',
    version,
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:05:00Z',
  };
}

describe('safetyPresentationExportService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', fetchMock);
    getSafetyPresentationMock.mockResolvedValue(makePres(2));
    listSafetyPresentationSlidesMock.mockResolvedValue([]);
  });

  it('loads presentation and slides sorted ascending by position when no images exist', async () => {
    const unsortedSlides: SafetyPresentationSlide[] = [
      {
        id: 'sl-3',
        presentation_id: 'pres-1',
        position: 3,
        layout_type: 'summary',
        title: 'Összefoglaló',
        blocks: [{ type: 'text', text: 'Zárás' }],
        speaker_notes: 'Jegyzet 3',
        created_at: '',
        updated_at: '',
      },
      {
        id: 'sl-1',
        presentation_id: 'pres-1',
        position: 1,
        layout_type: 'title',
        title: 'Nyitó',
        blocks: [],
        speaker_notes: 'Jegyzet 1',
        created_at: '',
        updated_at: '',
      },
    ];
    listSafetyPresentationSlidesMock.mockResolvedValueOnce(unsortedSlides);

    const prepared = await prepareSafetyPresentationExport('pres-1');

    expect(getSafetyPresentationMock).toHaveBeenCalledTimes(2);
    expect(prepared.version).toBe(2);
    expect(prepared.slides.map((s) => s.position)).toEqual([1, 3]);
    expect(prepared.slides[0].speakerNotes).toBe('Jegyzet 1');
    expect(prepared.imagesByPath).toEqual({});
    expect(getSafetyPresentationImageUrlMock).not.toHaveBeenCalled();
  });

  it('throws SafetyPresentationExportConflictError when presentation version changes mid-load', async () => {
    getSafetyPresentationMock
      .mockResolvedValueOnce(makePres(2))
      .mockResolvedValueOnce(makePres(3));

    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyPresentationExportConflictError
    );
  });

  it('resolves private images into Data URIs, deduplicates repeated paths, and never exposes signedUrl', async () => {
    const sharedPath = 'expert-1/pres-1/img-1.webp';
    const slides: SafetyPresentationSlide[] = [
      {
        id: 'sl-1',
        presentation_id: 'pres-1',
        position: 1,
        layout_type: 'text_image',
        title: 'Dia 1',
        blocks: [{ type: 'image', storage_path: sharedPath }],
        speaker_notes: '',
        created_at: '',
        updated_at: '',
      },
      {
        id: 'sl-2',
        presentation_id: 'pres-1',
        position: 2,
        layout_type: 'text_image',
        title: 'Dia 2',
        blocks: [{ type: 'image', storage_path: sharedPath }],
        speaker_notes: '',
        created_at: '',
        updated_at: '',
      },
    ];
    listSafetyPresentationSlidesMock.mockResolvedValueOnce(slides);

    const signedUrlSecret = 'https://olmavxcmkvvcebgqxohe.supabase.co/storage/v1/object/sign/secret-token';
    getSafetyPresentationImageUrlMock.mockResolvedValueOnce({
      signedUrl: signedUrlSecret,
      expiresIn: 300,
    });

    const webpBytes = createWebPBytes(32);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'image/webp' }),
      arrayBuffer: async () => webpBytes.buffer,
    });

    const prepared = await prepareSafetyPresentationExport('pres-1');

    expect(getSafetyPresentationImageUrlMock).toHaveBeenCalledTimes(1);
    expect(getSafetyPresentationImageUrlMock).toHaveBeenCalledWith(sharedPath);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const img = prepared.imagesByPath[sharedPath];
    expect(img).toBeDefined();
    expect(img.mimeType).toBe('image/webp');
    expect(img.sizeBytes).toBe(32);
    expect(img.dataUri.startsWith('data:image/webp;base64,')).toBe(true);
    expect(JSON.stringify(prepared)).not.toContain(signedUrlSecret);
  });

  it('rejects external URLs and asset_id-only image references', async () => {
    listSafetyPresentationSlidesMock.mockResolvedValueOnce([
      {
        id: 'sl-1',
        presentation_id: 'pres-1',
        position: 1,
        layout_type: 'text_image',
        title: 'Külső URL',
        blocks: [{ type: 'image', storage_path: 'https://media.epitotudas.hu/public/a.webp' }],
        speaker_notes: '',
        created_at: '',
        updated_at: '',
      },
    ]);
    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyAssetValidationError
    );

    listSafetyPresentationSlidesMock.mockResolvedValueOnce([
      {
        id: 'sl-2',
        presentation_id: 'pres-1',
        position: 1,
        layout_type: 'text_image',
        title: 'Csak asset_id',
        blocks: [{ type: 'image', asset_id: 'asset-123' }],
        speaker_notes: '',
        created_at: '',
        updated_at: '',
      },
    ]);
    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyPresentationExportAssetError
    );
  });

  it('rejects unsupported MIME types and oversized downloaded images', async () => {
    const path = 'expert-1/pres-1/bad.webp';
    listSafetyPresentationSlidesMock.mockResolvedValue([
      {
        id: 'sl-1',
        presentation_id: 'pres-1',
        position: 1,
        layout_type: 'text_image',
        title: 'Dia',
        blocks: [{ type: 'image', storage_path: path }],
        speaker_notes: '',
        created_at: '',
        updated_at: '',
      },
    ]);
    getSafetyPresentationImageUrlMock.mockResolvedValue({
      signedUrl: 'https://example.com/signed',
      expiresIn: 300,
    });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'image/svg+xml' }),
      arrayBuffer: async () => new Uint8Array(16).buffer,
    });
    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyPresentationExportAssetError
    );

    const oversized = createWebPBytes(MAX_EXPORT_IMAGE_BYTES + 1);
    fetchMock.mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'content-type': 'image/webp' }),
      arrayBuffer: async () => oversized.buffer,
    });
    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyPresentationExportAssetError
    );
  });

  it('propagates missing bucket, permission error, and handles fetch network failures', async () => {
    const path = 'expert-1/pres-1/img.webp';
    listSafetyPresentationSlidesMock.mockResolvedValue([
      {
        id: 'sl-1',
        presentation_id: 'pres-1',
        position: 1,
        layout_type: 'text_image',
        title: 'Dia',
        blocks: [{ type: 'image', storage_path: path }],
        speaker_notes: '',
        created_at: '',
        updated_at: '',
      },
    ]);

    getSafetyPresentationImageUrlMock.mockRejectedValueOnce(
      new SafetyAssetBucketNotConfiguredError()
    );
    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyAssetBucketNotConfiguredError
    );

    getSafetyPresentationImageUrlMock.mockResolvedValueOnce({
      signedUrl: 'https://example.com/signed',
      expiresIn: 300,
    });
    fetchMock.mockRejectedValueOnce(new Error('Network down'));
    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyPresentationExportAssetError
    );

    getSafetyPresentationMock.mockRejectedValueOnce(new SafetyPresentationPermissionError());
    await expect(prepareSafetyPresentationExport('pres-1')).rejects.toThrow(
      SafetyPresentationPermissionError
    );
  });

  describe('preparePartnerSharedPresentationExport', () => {
    const shareId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const imgPath1 =
      '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/slide-1.webp';
    const imgPath2 =
      '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/slide-2.png';

    function createPngBytes(totalLength = 24): Uint8Array {
      const bytes = new Uint8Array(totalLength);
      bytes[0] = 0x89;
      bytes[1] = 0x50;
      bytes[2] = 0x4e;
      bytes[3] = 0x47;
      bytes[4] = 0x0d;
      bytes[5] = 0x0a;
      bytes[6] = 0x1a;
      bytes[7] = 0x0a;
      return bytes;
    }

    function makeRpcPayload(slides: SafetyPresentationSlide[], version = 4) {
      return {
        share_id: shareId,
        presentation_id: 'pres-1',
        presentation_version: version,
        partner_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        version_snapshot: {
          presentation: makePres(version),
          slides,
        },
      };
    }

    it('calls get_partner_shared_presentation_download RPC with p_share_id and processes image-free snapshot', async () => {
      const slides: SafetyPresentationSlide[] = [
        {
          id: 'sl-2',
          presentation_id: 'pres-1',
          position: 2,
          layout_type: 'summary',
          title: 'Összefoglaló',
          blocks: [{ type: 'text', text: 'Zárás' }],
          speaker_notes: 'Partner jegyzet 2',
          created_at: '',
          updated_at: '',
        },
        {
          id: 'sl-1',
          presentation_id: 'pres-1',
          position: 1,
          layout_type: 'title',
          title: 'Nyitó',
          blocks: [],
          speaker_notes: 'Partner jegyzet 1',
          created_at: '',
          updated_at: '',
        },
      ];
      rpcMock.mockResolvedValueOnce({ data: makeRpcPayload(slides, 4), error: null });

      const prepared = await preparePartnerSharedPresentationExport(`  ${shareId}  `);

      expect(rpcMock).toHaveBeenCalledTimes(1);
      expect(rpcMock).toHaveBeenCalledWith('get_partner_shared_presentation_download', {
        p_share_id: shareId,
      });
      expect(getSafetyPresentationMock).not.toHaveBeenCalled();
      expect(listSafetyPresentationSlidesMock).not.toHaveBeenCalled();
      expect(getSafetyPresentationImageUrlMock).not.toHaveBeenCalled();
      expect(downloadPartnerSharedPresentationImageBytesMock).not.toHaveBeenCalled();
      expect(prepared.version).toBe(4);
      expect(prepared.presentation.version).toBe(4);
      expect(prepared.slides.map((s) => s.position)).toEqual([1, 2]);
      expect(prepared.imagesByPath).toEqual({});
    });

    it('downloads multiple snapshot images via Blob -> Data URI without using signed URLs or fetch', async () => {
      const slides: SafetyPresentationSlide[] = [
        {
          id: 'sl-1',
          presentation_id: 'pres-1',
          position: 1,
          layout_type: 'text_image',
          title: 'Dia 1',
          blocks: [{ type: 'image', storage_path: imgPath1 }],
          speaker_notes: '',
          created_at: '',
          updated_at: '',
        },
        {
          id: 'sl-2',
          presentation_id: 'pres-1',
          position: 2,
          layout_type: 'text_image',
          title: 'Dia 2',
          blocks: [
            { type: 'image', storage_path: imgPath1 },
            { type: 'image', storage_path: imgPath2 },
          ],
          speaker_notes: '',
          created_at: '',
          updated_at: '',
        },
      ];
      rpcMock.mockResolvedValueOnce({ data: makeRpcPayload(slides, 3), error: null });

      downloadPartnerSharedPresentationImageBytesMock.mockImplementation(async (path: string) => {
        if (path === imgPath1) {
          return new Blob([createWebPBytes(32)], { type: 'image/webp' });
        }
        return new Blob([createPngBytes(28)], { type: 'image/png' });
      });

      const prepared = await preparePartnerSharedPresentationExport(shareId);

      expect(downloadPartnerSharedPresentationImageBytesMock).toHaveBeenCalledTimes(2);
      expect(downloadPartnerSharedPresentationImageBytesMock).toHaveBeenCalledWith(
        imgPath1,
        shareId
      );
      expect(downloadPartnerSharedPresentationImageBytesMock).toHaveBeenCalledWith(
        imgPath2,
        shareId
      );
      expect(getSafetyPresentationImageUrlMock).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(prepared.imagesByPath[imgPath1].dataUri.startsWith('data:image/webp;base64,')).toBe(true);
      expect(prepared.imagesByPath[imgPath2].dataUri.startsWith('data:image/png;base64,')).toBe(true);
    });

    it('rejects disallowed download, revoked/expired shares, and invalid snapshot structures', async () => {
      rpcMock.mockResolvedValueOnce({
        data: null,
        error: {
          code: '42501',
          message: 'Ehhez a megosztott prezentációhoz a letöltés nincs engedélyezve.',
        },
      });
      await expect(preparePartnerSharedPresentationExport(shareId)).rejects.toThrow(
        SafetyPresentationPermissionError
      );

      rpcMock.mockResolvedValueOnce({
        data: null,
        error: {
          code: '42501',
          message: 'A megosztott prezentáció nem érhető el vagy lejárt/visszavont.',
        },
      });
      await expect(preparePartnerSharedPresentationExport(shareId)).rejects.toThrow(
        SafetyPresentationPermissionError
      );

      rpcMock.mockResolvedValueOnce({
        data: { share_id: shareId, version_snapshot: { presentation: { id: 'p1', title: 'X' } } },
        error: null,
      });
      await expect(preparePartnerSharedPresentationExport(shareId)).rejects.toThrow(
        SafetyPresentationExportSnapshotError
      );
    });

    it('propagates Storage permission/missing errors and rejects oversized or invalid MIME blobs', async () => {
      const slides: SafetyPresentationSlide[] = [
        {
          id: 'sl-1',
          presentation_id: 'pres-1',
          position: 1,
          layout_type: 'text_image',
          title: 'Dia 1',
          blocks: [{ type: 'image', storage_path: imgPath1 }],
          speaker_notes: '',
          created_at: '',
          updated_at: '',
        },
      ];

      rpcMock.mockResolvedValue({ data: makeRpcPayload(slides, 2), error: null });

      downloadPartnerSharedPresentationImageBytesMock.mockRejectedValueOnce(
        new SafetyAssetPermissionError()
      );
      await expect(preparePartnerSharedPresentationExport(shareId)).rejects.toThrow(
        SafetyAssetPermissionError
      );

      downloadPartnerSharedPresentationImageBytesMock.mockRejectedValueOnce(
        new SafetyAssetStorageError('A kért képfájl nem található a privát tárhelyen.')
      );
      await expect(preparePartnerSharedPresentationExport(shareId)).rejects.toThrow(
        SafetyAssetStorageError
      );

      downloadPartnerSharedPresentationImageBytesMock.mockResolvedValueOnce(
        new Blob([new Uint8Array(16)], { type: 'image/svg+xml' })
      );
      await expect(preparePartnerSharedPresentationExport(shareId)).rejects.toThrow(
        SafetyPresentationExportAssetError
      );

      downloadPartnerSharedPresentationImageBytesMock.mockResolvedValueOnce(
        new Blob([createWebPBytes(MAX_EXPORT_IMAGE_BYTES + 1)], { type: 'image/webp' })
      );
      await expect(preparePartnerSharedPresentationExport(shareId)).rejects.toThrow(
        SafetyPresentationExportAssetError
      );
    });

    it('enforces max 3 concurrent partner image downloads and passes the same shareId to every call', async () => {
      const paths = Array.from({ length: 5 }, (_, idx) =>
        `11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222/img-${idx + 1}.webp`
      );
      const slides: SafetyPresentationSlide[] = [
        {
          id: 'sl-1',
          presentation_id: 'pres-1',
          position: 1,
          layout_type: 'text_image',
          title: 'Többképes dia',
          blocks: paths.map((p) => ({ type: 'image', storage_path: p })),
          speaker_notes: '',
          created_at: '',
          updated_at: '',
        },
      ];
      rpcMock.mockResolvedValueOnce({ data: makeRpcPayload(slides, 5), error: null });

      let activeCount = 0;
      let peakActive = 0;
      downloadPartnerSharedPresentationImageBytesMock.mockImplementation(
        async (_path: string, receivedShareId?: string) => {
          expect(receivedShareId).toBe(shareId);
          activeCount += 1;
          peakActive = Math.max(peakActive, activeCount);
          await new Promise((r) => setTimeout(r, 10));
          activeCount -= 1;
          return new Blob([createWebPBytes(24)], { type: 'image/webp' });
        }
      );

      const prepared = await preparePartnerSharedPresentationExport(shareId);
      expect(peakActive).toBeLessThanOrEqual(3);
      expect(peakActive).toBeGreaterThanOrEqual(2);
      expect(downloadPartnerSharedPresentationImageBytesMock).toHaveBeenCalledTimes(5);
      for (const p of paths) {
        expect(downloadPartnerSharedPresentationImageBytesMock).toHaveBeenCalledWith(p, shareId);
        expect(prepared.imagesByPath[p].dataUri.startsWith('data:image/webp;base64,')).toBe(true);
      }
    });
  });
});
