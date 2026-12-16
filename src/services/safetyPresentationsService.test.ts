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
  listOwnSafetyPresentations,
  getSafetyPresentation,
  createSafetyPresentation,
  createSafetyPresentationFromPackage,
  updateSafetyPresentation,
  deleteSafetyPresentation,
  listSafetyPresentationSlides,
  createSafetyPresentationSlide,
  updateSafetyPresentationSlide,
  deleteSafetyPresentationSlide,
  reorderSafetyPresentationSlides,
  listSafetyPresentationVersions,
  listAllPresentationVersionImagePaths,
  SafetyPresentationPermissionError,
  SafetyPresentationNotFoundError,
  SafetyPresentationConflictError,
  SafetyPresentationUniqueConstraintError,
  SafetyPresentationConstraintError,
} from './safetyPresentationsService';

describe('safetyPresentationsService', () => {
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

  it('listOwnSafetyPresentations queries safety_presentations ordered by updated_at DESC', async () => {
    const orderMock = vi.fn().mockResolvedValue({ data: [{ id: 'pres-1', version: 1 }], error: null });
    const selectMock = vi.fn(() => ({ order: orderMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const list = await listOwnSafetyPresentations();
    expect(rpcMock).toHaveBeenCalledWith('is_active_safety_expert');
    expect(fromMock).toHaveBeenCalledWith('safety_presentations');
    expect(orderMock).toHaveBeenCalledWith('updated_at', { ascending: false });
    expect(list).toHaveLength(1);
  });

  it('getSafetyPresentation returns own presentation and throws SafetyPresentationNotFoundError if absent', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'pres-1', title: 'Állványozás' }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const eqMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ select: selectMock });

    const pres = await getSafetyPresentation('  pres-1  ');
    expect(eqMock).toHaveBeenCalledWith('id', 'pres-1');
    expect(pres.title).toBe('Állványozás');

    await expect(getSafetyPresentation('missing-pres')).rejects.toThrow(
      SafetyPresentationNotFoundError
    );
  });

  it('createSafetyPresentation sets owner_user_id from auth and strips server-managed fields', async () => {
    const singleMock = vi.fn().mockResolvedValue({
      data: { id: 'pres-new', owner_user_id: 'expert-1', version: 1 },
      error: null,
    });
    const selectMock = vi.fn(() => ({ single: singleMock }));
    const insertMock = vi.fn(() => ({ select: selectMock }));
    fromMock.mockReturnValue({ insert: insertMock });

    const dirtyInput = {
      id: 'forged-id',
      owner_user_id: 'other-expert',
      title: '  Új prezentáció  ',
      version: 99,
      source_package_version: 50,
      created_at: '2020-01-01T00:00:00Z',
      updated_at: '2020-01-01T00:00:00Z',
    } as unknown as Parameters<typeof createSafetyPresentation>[0];

    const created = await createSafetyPresentation(dirtyInput);
    expect(created.id).toBe('pres-new');
    const insertCall = (insertMock.mock.calls as unknown as Array<[Array<Record<string, unknown>>]>)[0];
    expect(insertCall).toBeDefined();
    const inserted = insertCall?.[0]?.[0] as Record<string, unknown>;
    expect(inserted.owner_user_id).toBe('expert-1');
    expect(inserted.title).toBe('Új prezentáció');
    expect(inserted).not.toHaveProperty('id');
    expect(inserted).not.toHaveProperty('version');
    expect(inserted).not.toHaveProperty('source_package_version');
    expect(inserted).not.toHaveProperty('created_at');
    expect(inserted).not.toHaveProperty('updated_at');
  });

  it('createSafetyPresentationFromPackage calls create_presentation_from_package RPC', async () => {
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      if (fnName === 'create_presentation_from_package') {
        return {
          data: { id: 'pres-pkg', source_package_id: 'pkg-1', source_package_version: 2, version: 1 },
          error: null,
        };
      }
      return { data: null, error: null };
    });

    const pres = await createSafetyPresentationFromPackage('  pkg-1  ');
    expect(rpcMock).toHaveBeenCalledWith('create_presentation_from_package', {
      p_package_id: 'pkg-1',
    });
    expect(pres.source_package_version).toBe(2);
  });

  it('updateSafetyPresentation enforces expectedVersion optimistic lock and throws SafetyPresentationConflictError on mismatch', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'pres-1', version: 3 }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqVersionMock = vi.fn(() => ({ select: selectMock }));
    const eqIdMock = vi.fn(() => ({ eq: eqVersionMock }));
    const updateMock = vi.fn(() => ({ eq: eqIdMock }));
    fromMock.mockReturnValue({ update: updateMock });

    const ok = await updateSafetyPresentation('pres-1', { title: 'Frissített cím' }, 2);
    expect(eqIdMock).toHaveBeenCalledWith('id', 'pres-1');
    expect(eqVersionMock).toHaveBeenCalledWith('version', 2);
    expect(ok.version).toBe(3);

    await expect(updateSafetyPresentation('pres-1', { title: 'Ütközés' }, 2)).rejects.toThrow(
      SafetyPresentationConflictError
    );
  });

  it('deleteSafetyPresentation deletes own presentation and throws SafetyPresentationNotFoundError if absent', async () => {
    const maybeSingleMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'pres-1' }, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    const selectMock = vi.fn(() => ({ maybeSingle: maybeSingleMock }));
    const eqMock = vi.fn(() => ({ select: selectMock }));
    const deleteMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ delete: deleteMock });

    await expect(deleteSafetyPresentation('pres-1')).resolves.toBeUndefined();
    await expect(deleteSafetyPresentation('missing-pres')).rejects.toThrow(
      SafetyPresentationNotFoundError
    );
  });

  it('listSafetyPresentationSlides, createSafetyPresentationSlide, updateSafetyPresentationSlide and deleteSafetyPresentationSlide work', async () => {
    const orderListMock = vi.fn().mockResolvedValue({
      data: [{ id: 'sl-1', presentation_id: 'pres-1', position: 1, layout_type: 'title' }],
      error: null,
    });
    const eqListMock = vi.fn(() => ({ order: orderListMock }));

    const limitMaxMock = vi.fn().mockResolvedValue({ data: [{ position: 1 }], error: null });
    const orderMaxMock = vi.fn(() => ({ limit: limitMaxMock }));
    const eqMaxMock = vi.fn(() => ({ order: orderMaxMock }));

    const selectMock = vi.fn((cols: string) => {
      if (cols === 'position') return { eq: eqMaxMock };
      return { eq: eqListMock };
    });

    const singleInsertMock = vi.fn().mockResolvedValue({
      data: { id: 'sl-2', presentation_id: 'pres-1', position: 2, layout_type: 'text_image' },
      error: null,
    });
    const selectInsertMock = vi.fn(() => ({ single: singleInsertMock }));
    const insertMock = vi.fn(() => ({ select: selectInsertMock }));

    const maybeSingleUpdateMock = vi.fn().mockResolvedValue({
      data: { id: 'sl-2', presentation_id: 'pres-1', title: 'Módosított dia' },
      error: null,
    });
    const selectUpdateMock = vi.fn(() => ({ maybeSingle: maybeSingleUpdateMock }));
    const eqPresUpdateMock = vi.fn(() => ({ select: selectUpdateMock }));
    const eqIdUpdateMock = vi.fn(() => ({ eq: eqPresUpdateMock }));
    const updateMock = vi.fn(() => ({ eq: eqIdUpdateMock }));

    const maybeSingleDelMock = vi.fn().mockResolvedValue({ data: { id: 'sl-2' }, error: null });
    const selectDelMock = vi.fn(() => ({ maybeSingle: maybeSingleDelMock }));
    const eqPresDelMock = vi.fn(() => ({ select: selectDelMock }));
    const eqIdDelMock = vi.fn(() => ({ eq: eqPresDelMock }));
    const deleteMock = vi.fn(() => ({ eq: eqIdDelMock }));

    fromMock.mockReturnValue({
      select: selectMock,
      insert: insertMock,
      update: updateMock,
      delete: deleteMock,
    });

    const slides = await listSafetyPresentationSlides('pres-1');
    expect(slides).toHaveLength(1);
    expect(orderListMock).toHaveBeenCalledWith('position', { ascending: true });

    const created = await createSafetyPresentationSlide({
      presentation_id: 'pres-1',
      layout_type: 'text_image',
      title: 'Kép és szöveg',
      blocks: [{ type: 'image', storage_path: 'expert-1/pres-1/img.webp', caption: 'Ábra' }],
    });
    expect(created.position).toBe(2);
    expect(insertMock).toHaveBeenCalledWith([
      {
        presentation_id: 'pres-1',
        position: 2,
        layout_type: 'text_image',
        title: 'Kép és szöveg',
        blocks: [{ type: 'image', storage_path: 'expert-1/pres-1/img.webp', caption: 'Ábra' }],
        speaker_notes: '',
      },
    ]);

    const updated = await updateSafetyPresentationSlide('sl-2', 'pres-1', {
      title: 'Módosított dia',
    });
    expect(updated.title).toBe('Módosított dia');
    expect(eqIdUpdateMock).toHaveBeenCalledWith('id', 'sl-2');
    expect(eqPresUpdateMock).toHaveBeenCalledWith('presentation_id', 'pres-1');

    await expect(deleteSafetyPresentationSlide('sl-2', 'pres-1')).resolves.toBeUndefined();
    expect(eqIdDelMock).toHaveBeenCalledWith('id', 'sl-2');
    expect(eqPresDelMock).toHaveBeenCalledWith('presentation_id', 'pres-1');
  });

  it('rejects public CDN or external URLs in slide image blocks', async () => {
    await expect(
      createSafetyPresentationSlide({
        presentation_id: 'pres-1',
        layout_type: 'text_image',
        title: 'Tiltott URL',
        blocks: [
          {
            type: 'image',
            storage_path: 'https://media.epitotudas.hu/public/img.png',
          },
        ],
      })
    ).rejects.toThrow(SafetyPresentationConstraintError);
  });

  it('reorderSafetyPresentationSlides calls reorder_safety_presentation_slides RPC with expected params', async () => {
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      if (fnName === 'reorder_safety_presentation_slides') {
        return { data: { id: 'pres-1', version: 5 }, error: null };
      }
      return { data: null, error: null };
    });

    const res = await reorderSafetyPresentationSlides('  pres-1  ', ['sl-2', 'sl-1'], 4);
    expect(rpcMock).toHaveBeenCalledWith('reorder_safety_presentation_slides', {
      p_presentation_id: 'pres-1',
      p_slide_ids: ['sl-2', 'sl-1'],
      p_expected_version: 4,
    });
    expect(res.version).toBe(5);
  });

  it('listSafetyPresentationVersions defaults to descending order and supports ascending order', async () => {
    const orderMock = vi.fn().mockResolvedValue({ data: [{ id: 'v-2', version: 2 }], error: null });
    const eqMock = vi.fn(() => ({ order: orderMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ select: selectMock });

    await listSafetyPresentationVersions('pres-1');
    expect(fromMock).toHaveBeenCalledWith('safety_presentation_versions');
    expect(eqMock).toHaveBeenCalledWith('presentation_id', 'pres-1');
    expect(orderMock).toHaveBeenCalledWith('version', { ascending: false });

    await listSafetyPresentationVersions('pres-1', 'asc');
    expect(orderMock).toHaveBeenCalledWith('version', { ascending: true });
  });

  it('rejects with SafetyPresentationPermissionError when not active safety expert or unauthenticated', async () => {
    rpcMock.mockResolvedValueOnce({ data: false, error: null });
    await expect(listOwnSafetyPresentations()).rejects.toThrow(SafetyPresentationPermissionError);

    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(createSafetyPresentation({ title: 'Teszt' })).rejects.toThrow(
      SafetyPresentationPermissionError
    );
  });

  it('maps 40001, 23505, 23503 and generic Supabase errors properly', async () => {
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return { data: null, error: { code: '40001', message: 'A prezentációt időközben módosították' } };
    });
    await expect(reorderSafetyPresentationSlides('pres-1', ['sl-1'], 1)).rejects.toThrow(
      SafetyPresentationConflictError
    );

    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return { data: null, error: { code: '23505', message: 'duplicate key value' } };
    });
    await expect(reorderSafetyPresentationSlides('pres-1', ['sl-1'], 1)).rejects.toThrow(
      SafetyPresentationUniqueConstraintError
    );

    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return { data: null, error: { code: '23503', message: 'foreign key violation' } };
    });
    await expect(createSafetyPresentationFromPackage('pkg-1')).rejects.toThrow(
      SafetyPresentationConstraintError
    );

    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return { data: null, error: { code: '500', message: 'Unexpected DB error' } };
    });
    await expect(createSafetyPresentationFromPackage('pkg-1')).rejects.toThrow(
      'Unexpected DB error'
    );
  });
});

