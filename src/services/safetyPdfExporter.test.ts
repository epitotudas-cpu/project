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
    line: ReturnType<typeof vi.fn>;
    getNumberOfPages: ReturnType<typeof vi.fn>;
    setPage: ReturnType<typeof vi.fn>;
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
    line = vi.fn();
    getNumberOfPages = vi.fn(() => 1);
    setPage = vi.fn();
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
  generateTrainingAttendanceSheetPdf,
  classifyTrainingAttendeeGroup,
  areAllRegisteredAttendeesVerified,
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

  it('defaults legacy image blocks without size/align to large and center and preserves aspect ratio', async () => {
    const base = makeAllLayoutsPrepared();
    const singleSlide = {
      ...base.slides[3], // workflow_steps: x=48, w=864
      blocks: [
        {
          type: 'image' as const,
          storage_path: 'expert-1/pres-1/step.png',
          caption: 'Régi PDF kép',
        },
      ],
    };

    await generateSafetyPresentationPdf({
      ...base,
      slides: [base.slides[1], singleSlide],
    });

    const doc = createdDocs[0];
    // Slide 0: text_image (x=492, w=420). large => maxImgW=420*0.78=327.6, maxImgH=240; 800x600 => scale=min(327.6/800, 240/600)=0.4 -> 320x240
    const twoColCall = doc.addImage.mock.calls[0];
    expect(twoColCall[4]).toBeCloseTo(320, 3);
    expect(twoColCall[5]).toBeCloseTo(240, 3);
    expect(twoColCall[2]).toBeCloseTo(492 + (420 - 320) / 2, 3);

    // Slide 1: single-column (x=48, w=864). large => maxImgW=864*0.78=673.92, maxImgH=240; 800x600 => 320x240
    const oneColCall = doc.addImage.mock.calls[1];
    expect(oneColCall[4]).toBeCloseTo(320, 3);
    expect(oneColCall[5]).toBeCloseTo(240, 3);
    expect(oneColCall[2]).toBeCloseTo(48 + (864 - 320) / 2, 3);
  });

  it('renders all 9 size x align combinations within column margins and aligns captions', async () => {
    const sizes = ['medium', 'large', 'full'] as const;
    const aligns = ['left', 'center', 'right'] as const;
    const sizeCfg = {
      medium: { ratio: 0.55, maxH: 180 },
      large: { ratio: 0.78, maxH: 240 },
      full: { ratio: 1.0, maxH: 320 },
    };
    const base = makeAllLayoutsPrepared();

    for (const size of sizes) {
      for (const align of aligns) {
        createdDocs.length = 0;
        const singleColSlide = {
          ...base.slides[3], // workflow_steps: x=48, w=864
          blocks: [
            {
              type: 'image' as const,
              storage_path: 'expert-1/pres-1/step.png',
              caption: `PDF ${size}-${align}`,
              size,
              align,
            },
          ],
        };
        const twoColSlide = {
          ...base.slides[1], // text_image: img col x=492, w=420
          blocks: [
            { type: 'text' as const, label: 'Szöveg', text: 'Bal oszlop' },
            {
              type: 'image' as const,
              storage_path: 'expert-1/pres-1/img.webp',
              caption: `PDF2 ${size}-${align}`,
              size,
              align,
            },
          ],
        };

        await generateSafetyPresentationPdf({
          ...base,
          slides: [singleColSlide, twoColSlide],
        });

        const doc = createdDocs[0];
        const cfg = sizeCfg[size];

        // 1. Single-column (box: x=48, w=864)
        const sCall = doc.addImage.mock.calls[0];
        const sW = sCall[4] as number;
        const sH = sCall[5] as number;
        const sX = sCall[2] as number;
        const sY = sCall[3] as number;
        const expectedSingleMaxW = 864 * cfg.ratio;
        const expectedSingleScale = Math.min(expectedSingleMaxW / 800, cfg.maxH / 600);
        expect(sW).toBeCloseTo(800 * expectedSingleScale, 3);
        expect(sH).toBeCloseTo(600 * expectedSingleScale, 3);
        expect(sW / sH).toBeCloseTo(800 / 600, 4);
        expect(sX).toBeGreaterThanOrEqual(48 - 1e-6);
        expect(sX + sW).toBeLessThanOrEqual(912 + 1e-6);
        expect(sY + sH).toBeLessThanOrEqual(492 + 1e-6);

        if (align === 'left') {
          expect(sX).toBeCloseTo(48, 3);
        } else if (align === 'right') {
          expect(sX).toBeCloseTo(48 + 864 - sW, 3);
        } else {
          expect(sX).toBeCloseTo(48 + (864 - sW) / 2, 3);
        }

        const singleCaptionCall = doc.text.mock.calls.find(
          (call) => call[0] === `PDF ${size}-${align}`
        );
        expect(singleCaptionCall?.[3]).toEqual({ align });

        // 2. Two-column text_image (box: x=492, w=420)
        const tCall = doc.addImage.mock.calls[1];
        const tW = tCall[4] as number;
        const tH = tCall[5] as number;
        const tX = tCall[2] as number;
        const tY = tCall[3] as number;
        const expectedTwoMaxW = 420 * cfg.ratio;
        const expectedTwoScale = Math.min(expectedTwoMaxW / 800, cfg.maxH / 600);
        expect(tW).toBeCloseTo(800 * expectedTwoScale, 3);
        expect(tH).toBeCloseTo(600 * expectedTwoScale, 3);
        expect(tW / tH).toBeCloseTo(800 / 600, 4);
        expect(tX).toBeGreaterThanOrEqual(492 - 1e-6);
        expect(tX + tW).toBeLessThanOrEqual(912 + 1e-6);
        expect(tY + tH).toBeLessThanOrEqual(492 + 1e-6);

        if (align === 'left') {
          expect(tX).toBeCloseTo(492, 3);
        } else if (align === 'right') {
          expect(tX).toBeCloseTo(492 + 420 - tW, 3);
        } else {
          expect(tX).toBeCloseTo(492 + (420 - tW) / 2, 3);
        }

        const twoCaptionCall = doc.text.mock.calls.find(
          (call) => call[0] === `PDF2 ${size}-${align}`
        );
        expect(twoCaptionCall?.[3]).toEqual({ align });
      }
    }
  });

  it('throws SafetyPdfOverflowError when an image block exceeds remaining vertical space', async () => {
    const base = makeAllLayoutsPrepared();
    const overflowingSlide = {
      ...base.slides[3],
      title: 'Túlcsorduló képes dia',
      blocks: [
        { type: 'image' as const, storage_path: 'expert-1/pres-1/step.png', size: 'full' as const },
        { type: 'image' as const, storage_path: 'expert-1/pres-1/eve.jpg', size: 'full' as const },
      ],
    };

    await expect(
      generateSafetyPresentationPdf({
        ...base,
        slides: [overflowingSlide],
      })
    ).rejects.toThrow(SafetyPdfOverflowError);
  });
});

