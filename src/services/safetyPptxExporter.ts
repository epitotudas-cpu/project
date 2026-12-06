import type PptxGenJS from 'pptxgenjs';
import type {
  PreparedSafetyPresentationExport,
  PreparedSafetyPresentationSlide,
} from './safetyPresentationExportService';
import type {
  SafetySlideBlock,
  SafetySlideLayoutType,
  SafetySlideImageSize,
  SafetySlideImageAlign,
} from './safetyPresentationsService';

export const PPTX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export interface GeneratedPptxResult {
  blob: Blob;
  fileName: string;
  mimeType: typeof PPTX_MIME_TYPE;
}

export class SafetyPptxExportError extends Error {
  constructor(message = 'A PowerPoint (PPTX) export generálása sikertelen.') {
    super(message);
    this.name = 'SafetyPptxExportError';
  }
}

const FONT_FAMILY = 'Calibri';

const THEME = {
  bg: '0F172A',
  card: '162033',
  cardBorder: '2B3F6B',
  cyan: '5CE1E6',
  blue: '4165B4',
  lightBlue: '93C5FD',
  offWhite: 'F8FAFC',
  mutedText: 'CBD5E1',
  purpleBg: '221933',
  purpleBorder: '4C3775',
  purpleText: 'C4B5FD',
  warnBg: '451A03',
  warnBorder: 'F59E0B',
  warnTitle: 'FCD34D',
  warnText: 'FEF3C7',
  emeraldBg: '064E3B',
  emeraldText: '6EE7B7',
};

const LAYOUT_LABELS: Record<SafetySlideLayoutType, string> = {
  title: 'NYITÓ DIA',
  text_image: 'SZÖVEG ÉS KÉP',
  hazard_prevention: 'VESZÉLYFORRÁS ÉS MEGELŐZÉS',
  workflow_steps: 'MUNKAFOLYAMAT LÉPÉSEI',
  ppe_requirements: 'KÖTELEZŐ VÉDŐESZKÖZÖK',
  legal_reference: 'JOGSZABÁLYI HIVATKOZÁS',
  quiz_check: 'ELLENŐRZŐ KÉRDÉS',
  summary: 'ÖSSZEFOGLALÁS',
};

const VALID_LAYOUTS = new Set<SafetySlideLayoutType>(
  Object.keys(LAYOUT_LABELS) as SafetySlideLayoutType[]
);

export function buildSafePptxFileName(title: string, version: number): string {
  const withoutControlChars = Array.from(title || '')
    .filter((ch) => ch.charCodeAt(0) >= 32)
    .join('');

  const cleaned = withoutControlChars
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  const safeBase = cleaned || 'munkavedelmi-prezentacio';
  const safeVer = Number.isInteger(version) && version >= 1 ? version : 1;
  return `${safeBase}-v${safeVer}.pptx`;
}

const IMAGE_SIZE_WIDTH_RATIO: Record<SafetySlideImageSize, number> = {
  medium: 0.55,
  large: 0.78,
  full: 1.0,
};

const IMAGE_SIZE_ESTIMATED_HEIGHT: Record<SafetySlideImageSize, number> = {
  medium: 1.75,
  large: 2.3,
  full: 3.1,
};

function resolvePptxImageSize(size: unknown): SafetySlideImageSize {
  if (size === 'medium' || size === 'large' || size === 'full') return size;
  return 'large';
}

function resolvePptxImageAlign(align: unknown): SafetySlideImageAlign {
  if (align === 'left' || align === 'center' || align === 'right') return align;
  return 'center';
}

function estimateBlockHeight(block: SafetySlideBlock): number {
  switch (block.type) {
    case 'text': {
      const lines = Math.max(1, Math.ceil((block.text || '').length / 75));
      return Math.min(1.6, 0.45 + lines * 0.22);
    }
    case 'warning': {
      const lines = Math.max(1, Math.ceil((block.text || '').length / 70));
      return Math.min(1.65, 0.5 + lines * 0.22);
    }
    case 'image':
      return IMAGE_SIZE_ESTIMATED_HEIGHT[resolvePptxImageSize(block.size)];
    case 'rule_ref':
      return 0.55;
    case 'legal_ref':
      return Math.min(1.5, 0.45 + Math.max(1, block.sources?.length || 1) * 0.22);
    case 'checklist':
      return Math.min(1.65, 0.45 + Math.max(1, block.items?.length || 1) * 0.22);
    case 'quiz':
      return Math.min(1.9, 0.65 + Math.max(1, block.options?.length || 1) * 0.25);
  }
}

