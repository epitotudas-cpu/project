import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  getUserMock,
  profileMaybeSingleMock,
  profileEqMock,
  profileSelectMock,
  orderMock,
  selectListMock,
  insertSingleMock,
  insertSelectMock,
  insertMock,
  updateSingleMock,
  updateSelectMock,
  updateEqMock,
  updateMock,
  deleteEqMock,
  deleteMock,
  supabaseFromMock,
  rpcMock,
  logAuditActionMock,
  dispatchEventMock,
} = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  profileMaybeSingleMock: vi.fn(),
  profileEqMock: vi.fn(),
  profileSelectMock: vi.fn(),
  orderMock: vi.fn(),
  selectListMock: vi.fn(),
  insertSingleMock: vi.fn(),
  insertSelectMock: vi.fn(),
  insertMock: vi.fn(),
  updateSingleMock: vi.fn(),
  updateSelectMock: vi.fn(),
  updateEqMock: vi.fn(),
  updateMock: vi.fn(),
  deleteEqMock: vi.fn(),
  deleteMock: vi.fn(),
  supabaseFromMock: vi.fn(),
  rpcMock: vi.fn(),
  logAuditActionMock: vi.fn().mockResolvedValue(undefined),
  dispatchEventMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getUser: getUserMock,
    },
    from: supabaseFromMock,
    rpc: rpcMock,
  },
}));

vi.mock('./auditLogService', () => ({
  logAuditAction: logAuditActionMock,
}));

import {
  AD_PACKAGES,
  listAdCampaigns,
  createAdCampaign,
  updateAdCampaign,
  deleteAdCampaign,
} from './advertisementService';
import { INITIAL_MANAGED_PACKAGES } from './adPackageService';