describe('Phase 2 attendance sheet PDF modes & group classification', () => {
  beforeEach(() => {
    createdDocs.length = 0;
    outputMock.mockReturnValue(new Blob(['%PDF-1.4'], { type: PDF_MIME_TYPE }));
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([0, 1, 2, 3]), {
        status: 200,
        headers: { 'Content-Type': 'font/ttf' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  it('classifies registered_only, mixed, external_only, and empty groups', () => {
    expect(classifyTrainingAttendeeGroup([])).toBe('empty');
    expect(
      classifyTrainingAttendeeGroup([{ userId: 'u1' }, { userId: 'u2' }])
    ).toBe('registered_only');
    expect(
      classifyTrainingAttendeeGroup([{ userId: null }, { user_id: null }])
    ).toBe('external_only');
    expect(
      classifyTrainingAttendeeGroup([{ userId: 'u1' }, { userId: null }])
    ).toBe('mixed');
  });

  it('checks whether all registered attendees are verified with qr_token and at least one present', () => {
    expect(areAllRegisteredAttendeesVerified([])).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u1', attendanceStatus: 'present', verificationMethod: 'qr_token' },
      ])
    ).toBe(true);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u1', attendanceStatus: 'present', verificationMethod: 'manual' },
      ])
    ).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u1', attendanceStatus: 'present', verificationMethod: null },
      ])
    ).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u1', attendanceStatus: 'present' },
      ])
    ).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u1', attendanceStatus: 'present', verificationMethod: 'qr_token' },
        { userId: 'u2', attendanceStatus: 'invited' },
      ])
    ).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u1', attendanceStatus: 'absent' },
        { userId: 'u2', attendanceStatus: 'excused' },
      ])
    ).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u1', attendanceStatus: 'present', verificationMethod: 'qr_token' },
        { userId: 'u2', attendanceStatus: 'absent' },
      ])
    ).toBe(true);
  });

  it('generates digital_summary PDF including registered, external, QR-verified, paper-signed, and absent/excused attendees', async () => {
    const res = await generateTrainingAttendanceSheetPdf({
      eventTitle: 'Éves munkavédelmi oktatás',
      partnerName: '78-as Építők Kft.',
      location: 'Budapest',
      eventDateText: '2026. 12. 13. 10:00',
      trainerName: 'Teszt Oktató',
      presentationTitle: 'Alapok',
      presentationVersion: 2,
      mode: 'digital_summary',
      attendees: [
        {
          fullName: 'Regisztrált János',
          jobTitle: 'Ács',
          attendanceStatus: 'present',
          userId: 'user-1',
          verificationMethod: 'qr_token',
          recordedAt: '2026-12-13T09:15:00.000Z',
        },
        {
          fullName: 'Külsős Jelenlévő',
          jobTitle: 'Kőműves',
          attendanceStatus: 'present',
          userId: null,
        },
        {
          fullName: 'Regisztrált Hiányzó',
          jobTitle: 'Villanyszerelő',
          attendanceStatus: 'absent',
          userId: 'user-2',
        },
        {
          fullName: 'Külsős Hiányzó',
          jobTitle: 'Segédmunkás',
          attendanceStatus: 'absent',
          userId: null,
        },
        {
          fullName: 'Külsős Igazolt',
          jobTitle: 'Burkoló',
          attendanceStatus: 'excused',
          userId: null,
        },
      ],
    });

    expect(res.fileName).toMatch(/-digitalis\.pdf$/);
    const doc = createdDocs[createdDocs.length - 1];
    const allTexts = doc.text.mock.calls.flatMap((c) =>
      Array.isArray(c[0]) ? c[0] : [c[0]]
    );
    const joinedText = allTexts.join(' ').replace(/\s+/g, ' ');
    expect(allTexts).toContain('DIGITÁLIS JELENLÉTI IGAZOLÁS');
    expect(allTexts).toContain('Igazolás módja');
    expect(allTexts).toContain('Aláírás / Időpont');
    expect(allTexts).toContain('Digitális QR');
    expect(joinedText).toContain('Papíron, saját kezű aláírással igazolta');
    expect(allTexts).toContain('Regisztrált János');
    expect(allTexts).toContain('Külsős Jelenlévő');
    expect(allTexts).toContain('Regisztrált Hiányzó');
    expect(allTexts).toContain('Külsős Hiányzó');
    expect(allTexts).toContain('Külsős Igazolt');
    expect(allTexts).toContain('Hiányzott');
    expect(allTexts).toContain('Igazoltan távol');
    expect(allTexts).toContain('Nem ír alá (Hiányzott)');
    expect(allTexts).toContain('Nem ír alá (Igazoltan távol)');
  });

  it('generates paper_signature PDF for external workers only with signature column', async () => {
    const res = await generateTrainingAttendanceSheetPdf({
      eventTitle: 'Éves munkavédelmi oktatás',
      partnerName: '78-as Építők Kft.',
      location: 'Budapest',
      eventDateText: '2026. 12. 13. 10:00',
      trainerName: 'Teszt Oktató',
      presentationTitle: 'Alapok',
      presentationVersion: 2,
      mode: 'paper_signature',
      attendees: [
        {
          fullName: 'Regisztrált János',
          jobTitle: 'Ács',
          attendanceStatus: 'present',
          userId: 'user-1',
          verificationMethod: 'qr_token',
          recordedAt: '2026-12-13T09:15:00.000Z',
        },
        {
          fullName: 'Külsős Béla',
          jobTitle: 'Segédmunkás',
          attendanceStatus: 'invited',
          userId: null,
        },
      ],
    });

    expect(res.fileName).toMatch(/-alairasi-iv\.pdf$/);
    const doc = createdDocs[createdDocs.length - 1];
    const allTexts = doc.text.mock.calls.flatMap((c) =>
      Array.isArray(c[0]) ? c[0] : [c[0]]
    );
    expect(allTexts).toContain('ALÁÍRÁSI JELENLÉTI ÍV (KÜLSŐ RÉSZTVEVŐK)');
    expect(allTexts).toContain('Aláírás');
    expect(allTexts).toContain('Külsős Béla');
    expect(allTexts).not.toContain('Regisztrált János');
  });

  it('separates present attendees from absent/non-present attendees and omits signature boxes for absent external workers', async () => {
    await generateTrainingAttendanceSheetPdf({
      eventTitle: 'Hiányzók tesztje',
      partnerName: '78-as Építők Kft.',
      location: 'Budapest',
      eventDateText: '2026. 12. 13. 10:00',
      trainerName: 'Teszt Oktató',
      presentationTitle: 'Alapok',
      presentationVersion: 2,
      mode: 'paper_signature',
      attendees: [
        {
          fullName: 'Jelenlévő Külsős',
          jobTitle: 'Ács',
          attendanceStatus: 'present',
          userId: null,
        },
        {
          fullName: 'Hiányzó Külsős',
          jobTitle: 'Kőműves',
          attendanceStatus: 'absent',
          userId: null,
        },
      ],
    });

    const doc = createdDocs[createdDocs.length - 1];
    const allTexts = doc.text.mock.calls.flatMap((c) =>
      Array.isArray(c[0]) ? c[0] : [c[0]]
    );
    expect(allTexts).toContain('Jelenlévők (1)');
    expect(allTexts).toContain('Hiányzók / távol lévők (1)');
    expect(allTexts).toContain('Nem ír alá (Hiányzott)');
  });
});
