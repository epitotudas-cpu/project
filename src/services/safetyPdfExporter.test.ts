import { describe, it, expect, vi, beforeEach } from 'vitest';

const {
  createdDocs,
  fetchMock,
  addFileToVFSMock,
  addFontMock,
  setFontMock,
  outputMock,
} = vi.hoisted(() => ({
  createdDocs: [] as Array<{
    options: unknown;
    addPage: ReturnType<typeof vi.fn>;
    setProperties: ReturnType<typeof vi.fn>;
    setFont: ReturnType<typeof vi.fn>;
    setFontSize: ReturnType<typeof vi.fn>;
    setTextColor: ReturnType<typeof vi.fn>;
    setFillColor: ReturnType<typeof vi.fn>;
    setDrawColor: ReturnType<typeof vi.fn>;
    rect: ReturnType<typeof vi.fn>;
    roundedRect: ReturnType<typeof vi.fn>;
    text: ReturnType<typeof vi.fn>;
    addImage: ReturnType<typeof vi.fn>;
    getImageProperties: ReturnType<typeof vi.fn>;
    splitTextToSize: ReturnType<typeof vi.fn>;
    addFileToVFS: ReturnType<typeof vi.fn>;
    addFont: ReturnType<typeof vi.fn>;
    output: ReturnType<typeof vi.fn>;
  }>,
  fetchMock: vi.fn(),
  addFileToVFSMock: vi.fn(),
  addFontMock: vi.fn(),
  setFontMock: vi.fn(),
  outputMock: vi.fn(),
}));

vi.mock('jspdf', () => {
  class MockJsPDF {
    addPage = vi.fn();
    setProperties = vi.fn();
    setFont = setFontMock;
    setFontSize = vi.fn();
    setTextColor = vi.fn();
    setFillColor = vi.fn();
    setDrawColor = vi.fn();
    rect = vi.fn();
    roundedRect = vi.fn();
    text = vi.fn();
    addImage = vi.fn();
    getImageProperties = vi.fn(() => ({ width: 800, height: 600 }));
    splitTextToSize = vi.fn((txt: string, maxW: number) => {
      const charsPerLine = Math.max(20, Math.floor(maxW / 7));
      const str = String(txt || '');
      if (str.length <= charsPerLine) return [str];
      const out: string[] = [];
      for (let i = 0; i < str.length; i += charsPerLine) {
        out.push(str.slice(i, i + charsPerLine));
      }
      return out;
    });
    addFileToVFS = addFileToVFSMock;
    addFont = addFontMock;
    output = outputMock;
    options: unknown;

    constructor(options: unknown) {
      this.options = options;
      createdDocs.push(this);
    }
  }

  return { jsPDF: MockJsPDF };
});

import {
  generateSafetyPresentationPdf,
  buildSafePdfFileName,
  PDF_MIME_TYPE,
  PDF_PAGE_WIDTH,
  PDF_PAGE_HEIGHT,
  SafetyPdfExportError,
  SafetyPdfOverflowError,
} from './safetyPdfExporter';
import type { PreparedSafetyPresentationExport } from './safetyPresentationExportService';
import type { SafetyPresentation, SafetySlideLayoutType } from './safetyPresentationsService';

function makePresentation(
  title = 'Árvíztűrő tükörfúrógép – munkavédelmi előírások'
): SafetyPresentation {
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
    version: 4,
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
      title: `Dia ${pos} - őŐűŰ`,
      blocks: [] as PreparedSafetyPresentationExport['slides'][number]['blocks'],
      speaker_notes: `Jegyzet ${pos}`,
      created_at: '',
      updated_at: '',
    };

    if (layout === 'text_image') {
      base.blocks = [
        {
          type: 'text',
          label: 'Magyar szöveg',
          text: 'Árvíztűrő tükörfúrógép – munkavédelmi előírások és kötelező védőeszközök.',
        },
        { type: 'image', storage_path: 'expert-1/pres-1/img.webp', caption: 'Ábra 1' },
      ];
    } else if (layout === 'hazard_prevention') {
      base.blocks = [
        { type: 'warning', label: 'Veszély', text: 'Leesésveszély!' },
        { type: 'rule_ref', rule_id: 'rule-1', rule_title: 'Korlát szabály', rule_version: 2 },
      ];
    } else if (layout === 'workflow_steps') {
      base.blocks = [
        { type: 'image', storage_path: 'expert-1/pres-1/step.png' },
      ];
    } else if (layout === 'ppe_requirements') {
      base.blocks = [
        { type: 'image', storage_path: 'expert-1/pres-1/eve.jpg' },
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
    version: 4,
    slides,
    imagesByPath: {
      'expert-1/pres-1/img.webp': {
        storagePath: 'expert-1/pres-1/img.webp',
        mimeType: 'image/webp',
        sizeBytes: 128,
        dataUri: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
      },
      'expert-1/pres-1/step.png': {
        storagePath: 'expert-1/pres-1/step.png',
        mimeType: 'image/png',
        sizeBytes: 128,
        dataUri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
      },
      'expert-1/pres-1/eve.jpg': {
        storagePath: 'expert-1/pres-1/eve.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 128,
        dataUri: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      },
    },
  };
}

