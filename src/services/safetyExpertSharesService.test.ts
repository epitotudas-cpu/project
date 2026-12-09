import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getUserMock, rpcMock, fromMock, checkIsActiveSafetyExpertMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  rpcMock: vi.fn(),
  fromMock: vi.fn(),
  checkIsActiveSafetyExpertMock: vi.fn(),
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

vi.mock('./safetyStudioService', () => ({
  checkIsActiveSafetyExpert: checkIsActiveSafetyExpertMock,
}));

import {
  listShareablePartners,
  listPartnerShareCandidateUsers,
  listOwnPresentationShares,
  createSafetyPresentationShare,
  revokeSafetyPresentationShare,
  refreshSafetyPresentationShare,
  SafetyExpertShareAuthError,
  SafetyExpertSharePermissionError,
  SafetyExpertShareValidationError,
} from './safetyExpertSharesService';

const EXPERT_ID = '11111111-1111-4111-8111-111111111111';
const PRES_ID = '22222222-2222-4222-8222-222222222222';
const PARTNER_ID = '33333333-3333-4333-8333-333333333333';
const SHARE_ID = '44444444-4444-4444-8444-444444444444';
const USER_1 = '55555555-5555-4555-8555-555555555555';
const USER_2 = '66666666-6666-4666-8666-666666666666';
const REC_ID = '77777777-7777-4777-8777-777777777777';

function makeShareRow(overrides: Record<string, unknown> = {}) {
  return {
    id: SHARE_ID,
    presentation_id: PRES_ID,
    presentation_version: 2,
    partner_id: PARTNER_ID,
    shared_by_user_id: EXPERT_ID,
    audience_mode: 'all_partner_users',
    allow_online_view: true,
    allow_download: false,
    starts_at: '2026-12-06T08:00:00Z',
    expires_at: null,
    status: 'active',
    revoked_at: null,
    revoked_by: null,
    notes: null,
    created_at: '2026-12-06T08:00:00Z',
    updated_at: '2026-12-06T08:00:00Z',
    ...overrides,
  };
}

