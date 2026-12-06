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

  it('defaults legacy image blocks without size/align to large and center in single-column and text_image layouts', async () => {
    const base = makeAllLayoutsPrepared();
    const singleSlide = {
      ...base.slides[3], // workflow_steps (single column: x=0.5, w=9.0)
      blocks: [
        {
          type: 'image' as const,
          storage_path: 'expert-1/pres-1/abra.webp',
          caption: 'Régi kép',
        },
      ],
    };

    await generateSafetyPresentationPptx({
      ...base,
      slides: [base.slides[1], singleSlide],
    });

    const instance = createdInstances[0];
    // Slide 0: text_image (column x=5.2, w=4.3)
    const twoColImg = instance.slides[0].addImage.mock.calls[0][0];
    expect(twoColImg.w).toBeCloseTo(4.3 * 0.78, 3);
    expect(twoColImg.x).toBeCloseTo(5.2 + (4.3 - twoColImg.w) / 2, 3);
    expect(twoColImg.sizing).toEqual({ type: 'contain', w: twoColImg.w, h: twoColImg.h });

    // Slide 1: single-column (x=0.5, w=9.0)
    const oneColImg = instance.slides[1].addImage.mock.calls[0][0];
    expect(oneColImg.w).toBeCloseTo(9.0 * 0.78, 3);
    expect(oneColImg.x).toBeCloseTo(0.5 + (9.0 - oneColImg.w) / 2, 3);
    expect(oneColImg.sizing).toEqual({ type: 'contain', w: oneColImg.w, h: oneColImg.h });
  });

  it('renders all 9 size x align combinations within bounds in single-column and text_image layouts', async () => {
    const sizes = ['medium', 'large', 'full'] as const;
    const aligns = ['left', 'center', 'right'] as const;
    const widthRatios = { medium: 0.55, large: 0.78, full: 1.0 };
    const base = makeAllLayoutsPrepared();

    for (const size of sizes) {
      for (const align of aligns) {
        createdInstances.length = 0;
        const expectedSingleW = 9.0 * widthRatios[size];
        const expectedTwoColW = 4.3 * widthRatios[size];

        const singleColSlide = {
          ...base.slides[3], // workflow_steps (x=0.5, w=9.0)
          blocks: [
            {
              type: 'image' as const,
              storage_path: 'expert-1/pres-1/abra.webp',
              caption: `Kép ${size}-${align}`,
              size,
              align,
            },
          ],
        };

        const twoColSlide = {
          ...base.slides[1], // text_image (img col: x=5.2, w=4.3)
          blocks: [
            { type: 'text' as const, label: 'Szöveg', text: 'Bal oldali tartalom' },
            {
              type: 'image' as const,
              storage_path: 'expert-1/pres-1/abra.webp',
              caption: `Kétoszlopos ${size}-${align}`,
              size,
              align,
            },
          ],
        };

        await generateSafetyPresentationPptx({
          ...base,
          slides: [singleColSlide, twoColSlide],
        });

        const instance = createdInstances[0];
        // 1. Single-column assertions
        const sImg = instance.slides[0].addImage.mock.calls[0][0];
        expect(sImg.w).toBeCloseTo(expectedSingleW, 3);
        expect(sImg.x).toBeGreaterThanOrEqual(0.5 - 1e-6);
        expect(sImg.x + sImg.w).toBeLessThanOrEqual(9.5 + 1e-6);
        expect(sImg.y + sImg.h).toBeLessThanOrEqual(5.1 + 1e-6);
        expect(sImg.sizing).toEqual({ type: 'contain', w: sImg.w, h: sImg.h });

        if (align === 'left') {
          expect(sImg.x).toBeCloseTo(0.5, 3);
        } else if (align === 'right') {
          expect(sImg.x).toBeCloseTo(0.5 + 9.0 - expectedSingleW, 3);
        } else {
          expect(sImg.x).toBeCloseTo(0.5 + (9.0 - expectedSingleW) / 2, 3);
        }

        const singleCaptionCall = instance.slides[0].addText.mock.calls.find(
          (call) => call[0] === `Kép ${size}-${align}`
        );
        expect(singleCaptionCall?.[1]).toMatchObject({
          x: sImg.x,
          w: sImg.w,
          align,
        });

        // 2. Two-column (text_image) assertions
        const tImg = instance.slides[1].addImage.mock.calls[0][0];
        expect(tImg.w).toBeCloseTo(expectedTwoColW, 3);
        expect(tImg.x).toBeGreaterThanOrEqual(5.2 - 1e-6);
        expect(tImg.x + tImg.w).toBeLessThanOrEqual(9.5 + 1e-6);
        expect(tImg.y + tImg.h).toBeLessThanOrEqual(5.1 + 1e-6);
        expect(tImg.sizing).toEqual({ type: 'contain', w: tImg.w, h: tImg.h });

        if (align === 'left') {
          expect(tImg.x).toBeCloseTo(5.2, 3);
        } else if (align === 'right') {
          expect(tImg.x).toBeCloseTo(5.2 + 4.3 - expectedTwoColW, 3);
        } else {
          expect(tImg.x).toBeCloseTo(5.2 + (4.3 - expectedTwoColW) / 2, 3);
        }

        const twoColCaptionCall = instance.slides[1].addText.mock.calls.find(
          (call) => call[0] === `Kétoszlopos ${size}-${align}`
        );
        expect(twoColCaptionCall?.[1]).toMatchObject({
          x: tImg.x,
          w: tImg.w,
          align,
        });
      }
    }
  });
});
