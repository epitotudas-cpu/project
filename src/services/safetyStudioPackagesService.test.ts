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
  listOwnSafetyRoles,
  createSafetyRole,
  updateSafetyRole,
  deleteSafetyRole,
  listSafetyRoleRules,
  assignRuleToSafetyRole,
  unassignRuleFromSafetyRole,
  listOwnSafetyPackages,
  createSafetyPackage,
  updateSafetyPackage,
  deleteSafetyPackage,
  listSafetyPackageRules,
  addRuleToSafetyPackage,
  removeRuleFromSafetyPackage,
  reorderSafetyPackageRules,
  SafetyStudioPermissionError,
  SafetyStudioNotFoundError,
  SafetyPackageConflictError,
  SafetyStudioUniqueConstraintError,
} from './safetyStudioPackagesService';

describe('safetyStudioPackagesService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'expert-1' } }, error: null });
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') {
        return { data: true, error: null };
      }
      return { data: null, error: null };
    });
  });

  // ===========================================================================
  // A. FELADATKÖRÖK CRUD & SZABÁLY-HOZZÁRENDELÉS
  // ===========================================================================

  it('listOwnSafetyRoles queries safety_studio_roles ordered by updated_at DESC', async () => {
    const orderMock = vi.fn().mockResolvedValue({ data: [{ id: 'role-1', name: 'Állványozó' }], error: null });
    const selectMock = vi.fn(() => ({ order: orderMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const roles = await listOwnSafetyRoles();
    expect(rpcMock).toHaveBeenCalledWith('is_active_safety_expert');
    expect(fromMock).toHaveBeenCalledWith('safety_studio_roles');
    expect(orderMock).toHaveBeenCalledWith('updated_at', { ascending: false });
    expect(roles).toHaveLength(1);
  });

  it('createSafetyRole sets owner_user_id from auth.getUser and strips server-managed fields', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: { id: 'role-new', owner_user_id: 'expert-1', name: 'Zsaluzó ács' },
      error: null,
    });
    const selectMock = vi.fn(() => ({ single: singleMock }));
    const insertMock = vi.fn(() => ({ select: selectMock }));
    fromMock.mockReturnValue({ insert: insertMock });

    const dirtyInput = {
      id: 'forged-id',
      owner_user_id: 'other-expert',
      name: '  Zsaluzó ács  ',
      workflows: [' Zsaluzás ', ''],
      typical_hazards: [' Leesésveszély '],
      created_at: '2020-01-01T00:00:00Z',
      updated_at: '2020-01-01T00:00:00Z',
    } as unknown as Parameters<typeof createSafetyRole>[0];

    const created = await createSafetyRole(dirtyInput);
    expect(created.id).toBe('role-new');
    const insertCall = (insertMock.mock.calls as unknown as Array<[Array<Record<string, unknown>>]>)[0];
    expect(insertCall).toBeDefined();
    const insertedRow = insertCall?.[0]?.[0] as Record<string, unknown>;
    expect(insertedRow.owner_user_id).toBe('expert-1');
    expect(insertedRow.name).toBe('Zsaluzó ács');
    expect(insertedRow.workflows).toEqual(['Zsaluzás']);
    expect(insertedRow.typical_hazards).toEqual(['Leesésveszély']);
    expect(insertedRow).not.toHaveProperty('id');
    expect(insertedRow).not.toHaveProperty('created_at');
    expect(insertedRow).not.toHaveProperty('updated_at');
  });

  it('updateSafetyRole updates allowed fields and throws SafetyStudioNotFoundError when no row matches', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'role-1', name: 'Kőműves' }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqMock = vi.fn(() => ({ select: selectMock }));
    const updateMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ update: updateMock });

    const updated = await updateSafetyRole('role-1', { name: 'Kőműves', status: 'archived' });
    expect(updated.name).toBe('Kőműves');
    expect(eqMock).toHaveBeenCalledWith('id', 'role-1');

    await expect(updateSafetyRole('missing-role', { name: 'Tetőfedő' })).rejects.toThrow(
      SafetyStudioNotFoundError
    );
  });

  it('deleteSafetyRole deletes own role and throws SafetyStudioNotFoundError when missing', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'role-1' }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqMock = vi.fn(() => ({ select: selectMock }));
    const deleteMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ delete: deleteMock });

    await expect(deleteSafetyRole('role-1')).resolves.toBeUndefined();
    expect(fromMock).toHaveBeenCalledWith('safety_studio_roles');

    await expect(deleteSafetyRole('missing-role')).rejects.toThrow(SafetyStudioNotFoundError);
  });

  it('listSafetyRoleRules, assignRuleToSafetyRole and unassignRuleFromSafetyRole work and map 23505', async () => {
    const orderMock = vi.fn().mockResolvedValue({
      data: [{ id: 'rr-1', role_id: 'role-1', rule_id: 'rule-1' }],
      error: null,
    });
    const eqListMock = vi.fn(() => ({ order: orderMock }));
    const selectListMock = vi.fn(() => ({ eq: eqListMock }));

    const singleInsertMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'rr-1', role_id: 'role-1', rule_id: 'rule-1' }, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: '23505', message: 'duplicate key value' } });
    const selectInsertMock = vi.fn(() => ({ single: singleInsertMock }));
    const insertMock = vi.fn(() => ({ select: selectInsertMock }));

    const maybeSingleDelMock = vi.fn().mockResolvedValueOnce({ data: { id: 'rr-1' }, error: null });
    const selectDelMock = vi.fn(() => ({ maybeSingle: maybeSingleDelMock }));
    const eqRuleDelMock = vi.fn(() => ({ select: selectDelMock }));
    const eqRoleDelMock = vi.fn(() => ({ eq: eqRuleDelMock }));
    const deleteMock = vi.fn(() => ({ eq: eqRoleDelMock }));

    fromMock.mockReturnValue({
      select: selectListMock,
      insert: insertMock,
      delete: deleteMock,
    });

    const listRes = await listSafetyRoleRules('role-1');
    expect(listRes).toHaveLength(1);
    expect(eqListMock).toHaveBeenCalledWith('role_id', 'role-1');

    const assignRes = await assignRuleToSafetyRole('role-1', 'rule-1');
    expect(assignRes.id).toBe('rr-1');

    await expect(assignRuleToSafetyRole('role-1', 'rule-1')).rejects.toThrow(
      SafetyStudioUniqueConstraintError
    );

    await expect(unassignRuleFromSafetyRole('role-1', 'rule-1')).resolves.toBeUndefined();
    expect(eqRoleDelMock).toHaveBeenCalledWith('role_id', 'role-1');
    expect(eqRuleDelMock).toHaveBeenCalledWith('rule_id', 'rule-1');
  });

  // ===========================================================================
  // B. OKTATÁSI CSOMAGOK CRUD, ELEMKEZELÉS & REORDER RPC
  // ===========================================================================

  it('listOwnSafetyPackages queries safety_studio_packages ordered by updated_at DESC', async () => {
    const orderMock = vi.fn().mockResolvedValue({ data: [{ id: 'pkg-1', version: 1 }], error: null });
    const selectMock = vi.fn(() => ({ order: orderMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const pkgs = await listOwnSafetyPackages();
    expect(fromMock).toHaveBeenCalledWith('safety_studio_packages');
    expect(orderMock).toHaveBeenCalledWith('updated_at', { ascending: false });
    expect(pkgs).toHaveLength(1);
  });

  it('createSafetyPackage sets owner_user_id from auth and strips version/timestamps', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: { id: 'pkg-new', owner_user_id: 'expert-1', version: 1 },
      error: null,
    });
    const selectMock = vi.fn(() => ({ single: singleMock }));
    const insertMock = vi.fn(() => ({ select: selectMock }));
    fromMock.mockReturnValue({ insert: insertMock });

    const dirtyInput = {
      id: 'forged-pkg',
      owner_user_id: 'other-user',
      title: '  Magasban végzett munka oktatás  ',
      estimated_minutes: 30,
      version: 99,
      created_at: '2020-01-01T00:00:00Z',
      updated_at: '2020-01-01T00:00:00Z',
    } as unknown as Parameters<typeof createSafetyPackage>[0];

    const pkg = await createSafetyPackage(dirtyInput);
    expect(pkg.version).toBe(1);
    const insertCall = (insertMock.mock.calls as unknown as Array<[Array<Record<string, unknown>>]>)[0];
    expect(insertCall).toBeDefined();
    const inserted = insertCall?.[0]?.[0] as Record<string, unknown>;
    expect(inserted.owner_user_id).toBe('expert-1');
    expect(inserted.estimated_minutes).toBe(30);
    expect(inserted).not.toHaveProperty('id');
    expect(inserted).not.toHaveProperty('version');
    expect(inserted).not.toHaveProperty('created_at');
    expect(inserted).not.toHaveProperty('updated_at');
  });

  it('updateSafetyPackage enforces expectedVersion optimistic lock and throws SafetyPackageConflictError on mismatch', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'pkg-1', version: 3 }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqVersionMock = vi.fn(() => ({ select: selectMock }));
    const eqIdMock = vi.fn(() => ({ eq: eqVersionMock }));
    const updateMock = vi.fn(() => ({ eq: eqIdMock }));
    fromMock.mockReturnValue({ update: updateMock });

    const okRes = await updateSafetyPackage('pkg-1', { title: 'Új csomag cím' }, 2);
    expect(eqIdMock).toHaveBeenCalledWith('id', 'pkg-1');
    expect(eqVersionMock).toHaveBeenCalledWith('version', 2);
    expect(okRes.version).toBe(3);

    await expect(updateSafetyPackage('pkg-1', { title: 'Ütköző' }, 2)).rejects.toThrow(
      SafetyPackageConflictError
    );
  });

  it('deleteSafetyPackage deletes own package and throws SafetyStudioNotFoundError if absent', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'pkg-1' }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqMock = vi.fn(() => ({ select: selectMock }));
    const deleteMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ delete: deleteMock });

    await expect(deleteSafetyPackage('pkg-1')).resolves.toBeUndefined();
    await expect(deleteSafetyPackage('missing-pkg')).rejects.toThrow(SafetyStudioNotFoundError);
  });

  it('listSafetyPackageRules, addRuleToSafetyPackage (auto-position) and removeRuleFromSafetyPackage work', async () => {
    const orderListMock = vi.fn().mockResolvedValue({
      data: [{ id: 'pr-1', package_id: 'pkg-1', rule_id: 'rule-1', position: 1 }],
      error: null,
    });
    const eqListMock = vi.fn(() => ({ order: orderListMock }));

    const limitMaxMock = vi.fn().mockResolvedValue({ data: [{ position: 2 }], error: null });
    const orderMaxMock = vi.fn(() => ({ limit: limitMaxMock }));
    const eqMaxMock = vi.fn(() => ({ order: orderMaxMock }));

    const selectMock = vi.fn((cols: string) => {
      if (cols === 'position') return { eq: eqMaxMock };
      return { eq: eqListMock };
    });

    const singleInsertMock = vi.fn().mockResolvedValue({
      data: { id: 'pr-3', package_id: 'pkg-1', rule_id: 'rule-3', position: 3 },
      error: null,
    });
    const selectInsertMock = vi.fn(() => ({ single: singleInsertMock }));
    const insertMock = vi.fn(() => ({ select: selectInsertMock }));

    const maybeSingleDelMock = vi.fn().mockResolvedValueOnce({ data: { id: 'pr-3' }, error: null });
    const selectDelMock = vi.fn(() => ({ maybeSingle: maybeSingleDelMock }));
    const eqRuleDelMock = vi.fn(() => ({ select: selectDelMock }));
    const eqPkgDelMock = vi.fn(() => ({ eq: eqRuleDelMock }));
    const deleteMock = vi.fn(() => ({ eq: eqPkgDelMock }));

    fromMock.mockReturnValue({
      select: selectMock,
      insert: insertMock,
      delete: deleteMock,
    });

    const items = await listSafetyPackageRules('pkg-1');
    expect(items).toHaveLength(1);
    expect(orderListMock).toHaveBeenCalledWith('position', { ascending: true });

    const added = await addRuleToSafetyPackage('pkg-1', 'rule-3');
    expect(added.position).toBe(3);
    expect(insertMock).toHaveBeenCalledWith([
      { package_id: 'pkg-1', rule_id: 'rule-3', position: 3 },
    ]);

    await expect(removeRuleFromSafetyPackage('pkg-1', 'rule-3')).resolves.toBeUndefined();
    expect(eqPkgDelMock).toHaveBeenCalledWith('package_id', 'pkg-1');
    expect(eqRuleDelMock).toHaveBeenCalledWith('rule_id', 'rule-3');
  });

  it('reorderSafetyPackageRules calls reorder_safety_package_rules RPC with expected_version and returns server version', async () => {
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      if (fnName === 'reorder_safety_package_rules') {
        return { data: { id: 'pkg-1', version: 4 }, error: null };
      }
      return { data: null, error: null };
    });

    const updated = await reorderSafetyPackageRules('  pkg-1  ', ['rule-2', 'rule-1'], 3);
    expect(rpcMock).toHaveBeenCalledWith('reorder_safety_package_rules', {
      p_package_id: 'pkg-1',
      p_rule_ids: ['rule-2', 'rule-1'],
      p_expected_version: 3,
    });
    expect(updated.version).toBe(4);
  });

  // ===========================================================================
  // C & D. JOGOSULTSÁG, VERZIÓÜTKÖZÉS ÉS SUPABASE HIBÁK
  // ===========================================================================

  it('rejects operations with SafetyStudioPermissionError when user is not an active safety expert or unauthenticated', async () => {
    rpcMock.mockResolvedValueOnce({ data: false, error: null });
    await expect(listOwnSafetyRoles()).rejects.toThrow(SafetyStudioPermissionError);

    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(createSafetyPackage({ title: 'Teszt' })).rejects.toThrow(
      SafetyStudioPermissionError
    );
  });

  it('maps 40001 version conflict on reorderSafetyPackageRules to SafetyPackageConflictError and generic Supabase errors to Error', async () => {
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return {
        data: null,
        error: {
          code: '40001',
          message: 'A csomagot időközben módosították (elvárt verzió: v2, aktuális: v3).',
        },
      };
    });

    await expect(reorderSafetyPackageRules('pkg-1', ['rule-1'], 2)).rejects.toThrow(
      SafetyPackageConflictError
    );

    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return { data: null, error: { code: '500', message: 'Internal DB error' } };
    });

    await expect(reorderSafetyPackageRules('pkg-1', ['rule-1'], 3)).rejects.toThrow(
      'Internal DB error'
    );
  });
});