describe('safetyExpertSharesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: EXPERT_ID } }, error: null });
    checkIsActiveSafetyExpertMock.mockResolvedValue(true);
  });

  describe('listShareablePartners', () => {
    it('queries only published partners ordered by name', async () => {
      const orderMock = vi.fn().mockResolvedValueOnce({
        data: [
          { id: PARTNER_ID, name: 'Alfa Építő Kft.', official_name: 'Alfa Kft.', status: 'published' },
          { id: '33333333-3333-4333-8333-333333333334', name: 'Béta Zrt.', official_name: null, status: 'published' },
        ],
        error: null,
      });
      const eqMock = vi.fn().mockReturnValue({ order: orderMock });
      const selectMock = vi.fn().mockReturnValue({ eq: eqMock });
      fromMock.mockReturnValue({ select: selectMock });

      const result = await listShareablePartners();

      expect(fromMock).toHaveBeenCalledWith('partners');
      expect(selectMock).toHaveBeenCalledWith('id, name, official_name, status');
      expect(eqMock).toHaveBeenCalledWith('status', 'published');
      expect(orderMock).toHaveBeenCalledWith('name', { ascending: true });
      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        id: PARTNER_ID,
        name: 'Alfa Építő Kft.',
        officialName: 'Alfa Kft.',
        status: 'published',
      });
    });

    it('returns empty array and rejects non-experts', async () => {
      const orderMock = vi.fn().mockResolvedValueOnce({ data: [], error: null });
      fromMock.mockReturnValue({
        select: () => ({ eq: () => ({ order: orderMock }) }),
      });
      await expect(listShareablePartners()).resolves.toEqual([]);

      checkIsActiveSafetyExpertMock.mockResolvedValueOnce(false);
      await expect(listShareablePartners()).rejects.toThrow(SafetyExpertSharePermissionError);
    });
  });

  describe('listPartnerShareCandidateUsers', () => {
    it('calls RPC with p_partner_id and preserves owner, member, and instructor roles', async () => {
      rpcMock.mockResolvedValueOnce({
        data: [
          { user_id: USER_1, full_name: 'Kovács Anna', email: 'anna@alfa.hu', member_role: 'owner' },
          { user_id: USER_2, full_name: 'Nagy Béla', email: 'bela@alfa.hu', member_role: 'member' },
          { user_id: '88888888-8888-4888-8888-888888888888', full_name: 'Oktató Géza', email: 'geza@alfa.hu', member_role: 'instructor' },
        ],
        error: null,
      });

      const res = await listPartnerShareCandidateUsers(PARTNER_ID);

      expect(rpcMock).toHaveBeenCalledWith('list_partner_share_candidate_users', {
        p_partner_id: PARTNER_ID,
      });
      expect(res.map((u) => u.memberRole)).toEqual(['owner', 'member', 'instructor']);
    });

    it('validates partner UUID, handles empty list, and propagates 42501 permission error', async () => {
      await expect(listPartnerShareCandidateUsers('bad-uuid')).rejects.toThrow(
        SafetyExpertShareValidationError
      );
      expect(rpcMock).not.toHaveBeenCalled();

      rpcMock.mockResolvedValueOnce({ data: [], error: null });
      await expect(listPartnerShareCandidateUsers(PARTNER_ID)).resolves.toEqual([]);

      rpcMock.mockResolvedValueOnce({
        data: null,
        error: { code: '42501', message: 'Csak aktív munkavédelmi szakértő kérdezheti le.' },
      });
      await expect(listPartnerShareCandidateUsers(PARTNER_ID)).rejects.toThrow(
        SafetyExpertSharePermissionError
      );
    });
  });

  describe('listOwnPresentationShares', () => {
    it('selects shares without version_snapshot and attaches recipients', async () => {
      const shareOrderMock = vi.fn().mockResolvedValueOnce({
        data: [makeShareRow({ audience_mode: 'selected_users' })],
        error: null,
      });
      const shareEqMock = vi.fn().mockReturnValue({ order: shareOrderMock });
      const shareSelectMock = vi.fn().mockReturnValue({ eq: shareEqMock });

      const recInMock = vi.fn().mockResolvedValueOnce({
        data: [
          {
            id: REC_ID,
            share_id: SHARE_ID,
            partner_id: PARTNER_ID,
            user_id: USER_1,
            created_at: '2026-12-06T08:00:00Z',
          },
        ],
        error: null,
      });
      const recSelectMock = vi.fn().mockReturnValue({ in: recInMock });

      fromMock.mockImplementation((table: string) => {
        if (table === 'safety_presentation_shares') return { select: shareSelectMock };
        if (table === 'safety_presentation_share_recipients') return { select: recSelectMock };
        throw new Error(`Unexpected table: ${table}`);
      });

      const res = await listOwnPresentationShares(PRES_ID);

      expect(shareSelectMock).toHaveBeenCalledTimes(1);
      expect(shareSelectMock.mock.calls[0][0]).not.toContain('version_snapshot');
      expect(recInMock).toHaveBeenCalledWith('share_id', [SHARE_ID]);
      expect(res).toHaveLength(1);
      expect(res[0].recipients).toHaveLength(1);
      expect(res[0].recipients[0].userId).toBe(USER_1);
    });

    it('skips recipients query on empty share list and propagates RLS 42501 error', async () => {
      const shareOrderMock = vi.fn().mockResolvedValueOnce({ data: [], error: null });
      fromMock.mockReturnValue({
        select: () => ({ eq: () => ({ order: shareOrderMock }) }),
      });

      const empty = await listOwnPresentationShares(PRES_ID);
      expect(empty).toEqual([]);
      expect(fromMock).toHaveBeenCalledTimes(1);

      const errOrderMock = vi.fn().mockResolvedValueOnce({
        data: null,
        error: { code: '42501', message: 'row-level security policy violation' },
      });
      fromMock.mockReturnValue({
        select: () => ({ eq: () => ({ order: errOrderMock }) }),
      });
      await expect(listOwnPresentationShares(PRES_ID)).rejects.toThrow(
        SafetyExpertSharePermissionError
      );
    });
  });

  describe('createSafetyPresentationShare', () => {
    it('passes exact RPC parameters for all_partner_users and selected_users and strips version_snapshot', async () => {
      rpcMock.mockResolvedValueOnce({
        data: makeShareRow({ version_snapshot: { presentation: {}, slides: [] } }),
        error: null,
      });

      const createdAll = await createSafetyPresentationShare({
        presentationId: PRES_ID,
        presentationVersion: 2,
        partnerId: PARTNER_ID,
        audienceMode: 'all_partner_users',
        allowOnlineView: true,
        allowDownload: false,
        startsAt: '2026-12-06T08:00:00Z',
        expiresAt: '2026-12-31T23:59:59Z',
        notes: 'Partneri megosztás',
      });

      expect(rpcMock).toHaveBeenCalledWith('create_safety_presentation_share', {
        p_presentation_id: PRES_ID,
        p_presentation_version: 2,
        p_partner_id: PARTNER_ID,
        p_audience_mode: 'all_partner_users',
        p_recipient_user_ids: [],
        p_allow_online_view: true,
        p_allow_download: false,
        p_starts_at: '2026-12-06T08:00:00Z',
        p_expires_at: '2026-12-31T23:59:59Z',
        p_notes: 'Partneri megosztás',
      });
      expect('version_snapshot' in createdAll).toBe(false);
      expect('versionSnapshot' in createdAll).toBe(false);

      rpcMock.mockResolvedValueOnce({
        data: makeShareRow({ audience_mode: 'selected_users' }),
        error: null,
      });

      await createSafetyPresentationShare({
        presentationId: PRES_ID,
        presentationVersion: 2,
        partnerId: PARTNER_ID,
        audienceMode: 'selected_users',
        recipientUserIds: [USER_1, USER_2, USER_1],
        allowOnlineView: true,
        allowDownload: true,
        startsAt: '2026-12-06T08:00:00Z',
      });

      expect(rpcMock).toHaveBeenLastCalledWith('create_safety_presentation_share', {
        p_presentation_id: PRES_ID,
        p_presentation_version: 2,
        p_partner_id: PARTNER_ID,
        p_audience_mode: 'selected_users',
        p_recipient_user_ids: [USER_1, USER_2],
        p_allow_online_view: true,
        p_allow_download: true,
        p_starts_at: '2026-12-06T08:00:00Z',
        p_expires_at: null,
        p_notes: null,
      });
    });

    it('rejects empty recipients for selected_users, both permissions false, invalid dates, and RPC 42501', async () => {
      await expect(
        createSafetyPresentationShare({
          presentationId: PRES_ID,
          presentationVersion: 1,
          partnerId: PARTNER_ID,
          audienceMode: 'selected_users',
          recipientUserIds: [],
          allowOnlineView: true,
          allowDownload: false,
        })
      ).rejects.toThrow(SafetyExpertShareValidationError);

      await expect(
        createSafetyPresentationShare({
          presentationId: PRES_ID,
          presentationVersion: 1,
          partnerId: PARTNER_ID,
          audienceMode: 'all_partner_users',
          allowOnlineView: false,
          allowDownload: false,
        })
      ).rejects.toThrow(SafetyExpertShareValidationError);

      await expect(
        createSafetyPresentationShare({
          presentationId: PRES_ID,
          presentationVersion: 1,
          partnerId: PARTNER_ID,
          audienceMode: 'all_partner_users',
          allowOnlineView: true,
          allowDownload: false,
          startsAt: '2026-12-10T10:00:00Z',
          expiresAt: '2026-12-09T10:00:00Z',
        })
      ).rejects.toThrow(SafetyExpertShareValidationError);

      rpcMock.mockResolvedValueOnce({
        data: null,
        error: { code: '42501', message: 'Csak saját tulajdonú prezentáció osztható meg.' },
      });
      await expect(
        createSafetyPresentationShare({
          presentationId: PRES_ID,
          presentationVersion: 1,
          partnerId: PARTNER_ID,
          audienceMode: 'all_partner_users',
          allowOnlineView: true,
          allowDownload: false,
        })
      ).rejects.toThrow(SafetyExpertSharePermissionError);
    });
  });

  describe('revokeSafetyPresentationShare', () => {
    it('calls revoke_safety_presentation_share with p_share_id and p_notes', async () => {
      rpcMock.mockResolvedValueOnce({
        data: makeShareRow({
          status: 'revoked',
          revoked_at: '2026-12-06T09:00:00Z',
          revoked_by: EXPERT_ID,
          notes: 'Lezárva',
        }),
        error: null,
      });

      const revoked = await revokeSafetyPresentationShare(SHARE_ID, 'Lezárva');

      expect(rpcMock).toHaveBeenCalledWith('revoke_safety_presentation_share', {
        p_share_id: SHARE_ID,
        p_notes: 'Lezárva',
      });
      expect(revoked.status).toBe('revoked');
      expect(revoked.notes).toBe('Lezárva');
    });

    it('validates shareId, rejects unauthenticated user, and propagates 42501 permission denial', async () => {
      await expect(revokeSafetyPresentationShare('not-a-uuid')).rejects.toThrow(
        SafetyExpertShareValidationError
      );

      getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
      await expect(revokeSafetyPresentationShare(SHARE_ID)).rejects.toThrow(
        SafetyExpertShareAuthError
      );

      rpcMock.mockResolvedValueOnce({
        data: null,
        error: { code: '42501', message: 'Nincs jogosultság a visszavonásához.' },
      });
      await expect(revokeSafetyPresentationShare(SHARE_ID)).rejects.toThrow(
        SafetyExpertSharePermissionError
      );
    });
  });

  describe('refreshSafetyPresentationShare', () => {
    it('calls refresh_safety_presentation_share RPC and parses the new version number', async () => {
      const NEW_SHARE_ID = '77777777-7777-4777-8777-777777777777';
      rpcMock.mockResolvedValueOnce({
        data: makeShareRow({
          id: NEW_SHARE_ID,
          presentation_version: 5,
          status: 'active',
        }),
        error: null,
      });

      const refreshed = await refreshSafetyPresentationShare(SHARE_ID);

      expect(rpcMock).toHaveBeenCalledWith('refresh_safety_presentation_share', {
        p_share_id: SHARE_ID,
      });
      expect(refreshed.id).toBe(NEW_SHARE_ID);
      expect(refreshed.presentationVersion).toBe(5);
      expect(refreshed.status).toBe('active');
    });

    it('throws validation error on invalid share UUID', async () => {
      await expect(refreshSafetyPresentationShare('invalid-uuid')).rejects.toThrow(
        SafetyExpertShareValidationError
      );
    });

    it('rejects unauthenticated user', async () => {
      getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
      await expect(refreshSafetyPresentationShare(SHARE_ID)).rejects.toThrow(
        SafetyExpertShareAuthError
      );
    });

    it('throws permission error on 42501 RPC denial', async () => {
      rpcMock.mockResolvedValueOnce({
        data: null,
        error: { code: '42501', message: 'Nincs jogosultság a frissítéséhez.' },
      });
      await expect(refreshSafetyPresentationShare(SHARE_ID)).rejects.toThrow(
        SafetyExpertSharePermissionError
      );
    });
  });
});