function renderBlockToSlide(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  block: SafetySlideBlock,
  prepared: PreparedSafetyPresentationExport,
  box: { x: number; y: number; w: number; h: number }
): void {
  switch (block.type) {
    case 'text': {
      pptxSlide.addShape(pptx.ShapeType.roundRect, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        fill: { color: THEME.card },
        line: { color: THEME.cardBorder, width: 1 },
        rectRadius: 0.08,
      });
      const textParts: PptxGenJS.TextProps[] = [];
      if (block.label) {
        textParts.push({
          text: `${block.label.toUpperCase()}\n`,
          options: { bold: true, fontSize: 10, color: THEME.lightBlue },
        });
      }
      textParts.push({
        text: block.text || '',
        options: { fontSize: 12, color: THEME.offWhite },
      });
      pptxSlide.addText(textParts, {
        x: box.x + 0.14,
        y: box.y + 0.08,
        w: box.w - 0.28,
        h: box.h - 0.16,
        fontFace: FONT_FAMILY,
        valign: 'top',
        wrap: true,
      });
      return;
    }

    case 'warning': {
      pptxSlide.addShape(pptx.ShapeType.roundRect, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        fill: { color: THEME.warnBg },
        line: { color: THEME.warnBorder, width: 1.5 },
        rectRadius: 0.08,
      });
      pptxSlide.addText(
        [
          {
            text: `⚠ ${(block.label || 'FIGYELMEZTETÉS').toUpperCase()}\n`,
            options: { bold: true, fontSize: 11, color: THEME.warnTitle },
          },
          {
            text: block.text || '',
            options: { fontSize: 12, color: THEME.warnText },
          },
        ],
        {
          x: box.x + 0.14,
          y: box.y + 0.08,
          w: box.w - 0.28,
          h: box.h - 0.16,
          fontFace: FONT_FAMILY,
          valign: 'top',
          wrap: true,
        }
      );
      return;
    }

    case 'image': {
      const storagePath = (block.storage_path || '').trim();
      const resolved = storagePath ? prepared.imagesByPath[storagePath] : undefined;
      if (!resolved || !resolved.dataUri.startsWith('data:image/')) {
        throw new SafetyPptxExportError(
          `A PPTX export nem találta az előkészített privát képet: ${storagePath || '(hiányzó útvonal)'}`
        );
      }
      const imgSize = resolvePptxImageSize(block.size);
      const imgAlign = resolvePptxImageAlign(block.align);
      const imgW = box.w * IMAGE_SIZE_WIDTH_RATIO[imgSize];
      const imgX =
        imgAlign === 'left'
          ? box.x
          : imgAlign === 'right'
          ? box.x + box.w - imgW
          : box.x + (box.w - imgW) / 2;

      const captionOffset = block.caption ? 0.28 : 0;
      const imgH = Math.max(0.8, box.h - captionOffset);
      pptxSlide.addImage({
        data: resolved.dataUri,
        x: imgX,
        y: box.y,
        w: imgW,
        h: imgH,
        sizing: {
          type: 'contain',
          w: imgW,
          h: imgH,
        },
        altText: block.alt || block.caption || 'Munkavédelmi ábra',
      });
      if (block.caption) {
        pptxSlide.addText(block.caption, {
          x: imgX,
          y: box.y + imgH + 0.02,
          w: imgW,
          h: 0.24,
          fontFace: FONT_FAMILY,
          fontSize: 10,
          color: THEME.mutedText,
          align: imgAlign,
          wrap: true,
        });
      }
      return;
    }

    case 'rule_ref': {
      pptxSlide.addShape(pptx.ShapeType.roundRect, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        fill: { color: '162738' },
        line: { color: '284B63', width: 1 },
        rectRadius: 0.06,
      });
      const verLabel = block.rule_version ? ` (v${block.rule_version})` : '';
      pptxSlide.addText(
        `Hivatkozott szabály: ${block.rule_title || block.rule_id || '—'}${verLabel}`,
        {
          x: box.x + 0.14,
          y: box.y + 0.06,
          w: box.w - 0.28,
          h: box.h - 0.12,
          fontFace: FONT_FAMILY,
          fontSize: 11,
          bold: true,
          color: THEME.cyan,
          valign: 'middle',
          wrap: true,
        }
      );
      return;
    }

    case 'legal_ref': {
      pptxSlide.addShape(pptx.ShapeType.roundRect, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        fill: { color: THEME.purpleBg },
        line: { color: THEME.purpleBorder, width: 1 },
        rectRadius: 0.08,
      });
      const lines = (block.sources || []).map(
        (s) => `• ${s.name}${s.section ? ` (${s.section})` : ''}${s.status ? ` [${s.status}]` : ''}`
      );
      pptxSlide.addText(
        [
          {
            text: 'JOGSZABÁLYI FORRÁSOK\n',
            options: { bold: true, fontSize: 10, color: THEME.purpleText },
          },
          {
            text: lines.join('\n') || '—',
            options: { fontSize: 11, color: THEME.offWhite },
          },
        ],
        {
          x: box.x + 0.14,
          y: box.y + 0.08,
          w: box.w - 0.28,
          h: box.h - 0.16,
          fontFace: FONT_FAMILY,
          valign: 'top',
          wrap: true,
        }
      );
      return;
    }

    case 'checklist': {
      pptxSlide.addShape(pptx.ShapeType.roundRect, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        fill: { color: THEME.card },
        line: { color: THEME.cyan, width: 1 },
        rectRadius: 0.08,
      });
      const itemsText = (block.items || [])
        .filter(Boolean)
        .map((it) => `☑ ${it}`)
        .join('\n');
      pptxSlide.addText(
        [
          {
            text: `${(block.label || 'ELLENŐRZŐLISTA').toUpperCase()}\n`,
            options: { bold: true, fontSize: 10, color: THEME.cyan },
          },
          {
            text: itemsText || '—',
            options: { fontSize: 11, color: THEME.offWhite },
          },
        ],
        {
          x: box.x + 0.14,
          y: box.y + 0.08,
          w: box.w - 0.28,
          h: box.h - 0.16,
          fontFace: FONT_FAMILY,
          valign: 'top',
          wrap: true,
        }
      );
      return;
    }

    case 'quiz': {
      pptxSlide.addShape(pptx.ShapeType.roundRect, {
        x: box.x,
        y: box.y,
        w: box.w,
        h: box.h,
        fill: { color: THEME.purpleBg },
        line: { color: THEME.purpleText, width: 1.2 },
        rectRadius: 0.08,
      });
      const opts = (block.options || [])
        .map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`)
        .join('\n');
      const parts: PptxGenJS.TextProps[] = [
        {
          text: `? ${block.question || 'Ellenőrző kérdés'}\n`,
          options: { bold: true, fontSize: 12, color: THEME.purpleText },
        },
        {
          text: opts,
          options: { fontSize: 11, color: THEME.offWhite },
        },
      ];
      if (block.explanation) {
        parts.push({
          text: `\nMagyarázat: ${block.explanation}`,
          options: { italic: true, fontSize: 10, color: THEME.mutedText },
        });
      }
      pptxSlide.addText(parts, {
        x: box.x + 0.14,
        y: box.y + 0.08,
        w: box.w - 0.28,
        h: box.h - 0.16,
        fontFace: FONT_FAMILY,
        valign: 'top',
        wrap: true,
      });
      return;
    }

    default: {
      const exhaustiveCheck: never = block;
      throw new SafetyPptxExportError(
        `Ismeretlen diaelem-típus: ${String((exhaustiveCheck as { type?: unknown }).type)}`
      );
    }
  }
}

function renderBlocksColumn(
  pptx: PptxGenJS,
  pptxSlide: PptxGenJS.Slide,
  blocks: SafetySlideBlock[],
  prepared: PreparedSafetyPresentationExport,
  area: { x: number; startY: number; w: number; maxY: number }
): void {
  let y = area.startY;
  const gap = 0.12;
  for (const block of blocks) {
    if (y >= area.maxY - 0.3) break;
    const desiredH = estimateBlockHeight(block);
    const availableH = Math.max(0.4, area.maxY - y);
    const h = Math.min(desiredH, availableH);
    renderBlockToSlide(pptx, pptxSlide, block, prepared, {
      x: area.x,
      y,
      w: area.w,
      h,
    });
    y += h + gap;
  }
}

function renderSingleSlide(
  pptx: PptxGenJS,
  slideData: PreparedSafetyPresentationSlide,
  index: number,
  total: number,
  prepared: PreparedSafetyPresentationExport
): void {
  if (!VALID_LAYOUTS.has(slideData.layoutType)) {
    throw new SafetyPptxExportError(
      `Érvénytelen diaelrendezés az exporthoz: ${String(slideData.layoutType)}`
    );
  }

  const pptxSlide = pptx.addSlide();
  pptxSlide.background = { color: THEME.bg };

  // Header badge & presentation title
  const badgeColor =
    slideData.layoutType === 'hazard_prevention'
      ? THEME.warnBorder
      : slideData.layoutType === 'legal_reference' || slideData.layoutType === 'quiz_check'
      ? THEME.purpleText
      : slideData.layoutType === 'summary'
      ? THEME.emeraldText
      : THEME.cyan;

  pptxSlide.addText(LAYOUT_LABELS[slideData.layoutType], {
    x: 0.5,
    y: 0.22,
    w: 3.4,
    h: 0.28,
    fontFace: FONT_FAMILY,
    fontSize: 9,
    bold: true,
    color: badgeColor,
  });

  pptxSlide.addText(`${prepared.presentation.title} (v${prepared.version})`, {
    x: 4.0,
    y: 0.22,
    w: 5.5,
    h: 0.28,
    fontFace: FONT_FAMILY,
    fontSize: 9,
    color: THEME.mutedText,
    align: 'right',
    wrap: true,
  });

  const blocks = Array.isArray(slideData.blocks) ? slideData.blocks : [];

  if (slideData.layoutType === 'title') {
    pptxSlide.addText(slideData.title || 'Munkavédelmi oktatás', {
      x: 0.8,
      y: 1.25,
      w: 8.4,
      h: 1.2,
      fontFace: FONT_FAMILY,
      fontSize: 30,
      bold: true,
      color: THEME.offWhite,
      align: 'center',
      valign: 'middle',
      wrap: true,
    });

    if (prepared.presentation.target_role_label) {
      pptxSlide.addText(`Célfeladatkör: ${prepared.presentation.target_role_label}`, {
        x: 2.2,
        y: 2.55,
        w: 5.6,
        h: 0.35,
        fontFace: FONT_FAMILY,
        fontSize: 12,
        bold: true,
        color: THEME.purpleText,
        align: 'center',
      });
    }

    renderBlocksColumn(pptx, pptxSlide, blocks, prepared, {
      x: 1.1,
      startY: 3.05,
      w: 7.8,
      maxY: 5.1,
    });
  } else if (slideData.layoutType === 'text_image') {
    pptxSlide.addText(slideData.title, {
      x: 0.5,
      y: 0.62,
      w: 9.0,
      h: 0.55,
      fontFace: FONT_FAMILY,
      fontSize: 22,
      bold: true,
      color: THEME.offWhite,
      wrap: true,
    });

    const imageBlocks = blocks.filter((b) => b.type === 'image');
    const nonImageBlocks = blocks.filter((b) => b.type !== 'image');

    if (imageBlocks.length > 0) {
      renderBlocksColumn(pptx, pptxSlide, nonImageBlocks, prepared, {
        x: 0.5,
        startY: 1.3,
        w: 4.5,
        maxY: 5.1,
      });
      renderBlocksColumn(pptx, pptxSlide, imageBlocks, prepared, {
        x: 5.2,
        startY: 1.3,
        w: 4.3,
        maxY: 5.1,
      });
    } else {
      renderBlocksColumn(pptx, pptxSlide, blocks, prepared, {
        x: 0.5,
        startY: 1.3,
        w: 9.0,
        maxY: 5.1,
      });
    }
  } else {
    // Accent strip for hazard / workflow / ppe / legal / quiz / summary layouts
    const stripColor =
      slideData.layoutType === 'hazard_prevention'
        ? THEME.warnBorder
        : slideData.layoutType === 'legal_reference' || slideData.layoutType === 'quiz_check'
        ? THEME.purpleText
        : slideData.layoutType === 'summary'
        ? THEME.emeraldText
        : THEME.cyan;

    pptxSlide.addShape(pptx.ShapeType.rect, {
      x: 0.5,
      y: 0.62,
      w: 0.08,
      h: 0.52,
      fill: { color: stripColor },
      line: { color: stripColor, width: 0 },
    });

    pptxSlide.addText(slideData.title, {
      x: 0.68,
      y: 0.62,
      w: 8.82,
      h: 0.55,
      fontFace: FONT_FAMILY,
      fontSize: 22,
      bold: true,
      color: THEME.offWhite,
      wrap: true,
    });

    renderBlocksColumn(pptx, pptxSlide, blocks, prepared, {
      x: 0.5,
      startY: 1.3,
      w: 9.0,
      maxY: 5.1,
    });
  }

  // Footer
  pptxSlide.addText('ÉpítőTudás • Munkavédelmi Stúdió', {
    x: 0.5,
    y: 5.22,
    w: 5.0,
    h: 0.25,
    fontFace: FONT_FAMILY,
    fontSize: 8.5,
    color: THEME.mutedText,
  });

  pptxSlide.addText(`Dia ${index + 1} / ${total}`, {
    x: 7.5,
    y: 5.22,
    w: 2.0,
    h: 0.25,
    fontFace: FONT_FAMILY,
    fontSize: 8.5,
    color: THEME.cyan,
    align: 'right',
  });

  // Speaker notes (never rendered on slide canvas)
  if (slideData.speakerNotes && slideData.speakerNotes.trim()) {
    pptxSlide.addNotes(slideData.speakerNotes);
  }
}

/**
 * Generates an editable 16:9 PowerPoint (.pptx) Blob from a prepared presentation export.
 */
export async function generateSafetyPresentationPptx(
  prepared: PreparedSafetyPresentationExport
): Promise<GeneratedPptxResult> {
  if (!prepared || !prepared.presentation) {
    throw new SafetyPptxExportError('Hiányzó prezentációs adat a PPTX exporthoz.');
  }
  if (!Array.isArray(prepared.slides) || prepared.slides.length === 0) {
    throw new SafetyPptxExportError('Üres prezentáció (0 dia) nem exportálható PPTX formátumba.');
  }

  const pptxModule = await import('pptxgenjs');
  const PptxGenConstructor = pptxModule.default;
  const pptx = new PptxGenConstructor();

  pptx.layout = 'LAYOUT_16x9';
  pptx.title = `${prepared.presentation.title} (v${prepared.version})`;
  pptx.subject = `Munkavédelmi Stúdió v${prepared.version}`;
  pptx.author = 'ÉpítőTudás Munkavédelmi Stúdió';

  for (let i = 0; i < prepared.slides.length; i += 1) {
    renderSingleSlide(pptx, prepared.slides[i], i, prepared.slides.length, prepared);
  }

  let output: unknown;
  try {
    output = await pptx.write({ outputType: 'blob' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ismeretlen PPTX generálási hiba.';
    throw new SafetyPptxExportError(`PPTX generálási hiba: ${msg}`);
  }

  if (!(output instanceof Blob) || output.size <= 0) {
    throw new SafetyPptxExportError('A PPTX generátor nem adott vissza érvényes Blob fájlt.');
  }

  return {
    blob: output,
    fileName: buildSafePptxFileName(prepared.presentation.title, prepared.version),
    mimeType: PPTX_MIME_TYPE,
  };
}