describe('safetyPdfExporter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createdDocs.length = 0;
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockResolvedValue({
      ok: true,
      arrayBuffer: async () => new Uint8Array([0, 1, 2, 3, 4, 5]).buffer,
    });
    outputMock.mockReturnValue(new Blob(['%PDF-1.4'], { type: PDF_MIME_TYPE }));
  });

  it('loads NotoSans-Regular.ttf, registers VFS + Identity-H font, uses 16:9 960x540 pages, all 8 layouts, 7 blocks, JPEG/PNG/WEBP images, and Hungarian UTF-8', async () => {
    const prepared = makeAllLayoutsPrepared();
    const res = await generateSafetyPresentationPdf(prepared);

    expect(res.blob).toBeInstanceOf(Blob);
    expect(res.mimeType).toBe(PDF_MIME_TYPE);
    expect(res.fileName).toBe('Árvíztűrő-tükörfúrógép-–-munkavédelmi-előírások-v4.pdf');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('fonts/NotoSans-Regular.ttf');

    expect(createdDocs).toHaveLength(1);
    const doc = createdDocs[0];
    expect(doc.options).toEqual({
      orientation: 'landscape',
      unit: 'pt',
      format: [PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT],
    });
    expect(addFileToVFSMock).toHaveBeenCalledWith('NotoSans-Regular.ttf', expect.any(String));
    expect(addFontMock).toHaveBeenCalledWith(
      'NotoSans-Regular.ttf',
      'NotoSans',
      'normal',
      undefined,
      'Identity-H'
    );
    expect(setFontMock).toHaveBeenCalledWith('NotoSans', 'normal');
    expect(doc.addPage).toHaveBeenCalledTimes(7); // 8 slides -> 7 addPage calls
    expect(doc.setProperties).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringContaining('v4'),
      })
    );

    const flattenedText = doc.text.mock.calls
      .map((call) => (Array.isArray(call[0]) ? call[0].join('') : String(call[0])))
      .join(' | ');
    expect(flattenedText).toContain(
      'Árvíztűrő tükörfúrógép – munkavédelmi előírások és kötelező védőeszközök.'
    );
    expect(flattenedText).toContain('Dia 1 / 8');
    expect(flattenedText).toContain('Dia 8 / 8');

    expect(doc.addImage).toHaveBeenCalledWith(
      'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
      'WEBP',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    );
    expect(doc.addImage).toHaveBeenCalledWith(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
      'PNG',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    );
    expect(doc.addImage).toHaveBeenCalledWith(
      'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
      'JPEG',
      expect.any(Number),
      expect.any(Number),
      expect.any(Number),
      expect.any(Number)
    );
  });

  it('throws SafetyPdfOverflowError when slide content exceeds 16:9 page height at minimum 14 pt font', async () => {
    const prepared = makeAllLayoutsPrepared();
    const hugeText = 'Árvíztűrő tükörfúrógép '.repeat(180);
    prepared.slides = [
      {
        slide: prepared.slides[0].slide,
        position: 1,
        layoutType: 'hazard_prevention',
        title: 'Túlcsorduló dia',
        blocks: [{ type: 'text', label: 'Hosszú blokk', text: hugeText }],
        speakerNotes: '',
      },
    ];

    await expect(generateSafetyPresentationPdf(prepared)).rejects.toThrow(SafetyPdfOverflowError);
  });

  it('builds safe PDF filenames', () => {
    expect(buildSafePdfFileName('Teszt: "A/B" <őű>?', 2)).toBe('Teszt-A-B-őű-v2.pdf');
    expect(buildSafePdfFileName('   ', 1)).toBe('munkavedelmi-prezentacio-v1.pdf');
  });

  it('rejects empty presentation, missing image, failed TTF fetch, invalid Blob, and output failures', async () => {
    const prepared = makeAllLayoutsPrepared();

    await expect(
      generateSafetyPresentationPdf({ ...prepared, slides: [] })
    ).rejects.toThrow(SafetyPdfExportError);

    await expect(
      generateSafetyPresentationPdf({ ...prepared, imagesByPath: {} })
    ).rejects.toThrow(SafetyPdfExportError);

    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(generateSafetyPresentationPdf(prepared)).rejects.toThrow(SafetyPdfExportError);

    outputMock.mockReturnValueOnce('not-a-blob');
    await expect(generateSafetyPresentationPdf(prepared)).rejects.toThrow(SafetyPdfExportError);

    outputMock.mockImplementationOnce(() => {
      throw new Error('PDF stream failure');
    });
    await expect(generateSafetyPresentationPdf(prepared)).rejects.toThrow(SafetyPdfExportError);
  });
});
