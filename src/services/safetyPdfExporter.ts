import type { jsPDF } from 'jspdf';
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

export const PDF_MIME_TYPE = 'application/pdf';
export const PDF_PAGE_WIDTH = 960;
export const PDF_PAGE_HEIGHT = 540;
export const MIN_PDF_BODY_FONT_SIZE = 14;

export interface GeneratedPdfResult {
  blob: Blob;
  fileName: string;
  mimeType: typeof PDF_MIME_TYPE;
}

export class SafetyPdfExportError extends Error {
  constructor(message = 'A PDF export generálása sikertelen.') {
    super(message);
    this.name = 'SafetyPdfExportError';
  }
}

export class SafetyPdfOverflowError extends SafetyPdfExportError {
  readonly slideNumber: number;
  readonly slideTitle: string;
  readonly elementLabel: string;

  constructor(slideNumber: number, slideTitle: string, elementLabel: string) {
    super(
      `A(z) ${slideNumber}. dia ("${slideTitle}") tartalma nem fér el az oldalon a minimális 14 pt betűmérettel (${elementLabel}).`
    );
    this.name = 'SafetyPdfOverflowError';
    this.slideNumber = slideNumber;
    this.slideTitle = slideTitle;
    this.elementLabel = elementLabel;
  }
}

const FONT_FILE_NAME = 'NotoSans-Regular.ttf';
const FONT_FAMILY_NAME = 'NotoSans';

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

export function buildSafePdfFileName(title: string, version: number): string {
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
  return `${safeBase}-v${safeVer}.pdf`;
}

