import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  createdInstances,
  writeMock,
} = vi.hoisted(() => ({
  createdInstances: [] as Array<{
    layout?: string;
    title?: string;
    subject?: string;
    author?: string;
    slides: Array<{
      background?: unknown;
      addText: ReturnType<typeof vi.fn>;
      addShape: ReturnType<typeof vi.fn>;
      addImage: ReturnType<typeof vi.fn>;
      addNotes: ReturnType<typeof vi.fn>;
    }>;
  }>,
  writeMock: vi.fn(),
}));

vi.mock('pptxgenjs', () => {
  class MockPptxGenJS {
    ShapeType = { roundRect: 'roundRect', rect: 'rect' };
    layout = '';
    title = '';
    subject = '';
    author = '';
    slides: Array<{
      background?: unknown;
      addText: ReturnType<typeof vi.fn>;
      addShape: ReturnType<typeof vi.fn>;
      addImage: ReturnType<typeof vi.fn>;
      addNotes: ReturnType<typeof vi.fn>;
    }> = [];

    constructor() {
      createdInstances.push(this);
    }

    addSlide() {
      const s = {
        background: undefined,
        addText: vi.fn(),
        addShape: vi.fn(),
        addImage: vi.fn(),
        addNotes: vi.fn(),
      };
      this.slides.push(s);
      return s;
    }

    write(opts: unknown) {
      return writeMock(opts);
    }
  }

  return { default: MockPptxGenJS };
});

import {
  generateSafetyPresentationPptx,
  buildSafePptxFileName,
  PPTX_MIME_TYPE,
  SafetyPptxExportError,
} from './safetyPptxExporter';
import type { PreparedSafetyPresentationExport } from './safetyPresentationExportService';
import type { SafetyPresentation, SafetySlideLayoutType } from './safetyPresentationsService';

function makePresentation(title = 'Állványozás és védőeszközök őű'): SafetyPresentation {
  return {
    id: 'pres-1',
    owner_user_id: 'expert-1',
    source_package_id: null,
    source_package_version: null,
    title,
    description: 'Munkavédelmi oktatás',
    target_role_label: 'Állványozó',
    checklist: [],
    status: 'active',
    version: 3,
    created_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T11:00:00Z',
  };
}

function makeAllLayoutsPrepared(): PreparedSafetyPresentationExport {
  const layouts: SafetySlideLayoutType[] = [
    'title',
    'text_image',
    'hazard_prevention',
    'workflow_steps',
    'ppe_requirements',
    'legal_reference',
    'quiz_check',
    'summary',
  ];

  const slides = layouts.map((layout, idx) => {
    const pos = idx + 1;
    const base = {
      id: `sl-${pos}`,
      presentation_id: 'pres-1',
      position: pos,
      layout_type: layout,
      title: `Dia ${pos} - őűÁÉ`,
      blocks: [] as PreparedSafetyPresentationExport['slides'][number]['blocks'],
      speaker_notes: `Előadói jegyzet ${pos} (titkos őű)`,
      created_at: '',
      updated_at: '',
    };

    if (layout === 'text_image') {
      base.blocks = [
        { type: 'text', label: 'Leírás', text: 'Szövegblokk őű' },
        { type: 'image', storage_path: 'expert-1/pres-1/abra.webp', caption: 'Ábra 1' },
      ];
    } else if (layout === 'hazard_prevention') {
      base.blocks = [
        { type: 'warning', label: 'Veszély', text: 'Leesésveszély!' },
        { type: 'rule_ref', rule_id: 'rule-1', rule_title: 'Korlát szabály', rule_version: 2 },
      ];
    } else if (layout === 'legal_reference') {
      base.blocks = [
        {
          type: 'legal_ref',
          sources: [{ name: '1993. évi XCIII. törvény', section: '54. §', url: '', status: 'hatályos' }],
        },
      ];
    } else if (layout === 'quiz_check') {
      base.blocks = [
        {
          type: 'quiz',
          question: 'Kötelező a sisak?',
          options: ['Igen', 'Nem'],
          answer_index: 0,
          explanation: 'Leeső tárgyak ellen kötelező.',
        },
      ];
    } else if (layout === 'summary') {
      base.blocks = [
        { type: 'checklist', label: 'Ellenőrzés', items: ['Sisak rendben', 'Heveder rögzítve'] },
      ];
    } else {
      base.blocks = [{ type: 'text', text: `Tartalom ${pos}` }];
    }

    return {
      slide: base,
      position: pos,
      layoutType: layout,
      title: base.title,
      blocks: base.blocks,
      speakerNotes: base.speaker_notes,
    };
  });

  return {
    presentation: makePresentation(),
    version: 3,
    slides,
    imagesByPath: {
      'expert-1/pres-1/abra.webp': {
        storagePath: 'expert-1/pres-1/abra.webp',
        mimeType: 'image/webp',
        sizeBytes: 128,
        dataUri: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
      },
    },
  };
}