describe('advertisementService', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.stubGlobal('window', {
      dispatchEvent: dispatchEventMock,
    });
    vi.stubGlobal('Event', class MockEvent {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    });

    getUserMock.mockResolvedValue({ data: { user: { id: 'user-admin-1' } } });
    profileMaybeSingleMock.mockResolvedValue({ data: { role: 'admin' }, error: null });
    profileEqMock.mockReturnValue({ maybeSingle: profileMaybeSingleMock });
    profileSelectMock.mockReturnValue({ eq: profileEqMock });

    orderMock.mockResolvedValue({ data: [], error: null });
    selectListMock.mockReturnValue({ order: orderMock });

    insertSingleMock.mockResolvedValue({ data: null, error: null });
    insertSelectMock.mockReturnValue({ single: insertSingleMock });
    insertMock.mockReturnValue({ select: insertSelectMock });

    updateSingleMock.mockResolvedValue({ data: null, error: null });
    updateSelectMock.mockReturnValue({ single: updateSingleMock });
    updateEqMock.mockReturnValue({ select: updateSelectMock });
    updateMock.mockReturnValue({ eq: updateEqMock });

    deleteEqMock.mockResolvedValue({ error: null });
    deleteMock.mockReturnValue({ eq: deleteEqMock });

    rpcMock.mockResolvedValue({ data: [], error: null });

    supabaseFromMock.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return { select: profileSelectMock };
      }
      return {
        select: selectListMock,
        insert: insertMock,
        update: updateMock,
        delete: deleteMock,
      };
    });
  });

  it('derives bronze, silver, and gold pricing and features from INITIAL_MANAGED_PACKAGES', () => {
    expect(AD_PACKAGES).toHaveLength(3);
    for (const tier of ['bronze', 'silver', 'gold'] as const) {
      const derived = AD_PACKAGES.find((p) => p.id === tier);
      const source = INITIAL_MANAGED_PACKAGES.find((p) => p.id === `pkg-${tier}`);
      expect(derived).toBeDefined();
      expect(source).toBeDefined();
      expect(derived?.monthlyPriceHuf).toBe(source?.price_huf);
      expect(derived?.features).toEqual(source?.features);
    }
  });

  describe('listAdCampaigns()', () => {
    it('reads and maps campaigns from public.ad_campaigns ordered by created_at DESC for admin and editor roles', async () => {
      for (const role of ['admin', 'editor'] as const) {
        profileMaybeSingleMock.mockResolvedValueOnce({ data: { role }, error: null });
        orderMock.mockResolvedValueOnce({
          data: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              sponsor_name: 'Alfa Építő Kft.',
              placement_slot: 'top_banner',
              title: 'Tavaszi Akció',
              target_url: 'https://alfa.hu',
              banner_image_url: null,
              status: 'active',
              status_v2: 'active',
              package_tier: 'gold',
              contract_type: 'monthly',
              price_huf: '249000',
              payment_status: 'paid',
              start_date: '2026-12-20T00:00:00.000Z',
              end_date: null,
              impressions_count: 120,
              clicks_count: 8,
              created_at: '2026-12-20T10:00:00.000Z',
            },
          ],
          error: null,
        });

        const result = await listAdCampaigns();
        expect(supabaseFromMock).toHaveBeenCalledWith('ad_campaigns');
        expect(selectListMock).toHaveBeenCalledWith('*');
        expect(orderMock).toHaveBeenCalledWith('created_at', { ascending: false });
        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({
          id: '11111111-1111-4111-8111-111111111111',
          sponsor_name: 'Alfa Építő Kft.',
          placement_slot: 'top_banner',
          title: 'Tavaszi Akció',
          price_huf: 249000,
          impressions_count: 120,
          clicks_count: 8,
          end_date: null,
        });
      }
    });

    it('returns empty array when public.ad_campaigns has no rows', async () => {
      orderMock.mockResolvedValueOnce({ data: [], error: null });
      const result = await listAdCampaigns();
      expect(result).toEqual([]);
    });

    it('throws DB error without falling back to demo data', async () => {
      orderMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'ad_campaigns query failed' },
      });

      await expect(listAdCampaigns()).rejects.toThrow('ad_campaigns query failed');
    });

    it('uses get_published_ad_campaigns RPC for non-admin/editor users', async () => {
      getUserMock.mockResolvedValueOnce({ data: { user: null } });
      rpcMock.mockResolvedValueOnce({
        data: [
          {
            id: 'pub-1',
            sponsor_name: 'Publikus Szponzor',
            placement_slot: 'sidebar',
            title: 'Publikus Kampány',
            status: 'active',
            start_date: '2026-12-01T00:00:00.000Z',
            end_date: null,
          },
        ],
        error: null,
      });

      const result = await listAdCampaigns();
      expect(rpcMock).toHaveBeenCalledWith('get_published_ad_campaigns');
      expect(result).toHaveLength(1);
      expect(result[0].sponsor_name).toBe('Publikus Szponzor');
    });
  });

  describe('createAdCampaign()', () => {
    it('inserts into public.ad_campaigns without client id and dispatches ad-campaigns-changed', async () => {
      insertSingleMock.mockResolvedValueOnce({
        data: {
          id: '22222222-2222-4222-8222-222222222222',
          sponsor_name: 'Aktív Hirdető Kft.',
          placement_slot: 'in_feed',
          title: 'Új Kampány',
          target_url: null,
          banner_image_url: null,
          status: 'active',
          status_v2: 'active',
          package_tier: 'silver',
          contract_type: 'monthly',
          price_huf: 99000,
          payment_status: 'paid',
          start_date: '2026-12-22T10:00:00.000Z',
          end_date: null,
          impressions_count: 0,
          clicks_count: 0,
          created_at: '2026-12-22T10:00:00.000Z',
        },
        error: null,
      });

      const created = await createAdCampaign({
        sponsorName: '  Aktív Hirdető Kft. ',
        placementSlot: 'in_feed',
        title: ' Új Kampány ',
        priceHuf: 99000,
      });

      const sentPayload = insertMock.mock.calls[0][0] as Record<string, unknown>;
      expect(sentPayload).not.toHaveProperty('id');
      expect(sentPayload).toMatchObject({
        sponsor_name: 'Aktív Hirdető Kft.',
        placement_slot: 'in_feed',
        title: 'Új Kampány',
        price_huf: 99000,
      });
      expect(created.id).toBe('22222222-2222-4222-8222-222222222222');
      expect(dispatchEventMock).toHaveBeenCalledTimes(1);
    });

    it('rejects missing or empty required fields before calling Supabase', async () => {
      await expect(
        createAdCampaign({ sponsorName: '   ', placementSlot: 'top_banner', title: 'Teszt' })
      ).rejects.toThrow();
      await expect(
        createAdCampaign({ sponsorName: 'Hirdető', placementSlot: 'top_banner', title: '' })
      ).rejects.toThrow();
      await expect(
        createAdCampaign({ sponsorName: 'Hirdető', placementSlot: '  ', title: 'Teszt' })
      ).rejects.toThrow();
      expect(insertMock).not.toHaveBeenCalled();
    });

    it('propagates DB insert error without dispatching event', async () => {
      insertSingleMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'insert denied' },
      });

      await expect(
        createAdCampaign({
          sponsorName: 'Hirdető',
          placementSlot: 'top_banner',
          title: 'Teszt',
        })
      ).rejects.toThrow('insert denied');
      expect(dispatchEventMock).not.toHaveBeenCalled();
    });
  });

  describe('updateAdCampaign()', () => {
    const targetId = '33333333-3333-4333-8333-333333333333';

    it('updates campaign by UUID and dispatches ad-campaigns-changed', async () => {
      updateSingleMock.mockResolvedValueOnce({
        data: {
          id: targetId,
          sponsor_name: 'Régi Kampány Hirdető',
          placement_slot: 'sidebar',
          title: 'Frissített Cím',
          status: 'paused',
          status_v2: 'draft',
          package_tier: 'gold',
          contract_type: 'monthly',
          price_huf: 249000,
          payment_status: 'paid',
          start_date: '2026-12-01T00:00:00.000Z',
          end_date: null,
          impressions_count: 10,
          clicks_count: 1,
          created_at: '2026-12-01T00:00:00.000Z',
        },
        error: null,
      });

      const updated = await updateAdCampaign(targetId, {
        title: 'Frissített Cím',
        status: 'paused',
        status_v2: 'draft',
      });

      expect(supabaseFromMock).toHaveBeenCalledWith('ad_campaigns');
      expect(updateEqMock).toHaveBeenCalledWith('id', targetId);
      expect(updated.title).toBe('Frissített Cím');
      expect(updated.status).toBe('paused');
      expect(dispatchEventMock).toHaveBeenCalledTimes(1);
    });

    it('rejects missing id or empty required fields without calling DB', async () => {
      await expect(updateAdCampaign('', { title: 'Új' })).rejects.toThrow();
      await expect(updateAdCampaign(targetId, { sponsor_name: '   ' })).rejects.toThrow();
      await expect(updateAdCampaign(targetId, { title: '' })).rejects.toThrow();
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('propagates DB update error without dispatching event', async () => {
      updateSingleMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'update failed' },
      });

      await expect(updateAdCampaign(targetId, { title: 'Új' })).rejects.toThrow('update failed');
      expect(dispatchEventMock).not.toHaveBeenCalled();
    });
  });

  describe('deleteAdCampaign()', () => {
    const targetId = '44444444-4444-4444-8444-444444444444';

    it('deletes campaign by UUID and dispatches ad-campaigns-changed', async () => {
      deleteEqMock.mockResolvedValueOnce({ error: null });

      await deleteAdCampaign(targetId);

      expect(supabaseFromMock).toHaveBeenCalledWith('ad_campaigns');
      expect(deleteEqMock).toHaveBeenCalledWith('id', targetId);
      expect(dispatchEventMock).toHaveBeenCalledTimes(1);
    });

    it('rejects missing id and propagates DB delete error without dispatching event', async () => {
      await expect(deleteAdCampaign('')).rejects.toThrow();
      deleteEqMock.mockResolvedValueOnce({ error: { message: 'delete failed' } });
      await expect(deleteAdCampaign(targetId)).rejects.toThrow('delete failed');
      expect(dispatchEventMock).not.toHaveBeenCalled();
    });
  });
});