function uint8ArrayToBase64Safe(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function resolveFontUrl(): string {
  const rawBase =
    (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${normalizedBase}fonts/${FONT_FILE_NAME}`;
}

async function loadAndRegisterNotoSans(doc: jsPDF): Promise<void> {
  const fontUrl = resolveFontUrl();
  let response: Response;
  try {
    response = await fetch(fontUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hálózati hiba';
    throw new SafetyPdfExportError(
      `Nem sikerült betölteni a magyar Unicode betűtípust (${fontUrl}): ${msg}`
    );
  }

  if (!response.ok) {
    throw new SafetyPdfExportError(
      `A NotoSans betűtípus betöltése sikertelen (HTTP ${response.status}): ${fontUrl}`
    );
  }

  const buffer = await response.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength <= 0) {
    throw new SafetyPdfExportError('Üres betűtípusfájl érkezett.');
  }

  const base64Font = uint8ArrayToBase64Safe(bytes);
  try {
    doc.addFileToVFS(FONT_FILE_NAME, base64Font);
    doc.addFont(FONT_FILE_NAME, FONT_FAMILY_NAME, 'normal', undefined, 'Identity-H');
    doc.setFont(FONT_FAMILY_NAME, 'normal');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ismeretlen hiba';
    throw new SafetyPdfExportError(`A NotoSans betűtípus regisztrálása sikertelen: ${msg}`);
  }
}

function mapMimeToJsPdfFormat(mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): 'JPEG' | 'PNG' | 'WEBP' {
  if (mimeType === 'image/jpeg') return 'JPEG';
  if (mimeType === 'image/png') return 'PNG';
  return 'WEBP';
}

const PDF_IMAGE_SIZE_CONFIG: Record<
  SafetySlideImageSize,
  { widthRatio: number; maxHeight: number }
> = {
  medium: { widthRatio: 0.55, maxHeight: 180 },
  large: { widthRatio: 0.78, maxHeight: 240 },
  full: { widthRatio: 1.0, maxHeight: 320 },
};

function resolvePdfImageSize(size: unknown): SafetySlideImageSize {
  if (size === 'medium' || size === 'large' || size === 'full') return size;
  return 'large';
}

function resolvePdfImageAlign(align: unknown): SafetySlideImageAlign {
  if (align === 'left' || align === 'center' || align === 'right') return align;
  return 'center';
}

function getLayoutAccentRgb(layout: SafetySlideLayoutType): [number, number, number] {
  if (layout === 'hazard_prevention') return [245, 158, 11];
  if (layout === 'legal_reference' || layout === 'quiz_check') return [196, 181, 253];
  if (layout === 'summary') return [110, 231, 183];
  return [92, 225, 230];
}

function renderPdfBlock(
  doc: jsPDF,
  block: SafetySlideBlock,
  prepared: PreparedSafetyPresentationExport,
  slideNumber: number,
  slideTitle: string,
  box: { x: number; y: number; w: number; maxY: number }
): number {
  doc.setFont(FONT_FAMILY_NAME, 'normal');
  const lineHeight = 19;
  const paddingX = 16;
  const paddingY = 14;
  const innerW = box.w - paddingX * 2;

  const ensureFits = (neededHeight: number, label: string) => {
    if (box.y + neededHeight > box.maxY) {
      throw new SafetyPdfOverflowError(slideNumber, slideTitle, label);
    }
  };

  switch (block.type) {
    case 'text': {
      doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
      const headerText = block.label ? `${block.label.toUpperCase()}` : '';
      const bodyLines = doc.splitTextToSize(block.text || '—', innerW) as string[];
      const headerH = headerText ? 20 : 0;
      const totalH = paddingY * 2 + headerH + bodyLines.length * lineHeight;
      ensureFits(totalH, block.label || 'Szövegblokk');

      doc.setFillColor(22, 32, 51);
      doc.setDrawColor(43, 63, 107);
      doc.roundedRect(box.x, box.y, box.w, totalH, 8, 8, 'FD');

      let cursorY = box.y + paddingY + 11;
      if (headerText) {
        doc.setTextColor(147, 197, 253);
        doc.text(headerText, box.x + paddingX, cursorY);
        cursorY += headerH;
      }
      doc.setTextColor(248, 250, 252);
      doc.text(bodyLines, box.x + paddingX, cursorY);
      return box.y + totalH;
    }

    case 'warning': {
      doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
      const headerText = `FIGYELEM: ${(block.label || 'Figyelmeztetés').toUpperCase()}`;
      const bodyLines = doc.splitTextToSize(block.text || '—', innerW) as string[];
      const totalH = paddingY * 2 + 22 + bodyLines.length * lineHeight;
      ensureFits(totalH, block.label || 'Figyelmeztető blokk');

      doc.setFillColor(69, 26, 3);
      doc.setDrawColor(245, 158, 11);
      doc.roundedRect(box.x, box.y, box.w, totalH, 8, 8, 'FD');

      doc.setTextColor(252, 211, 77);
      doc.text(headerText, box.x + paddingX, box.y + paddingY + 11);

      doc.setTextColor(254, 243, 199);
      doc.text(bodyLines, box.x + paddingX, box.y + paddingY + 33);
      return box.y + totalH;
    }

    case 'image': {
      const storagePath = (block.storage_path || '').trim();
      const resolved = storagePath ? prepared.imagesByPath[storagePath] : undefined;
      if (!resolved || !resolved.dataUri.startsWith('data:image/')) {
        throw new SafetyPdfExportError(
          `A PDF export nem találta az előkészített privát képet: ${storagePath || '(hiányzó útvonal)'}`
        );
      }

      const imgSize = resolvePdfImageSize(block.size);
      const imgAlign = resolvePdfImageAlign(block.align);
      const sizeCfg = PDF_IMAGE_SIZE_CONFIG[imgSize];

      const captionH = block.caption ? 24 : 0;
      const maxImgW = box.w * sizeCfg.widthRatio;
      const maxImgH = Math.min(sizeCfg.maxHeight, box.maxY - box.y - captionH - 16);
      if (maxImgH < 60) {
        throw new SafetyPdfOverflowError(slideNumber, slideTitle, block.caption || 'Képblokk');
      }

      let drawW = maxImgW;
      let drawH = maxImgH;
      try {
        const props = doc.getImageProperties(resolved.dataUri);
        if (props && props.width > 0 && props.height > 0) {
          const scale = Math.min(maxImgW / props.width, maxImgH / props.height);
          drawW = props.width * scale;
          drawH = props.height * scale;
        }
      } catch {
        // Fallback to proportional box if mock or env omits dimensions
      }

      const totalH = drawH + captionH + 16;
      ensureFits(totalH, block.caption || 'Képblokk');

      const imgX =
        imgAlign === 'left'
          ? box.x
          : imgAlign === 'right'
          ? box.x + box.w - drawW
          : box.x + (box.w - drawW) / 2;
      const imgY = box.y + 8;
      const imgFormat = mapMimeToJsPdfFormat(resolved.mimeType);
      doc.addImage(resolved.dataUri, imgFormat, imgX, imgY, drawW, drawH);

      if (block.caption) {
        doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
        doc.setTextColor(203, 213, 225);
        const captionX =
          imgAlign === 'left'
            ? imgX
            : imgAlign === 'right'
            ? imgX + drawW
            : imgX + drawW / 2;
        doc.text(block.caption, captionX, imgY + drawH + 16, { align: imgAlign });
      }
      return box.y + totalH;
    }

    case 'rule_ref': {
      doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
      const verLabel = block.rule_version ? ` (v${block.rule_version})` : '';
      const txt = `Hivatkozott szabály: ${block.rule_title || block.rule_id || '—'}${verLabel}`;
      const lines = doc.splitTextToSize(txt, innerW) as string[];
      const totalH = paddingY * 2 + lines.length * lineHeight;
      ensureFits(totalH, 'Szabályhivatkozás');

      doc.setFillColor(22, 39, 56);
      doc.setDrawColor(40, 75, 99);
      doc.roundedRect(box.x, box.y, box.w, totalH, 6, 6, 'FD');

      doc.setTextColor(92, 225, 230);
      doc.text(lines, box.x + paddingX, box.y + paddingY + 12);
      return box.y + totalH;
    }

    case 'legal_ref': {
      doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
      const srcLines: string[] = [];
      for (const s of block.sources || []) {
        const rawLine = `• ${s.name}${s.section ? ` (${s.section})` : ''}${s.status ? ` [${s.status}]` : ''}`;
        const wrapped = doc.splitTextToSize(rawLine, innerW) as string[];
        srcLines.push(...wrapped);
      }
      if (srcLines.length === 0) srcLines.push('—');
      const totalH = paddingY * 2 + 22 + srcLines.length * lineHeight;
      ensureFits(totalH, 'Jogszabályi hivatkozás');

      doc.setFillColor(34, 25, 51);
      doc.setDrawColor(76, 55, 117);
      doc.roundedRect(box.x, box.y, box.w, totalH, 8, 8, 'FD');

      doc.setTextColor(196, 181, 253);
      doc.text('JOGSZABÁLYI FORRÁSOK', box.x + paddingX, box.y + paddingY + 11);

      doc.setTextColor(248, 250, 252);
      doc.text(srcLines, box.x + paddingX, box.y + paddingY + 33);
      return box.y + totalH;
    }

    case 'checklist': {
      doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
      const itemLines: string[] = [];
      for (const it of (block.items || []).filter(Boolean)) {
        const wrapped = doc.splitTextToSize(`• ${it}`, innerW) as string[];
        itemLines.push(...wrapped);
      }
      if (itemLines.length === 0) itemLines.push('—');
      const totalH = paddingY * 2 + 22 + itemLines.length * lineHeight;
      ensureFits(totalH, block.label || 'Ellenőrzőlista');

      doc.setFillColor(22, 32, 51);
      doc.setDrawColor(92, 225, 230);
      doc.roundedRect(box.x, box.y, box.w, totalH, 8, 8, 'FD');

      doc.setTextColor(92, 225, 230);
      doc.text(
        (block.label || 'ELLENŐRZŐLISTA').toUpperCase(),
        box.x + paddingX,
        box.y + paddingY + 11
      );

      doc.setTextColor(248, 250, 252);
      doc.text(itemLines, box.x + paddingX, box.y + paddingY + 33);
      return box.y + totalH;
    }

    case 'quiz': {
      doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
      const qLines = doc.splitTextToSize(`? ${block.question || 'Ellenőrző kérdés'}`, innerW) as string[];
      const optLines: string[] = [];
      (block.options || []).forEach((opt, i) => {
        const wrapped = doc.splitTextToSize(`${String.fromCharCode(65 + i)}. ${opt}`, innerW) as string[];
        optLines.push(...wrapped);
      });
      const expLines = block.explanation
        ? (doc.splitTextToSize(`Magyarázat: ${block.explanation}`, innerW) as string[])
        : [];
      const allLinesCount = qLines.length + optLines.length + expLines.length;
      const totalH = paddingY * 2 + allLinesCount * lineHeight + 10;
      ensureFits(totalH, 'Kvíz kérdés');

      doc.setFillColor(34, 25, 51);
      doc.setDrawColor(196, 181, 253);
      doc.roundedRect(box.x, box.y, box.w, totalH, 8, 8, 'FD');

      let cursorY = box.y + paddingY + 12;
      doc.setTextColor(196, 181, 253);
      doc.text(qLines, box.x + paddingX, cursorY);
      cursorY += qLines.length * lineHeight + 4;

      if (optLines.length > 0) {
        doc.setTextColor(248, 250, 252);
        doc.text(optLines, box.x + paddingX, cursorY);
        cursorY += optLines.length * lineHeight + 4;
      }

      if (expLines.length > 0) {
        doc.setTextColor(203, 213, 225);
        doc.text(expLines, box.x + paddingX, cursorY);
      }

      return box.y + totalH;
    }

    default: {
      const exhaustiveCheck: never = block;
      throw new SafetyPdfExportError(
        `Ismeretlen diaelem-típus: ${String((exhaustiveCheck as { type?: unknown }).type)}`
      );
    }
  }
}

function renderPdfColumn(
  doc: jsPDF,
  blocks: SafetySlideBlock[],
  prepared: PreparedSafetyPresentationExport,
  slideNumber: number,
  slideTitle: string,
  area: { x: number; startY: number; w: number; maxY: number }
): void {
  let y = area.startY;
  const gap = 14;
  for (const block of blocks) {
    const nextY = renderPdfBlock(doc, block, prepared, slideNumber, slideTitle, {
      x: area.x,
      y,
      w: area.w,
      maxY: area.maxY,
    });
    y = nextY + gap;
  }
}

function renderPdfSlidePage(
  doc: jsPDF,
  slideData: PreparedSafetyPresentationSlide,
  index: number,
  total: number,
  prepared: PreparedSafetyPresentationExport
): void {
  if (!VALID_LAYOUTS.has(slideData.layoutType)) {
    throw new SafetyPdfExportError(
      `Érvénytelen diaelrendezés a PDF exporthoz: ${String(slideData.layoutType)}`
    );
  }

  if (index > 0) {
    doc.addPage([PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT], 'landscape');
  }

  doc.setFont(FONT_FAMILY_NAME, 'normal');

  // Deep navy background
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT, 'F');

  const accentRgb = getLayoutAccentRgb(slideData.layoutType);
  const marginX = 48;
  const slideNumber = index + 1;

  // Header
  doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
  doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.text(LAYOUT_LABELS[slideData.layoutType], marginX, 34);

  doc.setTextColor(203, 213, 225);
  doc.text(
    `${prepared.presentation.title} (v${prepared.version})`,
    PDF_PAGE_WIDTH - marginX,
    34,
    { align: 'right' }
  );

  const blocks = Array.isArray(slideData.blocks) ? slideData.blocks : [];
  const maxContentY = 492;

  if (slideData.layoutType === 'title') {
    doc.setFontSize(30);
    doc.setTextColor(248, 250, 252);
    const titleLines = doc.splitTextToSize(slideData.title || 'Munkavédelmi oktatás', 760) as string[];
    doc.text(titleLines, PDF_PAGE_WIDTH / 2, 145, { align: 'center' });

    let nextY = 145 + titleLines.length * 36 + 10;
    if (prepared.presentation.target_role_label) {
      doc.setFontSize(16);
      doc.setTextColor(196, 181, 253);
      doc.text(
        `Célfeladatkör: ${prepared.presentation.target_role_label}`,
        PDF_PAGE_WIDTH / 2,
        nextY,
        { align: 'center' }
      );
      nextY += 34;
    }

    renderPdfColumn(doc, blocks, prepared, slideNumber, slideData.title, {
      x: 96,
      startY: nextY,
      w: PDF_PAGE_WIDTH - 192,
      maxY: maxContentY,
    });
  } else if (slideData.layoutType === 'text_image') {
    doc.setFontSize(22);
    doc.setTextColor(248, 250, 252);
    const titleLines = doc.splitTextToSize(slideData.title, PDF_PAGE_WIDTH - marginX * 2) as string[];
    doc.text(titleLines, marginX, 74);

    const startY = 74 + titleLines.length * 26 + 12;
    const imageBlocks = blocks.filter((b) => b.type === 'image');
    const nonImageBlocks = blocks.filter((b) => b.type !== 'image');

    if (imageBlocks.length > 0) {
      renderPdfColumn(doc, nonImageBlocks, prepared, slideNumber, slideData.title, {
        x: marginX,
        startY,
        w: 420,
        maxY: maxContentY,
      });
      renderPdfColumn(doc, imageBlocks, prepared, slideNumber, slideData.title, {
        x: marginX + 444,
        startY,
        w: 420,
        maxY: maxContentY,
      });
    } else {
      renderPdfColumn(doc, blocks, prepared, slideNumber, slideData.title, {
        x: marginX,
        startY,
        w: PDF_PAGE_WIDTH - marginX * 2,
        maxY: maxContentY,
      });
    }
  } else {
    doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.rect(marginX, 56, 6, 28, 'F');

    doc.setFontSize(22);
    doc.setTextColor(248, 250, 252);
    const titleLines = doc.splitTextToSize(slideData.title, PDF_PAGE_WIDTH - marginX * 2 - 18) as string[];
    doc.text(titleLines, marginX + 16, 76);

    const startY = 76 + titleLines.length * 26 + 12;
    renderPdfColumn(doc, blocks, prepared, slideNumber, slideData.title, {
      x: marginX,
      startY,
      w: PDF_PAGE_WIDTH - marginX * 2,
      maxY: maxContentY,
    });
  }

  // Footer
  doc.setFontSize(MIN_PDF_BODY_FONT_SIZE);
  doc.setTextColor(203, 213, 225);
  doc.text('ÉpítőTudás • Munkavédelmi Stúdió', marginX, 520);

  doc.setTextColor(92, 225, 230);
  doc.text(`Dia ${slideNumber} / ${total}`, PDF_PAGE_WIDTH - marginX, 520, { align: 'right' });
}

/**
 * Generates a 16:9 landscape printable PDF Blob with embedded NotoSans Unicode font
 * from a prepared presentation export.
 */
export async function generateSafetyPresentationPdf(
  prepared: PreparedSafetyPresentationExport
): Promise<GeneratedPdfResult> {
  if (!prepared || !prepared.presentation) {
    throw new SafetyPdfExportError('Hiányzó prezentációs adat a PDF exporthoz.');
  }
  if (!Array.isArray(prepared.slides) || prepared.slides.length === 0) {
    throw new SafetyPdfExportError('Üres prezentáció (0 dia) nem exportálható PDF formátumba.');
  }

  const jspdfModule = await import('jspdf');
  const JsPdfConstructor = jspdfModule.jsPDF;
  const doc = new JsPdfConstructor({
    orientation: 'landscape',
    unit: 'pt',
    format: [PDF_PAGE_WIDTH, PDF_PAGE_HEIGHT],
  });

  await loadAndRegisterNotoSans(doc);

  doc.setProperties({
    title: `${prepared.presentation.title} (v${prepared.version})`,
    subject: `Munkavédelmi Stúdió v${prepared.version}`,
    creator: 'ÉpítőTudás Munkavédelmi Stúdió',
  });

  for (let i = 0; i < prepared.slides.length; i += 1) {
    renderPdfSlidePage(doc, prepared.slides[i], i, prepared.slides.length, prepared);
  }

  let output: unknown;
  try {
    output = doc.output('blob');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ismeretlen PDF generálási hiba.';
    throw new SafetyPdfExportError(`PDF generálási hiba: ${msg}`);
  }

  if (!(output instanceof Blob) || output.size <= 0) {
    throw new SafetyPdfExportError('A PDF generátor nem adott vissza érvényes Blob fájlt.');
  }

  return {
    blob: output,
    fileName: buildSafePdfFileName(prepared.presentation.title, prepared.version),
    mimeType: PDF_MIME_TYPE,
  };
}

export type TrainingAttendanceStatusValue = 'invited' | 'present' | 'absent' | 'excused';
export type TrainingAttendancePdfMode = 'digital_summary' | 'paper_signature' | 'all';
export type TrainingAttendeeGroupType = 'registered_only' | 'mixed' | 'external_only' | 'empty';

export interface AttendanceSheetPdfAttendee {
  fullName: string;
  jobTitle?: string | null;
  attendanceStatus: TrainingAttendanceStatusValue;
  userId?: string | null;
  verificationMethod?: 'manual' | 'qr_token' | null;
  recordedAt?: string | null;
}

export interface GenerateTrainingAttendanceSheetPdfInput {
  eventTitle: string;
  partnerName: string;
  location?: string | null;
  eventDateText: string;
  trainerName: string;
  presentationTitle: string;
  presentationVersion: number;
  attendees: AttendanceSheetPdfAttendee[];
  mode?: TrainingAttendancePdfMode;
}

export function classifyTrainingAttendeeGroup(
  attendees: Array<{ userId?: string | null; user_id?: string | null }>
): TrainingAttendeeGroupType {
  if (!attendees || attendees.length === 0) return 'empty';
  let hasRegistered = false;
  let hasExternal = false;
  for (const att of attendees) {
    const uid = att.userId ?? att.user_id ?? null;
    if (uid) {
      hasRegistered = true;
    } else {
      hasExternal = true;
    }
    if (hasRegistered && hasExternal) return 'mixed';
  }
  return hasRegistered ? 'registered_only' : 'external_only';
}

export function areAllRegisteredAttendeesVerified(
  attendees: Array<{
    userId?: string | null;
    user_id?: string | null;
    attendanceStatus?: TrainingAttendanceStatusValue;
    attendance_status?: TrainingAttendanceStatusValue;
    verificationMethod?: 'manual' | 'qr_token' | null;
    verification_method?: 'manual' | 'qr_token' | null;
  }>
): boolean {
  const registered = (attendees || []).filter((att) => Boolean(att.userId ?? att.user_id));
  if (registered.length === 0) return false;
  let hasPresent = false;
  for (const att of registered) {
    const status = att.attendanceStatus ?? att.attendance_status;
    if (!status || status === 'invited') return false;
    if (status === 'present') {
      const method = att.verificationMethod ?? att.verification_method ?? null;
      if (method !== 'qr_token') return false;
      hasPresent = true;
    }
  }
  return hasPresent;
}

const VERIFICATION_METHOD_PDF_LABELS: Record<string, string> = {
  qr_token: 'Digitális QR',
  manual: 'Kézi rögzítés',
};

function formatPdfRecordedAt(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '—';
  return parsed.toLocaleString('hu-HU', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const ATTENDANCE_STATUS_PDF_LABELS: Record<TrainingAttendanceStatusValue, string> = {
  invited: 'Meghívott',
  present: 'Jelen volt',
  absent: 'Hiányzott',
  excused: 'Igazoltan távol',
};

function buildAttendanceSheetFileName(eventTitle: string): string {
  const base = buildSafePdfFileName(eventTitle || 'oktatasi-esemeny', 1).replace(/-v1\.pdf$/i, '');
  return `jelenleti-iv-${base}.pdf`;
}

/**
 * Generates a printable A4 portrait attendance sheet PDF using NotoSans UTF-8.
 * Never alters attendee statuses or marks anyone signed automatically.
 */
export async function generateTrainingAttendanceSheetPdf(
  input: GenerateTrainingAttendanceSheetPdfInput
): Promise<GeneratedPdfResult> {
  if (!input?.eventTitle?.trim()) {
    throw new SafetyPdfExportError('Hiányzik az oktatási esemény címe a jelenléti ívhez.');
  }

  const jspdfModule = await import('jspdf');
  const JsPdfConstructor = jspdfModule.jsPDF;
  const A4_W = 595.28;
  const A4_H = 841.89;
  const MARGIN = 36;
  const CONTENT_W = A4_W - MARGIN * 2;
  const FOOTER_Y = A4_H - 28;
  const MAX_CONTENT_Y = FOOTER_Y - 18;

  const doc = new JsPdfConstructor({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  await loadAndRegisterNotoSans(doc);

  const mode: TrainingAttendancePdfMode = input.mode ?? 'all';
  const isDigitalMode = mode === 'digital_summary';
  const effectiveAttendees =
    mode === 'paper_signature'
      ? input.attendees.filter((att) => !att.userId)
      : input.attendees;

  const docTitleLabel =
    mode === 'digital_summary'
      ? 'DIGITÁLIS JELENLÉTI IGAZOLÁS'
      : mode === 'paper_signature'
      ? 'ALÁÍRÁSI JELENLÉTI ÍV (KÜLSŐ RÉSZTVEVŐK)'
      : 'OKTATÁSI JELENLÉTI ÍV';

  const continuationHeaderLabel =
    mode === 'digital_summary'
      ? 'ÉpítőTudás • Digitális jelenléti igazolás'
      : mode === 'paper_signature'
      ? 'ÉpítőTudás • Aláírási jelenléti ív (külső résztvevők)'
      : 'ÉpítőTudás • Munkavédelmi oktatási jelenléti ív';

  doc.setProperties({
    title: `${docTitleLabel} – ${input.eventTitle}`,
    subject: 'Munkavédelmi oktatási jelenléti ív',
    creator: 'ÉpítőTudás',
  });

  const digitalColW = {
    num: 24,
    name: 118,
    job: 76,
    status: 66,
    method: 118,
    signOrTime: CONTENT_W - 24 - 118 - 76 - 66 - 118,
  };

  const paperColW = {
    num: 28,
    name: 158,
    job: 122,
    status: 100,
    sign: CONTENT_W - 28 - 158 - 122 - 100,
  };

  const drawTableHeader = (startY: number): number => {
    const h = 24;
    doc.setFillColor(30, 58, 138);
    doc.rect(MARGIN, startY, CONTENT_W, h, 'F');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);

    let cx = MARGIN;
    if (isDigitalMode) {
      doc.text('#', cx + 6, startY + 15);
      cx += digitalColW.num;
      doc.text('Résztvevő teljes neve', cx + 6, startY + 15);
      cx += digitalColW.name;
      doc.text('Munkakör', cx + 6, startY + 15);
      cx += digitalColW.job;
      doc.text('Jelenlét', cx + 6, startY + 15);
      cx += digitalColW.status;
      doc.text('Igazolás módja', cx + 6, startY + 15);
      cx += digitalColW.method;
      doc.text('Aláírás / Időpont', cx + 6, startY + 15);
    } else {
      doc.text('#', cx + 6, startY + 15);
      cx += paperColW.num;
      doc.text('Résztvevő teljes neve', cx + 6, startY + 15);
      cx += paperColW.name;
      doc.text('Munkakör', cx + 6, startY + 15);
      cx += paperColW.job;
      doc.text('Jelenléti állapot', cx + 6, startY + 15);
      cx += paperColW.status;
      doc.text('Aláírás', cx + 6, startY + 15);
    }

    return startY + h;
  };

  const drawContinuationHeader = (): number => {
    doc.setFillColor(15, 23, 42);
    doc.rect(MARGIN, MARGIN, CONTENT_W, 24, 'F');
    doc.setFillColor(92, 225, 230);
    doc.rect(MARGIN, MARGIN + 24, CONTENT_W, 2, 'F');
    doc.setFontSize(9);
    doc.setTextColor(248, 250, 252);
    doc.text(continuationHeaderLabel, MARGIN + 8, MARGIN + 15.5);

    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    const titleLines = doc.splitTextToSize(input.eventTitle, CONTENT_W);
    doc.text(titleLines[0] || input.eventTitle, MARGIN, MARGIN + 38);

    return drawTableHeader(MARGIN + 48);
  };

  // Page 1 header & metadata block
  doc.setFillColor(15, 23, 42);
  doc.rect(MARGIN, MARGIN, CONTENT_W, 48, 'F');
  doc.setFillColor(92, 225, 230);
  doc.rect(MARGIN, MARGIN + 48, CONTENT_W, 3, 'F');

  doc.setFontSize(9);
  doc.setTextColor(92, 225, 230);
  doc.text('ÉPÍTŐTUDÁS • MUNKAVÉDELMI STÚDIÓ', MARGIN + 12, MARGIN + 18);
  doc.setFontSize(14);
  doc.setTextColor(248, 250, 252);
  doc.text(docTitleLabel, MARGIN + 12, MARGIN + 38);

  let y = MARGIN + 66;
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  const titleWrapped = doc.splitTextToSize(input.eventTitle, CONTENT_W);
  doc.text(titleWrapped, MARGIN, y);
  y += titleWrapped.length * 15 + 6;

  const metaRows: Array<[string, string]> = [
    ['Partnercég:', input.partnerName || '—'],
    ['Helyszín:', input.location?.trim() || 'Nincs megadva'],
    ['Időpont:', input.eventDateText || '—'],
    ['Oktató neve:', input.trainerName || '—'],
    [
      'Prezentáció:',
      `${input.presentationTitle || 'Rögzített prezentáció'} (v${input.presentationVersion})`,
    ],
  ];

  const metaStartY = y;
  const lineH = 15;
  const metaBoxH = metaRows.length * lineH + 14;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(MARGIN, metaStartY, CONTENT_W, metaBoxH, 'FD');

  let my = metaStartY + 15;
  for (const [label, value] of metaRows) {
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(label, MARGIN + 10, my);
    doc.setTextColor(15, 23, 42);
    const valLines = doc.splitTextToSize(value, CONTENT_W - 110);
    doc.text(valLines[0] || '—', MARGIN + 95, my);
    my += lineH;
  }

  const presentAttendees = effectiveAttendees.filter(
    (att) => att.attendanceStatus === 'present'
  );
  const nonPresentAttendees = effectiveAttendees.filter(
    (att) => att.attendanceStatus !== 'present'
  );

  const drawSectionBanner = (title: string, isAbsent: boolean) => {
    if (y + 48 > MAX_CONTENT_Y) {
      doc.addPage('a4', 'portrait');
      y = drawContinuationHeader();
    }
    doc.setFillColor(isAbsent ? 254 : 241, isAbsent ? 242 : 245, isAbsent ? 242 : 249);
    doc.setDrawColor(isAbsent ? 252 : 203, isAbsent ? 165 : 213, isAbsent ? 165 : 225);
    doc.rect(MARGIN, y, CONTENT_W, 20, 'FD');
    doc.setFontSize(8.5);
    doc.setTextColor(isAbsent ? 153 : 15, isAbsent ? 27 : 23, isAbsent ? 27 : 42);
    doc.text(title, MARGIN + 8, y + 13);
    y += 22;
    y = drawTableHeader(y);
  };

  const getDigitalMethodLabel = (att: AttendanceSheetPdfAttendee): string => {
    if (att.userId) {
      if (att.attendanceStatus !== 'present') return '—';
      return VERIFICATION_METHOD_PDF_LABELS[att.verificationMethod ?? ''] || '—';
    }
    if (att.attendanceStatus === 'present') {
      return 'Papíron, saját kezű aláírással igazolta';
    }
    return '—';
  };

  const renderAttendeeRows = (rows: AttendanceSheetPdfAttendee[], isAbsentSection: boolean) => {
    for (let i = 0; i < rows.length; i += 1) {
      const att = rows[i];
      const nameColWidth = isDigitalMode ? digitalColW.name : paperColW.name;
      const jobColWidth = isDigitalMode ? digitalColW.job : paperColW.job;
      const nameLines = doc.splitTextToSize(att.fullName || '—', nameColWidth - 12);
      const jobLines = doc.splitTextToSize(att.jobTitle?.trim() || '—', jobColWidth - 12);
      const methodLines = isDigitalMode
        ? doc.splitTextToSize(getDigitalMethodLabel(att), digitalColW.method - 10)
        : [];
      const maxLines = Math.max(nameLines.length, jobLines.length, methodLines.length, 1);
      const rowH = Math.max(28, maxLines * 12 + 12);

      if (y + rowH > MAX_CONTENT_Y) {
        doc.addPage('a4', 'portrait');
        y = drawContinuationHeader();
      }

      if (i % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(MARGIN, y, CONTENT_W, rowH, 'F');
      }

      doc.setDrawColor(203, 213, 225);
      doc.rect(MARGIN, y, CONTENT_W, rowH, 'D');

      if (isDigitalMode) {
        let cx = MARGIN + digitalColW.num;
        doc.line(cx, y, cx, y + rowH);
        cx += digitalColW.name;
        doc.line(cx, y, cx, y + rowH);
        cx += digitalColW.job;
        doc.line(cx, y, cx, y + rowH);
        cx += digitalColW.status;
        doc.line(cx, y, cx, y + rowH);
        cx += digitalColW.method;
        doc.line(cx, y, cx, y + rowH);

        const statusLabel =
          ATTENDANCE_STATUS_PDF_LABELS[att.attendanceStatus] || att.attendanceStatus;

        doc.setFontSize(8);
        doc.setTextColor(15, 23, 42);
        doc.text(`${i + 1}.`, MARGIN + 6, y + 16);
        doc.text(nameLines, MARGIN + digitalColW.num + 6, y + 16);
        doc.setTextColor(71, 85, 105);
        doc.text(jobLines, MARGIN + digitalColW.num + digitalColW.name + 6, y + 16);
        doc.setTextColor(isAbsentSection ? 153 : 15, isAbsentSection ? 27 : 23, isAbsentSection ? 27 : 42);
        doc.text(
          statusLabel,
          MARGIN + digitalColW.num + digitalColW.name + digitalColW.job + 6,
          y + 16
        );
        doc.setTextColor(71, 85, 105);
        doc.text(
          methodLines,
          MARGIN + digitalColW.num + digitalColW.name + digitalColW.job + digitalColW.status + 5,
          y + 16
        );

        const signX =
          MARGIN +
          digitalColW.num +
          digitalColW.name +
          digitalColW.job +
          digitalColW.status +
          digitalColW.method +
          6;
        if (att.userId) {
          doc.text(formatPdfRecordedAt(att.recordedAt), signX, y + 16);
        } else if (isAbsentSection || att.attendanceStatus !== 'present') {
          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(`Nem ír alá (${statusLabel})`, signX, y + 16);
        }
        // Present external attendees leave the signature box blank for optional handwritten signature.
      } else {
        let cx = MARGIN + paperColW.num;
        doc.line(cx, y, cx, y + rowH);
        cx += paperColW.name;
        doc.line(cx, y, cx, y + rowH);
        cx += paperColW.job;
        doc.line(cx, y, cx, y + rowH);
        cx += paperColW.status;
        doc.line(cx, y, cx, y + rowH);

        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);
        doc.text(`${i + 1}.`, MARGIN + 6, y + 16);
        doc.text(nameLines, MARGIN + paperColW.num + 6, y + 16);
        doc.setTextColor(71, 85, 105);
        doc.text(jobLines, MARGIN + paperColW.num + paperColW.name + 6, y + 16);
        doc.setTextColor(isAbsentSection ? 153 : 15, isAbsentSection ? 27 : 23, isAbsentSection ? 27 : 42);
        const statusLabel =
          ATTENDANCE_STATUS_PDF_LABELS[att.attendanceStatus] || att.attendanceStatus;
        doc.text(
          statusLabel,
          MARGIN + paperColW.num + paperColW.name + paperColW.job + 6,
          y + 16
        );
        if (isAbsentSection) {
          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(
            `Nem ír alá (${statusLabel})`,
            MARGIN + paperColW.num + paperColW.name + paperColW.job + paperColW.status + 6,
            y + 16
          );
        }
        // Present attendees leave signature column blank for handwritten signature.
      }

      y += rowH;
    }
  };

  y = metaStartY + metaBoxH + 14;

  if (effectiveAttendees.length === 0) {
    y = drawTableHeader(y);
    doc.setDrawColor(203, 213, 225);
    doc.rect(MARGIN, y, CONTENT_W, 28, 'D');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    const emptyMsg =
      mode === 'digital_summary'
        ? 'Nincs regisztrált résztvevő ehhez az oktatási eseményhez.'
        : mode === 'paper_signature'
        ? 'Nincs külső résztvevő ehhez az oktatási eseményhez.'
        : 'Nincs rögzített résztvevő ehhez az oktatási eseményhez.';
    doc.text(emptyMsg, MARGIN + 10, y + 17);
  } else {
    if (presentAttendees.length > 0) {
      drawSectionBanner(`Jelenlévők (${presentAttendees.length})`, false);
      renderAttendeeRows(presentAttendees, false);
    }
    if (nonPresentAttendees.length > 0) {
      if (presentAttendees.length > 0) {
        y += 10;
      }
      drawSectionBanner(`Hiányzók / távol lévők (${nonPresentAttendees.length})`, true);
      renderAttendeeRows(nonPresentAttendees, true);
    }
  }

  // Page numbering & generation footer on every page
  const totalPages = doc.getNumberOfPages();
  const generatedAtText = new Date().toLocaleString('hu-HU');
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.line(MARGIN, FOOTER_Y - 10, MARGIN + CONTENT_W, FOOTER_Y - 10);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`ÉpítőTudás jelenléti ív • Generálva: ${generatedAtText}`, MARGIN, FOOTER_Y);
    doc.text(`${p} / ${totalPages}. oldal`, MARGIN + CONTENT_W, FOOTER_Y, { align: 'right' });
  }

  let output: unknown;
  try {
    output = doc.output('blob');
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ismeretlen PDF generálási hiba.';
    throw new SafetyPdfExportError(`Jelenléti ív PDF generálási hiba: ${msg}`);
  }

  if (!(output instanceof Blob) || output.size <= 0) {
    throw new SafetyPdfExportError('A PDF generátor nem adott vissza érvényes Blob fájlt.');
  }

  const baseFileName = buildAttendanceSheetFileName(input.eventTitle);
  const fileName =
    mode === 'digital_summary'
      ? baseFileName.replace(/\.pdf$/i, '-digitalis.pdf')
      : mode === 'paper_signature'
      ? baseFileName.replace(/\.pdf$/i, '-alairasi-iv.pdf')
      : baseFileName;

  return {
    blob: output,
    fileName,
    mimeType: PDF_MIME_TYPE,
  };
}