describe('WP-5-16C historical version image protection (listAllPresentationVersionImagePaths)', () => {
  const makeVersionRow = (version: number, imagePaths: string[]) => ({
    version,
    snapshot: {
      presentation: { id: 'pres-1', version },
      slides: [
        {
          id: `sl-${version}`,
          blocks: imagePaths.map((p) => ({ type: 'image', storage_path: p })),
        },
      ],
    },
  });

  const setupPagedVersionsMock = (
    pages: Array<{ data: unknown[] | null; error: unknown; count: number | null }>
  ) => {
    const rangeMock = vi.fn();
    pages.forEach((p) => rangeMock.mockResolvedValueOnce(p));
    const orderMock = vi.fn(() => ({ range: rangeMock }));
    const eqMock = vi.fn(() => ({ order: orderMock }));
    const selectMock = vi.fn(() => ({ eq: eqMock }));
    fromMock.mockReturnValue({ select: selectMock });
    return { rangeMock, orderMock, eqMock, selectMock };
  };

  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: 'expert-1' } }, error: null });
    rpcMock.mockImplementation(async (fnName: string) => {
      if (fnName === 'is_active_safety_expert') return { data: true, error: null };
      return { data: null, error: null };
    });
  });

  it('1. protects an image referenced by a single previous version snapshot', async () => {
    setupPagedVersionsMock([
      {
        data: [
          makeVersionRow(1, ['expert-1/pres-1/v1-only.webp']),
          makeVersionRow(2, []),
        ],
        error: null,
        count: 2,
      },
    ]);

    const protectedPaths = await listAllPresentationVersionImagePaths('pres-1');
    expect(protectedPaths.has('expert-1/pres-1/v1-only.webp')).toBe(true);
  });

  it('2. protects an image referenced by multiple previous versions', async () => {
    setupPagedVersionsMock([
      {
        data: [
          makeVersionRow(1, ['expert-1/pres-1/shared.webp']),
          makeVersionRow(2, ['expert-1/pres-1/shared.webp']),
          makeVersionRow(3, []),
        ],
        error: null,
        count: 3,
      },
    ]);

    const protectedPaths = await listAllPresentationVersionImagePaths('pres-1');
    expect(protectedPaths.has('expert-1/pres-1/shared.webp')).toBe(true);
    expect(protectedPaths.size).toBe(1);
  });

  it('3. protects an image present only on a current slide (combined with version check)', async () => {
    setupPagedVersionsMock([
      {
        data: [makeVersionRow(1, [])],
        error: null,
        count: 1,
      },
    ]);

    const versionPaths = await listAllPresentationVersionImagePaths('pres-1');
    const currentSlidePaths = ['expert-1/pres-1/current-only.webp'];
    const stillReferenced = new Set([...currentSlidePaths, ...versionPaths]);
    const candidates = ['expert-1/pres-1/current-only.webp'];
    const deletable = candidates.filter((p) => !stillReferenced.has(p));

    expect(deletable).toEqual([]);
  });

  it('4. allows deletion of an orphan image absent from all saved versions and current slides', async () => {
    setupPagedVersionsMock([
      {
        data: [
          makeVersionRow(1, ['expert-1/pres-1/kept.webp']),
          makeVersionRow(2, ['expert-1/pres-1/kept.webp']),
        ],
        error: null,
        count: 2,
      },
    ]);

    const versionPaths = await listAllPresentationVersionImagePaths('pres-1');
    const currentSlidePaths = ['expert-1/pres-1/kept.webp'];
    const stillReferenced = new Set([...currentSlidePaths, ...versionPaths]);
    const candidates = ['expert-1/pres-1/unsaved-temp.webp', 'expert-1/pres-1/kept.webp'];
    const deletable = candidates.filter((p) => !stillReferenced.has(p));

    expect(deletable).toEqual(['expert-1/pres-1/unsaved-temp.webp']);
  });

  it('5. paginates beyond 500 versions and processes every record', async () => {
    const page1 = Array.from({ length: 500 }, (_, i) => makeVersionRow(i + 1, []));
    const page2 = [
      makeVersionRow(501, []),
      makeVersionRow(502, []),
      makeVersionRow(503, ['expert-1/pres-1/v503-img.webp']),
    ];

    const { rangeMock } = setupPagedVersionsMock([
      { data: page1, error: null, count: 503 },
      { data: page2, error: null, count: 503 },
    ]);

    const protectedPaths = await listAllPresentationVersionImagePaths('pres-1');
    expect(rangeMock).toHaveBeenCalledTimes(2);
    expect(rangeMock).toHaveBeenNthCalledWith(1, 0, 499);
    expect(rangeMock).toHaveBeenNthCalledWith(2, 500, 999);
    expect(protectedPaths.has('expert-1/pres-1/v503-img.webp')).toBe(true);
  });

  it('6. fails closed on database query error so no image can be deleted', async () => {
    setupPagedVersionsMock([
      { data: null, error: { code: '500', message: 'DB failure' }, count: null },
    ]);

    await expect(listAllPresentationVersionImagePaths('pres-1')).rejects.toThrow('DB failure');
  });

  it('7. fails closed on incomplete snapshot structure so no image can be deleted', async () => {
    setupPagedVersionsMock([
      {
        data: [{ version: 1, snapshot: { presentation: { id: 'pres-1' } } }],
        error: null,
        count: 1,
      },
    ]);

    await expect(listAllPresentationVersionImagePaths('pres-1')).rejects.toThrow(
      SafetyPresentationConstraintError
    );
  });

  it('8. fails closed when version count differs from actually fetched records', async () => {
    setupPagedVersionsMock([
      {
        data: [makeVersionRow(1, ['expert-1/pres-1/img.webp'])],
        error: null,
        count: 5,
      },
    ]);

    await expect(listAllPresentationVersionImagePaths('pres-1')).rejects.toThrow(
      SafetyPresentationConstraintError
    );
  });
});
