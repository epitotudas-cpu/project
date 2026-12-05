import { describe, it, expect, vi, beforeEach } from 'vitest';

const { fromMock, rpcMock, getUserMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  getUserMock: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: fromMock,
    rpc: rpcMock,
    auth: {
      getUser: getUserMock,
    },
  },
}));

import {
  checkIsActiveSafetyExpert,
  listSafetyExperts,
  partitionSafetyExpertsByStatus,
  grantSafetyExpertAccess,
  revokeSafetyExpertAccess,
  listOwnSafetyRules,
  createSafetyRule,
  updateSafetyRule,
  deleteSafetyRule,
  cloneOfficialSafetyCard,
  listSafetyRuleVersions,
  SafetyRuleConflictError,
} from './safetyStudioService';

describe('safetyStudioService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'expert-1' } }, error: null });
  });

  it('checkIsActiveSafetyExpert calls is_active_safety_expert RPC and returns boolean', async () => {
    rpcMock.mockResolvedValueOnce({ data: true, error: null });
    await expect(checkIsActiveSafetyExpert()).resolves.toBe(true);
    expect(rpcMock).toHaveBeenCalledWith('is_active_safety_expert');

    rpcMock.mockResolvedValueOnce({ data: false, error: null });
    await expect(checkIsActiveSafetyExpert()).resolves.toBe(false);
  });

  it('checkIsActiveSafetyExpert propagates Supabase error', async () => {
    rpcMock.mockResolvedValueOnce({ data: null, error: { message: 'RPC failed', code: '500' } });
    await expect(checkIsActiveSafetyExpert()).rejects.toThrow('RPC failed');
  });

  it('listSafetyExperts queries safety_experts ordered by updated_at DESC and partitions active/revoked', async () => {
    const rows = [
      { user_id: 'u-1', status: 'active', updated_at: '2026-12-05T10:00:00Z' },
      { user_id: 'u-2', status: 'revoked', updated_at: '2026-12-05T09:00:00Z' },
    ];
    const orderMock = vi.fn().mockResolvedValue({ data: rows, error: null });
    const selectMock = vi.fn(() => ({ order: orderMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const res = await listSafetyExperts();
    expect(fromMock).toHaveBeenCalledWith('safety_experts');
    expect(selectMock).toHaveBeenCalledWith('*');
    expect(orderMock).toHaveBeenCalledWith('updated_at', { ascending: false });
    expect(res).toHaveLength(2);

    const partitioned = partitionSafetyExpertsByStatus(res);
    expect(partitioned.active).toHaveLength(1);
    expect(partitioned.revoked).toHaveLength(1);
  });

  it('grantSafetyExpertAccess and revokeSafetyExpertAccess call exact RPCs with expected params', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { success: true, user_id: 'u-1', status: 'active' },
      error: null,
    });
    const grantRes = await grantSafetyExpertAccess('u-1', '  Munkavédelmi mérnök  ');
    expect(rpcMock).toHaveBeenCalledWith('grant_safety_expert_access', {
      p_target_user_id: 'u-1',
      p_notes: 'Munkavédelmi mérnök',
    });
    expect(grantRes.status).toBe('active');

    rpcMock.mockResolvedValueOnce({
      data: { success: true, user_id: 'u-1', status: 'revoked' },
      error: null,
    });
    const revokeRes = await revokeSafetyExpertAccess('u-1');
    expect(rpcMock).toHaveBeenCalledWith('revoke_safety_expert_access', {
      p_target_user_id: 'u-1',
      p_notes: null,
    });
    expect(revokeRes.status).toBe('revoked');
  });

  it('grantSafetyExpertAccess propagates 42501 permission error', async () => {
    rpcMock.mockResolvedValueOnce({
      data: null,
      error: { message: 'Csak adminisztrátor jelölhet ki munkavédelmi szakértőt.', code: '42501' },
    });
    await expect(grantSafetyExpertAccess('u-1')).rejects.toThrow('Csak adminisztrátor');
  });

  it('listOwnSafetyRules queries safety_studio_rules ordered by updated_at DESC', async () => {
    const orderMock = vi.fn().mockResolvedValue({ data: [{ id: 'rule-1' }], error: null });
    const selectMock = vi.fn(() => ({ order: orderMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const rules = await listOwnSafetyRules();
    expect(fromMock).toHaveBeenCalledWith('safety_studio_rules');
    expect(orderMock).toHaveBeenCalledWith('updated_at', { ascending: false });
    expect(rules).toHaveLength(1);
  });

  it('createSafetyRule sets owner_user_id from auth.getUser and strips forbidden server-managed fields', async () => {
    const singleMock = vi.fn().mockResolvedValue({ data: { id: 'rule-new', version: 1 }, error: null });
    const selectMock = vi.fn(() => ({ single: singleMock }));
    const insertMock = vi.fn(() => ({ select: selectMock }));
    fromMock.mockReturnValue({ insert: insertMock });

    const dirtyInput = {
      id: 'forged-id',
      owner_user_id: 'other-user',
      title: '  Állványozási szabály  ',
      summary: 'Összefoglaló',
      version: 99,
      created_at: '2020-01-01T00:00:00Z',
      updated_at: '2020-01-01T00:00:00Z',
      source_card_id: 'card-safe-001',
      source_checked_at: '2026-09-01',
      source_snapshot: { id: 'card-safe-001' },
      source_cloned_at: '2020-01-01T00:00:00Z',
    } as unknown as Parameters<typeof createSafetyRule>[0];

    await createSafetyRule(dirtyInput);

    expect(fromMock).toHaveBeenCalledWith('safety_studio_rules');
    const insertedRow = insertMock.mock.calls[0][0][0] as Record<string, unknown>;
    expect(insertedRow.owner_user_id).toBe('expert-1');
    expect(insertedRow.title).toBe('Állványozási szabály');
    expect(insertedRow).not.toHaveProperty('id');
    expect(insertedRow).not.toHaveProperty('version');
    expect(insertedRow).not.toHaveProperty('created_at');
    expect(insertedRow).not.toHaveProperty('updated_at');
    expect(insertedRow).not.toHaveProperty('source_card_id');
    expect(insertedRow).not.toHaveProperty('source_checked_at');
    expect(insertedRow).not.toHaveProperty('source_snapshot');
    expect(insertedRow).not.toHaveProperty('source_cloned_at');
  });

  it('updateSafetyRule strips forbidden fields and updates only allowed content/status fields', async () => {
    const singleMock = vi.fn().mockResolvedValue({ data: { id: 'rule-1', version: 2 }, error: null });
    const selectMock = vi.fn(() => ({ single: singleMock }));
    const eqMock = vi.fn(() => ({ select: selectMock }));
    const updateMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ update: updateMock });

    const dirtyPatch = {
      id: 'forged-id',
      owner_user_id: 'other-user',
      title: 'Frissített cím',
      status: 'active',
      version: 99,
      created_at: '2020-01-01T00:00:00Z',
      updated_at: '2020-01-01T00:00:00Z',
      source_card_id: 'card-safe-001',
      source_checked_at: '2026-09-01',
      source_snapshot: { id: 'card-safe-001' },
      source_cloned_at: '2020-01-01T00:00:00Z',
    } as unknown as Parameters<typeof updateSafetyRule>[1];

    await updateSafetyRule('rule-1', dirtyPatch);

    expect(fromMock).toHaveBeenCalledWith('safety_studio_rules');
    const sentPatch = updateMock.mock.calls[0][0] as Record<string, unknown>;
    expect(sentPatch).toEqual({
      title: 'Frissített cím',
      status: 'active',
    });
    expect(eqMock).toHaveBeenCalledWith('id', 'rule-1');
  });

  it('updateSafetyRule enforces expectedVersion optimistic lock and throws SafetyRuleConflictError on mismatch', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'rule-1', version: 3 }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqVersionMock = vi.fn(() => ({ select: selectMock }));
    const eqIdMock = vi.fn(() => ({ eq: eqVersionMock }));
    const updateMock = vi.fn(() => ({ eq: eqIdMock }));
    fromMock.mockReturnValue({ update: updateMock });

    const okRes = await updateSafetyRule('rule-1', { title: 'Új cím' }, 2);
    expect(eqIdMock).toHaveBeenCalledWith('id', 'rule-1');
    expect(eqVersionMock).toHaveBeenCalledWith('version', 2);
    expect(okRes.version).toBe(3);

    await expect(updateSafetyRule('rule-1', { title: 'Ütköző cím' }, 2)).rejects.toThrow(
      SafetyRuleConflictError
    );
  });

  it('deleteSafetyRule deletes by ruleId and propagates errors', async () => {
    const eqMock = vi.fn().mockResolvedValueOnce({ error: null });
    const deleteMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ delete: deleteMock });

    await expect(deleteSafetyRule('rule-1')).resolves.toBeUndefined();
    expect(fromMock).toHaveBeenCalledWith('safety_studio_rules');
    expect(eqMock).toHaveBeenCalledWith('id', 'rule-1');

    eqMock.mockResolvedValueOnce({ error: { message: 'Delete denied', code: '42501' } });
    await expect(deleteSafetyRule('rule-1')).rejects.toThrow('Delete denied');
  });

  it('cloneOfficialSafetyCard exclusively calls clone_official_safety_card RPC with p_source_card_id only', async () => {
    rpcMock.mockResolvedValueOnce({
      data: { id: 'cloned-1', source_card_id: 'card-safe-001', version: 1 },
      error: null,
    });

    const res = await cloneOfficialSafetyCard('  card-safe-001  ');
    expect(rpcMock).toHaveBeenCalledTimes(1);
    expect(rpcMock).toHaveBeenCalledWith('clone_official_safety_card', {
      p_source_card_id: 'card-safe-001',
    });
    expect(fromMock).not.toHaveBeenCalled();
    expect(res.source_card_id).toBe('card-safe-001');
  });

  it('listSafetyRuleVersions supports ruleId and ownerUserId filters ordered by version DESC', async () => {
    const orderCreatedMock = vi.fn().mockResolvedValue({ data: [{ id: 'v-2', version: 2 }], error: null });
    const orderVersionMock = vi.fn(() => ({ order: orderCreatedMock }));
    const eqOwnerMock = vi.fn(() => ({ order: orderVersionMock }));
    const eqRuleMock = vi.fn(() => ({ eq: eqOwnerMock, order: orderVersionMock }));
    const selectMock = vi.fn(() => ({ eq: eqRuleMock, order: orderVersionMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const versions = await listSafetyRuleVersions({ ruleId: 'rule-1', ownerUserId: 'expert-1' });
    expect(fromMock).toHaveBeenCalledWith('safety_studio_rule_versions');
    expect(eqRuleMock).toHaveBeenCalledWith('rule_id', 'rule-1');
    expect(eqOwnerMock).toHaveBeenCalledWith('owner_user_id', 'expert-1');
    expect(orderVersionMock).toHaveBeenCalledWith('version', { ascending: false });
    expect(orderCreatedMock).toHaveBeenCalledWith('created_at', { ascending: false });
    expect(versions).toHaveLength(1);
  });
});
