import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getUserMock, rpcMock, fromMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: getUserMock,
    },
    rpc: rpcMock,
    from: fromMock,
  },
}));

import {
  listPartnerSharedPresentations,
  getPartnerSharedPresentationView,
  SafetyPartnerPresentationAuthError,
  SafetyPartnerPresentationPermissionError,
  SafetyPartnerPresentationRpcError,
  SafetyPartnerPresentationDataError,
} from './safetyPartnerPresentationsService';

const SHARE_1 = '11111111-1111-4111-8111-111111111111';
const SHARE_2 = '22222222-2222-4222-8222-222222222222';
const PARTNER_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PARTNER_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makeRawRow(overrides: Record<string, unknown> = {}) {
  return {
    share_id: SHARE_1,
    partner_id: PARTNER_1,
    presentation_version: 2,
    presentation_title: 'Magasban végzett munka',
    allow_online_view: true,
    allow_download: false,
    starts_at: '2026-12-01T08:00:00Z',
    expires_at: '2026-12-31T23:59:59Z',
    created_at: '2026-12-01T07:55:00Z',
    ...overrides,
  };
}

describe('safetyPartnerPresentationsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({
      data: { user: { id: '33333333-3333-4333-8333-333333333333' } },
      error: null,
    });
  });

  it('calls list_partner_shared_presentations RPC without arguments and converts snake_case to camelCase', async () => {
    rpcMock.mockResolvedValueOnce({
      data: [makeRawRow()],
      error: null,
    });

    const result = await listPartnerSharedPresentations();

    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith('list_partner_shared_presentations');
    expect(fromMock).not.toHaveBeenCalled();
    expect(result).toEqual([
      {
        shareId: SHARE_1,
        partnerId: PARTNER_1,
        presentationVersion: 2,
        presentationTitle: 'Magasban végzett munka',
        allowOnlineView: true,
        allowDownload: false,
        startsAt: '2026-12-01T08:00:00Z',
        expiresAt: '2026-12-31T23:59:59Z',
        createdAt: '2026-12-01T07:55:00Z',
      },
    ]);
  });

  it('handles shares across multiple partners and all permission combinations', async () => {
    rpcMock.mockResolvedValueOnce({
      data: [
        makeRawRow({
          share_id: SHARE_1,
          partner_id: PARTNER_1,
          allow_online_view: true,
          allow_download: false,
          expires_at: null,
        }),
        makeRawRow({
          share_id: SHARE_2,
          partner_id: PARTNER_2,
          presentation_version: 5,
          presentation_title: 'Állványozás',
          allow_online_view: false,
          allow_download: true,
        }),
        makeRawRow({
          share_id: '33333333-3333-4333-8333-333333333334',
          partner_id: PARTNER_2,
          allow_online_view: true,
          allow_download: true,
        }),
      ],
      error: null,
    });

    const result = await listPartnerSharedPresentations();

    expect(result).toHaveLength(3);
    expect(result[0]).toMatchObject({
      partnerId: PARTNER_1,
      allowOnlineView: true,
      allowDownload: false,
      expiresAt: null,
    });
    expect(result[1]).toMatchObject({
      partnerId: PARTNER_2,
      presentationVersion: 5,
      allowOnlineView: false,
      allowDownload: true,
    });
    expect(result[2]).toMatchObject({
      partnerId: PARTNER_2,
      allowOnlineView: true,
      allowDownload: true,
    });
  });

  it('returns empty array when no shares are available', async () => {
    rpcMock.mockResolvedValueOnce({ data: [], error: null });

    const result = await listPartnerSharedPresentations();

    expect(result).toEqual([]);
  });

  it('rejects malformed UUIDs, versions, booleans, dates, and non-array payloads', async () => {
    rpcMock.mockResolvedValueOnce({
      data: [makeRawRow({ share_id: 'not-a-uuid' })],
      error: null,
    });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationDataError
    );

    rpcMock.mockResolvedValueOnce({
      data: [makeRawRow({ presentation_version: 0 })],
      error: null,
    });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationDataError
    );

    rpcMock.mockResolvedValueOnce({
      data: [makeRawRow({ allow_download: 'true' })],
      error: null,
    });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationDataError
    );

    rpcMock.mockResolvedValueOnce({
      data: [makeRawRow({ starts_at: 'invalid-date' })],
      error: null,
    });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationDataError
    );

    rpcMock.mockResolvedValueOnce({
      data: [makeRawRow({ expires_at: 'not-a-date' })],
      error: null,
    });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationDataError
    );

    rpcMock.mockResolvedValueOnce({
      data: { unexpected: true },
      error: null,
    });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationDataError
    );
  });

  it('throws SafetyPartnerPresentationAuthError when unauthenticated or RPC denies access', async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationAuthError
    );
    expect(rpcMock).not.toHaveBeenCalled();

    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: '42501',
        message: 'Hitelesített felhasználói munkamenet szükséges.',
      },
    });
    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationAuthError
    );
  });

  it('propagates database/RPC failures as SafetyPartnerPresentationRpcError', async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'P0001',
        message: 'Database connection timeout',
      },
    });

    await expect(listPartnerSharedPresentations()).rejects.toThrow(
      SafetyPartnerPresentationRpcError
    );
  });

  describe('getPartnerSharedPresentationView', () => {
    const IMAGE_PATH =
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/slide-img.webp';

    function makeValidViewPayload(overrides: Record<string, unknown> = {}) {
      return {
        share_id: SHARE_1,
        partner_id: PARTNER_1,
        presentation_version: 3,
        allow_online_view: true,
        allow_download: false,
        starts_at: '2026-12-01T08:00:00Z',
        expires_at: '2026-12-31T23:59:59Z',
        version_snapshot: {
          presentation: {
            id: '44444444-4444-4444-8444-444444444444',
            owner_user_id: '55555555-5555-4555-8555-555555555555',
            source_package_id: null,
            source_package_version: null,
            title: 'Állványozási biztonság',
            description: 'Partneri oktatóanyag',
            target_role_label: 'Állványozó',
            checklist: [],
            status: 'active',
            version: 3,
            created_at: '2026-12-01T07:00:00Z',
            updated_at: '2026-12-01T07:30:00Z',
          },
          slides: [
            {
              id: '66666666-6666-4666-8666-666666666666',
              presentation_id: '44444444-4444-4444-8444-444444444444',
              position: 1,
              layout_type: 'title',
              title: 'Nyitó dia',
              blocks: [],
              speaker_notes: 'Jegyzet 1',
              created_at: '2026-12-01T07:00:00Z',
              updated_at: '2026-12-01T07:30:00Z',
            },
            {
              id: '77777777-7777-4777-8777-777777777777',
              presentation_id: '44444444-4444-4444-8444-444444444444',
              position: 2,
              layout_type: 'text_image',
              title: 'Képes dia',
              blocks: [
                { type: 'text', text: 'Fontos előírás' },
                { type: 'image', storage_path: IMAGE_PATH, caption: 'Ábra' },
              ],
              speaker_notes: '',
              created_at: '2026-12-01T07:00:00Z',
              updated_at: '2026-12-01T07:30:00Z',
            },
          ],
        },
        ...overrides,
      };
    }

    it('calls get_partner_shared_presentation_view RPC with p_share_id and preserves multi-slide snapshot, empty blocks, and image storage_path', async () => {
      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload(),
        error: null,
      });

      const view = await getPartnerSharedPresentationView(`  ${SHARE_1}  `);

      expect(rpcMock).toHaveBeenCalledTimes(1);
      expect(rpcMock).toHaveBeenCalledWith('get_partner_shared_presentation_view', {
        p_share_id: SHARE_1,
      });
      expect(fromMock).not.toHaveBeenCalled();

      expect(view.shareId).toBe(SHARE_1);
      expect(view.partnerId).toBe(PARTNER_1);
      expect(view.presentationVersion).toBe(3);
      expect(view.allowOnlineView).toBe(true);
      expect(view.allowDownload).toBe(false);
      expect(view.startsAt).toBe('2026-12-01T08:00:00Z');
      expect(view.expiresAt).toBe('2026-12-31T23:59:59Z');
      expect(view.versionSnapshot.presentation.title).toBe('Állványozási biztonság');
      expect(view.versionSnapshot.slides).toHaveLength(2);
      expect(view.versionSnapshot.slides[0].blocks).toEqual([]);
      expect(view.versionSnapshot.slides[1].blocks[1]).toEqual({
        type: 'image',
        storage_path: IMAGE_PATH,
        caption: 'Ábra',
      });
    });

    it('rejects when allowOnlineView is false (secondary client-side guard)', async () => {
      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({ allow_online_view: false, allow_download: true }),
        error: null,
      });

      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationPermissionError
      );
    });

    it('rejects malformed shareId, share_id, partner_id, version, and dates', async () => {
      await expect(getPartnerSharedPresentationView('not-a-uuid')).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );
      expect(rpcMock).not.toHaveBeenCalled();

      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({ share_id: 'bad-share-uuid' }),
        error: null,
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );

      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({ partner_id: 'bad-partner-uuid' }),
        error: null,
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );

      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({ presentation_version: 0 }),
        error: null,
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );

      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({ starts_at: 'bad-date' }),
        error: null,
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );
    });

    it('rejects missing presentation, invalid slides, and invalid blocks in snapshot', async () => {
      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({
          version_snapshot: { slides: [] },
        }),
        error: null,
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );

      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({
          version_snapshot: {
            presentation: { id: 'p1', title: 'Ok' },
            slides: 'not-an-array',
          },
        }),
        error: null,
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );

      rpcMock.mockResolvedValueOnce({
        data: makeValidViewPayload({
          version_snapshot: {
            presentation: { id: 'p1', title: 'Ok' },
            slides: [
              {
                id: 's1',
                presentation_id: 'p1',
                position: 1,
                layout_type: 'title',
                title: 'Dia',
                blocks: 'not-an-array',
              },
            ],
          },
        }),
        error: null,
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationDataError
      );
    });

    it('throws distinct errors for unauthenticated session, 42501 permission denial, and DB/RPC errors', async () => {
      getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationAuthError
      );
      expect(rpcMock).not.toHaveBeenCalled();

      rpcMock.mockResolvedValueOnce({
        data: null,
        error: {
          code: '42501',
          message: 'Ehhez a megosztott prezentációhoz az online megtekintés nincs engedélyezve.',
        },
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationPermissionError
      );

      rpcMock.mockResolvedValueOnce({
        data: null,
        error: {
          code: 'P0001',
          message: 'Unexpected database error',
        },
      });
      await expect(getPartnerSharedPresentationView(SHARE_1)).rejects.toThrow(
        SafetyPartnerPresentationRpcError
      );
    });
  });
});
