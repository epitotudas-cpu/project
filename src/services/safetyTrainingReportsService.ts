import { supabase } from '../lib/supabase';
import { getSafetyTrainingDocumentUrl } from './safetyTrainingDocumentsService';

export type SafetyTrainingReportScope = 'auto' | 'partner' | 'expert';
export type SafetyTrainingReportAttendanceStatus = 'invited' | 'present' | 'absent' | 'excused';
export type SafetyTrainingReportVerificationMethod = 'qr_token' | 'manual' | null;
export type SafetyTrainingReportDocumentType =
  | 'attendance_sheet_pdf'
  | 'signed_attendance_scan'
  | 'supporting_doc';

export interface SafetyTrainingReportDocument {
  id: string;
  documentType: SafetyTrainingReportDocumentType | string;
  originalFilename: string;
  deleteStatus: 'active' | 'deleted';
  deletedAt: string | null;
  createdAt: string | null;
}

export interface SafetyTrainingReportRow {
  attendeeId: string;
  eventId: string;
  eventTitle: string;
  eventDate: string | null;
  scheduledAt: string | null;
  heldAt: string | null;
  eventStatus: string;
  partnerId: string;
  partnerName: string;
  fullName: string;
  jobTitle: string | null;
  isRegistered: boolean;
  attendanceStatus: SafetyTrainingReportAttendanceStatus | string;
  verificationMethod: SafetyTrainingReportVerificationMethod | string | null;
  recordedAt: string | null;
  documents: SafetyTrainingReportDocument[];
}

interface RawReportDocument {
  id?: unknown;
  document_type?: unknown;
  original_filename?: unknown;
  delete_status?: unknown;
  deleted_at?: unknown;
  created_at?: unknown;
}

interface RawReportRow {
  attendee_id?: unknown;
  event_id?: unknown;
  event_title?: unknown;
  event_date?: unknown;
  scheduled_at?: unknown;
  held_at?: unknown;
  event_status?: unknown;
  partner_id?: unknown;
  partner_name?: unknown;
  full_name?: unknown;
  job_title?: unknown;
  is_registered?: unknown;
  attendance_status?: unknown;
  verification_method?: unknown;
  recorded_at?: unknown;
  documents?: unknown;
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNullableString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function normalizeDocuments(rawDocs: unknown): SafetyTrainingReportDocument[] {
  let parsed: unknown = rawDocs;
  if (typeof rawDocs === 'string') {
    try {
      parsed = JSON.parse(rawDocs);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];

  return parsed
    .filter((item): item is RawReportDocument => Boolean(item && typeof item === 'object'))
    .map((doc) => ({
      id: asString(doc.id),
      documentType: asString(doc.document_type, 'supporting_doc'),
      originalFilename: asString(doc.original_filename, 'dokumentum'),
      deleteStatus: doc.delete_status === 'deleted' ? ('deleted' as const) : ('active' as const),
      deletedAt: asNullableString(doc.deleted_at),
      createdAt: asNullableString(doc.created_at),
    }))
    .filter((doc) => doc.id.length > 0);
}

export function normalizeSafetyTrainingReportRows(rawData: unknown): SafetyTrainingReportRow[] {
  if (!Array.isArray(rawData)) return [];

  return rawData
    .filter((item): item is RawReportRow => Boolean(item && typeof item === 'object'))
    .map((row) => ({
      attendeeId: asString(row.attendee_id),
      eventId: asString(row.event_id),
      eventTitle: asString(row.event_title, 'Névtelen oktatás'),
      eventDate: asNullableString(row.event_date),
      scheduledAt: asNullableString(row.scheduled_at),
      heldAt: asNullableString(row.held_at),
      eventStatus: asString(row.event_status, 'scheduled'),
      partnerId: asString(row.partner_id),
      partnerName: asString(row.partner_name, 'Ismeretlen partner'),
      fullName: asString(row.full_name, 'Ismeretlen résztvevő'),
      jobTitle: asNullableString(row.job_title),
      isRegistered: Boolean(row.is_registered),
      attendanceStatus: asString(row.attendance_status, 'invited'),
      verificationMethod: asNullableString(row.verification_method),
      recordedAt: asNullableString(row.recorded_at),
      documents: normalizeDocuments(row.documents),
    }))
    .filter((row) => row.attendeeId.length > 0 && row.eventId.length > 0);
}

export async function fetchSafetyTrainingAttendanceReports(options?: {
  partnerId?: string;
  scope?: SafetyTrainingReportScope;
}): Promise<SafetyTrainingReportRow[]> {
  const { data, error } = await supabase.rpc('get_safety_training_attendance_reports', {
    p_partner_id: options?.partnerId ?? null,
    p_scope: options?.scope ?? 'auto',
  });

  if (error) {
    throw new Error(error.message || 'Nem sikerült betölteni a jelenléti kimutatásokat.');
  }

  return normalizeSafetyTrainingReportRows(data);
}

export async function openSafetyTrainingReportDocument(
  doc: Pick<SafetyTrainingReportDocument, 'id' | 'deleteStatus'>
): Promise<string> {
  if (!doc.id || doc.deleteStatus !== 'active') {
    throw new Error('A törölt vagy érvénytelen dokumentum nem nyitható meg.');
  }

  const { signedUrl } = await getSafetyTrainingDocumentUrl(doc.id);
  return signedUrl;
}

export function getReportDocumentTypeLabel(documentType: string): string {
  switch (documentType) {
    case 'attendance_sheet_pdf':
      return 'Digitális jelenléti ív (PDF)';
    case 'signed_attendance_scan':
      return 'Aláírt jelenléti ív (szkennelt)';
    case 'supporting_doc':
      return 'Kiegészítő dokumentum';
    default:
      return documentType || 'Dokumentum';
  }
}

export function getReportDocumentDisplayState(
  doc: Pick<SafetyTrainingReportDocument, 'documentType' | 'deleteStatus'> | null | undefined
): {
  kind: 'missing' | 'deleted' | 'active';
  label: string;
  canOpen: boolean;
} {
  if (!doc) {
    return {
      kind: 'missing',
      label: 'Nincs feltöltve',
      canOpen: false,
    };
  }

  const typeLabel = getReportDocumentTypeLabel(doc.documentType);
  if (doc.deleteStatus === 'deleted') {
    return {
      kind: 'deleted',
      label: `Törölt – korábban: ${typeLabel}`,
      canOpen: false,
    };
  }

  return {
    kind: 'active',
    label: typeLabel,
    canOpen: true,
  };
}

export function getReportVerificationMethodLabel(
  verificationMethod: string | null | undefined,
  attendanceStatus?: string
): string {
  if (verificationMethod === 'qr_token') return 'Digitális QR';
  if (verificationMethod === 'manual') return 'Papíralapú / kézi';
  if (attendanceStatus === 'present') return 'Papíralapú / kézi';
  return 'Nincs igazolva';
}