describe('safetyPptxExporter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createdInstances.length = 0;
    writeMock.mockResolvedValue(new Blob(['pptx-bytes'], { type: PPTX_MIME_TYPE }));
  });

  it('generates 16:9 PPTX Blob with all 8 layouts, 7 blocks, private Data URI image, notes, and UTF-8 Hungarian text', async () => {
    const prepared = makeAllLayoutsPrepared();
    const res = await generateSafetyPresentationPptx(prepared);

    expect(res.blob).toBeInstanceOf(Blob);
    expect(res.mimeType).toBe(PPTX_MIME_TYPE);
    expect(res.fileName).toBe('Állványozás-és-védőeszközök-őű-v3.pptx');

    expect(createdInstances).toHaveLength(1);
    const instance = createdInstances[0];
    expect(instance.layout).toBe('LAYOUT_16x9');
    expect(instance.title).toContain('v3');
    expect(instance.slides).toHaveLength(8);
    expect(writeMock).toHaveBeenCalledWith({ outputType: 'blob' });

    // Check order & speaker notes isolation
    instance.slides.forEach((s, idx) => {
      expect(s.addNotes).toHaveBeenCalledWith(`Előadói jegyzet ${idx + 1} (titkos őű)`);
      const textCalls = JSON.stringify(s.addText.mock.calls);
      expect(textCalls).toContain(`Dia ${idx + 1} / 8`);
      expect(textCalls).not.toContain(`Előadói jegyzet ${idx + 1}`);
    });

    // Check private image embedded on text_image slide (index 1)
    const textImageSlide = instance.slides[1];
    expect(textImageSlide.addImage).toHaveBeenCalledWith(
      expect.objectContaining({
        data: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
        sizing: expect.objectContaining({ type: 'contain' }),
      })
    );
  });

  it('builds safe filenames removing forbidden filesystem characters and handling empty titles', () => {
    expect(buildSafePptxFileName('Teszt: "A/B" <őű>?', 2)).toBe('Teszt-A-B-őű-v2.pptx');
    expect(buildSafePptxFileName('   ', 1)).toBe('munkavedelmi-prezentacio-v1.pptx');
  });

  it('rejects empty presentation, missing image Data URI, invalid layout, and write failures', async () => {
    const prepared = makeAllLayoutsPrepared();

    await expect(
      generateSafetyPresentationPptx({ ...prepared, slides: [] })
    ).rejects.toThrow(SafetyPptxExportError);

    await expect(
      generateSafetyPresentationPptx({ ...prepared, imagesByPath: {} })
    ).rejects.toThrow(SafetyPptxExportError);

    const badLayout = makeAllLayoutsPrepared();
    badLayout.slides[0].layoutType = 'invalid_layout' as unknown as SafetySlideLayoutType;
    await expect(generateSafetyPresentationPptx(badLayout)).rejects.toThrow(SafetyPptxExportError);

    writeMock.mockResolvedValueOnce('not-a-blob');
    await expect(generateSafetyPresentationPptx(prepared)).rejects.toThrow(SafetyPptxExportError);

    writeMock.mockRejectedValueOnce(new Error('ZIP failure'));
    await expect(generateSafetyPresentationPptx(prepared)).rejects.toThrow(SafetyPptxExportError);
  });
});
