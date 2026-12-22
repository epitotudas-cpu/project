import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  writeAppConfigMock,
  readAppConfigMock,
  supabaseFromMock,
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
  dispatchEventMock,
} = vi.hoisted(() => ({
  writeAppConfigMock: vi.fn().mockResolvedValue(undefined),
  readAppConfigMock: vi.fn().mockResolvedValue(null),
  supabaseFromMock: vi.fn(),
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
  dispatchEventMock: vi.fn(),
}));

vi.mock('./appConfigService', () => ({
  writeAppConfig: writeAppConfigMock,
  readAppConfig: readAppConfigMock,
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: supabaseFromMock,
  },
}));

import {
  calculateAdKpiStats,
  listAdvertisers,
  createAdvertiser,
  updateAdvertiser,
  deleteAdvertiser,
  savePayments,
} from './adService';

describe('adService', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const store: Record<string, string> = {};
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          store[k] = v;
        },
      },
      dispatchEvent: dispatchEventMock,
    });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v;
      },
    });
    vi.stubGlobal('Event', class MockEvent {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    });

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

    supabaseFromMock.mockImplementation(() => ({
      select: selectListMock,
      insert: insertMock,
      update: updateMock,
      delete: deleteMock,
    }));
  });

  describe('A & B: listAdvertisers() and snake_case -> camelCase mapping', () => {
    it('lists and maps multiple DB records ordered by created_at DESC', async () => {
      orderMock.mockResolvedValueOnce({
        data: [
          {
            id: '11111111-1111-4111-8111-111111111111',
            name: 'Alfa Építő Kft.',
            logo_url: 'https://cdn.example.com/alfa.png',
            contact_name: 'Kovács Béla',
            contact_email: 'bela@alfa.hu',
            contact_phone: '+36 30 111 2222',
            contact_role: 'Marketing vezető',
            category: 'gyarto',
            website_url: 'https://alfa.hu',
            notes: 'Kiemelt partner',
            is_active: true,
            created_at: '2026-12-20T10:00:00.000Z',
            updated_at: '2026-12-21T10:00:00.000Z',
          },
          {
            id: '22222222-2222-4222-8222-222222222222',
            name: 'Béta Szerviz Bt.',
            logo_url: null,
            contact_name: 'Nagy Anna',
            contact_email: 'anna@beta.hu',
            contact_phone: null,
            contact_role: null,
            category: 'ismeretlen_kategoria',
            website_url: '',
            notes: null,
            is_active: false,
            created_at: '2026-12-19T10:00:00.000Z',
            updated_at: '2026-12-19T12:00:00.000Z',
          },
          {
            id: '33333333-3333-4333-8333-333333333333',
            name: 'Gamma Kft.',
            contact_name: 'Kiss Péter',
            contact_email: 'peter@gamma.hu',
            category: null,
            is_active: null,
            created_at: '2026-12-18T10:00:00.000Z',
            updated_at: '2026-12-18T10:00:00.000Z',
          },
        ],
        error: null,
      });

      const result = await listAdvertisers();

      expect(supabaseFromMock).toHaveBeenCalledWith('advertisers');
      expect(selectListMock).toHaveBeenCalledWith('*');
      expect(orderMock).toHaveBeenCalledWith('created_at', { ascending: false });
      expect(result).toHaveLength(3);

      expect(result[0]).toEqual({
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Alfa Építő Kft.',
        logoUrl: 'https://cdn.example.com/alfa.png',
        contactName: 'Kovács Béla',
        contactEmail: 'bela@alfa.hu',
        contactPhone: '+36 30 111 2222',
        contactRole: 'Marketing vezető',
        category: 'gyarto',
        websiteUrl: 'https://alfa.hu',
        notes: 'Kiemelt partner',
        isActive: true,
        createdAt: '2026-12-20T10:00:00.000Z',
        updatedAt: '2026-12-21T10:00:00.000Z',
      });

      expect(result[1].isActive).toBe(false);
      expect(result[1].category).toBe('ceg');
      expect(result[1].logoUrl).toBeUndefined();
      expect(result[1].contactPhone).toBeUndefined();
      expect(result[1].contactRole).toBeUndefined();
      expect(result[1].websiteUrl).toBeUndefined();
      expect(result[1].notes).toBeUndefined();

      expect(result[2].isActive).toBe(true);
      expect(result[2].category).toBe('ceg');
    });

    it('returns empty array when advertisers table has no rows', async () => {
      orderMock.mockResolvedValueOnce({ data: [], error: null });
      const result = await listAdvertisers();
      expect(result).toEqual([]);
      expect(readAppConfigMock).not.toHaveBeenCalled();
    });

    it('throws error on Supabase failure without falling back to localStorage, app_configs, or demo data', async () => {
      orderMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'RLS permission denied' },
      });

      await expect(listAdvertisers()).rejects.toThrow('RLS permission denied');
      expect(readAppConfigMock).not.toHaveBeenCalled();
    });
  });

  describe('C: createAdvertiser()', () => {
    it('inserts without sending client id, maps returned DB row, and dispatches advertisers-changed', async () => {
      insertSingleMock.mockResolvedValueOnce({
        data: {
          id: '44444444-4444-4444-8444-444444444444',
          name: 'Új Hirdető Kft.',
          logo_url: null,
          contact_name: 'Tóth Éva',
          contact_email: 'eva@ujhirdeto.hu',
          contact_phone: '+36 20 555 6666',
          contact_role: null,
          category: 'kereskedo',
          website_url: 'https://ujhirdeto.hu',
          notes: 'Teszt megjegyzés',
          is_active: true,
          created_at: '2026-12-22T09:00:00.000Z',
          updated_at: '2026-12-22T09:00:00.000Z',
        },
        error: null,
      });

      const created = await createAdvertiser({
        name: '  Új Hirdető Kft. ',
        contactName: ' Tóth Éva ',
        contactEmail: ' eva@ujhirdeto.hu ',
        contactPhone: ' +36 20 555 6666 ',
        category: 'kereskedo',
        websiteUrl: ' https://ujhirdeto.hu ',
        notes: ' Teszt megjegyzés ',
      });

      expect(supabaseFromMock).toHaveBeenCalledWith('advertisers');
      const sentPayload = insertMock.mock.calls[0][0] as Record<string, unknown>;
      expect(sentPayload).not.toHaveProperty('id');
      expect(sentPayload).toMatchObject({
        name: 'Új Hirdető Kft.',
        contact_name: 'Tóth Éva',
        contact_email: 'eva@ujhirdeto.hu',
        contact_phone: '+36 20 555 6666',
        category: 'kereskedo',
        website_url: 'https://ujhirdeto.hu',
        notes: 'Teszt megjegyzés',
        is_active: true,
      });
      expect(created.id).toBe('44444444-4444-4444-8444-444444444444');
      expect(created.contactName).toBe('Tóth Éva');
      expect(dispatchEventMock).toHaveBeenCalledTimes(1);
      expect((dispatchEventMock.mock.calls[0][0] as { type: string }).type).toBe('advertisers-changed');
    });

    it('rejects missing required fields without calling Supabase insert', async () => {
      await expect(
        createAdvertiser({ name: '   ', contactName: 'Teszt', contactEmail: 'a@b.hu' })
      ).rejects.toThrow();
      await expect(
        createAdvertiser({ name: 'Cég', contactName: '', contactEmail: 'a@b.hu' })
      ).rejects.toThrow();
      await expect(
        createAdvertiser({ name: 'Cég', contactName: 'Teszt', contactEmail: '  ' })
      ).rejects.toThrow();
      expect(insertMock).not.toHaveBeenCalled();
    });

    it('throws on Supabase insert error and does not dispatch event', async () => {
      insertSingleMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'insert failed' },
      });

      await expect(
        createAdvertiser({
          name: 'Cég Kft.',
          contactName: 'Teszt Elek',
          contactEmail: 'elek@ceg.hu',
        })
      ).rejects.toThrow('insert failed');
      expect(dispatchEventMock).not.toHaveBeenCalled();
    });
  });

  describe('D: updateAdvertiser()', () => {
    const targetId = '55555555-5555-4555-8555-555555555555';

    it('updates by UUID, returns mapped record, and dispatches advertisers-changed', async () => {
      updateSingleMock.mockResolvedValueOnce({
        data: {
          id: targetId,
          name: 'Frissített Cég Kft.',
          logo_url: null,
          contact_name: 'Szabó Dóra',
          contact_email: 'dora@ceg.hu',
          contact_phone: null,
          contact_role: null,
          category: 'ceg',
          website_url: null,
          notes: null,
          is_active: false,
          created_at: '2026-12-20T08:00:00.000Z',
          updated_at: '2026-12-22T10:00:00.000Z',
        },
        error: null,
      });

      const updated = await updateAdvertiser(targetId, {
        name: 'Frissített Cég Kft.',
        contactName: 'Szabó Dóra',
        contactEmail: 'dora@ceg.hu',
        isActive: false,
      });

      expect(supabaseFromMock).toHaveBeenCalledWith('advertisers');
      expect(updateEqMock).toHaveBeenCalledWith('id', targetId);
      expect(updated.id).toBe(targetId);
      expect(updated.name).toBe('Frissített Cég Kft.');
      expect(updated.isActive).toBe(false);
      expect(dispatchEventMock).toHaveBeenCalledTimes(1);
      expect((dispatchEventMock.mock.calls[0][0] as { type: string }).type).toBe('advertisers-changed');
    });

    it('validates required fields and id before calling Supabase update', async () => {
      await expect(
        updateAdvertiser('', { name: 'Cég', contactName: 'Név', contactEmail: 'a@b.hu' })
      ).rejects.toThrow();
      await expect(
        updateAdvertiser(targetId, { name: 'Cég', contactName: '', contactEmail: 'a@b.hu' })
      ).rejects.toThrow();
      expect(updateMock).not.toHaveBeenCalled();
    });

    it('propagates DB update error without dispatching event', async () => {
      updateSingleMock.mockResolvedValueOnce({
        data: null,
        error: { message: 'update failed' },
      });

      await expect(
        updateAdvertiser(targetId, {
          name: 'Cég',
          contactName: 'Név',
          contactEmail: 'a@b.hu',
        })
      ).rejects.toThrow('update failed');
      expect(dispatchEventMock).not.toHaveBeenCalled();
    });
  });

  describe('E: deleteAdvertiser()', () => {
    const targetId = '66666666-6666-4666-8666-666666666666';

    it('deletes by UUID and dispatches advertisers-changed', async () => {
      deleteEqMock.mockResolvedValueOnce({ error: null });

      await deleteAdvertiser(targetId);

      expect(supabaseFromMock).toHaveBeenCalledWith('advertisers');
      expect(deleteEqMock).toHaveBeenCalledWith('id', targetId);
      expect(dispatchEventMock).toHaveBeenCalledTimes(1);
      expect((dispatchEventMock.mock.calls[0][0] as { type: string }).type).toBe('advertisers-changed');
    });

    it('propagates DB delete error without dispatching event', async () => {
      deleteEqMock.mockResolvedValueOnce({ error: { message: 'delete failed' } });

      await expect(deleteAdvertiser(targetId)).rejects.toThrow('delete failed');
      expect(dispatchEventMock).not.toHaveBeenCalled();
    });
  });

  describe('F: calculateAdKpiStats() and savePayments()', () => {
    it('calculates KPI stats accurately with optional advertisers list and single-arg compatibility', () => {
      const soon = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
      const campaigns = [
        {
          id: 'c1',
          title: 'Kampány 1',
          advertiser_id: 'adv-1',
          status: 'active',
          impressions_count: 1000,
          clicks_count: 50,
          end_date: soon,
        } as never,
        {
          id: 'c2',
          title: 'Kampány 2',
          advertiser_id: 'adv-2',
          status: 'paused',
          impressions_count: 1000,
          clicks_count: 10,
        } as never,
      ];

      const statsSingleArg = calculateAdKpiStats(campaigns);
      expect(statsSingleArg.activeCampaigns).toBe(1);
      expect(statsSingleArg.expiringCampaigns).toBe(1);
      expect(statsSingleArg.totalImpressions).toBe(2000);
      expect(statsSingleArg.totalClicks).toBe(60);
      expect(statsSingleArg.averageCtr).toBe('3.00');
      expect(statsSingleArg.activeAdvertisers).toBe(0);

      const statsWithAdvs = calculateAdKpiStats(campaigns, [
        { id: '1', name: 'Aktív 1', contactName: 'A', contactEmail: 'a@a.hu', category: 'ceg', isActive: true, createdAt: '', updatedAt: '' },
        { id: '2', name: 'Inaktív', contactName: 'B', contactEmail: 'b@b.hu', category: 'ceg', isActive: false, createdAt: '', updatedAt: '' },
        { id: '3', name: 'Aktív 2', contactName: 'C', contactEmail: 'c@c.hu', category: 'gyarto', isActive: true, createdAt: '', updatedAt: '' },
      ]);
      expect(statsWithAdvs.activeAdvertisers).toBe(2);

      const statsEmptyAdvs = calculateAdKpiStats(campaigns, []);
      expect(statsEmptyAdvs.activeAdvertisers).toBe(0);
    });

    it('awaits writeAppConfig when saving payments', async () => {
      await savePayments([{ id: 'pay-1', amount: 49000, status: 'paid' } as never]);
      expect(writeAppConfigMock).toHaveBeenCalledWith(
        '__SYSTEM_CONFIG_AD_PAYMENTS__',
        expect.any(Array)
      );
    });
  });
});
