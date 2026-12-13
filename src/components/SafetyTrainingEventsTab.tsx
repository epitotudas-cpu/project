import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Calendar,
  Plus,
  Search,
  Edit2,
  Eye,
  AlertCircle,
  RefreshCw,
  X,
  Save,
  MapPin,
  Clock,
  Presentation,
  Building2,
  ShieldCheck,
  Users,
  UserPlus,
  Trash2,
  Check,
  FileText,
  Upload,
  Download,
  Lock,
  CheckCircle2,
  QrCode,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from './ToastProvider';
import ConfirmDialog from './ConfirmDialog';
import TrainingAttendeeQrModal from './TrainingAttendeeQrModal';
import {
  issueTrainingAttendeeCheckinToken,
  type IssuedAttendeeCheckinToken,
} from '../services/safetyTrainingCheckinService';
import { checkIsActiveSafetyExpert } from '../services/safetyStudioService';
import {
  uploadSafetyTrainingDocument,
  getSafetyTrainingDocumentUrl,
  deleteSafetyTrainingDocument,
  type SafetyTrainingDocumentType,
} from '../services/safetyTrainingDocumentsService';
import {
  classifyTrainingAttendeeGroup,
  generateTrainingAttendanceSheetPdf,
  type TrainingAttendancePdfMode,
} from '../services/safetyPdfExporter';
import {
  listPartnerShareCandidateUsers,
  type PartnerShareCandidateUser,
} from '../services/safetyExpertSharesService';
import {
  listOwnSafetyPresentations,
  listSafetyPresentationVersions,
  type SafetyPresentation,
  type SafetyPresentationVersion,
} from '../services/safetyPresentationsService';

export type SafetyTrainingEventStatus =
  | 'draft'
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'closed'
  | 'cancelled';

interface SafetyTrainingEventRow {
  id: string;
  partner_id: string;
  owner_user_id: string;
  trainer_user_id: string;
  presentation_id: string | null;
  presentation_version_id: string;
  presentation_version: number;
  title: string;
  training_type: string;
  location: string | null;
  scheduled_at: string | null;
  held_at: string | null;
  notes: string | null;
  status: SafetyTrainingEventStatus;
  closed_at: string | null;
  closed_by: string | null;
  last_correction_reason: string | null;
  last_corrected_at: string | null;
  last_corrected_by: string | null;
  created_at: string;
  updated_at: string;
}

interface ExpertPartnerAssignment {
  partner_id: string;
  expert_user_id: string;
  status: 'active' | 'revoked';
}

interface PublishedPartnerOption {
  id: string;
  name: string;
  official_name: string | null;
  status: string;
}

type AttendanceStatus = 'invited' | 'present' | 'absent' | 'excused';

interface SafetyTrainingAttendeeRow {
  id: string;
  event_id: string;
  partner_id: string;
  user_id: string | null;
  full_name: string;
  job_title: string | null;
  attendance_status: AttendanceStatus;
  verification_method?: 'manual' | 'qr_token' | null;
  recorded_at?: string | null;
  created_at: string;
  updated_at: string;
}

const ATTENDEE_SELECT_COLUMNS =
  'id, event_id, partner_id, user_id, full_name, job_title, attendance_status, verification_method, recorded_at, created_at, updated_at';

const DOCUMENT_SELECT_COLUMNS =
  'id, event_id, partner_id, document_type, original_filename, mime_type, size_bytes, delete_status, created_at';

interface EventDocumentListItem {
  id: string;
  event_id: string;
  partner_id: string;
  document_type: SafetyTrainingDocumentType;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  delete_status: 'active' | 'deleted';
  created_at: string;
}

const DOC_TYPE_LABELS: Record<SafetyTrainingDocumentType, string> = {
  attendance_sheet_pdf: 'Jelenléti ív (PDF)',
  signed_attendance_scan: 'Aláírt jelenléti ív (szkennelt)',
  supporting_doc: 'Kiegészítő dokumentum',
};

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const CLOSED_CORRECTION_ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'present',
  'absent',
  'excused',
];

const ATTENDANCE_STATUS_META: Record<AttendanceStatus, { label: string; cls: string }> = {
  invited: {
    label: 'Meghívva',
    cls: 'bg-[#4165b4]/20 text-[#93c5fd] border-[#4165b4]/40',
  },
  present: {
    label: 'Jelen volt',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  absent: {
    label: 'Hiányzott',
    cls: 'bg-red-500/15 text-red-300 border-red-500/35',
  },
  excused: {
    label: 'Igazoltan hiányzott',
    cls: 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]',
  },
};

function mapAttendeeErrorMessage(err: { code?: string | null; message?: string | null }, fallback: string): string {
  const msg = err.message || fallback;
  if (err.code === '23505' || /uq_sta_event_user|duplicate key/i.test(msg)) {
    return 'Ez a regisztrált partnerfelhasználó már szerepel az esemény résztvevői között.';
  }
  return msg;
}

const EVENT_SELECT_COLUMNS =
  'id, partner_id, owner_user_id, trainer_user_id, presentation_id, presentation_version_id, presentation_version, title, training_type, location, scheduled_at, held_at, notes, status, closed_at, closed_by, last_correction_reason, last_corrected_at, last_corrected_by, created_at, updated_at';

const STATUS_META: Record<
  SafetyTrainingEventStatus,
  { label: string; cls: string }
> = {
  draft: {
    label: 'Piszkozat',
    cls: 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]',
  },
  scheduled: {
    label: 'Ütemezett',
    cls: 'bg-[#4165b4]/20 text-[#93c5fd] border-[#4165b4]/40',
  },
  in_progress: {
    label: 'Folyamatban',
    cls: 'bg-[#5ce1e6]/15 text-[#5ce1e6] border-[#5ce1e6]/40',
  },
  completed: {
    label: 'Befejezett',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  },
  closed: {
    label: 'Lezárt',
    cls: 'bg-[#162738] text-[#5ce1e6] border-[#284b63]',
  },
  cancelled: {
    label: 'Lemondott',
    cls: 'bg-red-500/15 text-red-300 border-red-500/35',
  },
};

const TRAINING_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'general', label: 'Általános munkavédelmi oktatás' },
  { value: 'onboarding', label: 'Belépő / új belépő oktatás' },
  { value: 'periodic', label: 'Ismétlődő időszakos oktatás' },
  { value: 'special', label: 'Rendkívüli / munkakör-specifikus oktatás' },
];

function getAllowedNextStatuses(
  current: SafetyTrainingEventStatus
): SafetyTrainingEventStatus[] {
  if (current === 'draft') return ['draft', 'scheduled', 'in_progress', 'cancelled'];
  if (current === 'scheduled') return ['scheduled', 'draft', 'in_progress', 'cancelled'];
  if (current === 'in_progress') return ['in_progress', 'completed', 'cancelled'];
  return [current];
}

function formatDateTimeHu(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('hu-HU', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function fromDatetimeLocalValue(localStr: string): string | null {
  const trimmed = localStr.trim();
  if (!trimmed) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

interface EventFormState {
  partner_id: string;
  presentation_id: string;
  presentation_version_id: string;
  title: string;
  training_type: string;
  location: string;
  scheduled_at: string;
  held_at: string;
  notes: string;
  status: SafetyTrainingEventStatus;
  correction_reason: string;
}

function createEmptyEventForm(): EventFormState {
  return {
    partner_id: '',
    presentation_id: '',
    presentation_version_id: '',
    title: '',
    training_type: 'general',
    location: '',
    scheduled_at: '',
    held_at: '',
    notes: '',
    status: 'scheduled',
    correction_reason: '',
  };
}

export default function SafetyTrainingEventsTab() {
  const { user, profile } = useAuth();
  const toast = useToast();

  const [events, setEvents] = useState<SafetyTrainingEventRow[]>([]);
  const [partners, setPartners] = useState<PublishedPartnerOption[]>([]);
  const [assignments, setAssignments] = useState<ExpertPartnerAssignment[]>([]);
  const [presentations, setPresentations] = useState<SafetyPresentation[]>([]);
  const [versions, setVersions] = useState<SafetyPresentationVersion[]>([]);
  const [isActiveExpert, setIsActiveExpert] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | SafetyTrainingEventStatus>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedEvent, setSelectedEvent] = useState<SafetyTrainingEventRow | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<SafetyTrainingEventRow | null>(null);
  const [form, setForm] = useState<EventFormState>(() => createEmptyEventForm());
  const [saving, setSaving] = useState(false);

  // Résztvevők kezelése (kiválasztott esemény)
  const [attendees, setAttendees] = useState<SafetyTrainingAttendeeRow[]>([]);
  const [attendeesLoading, setAttendeesLoading] = useState(false);
  const [attendeesError, setAttendeesError] = useState<string | null>(null);
  const [candidateUsers, setCandidateUsers] = useState<PartnerShareCandidateUser[]>([]);
  const [attendeeMode, setAttendeeMode] = useState<'registered' | 'external'>('registered');
  const [newAttendeeUserId, setNewAttendeeUserId] = useState('');
  const [newAttendeeName, setNewAttendeeName] = useState('');
  const [newAttendeeJobTitle, setNewAttendeeJobTitle] = useState('');
  const [newAttendeeStatus, setNewAttendeeStatus] = useState<AttendanceStatus>('invited');
  const [attendeeSaving, setAttendeeSaving] = useState(false);
  const [editingAttendeeId, setEditingAttendeeId] = useState<string | null>(null);
  const [editAttendeeName, setEditAttendeeName] = useState('');
  const [editAttendeeJobTitle, setEditAttendeeJobTitle] = useState('');
  const [editAttendeeStatus, setEditAttendeeStatus] = useState<AttendanceStatus>('invited');
  const [deletingAttendeeId, setDeletingAttendeeId] = useState<string | null>(null);
  const attendeesRequestIdRef = useRef(0);

  // Dokumentumok kezelése (kiválasztott esemény)
  const [documents, setDocuments] = useState<EventDocumentListItem[]>([]);
  const [docType, setDocType] = useState<SafetyTrainingDocumentType>('attendance_sheet_pdf');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docCorrectionReason, setDocCorrectionReason] = useState('');
  const [docUploading, setDocUploading] = useState(false);
  const [docActionId, setDocActionId] = useState<string | null>(null);
  const docFileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedEventTrainerName, setSelectedEventTrainerName] = useState<string>('');
  const [attendancePdfBusy, setAttendancePdfBusy] = useState<'download' | 'upload' | null>(null);

  // Esemény lezárása és lezárt résztvevő helyesbítése
  const [isCloseConfirmOpen, setIsCloseConfirmOpen] = useState(false);
  const [closingEvent, setClosingEvent] = useState(false);
  const [closeEventError, setCloseEventError] = useState<string | null>(null);
  const [correctingAttendee, setCorrectingAttendee] = useState<SafetyTrainingAttendeeRow | null>(null);
  const [correctAttendeeName, setCorrectAttendeeName] = useState('');
  const [correctAttendeeJobTitle, setCorrectAttendeeJobTitle] = useState('');
  const [correctAttendeeStatus, setCorrectAttendeeStatus] = useState<AttendanceStatus | ''>('present');
  const [correctAttendeeReason, setCorrectAttendeeReason] = useState('');
  const [correctAttendeeSaving, setCorrectAttendeeSaving] = useState(false);
  const [correctAttendeeError, setCorrectAttendeeError] = useState<string | null>(null);
  const [deleteEventTarget, setDeleteEventTarget] = useState<SafetyTrainingEventRow | null>(null);
  const [deletingEventId, setDeletingEventId] = useState<string | null>(null);
  const [issuingQrAttendeeId, setIssuingQrAttendeeId] = useState<string | null>(null);
  const [qrModalState, setQrModalState] = useState<{
    attendeeName: string;
    eventTitle: string;
    issued: IssuedAttendeeCheckinToken;
  } | null>(null);

  const handleIssueAttendeeQr = async (att: SafetyTrainingAttendeeRow) => {
    if (!selectedEvent || issuingQrAttendeeId) return;
    setIssuingQrAttendeeId(att.id);
    try {
      const issued = await issueTrainingAttendeeCheckinToken(att.id);
      setQrModalState({
        attendeeName: att.full_name,
        eventTitle: selectedEvent.title,
        issued,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült kiadni a QR jelenléti kódot.');
    } finally {
      setIssuingQrAttendeeId(null);
    }
  };

  const isAdmin = profile?.role === 'admin';
  const canManageEvent = useCallback(
    (ev: SafetyTrainingEventRow | null): boolean => {
      if (!ev || !user?.id) return false;
      if (isAdmin) return true;
      return (
        isActiveExpert &&
        ev.owner_user_id === user.id &&
        assignments.some(
          (a) =>
            a.status === 'active' &&
            a.expert_user_id === user.id &&
            a.partner_id === ev.partner_id
        )
      );
    },
    [isAdmin, isActiveExpert, user?.id, assignments]
  );

  const canDeleteEvent = useCallback(
    (ev: SafetyTrainingEventRow | null): boolean => {
      if (!ev) return false;
      if (ev.status !== 'draft' && ev.status !== 'scheduled') return false;
      return canManageEvent(ev);
    },
    [canManageEvent]
  );

  const handleDeleteEvent = async (ev: SafetyTrainingEventRow) => {
    if (!canDeleteEvent(ev) || deletingEventId !== null) return;
    setDeletingEventId(ev.id);
    try {
      const { count, error: docCheckError } = await supabase
        .from('safety_training_documents')
        .select('id', { count: 'exact', head: true })
        .eq('event_id', ev.id);

      if (docCheckError) {
        throw new Error('Nem sikerült ellenőrizni az eseményhez tartozó dokumentumokat.');
      }

      if ((count ?? 0) > 0) {
        toast.error(
          'Az eseményhez már dokumentum tartozik, ezért a biztonságos törlés nem engedélyezett.'
        );
        return;
      }

      const { data: deletedRows, error: deleteError } = await supabase
        .from('safety_training_events')
        .delete()
        .eq('id', ev.id)
        .select('id');

      if (deleteError) {
        if (
          deleteError.code === '23503' ||
          /safety_training_documents|foreign key/i.test(deleteError.message)
        ) {
          toast.error(
            'Az eseményhez már dokumentum tartozik, ezért a biztonságos törlés nem engedélyezett.'
          );
          return;
        }
        throw new Error(deleteError.message);
      }

      if (!deletedRows || deletedRows.length === 0) {
        throw new Error(
          'Az esemény törlése nem engedélyezett vagy az esemény már nem található.'
        );
      }

      setEvents((prev) => prev.filter((item) => item.id !== ev.id));
      if (selectedEvent?.id === ev.id) {
        setSelectedEvent(null);
      }
      await fetchAll();
      toast.success('Oktatási esemény törölve.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült törölni az oktatási eseményt.'
      );
    } finally {
      setDeletingEventId(null);
    }
  };

  const canManageSelectedEvent = useMemo(
    () => canManageEvent(selectedEvent),
    [canManageEvent, selectedEvent]
  );

  const closePrerequisites = useMemo(() => {
    const hasAtLeastOneAttendee = attendees.length > 0;
    const hasNoInvitedAttendee = !attendees.some((a) => a.attendance_status === 'invited');
    const hasAtLeastOnePresent = attendees.some((a) => a.attendance_status === 'present');
    const hasActiveSignedAttendanceScan = documents.some(
      (d) => d.delete_status === 'active' && d.document_type === 'signed_attendance_scan'
    );
    const hasHeldAt = Boolean(selectedEvent?.held_at);

    return [
      {
        key: 'has_attendee',
        label: 'Legalább egy rögzített résztvevő',
        met: hasAtLeastOneAttendee,
      },
      {
        key: 'no_invited',
        label: 'Nincs „Meghívva” (invited) státuszban maradt résztvevő',
        met: hasNoInvitedAttendee,
      },
      {
        key: 'has_present',
        label: 'Legalább egy „Jelen volt” (present) státuszú résztvevő',
        met: hasAtLeastOnePresent,
      },
      {
        key: 'has_signed_scan',
        label: 'Legalább egy aktív, aláírt jelenléti ív (szkennelt) dokumentum',
        met: hasActiveSignedAttendanceScan,
      },
      {
        key: 'has_held_at',
        label: 'A képzés tényleges megtartási időpontja ki van töltve',
        met: hasHeldAt,
      },
    ];
  }, [attendees, documents, selectedEvent?.held_at]);

  const allClosePrerequisitesMet = useMemo(
    () =>
      !attendeesLoading &&
      !attendeesError &&
      closePrerequisites.every((item) => item.met),
    [attendeesLoading, attendeesError, closePrerequisites]
  );

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [eventsRes, assignmentsRes, partnersRes, presList, expertActive] = await Promise.all([
        supabase
          .from('safety_training_events')
          .select(EVENT_SELECT_COLUMNS)
          .order('created_at', { ascending: false }),
        supabase
          .from('safety_expert_partner_assignments')
          .select('partner_id, expert_user_id, status')
          .eq('status', 'active'),
        supabase
          .from('partners')
          .select('id, name, official_name, status')
          .eq('status', 'published')
          .order('name', { ascending: true }),
        listOwnSafetyPresentations().catch(() => [] as SafetyPresentation[]),
        checkIsActiveSafetyExpert().catch(() => false),
      ]);

      if (eventsRes.error) throw new Error(eventsRes.error.message);
      if (assignmentsRes.error) throw new Error(assignmentsRes.error.message);
      if (partnersRes.error) throw new Error(partnersRes.error.message);

      setEvents((eventsRes.data || []) as SafetyTrainingEventRow[]);
      setAssignments((assignmentsRes.data || []) as ExpertPartnerAssignment[]);
      setPartners((partnersRes.data || []) as PublishedPartnerOption[]);
      setPresentations(presList);
      setIsActiveExpert(expertActive);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült betölteni az oktatási eseményeket.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const loadAttendeesForEvent = useCallback(async (ev: SafetyTrainingEventRow) => {
    const reqId = ++attendeesRequestIdRef.current;
    setAttendeesLoading(true);
    setAttendeesError(null);
    try {
      const [attRes, candidates, docsRes, basicRes] = await Promise.all([
        supabase
          .from('safety_training_attendees')
          .select(ATTENDEE_SELECT_COLUMNS)
          .eq('event_id', ev.id)
          .order('created_at', { ascending: true }),
        listPartnerShareCandidateUsers(ev.partner_id).catch(() => [] as PartnerShareCandidateUser[]),
        supabase
          .from('safety_training_documents')
          .select(DOCUMENT_SELECT_COLUMNS)
          .eq('event_id', ev.id)
          .eq('delete_status', 'active')
          .order('created_at', { ascending: false }),
        supabase.rpc('get_partner_training_event_basic', { p_event_id: ev.id }),
      ]);
      if (attendeesRequestIdRef.current !== reqId) return;
      if (attRes.error) throw new Error(attRes.error.message);
      if (docsRes.error) throw new Error(docsRes.error.message);
      setAttendees((attRes.data || []) as SafetyTrainingAttendeeRow[]);
      setCandidateUsers(candidates);
      setDocuments((docsRes.data || []) as EventDocumentListItem[]);
      const basicRow = !basicRes.error
        ? ((Array.isArray(basicRes.data) ? basicRes.data[0] : basicRes.data) as
            | { trainer_name?: string | null }
            | null
            | undefined)
        : null;
      setSelectedEventTrainerName(
        basicRow?.trainer_name?.trim() ||
          (ev.trainer_user_id === user?.id ? user?.email || 'Munkavédelmi oktató' : 'Munkavédelmi oktató')
      );
    } catch (err) {
      if (attendeesRequestIdRef.current !== reqId) return;
      setAttendeesError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a résztvevőket.'
      );
      setAttendees([]);
      setDocuments([]);
      setSelectedEventTrainerName('');
    } finally {
      if (attendeesRequestIdRef.current === reqId) {
        setAttendeesLoading(false);
      }
    }
  }, [user?.id, user?.email]);

  useEffect(() => {
    attendeesRequestIdRef.current += 1;
    setAttendees([]);
    setCandidateUsers([]);
    setDocuments([]);
    setSelectedEventTrainerName('');
    setAttendeesError(null);
    setEditingAttendeeId(null);
    setNewAttendeeUserId('');
    setNewAttendeeName('');
    setNewAttendeeJobTitle('');
    setNewAttendeeStatus('invited');
    setDocFile(null);
    setDocCorrectionReason('');
    setIsCloseConfirmOpen(false);
    setCloseEventError(null);
    setCorrectingAttendee(null);
    setCorrectAttendeeError(null);
    if (docFileInputRef.current) docFileInputRef.current.value = '';
    if (!selectedEvent) {
      setAttendeesLoading(false);
      return;
    }
    void loadAttendeesForEvent(selectedEvent);
  }, [selectedEvent, loadAttendeesForEvent]);

  const handleAddAttendee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    const canModify = ['draft', 'scheduled', 'in_progress'].includes(selectedEvent.status);
    if (!canModify) {
      toast.error('Befejezett, lezárt vagy lemondott esemény résztvevői nem módosíthatók.');
      return;
    }

    const trimmedName = newAttendeeName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      toast.error('A résztvevő neve 2 és 150 karakter között lehet.');
      return;
    }
    const trimmedJob = newAttendeeJobTitle.trim();
    if (trimmedJob.length > 120) {
      toast.error('A munkakör legfeljebb 120 karakter lehet.');
      return;
    }
    if (attendeeMode === 'registered') {
      if (!newAttendeeUserId) {
        toast.error('Válassz regisztrált partnerfelhasználót.');
        return;
      }
      if (attendees.some((a) => a.user_id === newAttendeeUserId)) {
        toast.error('Ez a regisztrált partnerfelhasználó már szerepel az esemény résztvevői között.');
        return;
      }
    }

    setAttendeeSaving(true);
    try {
      const { error } = await supabase.from('safety_training_attendees').insert({
        event_id: selectedEvent.id,
        partner_id: selectedEvent.partner_id,
        user_id: attendeeMode === 'registered' ? newAttendeeUserId : null,
        full_name: trimmedName,
        job_title: trimmedJob || null,
        attendance_status: newAttendeeStatus,
      });
      if (error) {
        throw new Error(mapAttendeeErrorMessage(error, 'Nem sikerült hozzáadni a résztvevőt.'));
      }
      toast.success('Résztvevő hozzáadva.');
      setNewAttendeeUserId('');
      setNewAttendeeName('');
      setNewAttendeeJobTitle('');
      setNewAttendeeStatus('invited');
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült hozzáadni a résztvevőt.');
    } finally {
      setAttendeeSaving(false);
    }
  };

  const handleSaveAttendeeEdit = async (row: SafetyTrainingAttendeeRow) => {
    if (!selectedEvent) return;
    const trimmedName = editAttendeeName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      toast.error('A résztvevő neve 2 és 150 karakter között lehet.');
      return;
    }
    const trimmedJob = editAttendeeJobTitle.trim();
    if (trimmedJob.length > 120) {
      toast.error('A munkakör legfeljebb 120 karakter lehet.');
      return;
    }

    setAttendeeSaving(true);
    try {
      const { error } = await supabase
        .from('safety_training_attendees')
        .update({
          full_name: trimmedName,
          job_title: trimmedJob || null,
          attendance_status: editAttendeeStatus,
        })
        .eq('id', row.id);
      if (error) throw new Error(error.message);
      toast.success('Résztvevő adatai frissítve.');
      setEditingAttendeeId(null);
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült frissíteni a résztvevőt.');
    } finally {
      setAttendeeSaving(false);
    }
  };

  const handleQuickAttendanceChange = async (
    row: SafetyTrainingAttendeeRow,
    nextStatus: AttendanceStatus
  ) => {
    if (!selectedEvent) return;
    setAttendeeSaving(true);
    try {
      const { error } = await supabase
        .from('safety_training_attendees')
        .update({ attendance_status: nextStatus })
        .eq('id', row.id);
      if (error) throw new Error(error.message);
      toast.success('Jelenléti státusz frissítve.');
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült módosítani a jelenléti státuszt.');
    } finally {
      setAttendeeSaving(false);
    }
  };

  const handleDeleteAttendee = async (row: SafetyTrainingAttendeeRow) => {
    if (!selectedEvent) return;
    setDeletingAttendeeId(row.id);
    try {
      const { error } = await supabase
        .from('safety_training_attendees')
        .delete()
        .eq('id', row.id);
      if (error) throw new Error(error.message);
      toast.success('Résztvevő eltávolítva.');
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült törölni a résztvevőt.');
    } finally {
      setDeletingAttendeeId(null);
    }
  };

  const handleUploadDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    if (selectedEvent.status === 'cancelled') {
      toast.error('Lemondott eseményhez nem tölthető fel dokumentum.');
      return;
    }
    const isClosed = selectedEvent.status === 'closed';
    if (isClosed && docCorrectionReason.trim().length < 5) {
      toast.error('Lezárt eseményhez legalább 5 karakteres helyesbítési indoklás kötelező.');
      return;
    }
    if (!docFile) {
      toast.error('Válassz feltöltendő dokumentumot (PDF, JPEG, PNG vagy WebP).');
      return;
    }

    setDocUploading(true);
    try {
      await uploadSafetyTrainingDocument({
        eventId: selectedEvent.id,
        documentType: docType,
        file: docFile,
        isClosedCorrection: isClosed,
        correctionReason: isClosed ? docCorrectionReason.trim() : undefined,
      });
      toast.success('Dokumentum sikeresen feltöltve és ellenőrizve.');
      setDocFile(null);
      setDocCorrectionReason('');
      if (docFileInputRef.current) docFileInputRef.current.value = '';
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A dokumentum feltöltése sikertelen.');
    } finally {
      setDocUploading(false);
    }
  };

  const handleOpenDocument = async (doc: EventDocumentListItem) => {
    if (!selectedEvent || selectedEvent.status === 'cancelled') {
      toast.error('Lemondott esemény dokumentuma nem olvasható.');
      return;
    }
    const popup = window.open('', '_blank');
    if (popup) {
      popup.opener = null;
    }
    setDocActionId(doc.id);
    try {
      const res = await getSafetyTrainingDocumentUrl(doc.id);
      if (!res?.signedUrl) {
        throw new Error('Hiányzó letöltési URL.');
      }
      if (popup) {
        popup.location.replace(res.signedUrl);
      } else {
        window.location.assign(res.signedUrl);
      }
    } catch (err) {
      if (popup && !popup.closed) {
        popup.close();
      }
      toast.error(err instanceof Error ? err.message : 'Nem sikerült megnyitni a dokumentumot.');
    } finally {
      setDocActionId(null);
    }
  };

  const handleDeleteDocument = async (doc: EventDocumentListItem) => {
    if (!selectedEvent || ['closed', 'cancelled'].includes(selectedEvent.status)) {
      toast.error('Lezárt vagy lemondott esemény dokumentuma nem törölhető.');
      return;
    }
    setDocActionId(doc.id);
    try {
      await deleteSafetyTrainingDocument(doc.id);
      toast.success('Dokumentum logikailag törölve (R2 törlés ütemezve).');
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A dokumentum törlése sikertelen.');
    } finally {
      setDocActionId(null);
    }
  };

  const partnerMap = useMemo(() => {
    const map = new Map<string, PublishedPartnerOption>();
    for (const p of partners) map.set(p.id, p);
    return map;
  }, [partners]);

  const presentationMap = useMemo(() => {
    const map = new Map<string, SafetyPresentation>();
    for (const p of presentations) map.set(p.id, p);
    return map;
  }, [presentations]);

  const createAttendancePdfForSelectedEvent = async (
    mode: TrainingAttendancePdfMode = 'all'
  ) => {
    if (!selectedEvent) {
      throw new Error('Nincs kiválasztott oktatási esemény.');
    }
    const partnerName = partnerMap.get(selectedEvent.partner_id)?.name || selectedEvent.partner_id;
    const presentationTitle =
      (selectedEvent.presentation_id && presentationMap.get(selectedEvent.presentation_id)?.title) ||
      'Rögzített munkavédelmi prezentáció';
    const eventDateText = selectedEvent.held_at
      ? formatDateTimeHu(selectedEvent.held_at)
      : selectedEvent.scheduled_at
      ? `Ütemezve: ${formatDateTimeHu(selectedEvent.scheduled_at)}`
      : formatDateTimeHu(selectedEvent.created_at);

    return generateTrainingAttendanceSheetPdf({
      eventTitle: selectedEvent.title,
      partnerName,
      location: selectedEvent.location,
      eventDateText,
      trainerName: selectedEventTrainerName || 'Munkavédelmi oktató',
      presentationTitle,
      presentationVersion: selectedEvent.presentation_version,
      mode,
      attendees: attendees.map((a) => ({
        fullName: a.full_name,
        jobTitle: a.job_title,
        attendanceStatus: a.attendance_status,
        userId: a.user_id,
        verificationMethod: a.verification_method ?? null,
        recordedAt: a.recorded_at ?? null,
      })),
    });
  };

  const handleDownloadAttendanceSheetPdf = async (mode?: TrainingAttendancePdfMode) => {
    if (!selectedEvent || attendeesLoading) return;
    const groupType = classifyTrainingAttendeeGroup(attendees);
    const effectiveMode: TrainingAttendancePdfMode =
      mode ??
      (groupType === 'registered_only'
        ? 'digital_summary'
        : groupType === 'external_only'
        ? 'paper_signature'
        : 'all');
    setAttendancePdfBusy('download');
    try {
      const pdf = await createAttendancePdfForSelectedEvent(effectiveMode);
      const blobUrl = URL.createObjectURL(pdf.blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = pdf.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(blobUrl);
      toast.success('Jelenléti ív PDF letöltve.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült legenerálni a jelenléti ív PDF-et.'
      );
    } finally {
      setAttendancePdfBusy(null);
    }
  };

  const handleArchiveAttendanceSheetPdf = async (mode?: TrainingAttendancePdfMode) => {
    if (!selectedEvent || attendeesLoading) return;
    if (selectedEvent.status === 'cancelled') {
      toast.error('Lemondott eseményhez nem menthető jelenléti ív.');
      return;
    }
    const isClosed = selectedEvent.status === 'closed';
    if (isClosed && docCorrectionReason.trim().length < 5) {
      toast.error(
        'Lezárt eseményhez legalább 5 karakteres helyesbítési indoklás kötelező a dokumentumok mezőben.'
      );
      return;
    }

    const groupType = classifyTrainingAttendeeGroup(attendees);
    const effectiveMode: TrainingAttendancePdfMode =
      mode ??
      (groupType === 'registered_only'
        ? 'digital_summary'
        : groupType === 'external_only'
        ? 'paper_signature'
        : 'digital_summary');

    setAttendancePdfBusy('upload');
    try {
      const pdf = await createAttendancePdfForSelectedEvent(effectiveMode);
      const pdfFile = new File([pdf.blob], pdf.fileName, { type: pdf.mimeType });
      await uploadSafetyTrainingDocument({
        eventId: selectedEvent.id,
        documentType: 'attendance_sheet_pdf',
        file: pdfFile,
        isClosedCorrection: isClosed,
        correctionReason: isClosed ? docCorrectionReason.trim() : undefined,
      });
      toast.success('Jelenléti ív PDF elmentve a képzés dokumentumai közé.');
      if (isClosed) setDocCorrectionReason('');
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Nem sikerült feltölteni a jelenléti ív PDF-et a dokumentumok közé.'
      );
    } finally {
      setAttendancePdfBusy(null);
    }
  };

  const assignablePartners = useMemo(() => {
    if (!isActiveExpert || !user?.id) return [];
    const activePartnerIds = new Set(
      assignments
        .filter((a) => a.status === 'active' && a.expert_user_id === user.id)
        .map((a) => a.partner_id)
    );
    return partners.filter((p) => activePartnerIds.has(p.id));
  }, [assignments, partners, isActiveExpert, user?.id]);

  const loadVersionsForPresentation = useCallback(async (presentationId: string) => {
    if (!presentationId) {
      setVersions([]);
      return;
    }
    setLoadingVersions(true);
    try {
      const list = await listSafetyPresentationVersions(presentationId, 'desc');
      setVersions(list);
      setForm((prev) => ({
        ...prev,
        presentation_version_id:
          prev.presentation_version_id &&
          list.some((v) => v.id === prev.presentation_version_id)
            ? prev.presentation_version_id
            : list[0]?.id || '',
      }));
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Nem sikerült betölteni a prezentáció verzióit.'
      );
      setVersions([]);
    } finally {
      setLoadingVersions(false);
    }
  }, [toast]);

  const openCreateModal = () => {
    setEditingEvent(null);
    const defaultPartnerId = assignablePartners[0]?.id || '';
    const defaultPresId = presentations[0]?.id || '';
    setForm({
      ...createEmptyEventForm(),
      partner_id: defaultPartnerId,
      presentation_id: defaultPresId,
      status: 'scheduled',
    });
    setIsFormOpen(true);
    if (defaultPresId) {
      void loadVersionsForPresentation(defaultPresId);
    } else {
      setVersions([]);
    }
  };

  const openEditModal = (ev: SafetyTrainingEventRow) => {
    setEditingEvent(ev);
    const presId = ev.presentation_id || '';
    setForm({
      partner_id: ev.partner_id,
      presentation_id: presId,
      presentation_version_id: ev.presentation_version_id,
      title: ev.title,
      training_type: ev.training_type || 'general',
      location: ev.location || '',
      scheduled_at: toDatetimeLocalValue(ev.scheduled_at),
      held_at: toDatetimeLocalValue(ev.held_at),
      notes: ev.notes || '',
      status: ev.status,
      correction_reason: '',
    });
    setIsFormOpen(true);
    if (presId) {
      void loadVersionsForPresentation(presId);
    } else {
      setVersions([]);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.id) {
      toast.error('Hitelesített munkamenet szükséges.');
      return;
    }

    const trimmedTitle = form.title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 200) {
      toast.error('Az esemény címe 2 és 200 karakter között lehet.');
      return;
    }

    setSaving(true);
    try {
      if (!editingEvent) {
        if (!isActiveExpert) {
          toast.error('Csak aktív munkavédelmi szakértő hozhat létre oktatási eseményt.');
          return;
        }
        if (!form.partner_id) {
          toast.error('Válassz hozzárendelt partnercéget.');
          return;
        }
        if (!form.presentation_version_id) {
          toast.error('Válassz prezentációt és verziót.');
          return;
        }

        const selectedVer = versions.find((v) => v.id === form.presentation_version_id);
        const { error } = await supabase.from('safety_training_events').insert({
          partner_id: form.partner_id,
          owner_user_id: user.id,
          trainer_user_id: user.id,
          presentation_id: form.presentation_id || null,
          presentation_version_id: form.presentation_version_id,
          presentation_version: selectedVer?.version || 1,
          presentation_snapshot: {},
          title: trimmedTitle,
          training_type: form.training_type || 'general',
          location: form.location.trim() || null,
          scheduled_at: fromDatetimeLocalValue(form.scheduled_at),
          held_at: fromDatetimeLocalValue(form.held_at),
          notes: form.notes.trim() || null,
          status: form.status,
        });
        if (error) throw new Error(error.message);
        toast.success('Oktatási esemény létrehozva.');
      } else if (editingEvent.status === 'closed') {
        const reason = form.correction_reason.trim();
        if (reason.length < 5) {
          toast.error('Lezárt esemény helyesbítéséhez legalább 5 karakteres indoklás kötelező.');
          return;
        }
        const { error } = await supabase.rpc('correct_closed_safety_training_event', {
          p_event_id: editingEvent.id,
          p_reason: reason,
          p_title: trimmedTitle,
          p_location: form.location.trim() || null,
          p_held_at: fromDatetimeLocalValue(form.held_at),
          p_notes: form.notes.trim() || null,
        });
        if (error) throw new Error(error.message);
        toast.success('Lezárt esemény helyesbítve és naplózva.');
      } else if (editingEvent.status === 'completed') {
        const { error } = await supabase
          .from('safety_training_events')
          .update({
            location: form.location.trim() || null,
            held_at: fromDatetimeLocalValue(form.held_at),
            notes: form.notes.trim() || null,
          })
          .eq('id', editingEvent.id);
        if (error) throw new Error(error.message);
        toast.success('Befejezett esemény kiegészítő adatai frissítve.');
      } else {
        const payload: Record<string, unknown> = {
          title: trimmedTitle,
          training_type: form.training_type || 'general',
          location: form.location.trim() || null,
          scheduled_at: fromDatetimeLocalValue(form.scheduled_at),
          held_at: fromDatetimeLocalValue(form.held_at),
          notes: form.notes.trim() || null,
          status: form.status,
        };
        if (form.partner_id && form.partner_id !== editingEvent.partner_id) {
          payload.partner_id = form.partner_id;
        }
        if (
          form.presentation_version_id &&
          form.presentation_version_id !== editingEvent.presentation_version_id
        ) {
          payload.presentation_version_id = form.presentation_version_id;
        }

        const { error } = await supabase
          .from('safety_training_events')
          .update(payload)
          .eq('id', editingEvent.id);
        if (error) throw new Error(error.message);
        toast.success('Oktatási esemény frissítve.');
      }

      setIsFormOpen(false);
      setEditingEvent(null);
      await fetchAll();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült menteni az eseményt.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCloseEvent = async () => {
    if (closingEvent || !selectedEvent) return;
    setClosingEvent(true);
    setCloseEventError(null);
    try {
      const { data, error } = await supabase.rpc('close_safety_training_event', {
        p_event_id: selectedEvent.id,
      });
      if (error) throw new Error(error.message);
      const updatedEvent = (data as SafetyTrainingEventRow | null) || {
        ...selectedEvent,
        status: 'closed' as const,
      };
      setIsCloseConfirmOpen(false);
      setSelectedEvent(updatedEvent);
      setEvents((prev) =>
        prev.map((ev) => (ev.id === updatedEvent.id ? updatedEvent : ev))
      );
      toast.success('Oktatási esemény véglegesen lezárva.');
      await fetchAll();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Nem sikerült lezárni az oktatási eseményt.';
      setCloseEventError(msg);
      toast.error(msg);
    } finally {
      setClosingEvent(false);
    }
  };

  const openAttendeeCorrectionModal = (att: SafetyTrainingAttendeeRow) => {
    setCorrectingAttendee(att);
    setCorrectAttendeeName(att.full_name);
    setCorrectAttendeeJobTitle(att.job_title || '');
    setCorrectAttendeeStatus(
      att.attendance_status === 'invited' ? '' : att.attendance_status
    );
    setCorrectAttendeeReason('');
    setCorrectAttendeeError(null);
  };

  const handleCorrectAttendee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (correctAttendeeSaving || !selectedEvent || !correctingAttendee) return;

    const trimmedName = correctAttendeeName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 150) {
      setCorrectAttendeeError('A résztvevő neve 2 és 150 karakter között lehet.');
      return;
    }

    const trimmedJobTitle = correctAttendeeJobTitle.trim();
    if (trimmedJobTitle.length > 120) {
      setCorrectAttendeeError('A munkakör legfeljebb 120 karakter lehet.');
      return;
    }

    if (
      !correctAttendeeStatus ||
      !CLOSED_CORRECTION_ATTENDANCE_STATUSES.includes(correctAttendeeStatus)
    ) {
      setCorrectAttendeeError(
        'Lezárt eseménynél érvényes végleges jelenléti státusz (Jelen volt, Hiányzott vagy Igazoltan hiányzott) választása kötelező.'
      );
      return;
    }

    const trimmedReason = correctAttendeeReason.trim();
    if (trimmedReason.length < 5) {
      setCorrectAttendeeError('A helyesbítés indoklása legalább 5 karakter legyen.');
      return;
    }

    setCorrectAttendeeSaving(true);
    setCorrectAttendeeError(null);
    try {
      const { error } = await supabase.rpc('correct_closed_training_attendee', {
        p_event_id: selectedEvent.id,
        p_attendee_id: correctingAttendee.id,
        p_reason: trimmedReason,
        p_full_name: trimmedName,
        p_job_title: trimmedJobTitle,
        p_attendance_status: correctAttendeeStatus,
      });
      if (error) throw new Error(error.message);

      toast.success('Résztvevő adatai helyesbítve és naplózva.');
      setCorrectingAttendee(null);
      await loadAttendeesForEvent(selectedEvent);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Nem sikerült helyesbíteni a résztvevő adatait.';
      setCorrectAttendeeError(msg);
      toast.error(msg);
    } finally {
      setCorrectAttendeeSaving(false);
    }
  };

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return events.filter((ev) => {
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      if (!q) return true;
      const partnerName = partnerMap.get(ev.partner_id)?.name?.toLowerCase() || '';
      return (
        ev.title.toLowerCase().includes(q) ||
        (ev.location || '').toLowerCase().includes(q) ||
        partnerName.includes(q)
      );
    });
  }, [events, statusFilter, searchTerm, partnerMap]);

  const canCreateEvent = isActiveExpert && assignablePartners.length > 0 && presentations.length > 0;

  return (
    <div className="space-y-4 text-[#f8fafc]">
      {/* Fejléc és műveletek */}
      <div className="bg-[#0f172a] border border-[#2b3f6b] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base sm:text-lg font-black text-[#f8fafc] flex items-center gap-2">
            <Calendar size={18} className="text-[#5ce1e6]" />
            Oktatási események
          </h3>
          <p className="text-xs text-gray-300">
            Munkavédelmi oktatások ütemezése, rögzített prezentációverzióhoz kötése és lezárása.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void fetchAll()}
            disabled={loading}
            className="px-3 py-2 bg-[#12161f] hover:bg-[#1a2234] text-gray-200 border border-[#2b3f6b] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Frissítés
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            disabled={!canCreateEvent}
            title={
              !isActiveExpert
                ? 'Aktív munkavédelmi szakértői jogosultság szükséges'
                : assignablePartners.length === 0
                ? 'Aktív adminisztrátori partner-hozzárendelés szükséges'
                : presentations.length === 0
                ? 'Legalább egy saját prezentáció szükséges'
                : 'Új oktatási esemény létrehozása'
            }
            className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Plus size={14} /> Új oktatási esemény
          </button>
        </div>
      </div>

      {!loading && (!isActiveExpert || assignablePartners.length === 0) && (
        <div className="bg-[#221933] border border-[#3b2c59] rounded-2xl p-4 text-xs text-[#c4b5fd] flex items-start gap-2.5">
          <ShieldCheck size={16} className="shrink-0 mt-0.5 text-[#5ce1e6]" />
          <span>
            {!isActiveExpert
              ? 'Új oktatási eseményt kizárólag aktív munkavédelmi szakértői jogosultsággal és saját aktív partner-hozzárendeléssel lehet létrehozni.'
              : (
                <>
                  Jelenleg nincs aktív partner-hozzárendelésed a <code className="text-[#5ce1e6]">safety_expert_partner_assignments</code> táblában. Új eseményt csak adminisztrátor által jóváhagyott partnerhez hozhatsz létre.
                </>
              )}
          </span>
        </div>
      )}

      {/* Szűrők */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              'all',
              'draft',
              'scheduled',
              'in_progress',
              'completed',
              'closed',
              'cancelled',
            ] as const
          ).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#5ce1e6] text-[#07090d]'
                  : 'bg-[#12161f] text-gray-300 hover:text-white border border-[#2b3f6b]'
              }`}
            >
              {st === 'all' ? `Összes (${events.length})` : STATUS_META[st].label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Keresés cím, partner vagy helyszín alapján..."
            className="w-full pl-9 pr-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-xs text-[#f8fafc] placeholder-gray-400 focus:outline-none focus:border-[#5ce1e6]"
          />
        </div>
      </div>

      {/* Állapotok */}
      {loading && (
        <div className="bg-[#12161f] border border-[#2b3f6b] rounded-2xl p-8 text-center text-xs text-gray-300">
          Oktatási események betöltése...
        </div>
      )}

      {!loading && loadError && (
        <div className="bg-[#12161f] border border-red-500/40 rounded-2xl p-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-red-200">
            <AlertCircle size={18} className="text-red-400 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchAll()}
            className="px-3 py-1.5 bg-[#4165b4] text-white rounded-lg text-xs font-bold cursor-pointer shrink-0"
          >
            Újrapróbálás
          </button>
        </div>
      )}

      {!loading && !loadError && filteredEvents.length === 0 && (
        <div className="bg-[#12161f] border border-[#2b3f6b] rounded-2xl p-8 text-center space-y-2">
          <Calendar size={28} className="mx-auto text-[#5ce1e6]/70" />
          <p className="text-sm font-bold text-[#f8fafc]">
            Nincs megjeleníthető oktatási esemény
          </p>
          <p className="text-xs text-gray-400">
            {events.length === 0
              ? 'Hozd létre az első oktatási eseményt egy aktív partnercéghez és prezentációverzióhoz.'
              : 'Módosítsd a keresési vagy státuszszűrési feltételeket.'}
          </p>
        </div>
      )}

      {/* Eseménylista */}
      {!loading && !loadError && filteredEvents.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          {filteredEvents.map((ev) => {
            const st = STATUS_META[ev.status];
            const partnerName = partnerMap.get(ev.partner_id)?.name || ev.partner_id;
            const presTitle =
              (ev.presentation_id && presentationMap.get(ev.presentation_id)?.title) ||
              'Rögzített prezentáció';
            const isEditable = ev.status !== 'cancelled';

            return (
              <div
                key={ev.id}
                className="bg-[#12161f] border border-[#2b3f6b] rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#5ce1e6]/50 transition-colors"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${st.cls}`}>
                      {st.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#221933] text-[#c4b5fd] border border-[#3b2c59]">
                      v{ev.presentation_version}
                    </span>
                    <span className="text-xs font-bold text-[#5ce1e6] flex items-center gap-1">
                      <Building2 size={12} /> {partnerName}
                    </span>
                  </div>

                  <h4 className="text-base font-black text-[#f8fafc] break-words">
                    {ev.title}
                  </h4>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-300">
                    <span className="flex items-center gap-1">
                      <Presentation size={12} className="text-[#c4b5fd]" /> {presTitle}
                    </span>
                    {ev.location && (
                      <span className="flex items-center gap-1">
                        <MapPin size={12} className="text-[#5ce1e6]" /> {ev.location}
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Clock size={12} className="text-[#93c5fd]" />
                      Ütemezve: {formatDateTimeHu(ev.scheduled_at)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(ev)}
                    className="px-3 py-2 bg-[#0f172a] hover:bg-[#1a2540] text-[#f8fafc] border border-[#2b3f6b] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye size={13} /> Részletek
                  </button>

                  {isEditable && (
                    <button
                      type="button"
                      onClick={() => openEditModal(ev)}
                      className="px-3 py-2 bg-[#4165b4]/20 hover:bg-[#4165b4]/35 text-[#93c5fd] border border-[#4165b4]/40 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Edit2 size={13} />
                      {ev.status === 'closed' ? 'Helyesbítés' : 'Szerkesztés'}
                    </button>
                  )}

                  {canDeleteEvent(ev) && (
                    <button
                      type="button"
                      disabled={deletingEventId === ev.id}
                      onClick={() => setDeleteEventTarget(ev)}
                      className="px-3 py-2 bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/35 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 size={13} />
                      {deletingEventId === ev.id ? 'Törlés...' : 'Törlés'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Részletek modal */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-2xl w-full bg-[#0f172a] border border-[#2b3f6b] rounded-3xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div className="space-y-1">
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    STATUS_META[selectedEvent.status].cls
                  }`}
                >
                  {STATUS_META[selectedEvent.status].label}
                </span>
                <h4 className="text-lg font-black text-[#f8fafc]">{selectedEvent.title}</h4>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="p-1.5 rounded-lg bg-[#12161f] text-gray-300 hover:text-white border border-[#2b3f6b] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="bg-[#12161f] border border-[#2b3f6b] rounded-xl p-3 space-y-1">
                <p className="text-gray-400 font-bold">Partnercég</p>
                <p className="text-[#f8fafc] font-bold">
                  {partnerMap.get(selectedEvent.partner_id)?.name || selectedEvent.partner_id}
                </p>
              </div>
              <div className="bg-[#12161f] border border-[#2b3f6b] rounded-xl p-3 space-y-1">
                <p className="text-gray-400 font-bold">Rögzített prezentációverzió</p>
                <p className="text-[#5ce1e6] font-mono font-bold">
                  v{selectedEvent.presentation_version}
                </p>
              </div>
              <div className="bg-[#12161f] border border-[#2b3f6b] rounded-xl p-3 space-y-1">
                <p className="text-gray-400 font-bold">Ütemezett időpont</p>
                <p className="text-[#f8fafc]">{formatDateTimeHu(selectedEvent.scheduled_at)}</p>
              </div>
              <div className="bg-[#12161f] border border-[#2b3f6b] rounded-xl p-3 space-y-1">
                <p className="text-gray-400 font-bold">Megtartás időpontja</p>
                <p className="text-[#f8fafc]">{formatDateTimeHu(selectedEvent.held_at)}</p>
              </div>
              <div className="bg-[#12161f] border border-[#2b3f6b] rounded-xl p-3 space-y-1 sm:col-span-2">
                <p className="text-gray-400 font-bold">Helyszín és megjegyzések</p>
                <p className="text-[#f8fafc]">{selectedEvent.location || 'Nincs megadva helyszín'}</p>
                {selectedEvent.notes && (
                  <p className="text-gray-300 whitespace-pre-wrap pt-1">{selectedEvent.notes}</p>
                )}
              </div>
            </div>

            {selectedEvent.last_correction_reason && (
              <div className="bg-[#221933] border border-[#3b2c59] rounded-xl p-3 text-xs space-y-1">
                <p className="font-bold text-[#c4b5fd]">Utolsó helyesbítés indoklása</p>
                <p className="text-[#f8fafc]">{selectedEvent.last_correction_reason}</p>
                <p className="text-[11px] text-gray-400">
                  Időpont: {formatDateTimeHu(selectedEvent.last_corrected_at)}
                </p>
              </div>
            )}

            {/* Résztvevők kezelése */}
            <div className="bg-[#12161f] border border-[#2b3f6b] rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-xs font-black text-[#f8fafc] flex items-center gap-1.5">
                  <Users size={14} className="text-[#5ce1e6]" />
                  Résztvevők ({attendees.length})
                </h5>
                {!['draft', 'scheduled', 'in_progress'].includes(selectedEvent.status) && (
                  <span className="text-[11px] text-[#c4b5fd] bg-[#221933] border border-[#3b2c59] px-2.5 py-0.5 rounded-full">
                    Befejezett / lezárt / lemondott esemény – résztvevők írásvédettek
                  </span>
                )}
              </div>

              {['draft', 'scheduled', 'in_progress'].includes(selectedEvent.status) && (
                <form
                  onSubmit={(e) => void handleAddAttendee(e)}
                  className="bg-[#0f172a] border border-[#2b3f6b] rounded-xl p-3 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAttendeeMode('registered');
                        setNewAttendeeUserId('');
                        setNewAttendeeName('');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        attendeeMode === 'registered'
                          ? 'bg-[#4165b4] text-white'
                          : 'bg-[#12161f] text-gray-300 border border-[#2b3f6b]'
                      }`}
                    >
                      Regisztrált partnerfelhasználó
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttendeeMode('external');
                        setNewAttendeeUserId('');
                        setNewAttendeeName('');
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        attendeeMode === 'external'
                          ? 'bg-[#4165b4] text-white'
                          : 'bg-[#12161f] text-gray-300 border border-[#2b3f6b]'
                      }`}
                    >
                      Külső résztvevő
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {attendeeMode === 'registered' && (
                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-bold text-gray-300">
                          Partner tagja *
                        </label>
                        <select
                          required
                          value={newAttendeeUserId}
                          onChange={(e) => {
                            const uid = e.target.value;
                            setNewAttendeeUserId(uid);
                            const match = candidateUsers.find((c) => c.userId === uid);
                            setNewAttendeeName(uid && match ? match.fullName : '');
                          }}
                          className="w-full px-3 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                        >
                          <option value="">Válassz partnerfelhasználót...</option>
                          {candidateUsers
                            .filter((c) => !attendees.some((a) => a.user_id === c.userId))
                            .map((c) => (
                              <option key={c.userId} value={c.userId}>
                                {c.fullName}
                              </option>
                            ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-gray-300">Teljes név *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={150}
                        value={newAttendeeName}
                        onChange={(e) => setNewAttendeeName(e.target.value)}
                        placeholder="Pl. Kovács János"
                        className="w-full px-3 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-gray-300">
                        Munkakör (opcionális)
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={newAttendeeJobTitle}
                        onChange={(e) => setNewAttendeeJobTitle(e.target.value)}
                        placeholder="Pl. Ács / Gépkezelő"
                        className="w-full px-3 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-gray-300">Jelenléti státusz</label>
                      <select
                        value={newAttendeeStatus}
                        onChange={(e) => setNewAttendeeStatus(e.target.value as AttendanceStatus)}
                        className="w-full px-3 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                      >
                        {(Object.keys(ATTENDANCE_STATUS_META) as AttendanceStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {ATTENDANCE_STATUS_META[st].label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      <button
                        type="submit"
                        disabled={attendeeSaving}
                        className="w-full px-3 py-1.5 bg-[#5ce1e6] hover:bg-[#49cdd2] text-[#07090d] rounded-lg font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <UserPlus size={13} /> {attendeeSaving ? 'Mentés...' : 'Résztvevő felvétele'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {attendeesLoading ? (
                <p className="text-xs text-gray-400 py-2">Résztvevők betöltése...</p>
              ) : attendeesError ? (
                <p className="text-xs text-red-300 py-2">{attendeesError}</p>
              ) : attendees.length === 0 ? (
                <p className="text-xs text-gray-400 italic py-2">
                  Még nincs rögzített résztvevő ehhez az eseményhez.
                </p>
              ) : (
                <div className="space-y-2">
                  {attendees.map((att) => {
                    const isMutable = ['draft', 'scheduled', 'in_progress'].includes(
                      selectedEvent.status
                    );
                    const isEditing = editingAttendeeId === att.id;
                    const stMeta = ATTENDANCE_STATUS_META[att.attendance_status];
                    return (
                      <div
                        key={att.id}
                        className="bg-[#0f172a] border border-[#2b3f6b] rounded-xl p-2.5 text-xs space-y-2"
                      >
                        {isEditing ? (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={editAttendeeName}
                              onChange={(e) => setEditAttendeeName(e.target.value)}
                              className="px-2.5 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                              placeholder="Teljes név"
                            />
                            <input
                              type="text"
                              value={editAttendeeJobTitle}
                              onChange={(e) => setEditAttendeeJobTitle(e.target.value)}
                              className="px-2.5 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                              placeholder="Munkakör"
                            />
                            <div className="flex items-center gap-1.5">
                              <select
                                value={editAttendeeStatus}
                                onChange={(e) =>
                                  setEditAttendeeStatus(e.target.value as AttendanceStatus)
                                }
                                className="flex-1 px-2 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                              >
                                {(Object.keys(ATTENDANCE_STATUS_META) as AttendanceStatus[]).map(
                                  (st) => (
                                    <option key={st} value={st}>
                                      {ATTENDANCE_STATUS_META[st].label}
                                    </option>
                                  )
                                )}
                              </select>
                              <button
                                type="button"
                                disabled={attendeeSaving}
                                onClick={() => void handleSaveAttendeeEdit(att)}
                                className="p-1.5 rounded-lg bg-[#5ce1e6] text-[#07090d] cursor-pointer disabled:opacity-40"
                                title="Mentés"
                              >
                                <Check size={14} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingAttendeeId(null)}
                                className="p-1.5 rounded-lg bg-[#12161f] text-gray-300 border border-[#2b3f6b] cursor-pointer"
                                title="Mégse"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-[#f8fafc]">{att.full_name}</span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${stMeta.cls}`}
                                >
                                  {stMeta.label}
                                </span>
                                {att.attendance_status === 'present' && att.verification_method && (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                      att.verification_method === 'qr_token'
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                        : 'bg-[#12161f] text-gray-300 border-[#2b3f6b]'
                                    }`}
                                  >
                                    {att.verification_method === 'qr_token'
                                      ? 'QR-igazolva'
                                      : 'Kézi rögzítés'}
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded-md text-[10px] bg-[#12161f] text-gray-300 border border-[#2b3f6b]">
                                  {att.user_id ? 'Regisztrált tag' : 'Külső'}
                                </span>
                              </div>
                              {att.job_title && (
                                <p className="text-[11px] text-gray-400">Munkakör: {att.job_title}</p>
                              )}
                            </div>

                            {isMutable && (
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {canManageSelectedEvent &&
                                  selectedEvent?.status === 'in_progress' &&
                                  att.attendance_status === 'invited' && (
                                    <button
                                      type="button"
                                      disabled={issuingQrAttendeeId === att.id}
                                      onClick={() => void handleIssueAttendeeQr(att)}
                                      className="px-2 py-1 rounded-lg bg-[#5ce1e6]/15 hover:bg-[#5ce1e6]/25 text-[#5ce1e6] border border-[#5ce1e6]/40 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                      title="QR jelenléti kód kiadása"
                                    >
                                      <QrCode size={12} />
                                      {issuingQrAttendeeId === att.id ? 'Generálás...' : 'QR kód'}
                                    </button>
                                  )}
                                <select
                                  disabled={attendeeSaving}
                                  value={att.attendance_status}
                                  onChange={(e) =>
                                    void handleQuickAttendanceChange(
                                      att,
                                      e.target.value as AttendanceStatus
                                    )
                                  }
                                  className="px-2 py-1 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[11px] text-[#f8fafc] disabled:opacity-40"
                                >
                                  {(Object.keys(ATTENDANCE_STATUS_META) as AttendanceStatus[]).map(
                                    (st) => (
                                      <option key={st} value={st}>
                                        {ATTENDANCE_STATUS_META[st].label}
                                      </option>
                                    )
                                  )}
                                </select>
                                <button
                                  type="button"
                                  disabled={attendeeSaving}
                                  onClick={() => {
                                    setEditingAttendeeId(att.id);
                                    setEditAttendeeName(att.full_name);
                                    setEditAttendeeJobTitle(att.job_title || '');
                                    setEditAttendeeStatus(att.attendance_status);
                                  }}
                                  className="p-1.5 rounded-lg bg-[#4165b4]/20 text-[#93c5fd] border border-[#4165b4]/40 cursor-pointer disabled:opacity-40"
                                  title="Szerkesztés"
                                >
                                  <Edit2 size={12} />
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingAttendeeId === att.id}
                                  onClick={() => void handleDeleteAttendee(att)}
                                  className="p-1.5 rounded-lg bg-red-500/15 text-red-300 border border-red-500/35 cursor-pointer disabled:opacity-40"
                                  title="Törlés"
                                >
                                  <Trash2 size={12} />
                                </button>
                              </div>
                            )}
                            {selectedEvent.status === 'closed' && canManageSelectedEvent && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => openAttendeeCorrectionModal(att)}
                                  className="px-2.5 py-1 rounded-lg bg-[#221933] hover:bg-[#2f2247] text-[#c4b5fd] border border-[#3b2c59] text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Edit2 size={11} /> Helyesbítés
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Dokumentumok kezelése (privát R2) */}
            <div className="bg-[#12161f] border border-[#2b3f6b] rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="text-xs font-black text-[#f8fafc] flex items-center gap-1.5">
                  <FileText size={14} className="text-[#5ce1e6]" />
                  Dokumentumok ({documents.length})
                </h5>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(() => {
                    const groupType = classifyTrainingAttendeeGroup(attendees);
                    if (groupType === 'mixed') {
                      return (
                        <>
                          <button
                            type="button"
                            disabled={attendeesLoading || attendancePdfBusy !== null}
                            onClick={() => void handleDownloadAttendanceSheetPdf('digital_summary')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#4165b4]/25 hover:bg-[#4165b4]/40 text-[#93c5fd] border border-[#4165b4]/40 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                          >
                            <Download size={12} />
                            {attendancePdfBusy === 'download'
                              ? 'PDF készül...'
                              : 'Digitális jelenléti PDF'}
                          </button>
                          <button
                            type="button"
                            disabled={attendeesLoading || attendancePdfBusy !== null}
                            onClick={() => void handleDownloadAttendanceSheetPdf('paper_signature')}
                            className="px-2.5 py-1.5 rounded-lg bg-[#1d283a] hover:bg-[#27354d] text-[#cbd5e1] border border-[#334155] text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                          >
                            <Download size={12} />
                            Külső aláírási ív PDF
                          </button>
                        </>
                      );
                    }
                    return (
                      <button
                        type="button"
                        disabled={attendeesLoading || attendancePdfBusy !== null}
                        onClick={() => void handleDownloadAttendanceSheetPdf()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#4165b4]/25 hover:bg-[#4165b4]/40 text-[#93c5fd] border border-[#4165b4]/40 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <Download size={12} />
                        {attendancePdfBusy === 'download'
                          ? 'PDF készül...'
                          : groupType === 'registered_only'
                          ? 'Digitális jelenléti PDF'
                          : 'Jelenléti ív letöltése'}
                      </button>
                    );
                  })()}
                  {selectedEvent.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={attendeesLoading || attendancePdfBusy !== null || docUploading}
                      onClick={() => void handleArchiveAttendanceSheetPdf()}
                      className="px-2.5 py-1.5 rounded-lg bg-[#5ce1e6]/15 hover:bg-[#5ce1e6]/25 text-[#5ce1e6] border border-[#5ce1e6]/40 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Upload size={12} />
                      {attendancePdfBusy === 'upload'
                        ? 'Mentés R2-be...'
                        : 'Mentés a képzés dokumentumai közé'}
                    </button>
                  )}
                </div>
              </div>
              {selectedEvent.status === 'closed' && (
                <div>
                  <span className="inline-block text-[11px] text-[#c4b5fd] bg-[#221933] border border-[#3b2c59] px-2.5 py-0.5 rounded-full">
                    Lezárt esemény – feltöltés csak indokolt helyesbítéssel, törlés tiltva
                  </span>
                </div>
              )}

              {selectedEvent.status !== 'cancelled' && (
                <form
                  onSubmit={(e) => void handleUploadDocument(e)}
                  className="bg-[#0f172a] border border-[#2b3f6b] rounded-xl p-3 space-y-2.5 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-gray-300">
                        Dokumentum típusa
                      </label>
                      <select
                        value={docType}
                        onChange={(e) => setDocType(e.target.value as SafetyTrainingDocumentType)}
                        className="w-full px-3 py-1.5 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[#f8fafc]"
                      >
                        {(Object.keys(DOC_TYPE_LABELS) as SafetyTrainingDocumentType[]).map((t) => (
                          <option key={t} value={t}>
                            {DOC_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-gray-300">
                        Fájl (PDF, JPEG, PNG, WebP, max. 15 MB)
                      </label>
                      <input
                        ref={docFileInputRef}
                        type="file"
                        accept=".pdf,application/pdf,image/jpeg,image/png,image/webp"
                        onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                        className="w-full px-2.5 py-1 bg-[#12161f] border border-[#2b3f6b] rounded-lg text-[11px] text-gray-200 file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:bg-[#4165b4] file:text-white file:text-[11px] file:font-bold"
                      />
                    </div>
                  </div>

                  {selectedEvent.status === 'closed' && (
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-[#c4b5fd]">
                        Helyesbítési indoklás * (min. 5 karakter)
                      </label>
                      <input
                        type="text"
                        required
                        minLength={5}
                        value={docCorrectionReason}
                        onChange={(e) => setDocCorrectionReason(e.target.value)}
                        placeholder="Pl. Aláírt jelenléti ív pótlása helyesbítéssel"
                        className="w-full px-3 py-1.5 bg-[#221933] border border-[#3b2c59] rounded-lg text-[#f8fafc]"
                      />
                    </div>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={docUploading || !docFile}
                      className="px-3.5 py-1.5 bg-[#5ce1e6] hover:bg-[#49cdd2] text-[#07090d] rounded-lg font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Upload size={13} /> {docUploading ? 'Feltöltés...' : 'Dokumentum feltöltése'}
                    </button>
                  </div>
                </form>
              )}

              {documents.length === 0 ? (
                <p className="text-xs text-gray-400 italic py-1">
                  Még nincs feltöltött dokumentum ehhez az eseményhez.
                </p>
              ) : (
                <div className="space-y-2">
                  {documents.map((doc) => {
                    const busy = docActionId === doc.id;
                    const canDeleteDoc = !['closed', 'cancelled'].includes(selectedEvent.status);
                    return (
                      <div
                        key={doc.id}
                        className="bg-[#0f172a] border border-[#2b3f6b] rounded-xl p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-[#f8fafc] break-all">
                              {doc.original_filename}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#4165b4]/20 text-[#93c5fd] border border-[#4165b4]/40">
                              {DOC_TYPE_LABELS[doc.document_type] || doc.document_type}
                            </span>
                          </div>
                          <p className="text-[11px] text-gray-400">
                            {formatFileSize(doc.size_bytes)} • {formatDateTimeHu(doc.created_at)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {selectedEvent.status !== 'cancelled' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleOpenDocument(doc)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#4165b4]/20 hover:bg-[#4165b4]/35 text-[#93c5fd] border border-[#4165b4]/40 font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                            >
                              <Download size={12} /> Megnyitás
                            </button>
                          )}
                          {canDeleteDoc && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteDocument(doc)}
                              className="p-1.5 rounded-lg bg-red-500/15 text-red-300 border border-red-500/35 cursor-pointer disabled:opacity-40"
                              title="Logikai törlés"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {selectedEvent.status === 'completed' && (
              <div className="bg-[#12161f] border border-[#2b3f6b] rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className="text-xs font-black text-[#f8fafc] flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-[#5ce1e6]" />
                    Lezárási ellenőrzőlista
                  </h5>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                      allClosePrerequisitesMet
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                        : 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]'
                    }`}
                  >
                    {allClosePrerequisitesMet
                      ? 'Minden feltétel teljesült'
                      : 'Hiányzó előfeltételek'}
                  </span>
                </div>

                {attendeesLoading ? (
                  <p className="text-xs text-gray-400">Előfeltételek ellenőrzése...</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {closePrerequisites.map((item) => (
                      <li
                        key={item.key}
                        className="flex items-center justify-between gap-2 bg-[#0f172a] border border-[#2b3f6b] rounded-xl px-3 py-2"
                      >
                        <span className="flex items-center gap-2 text-[#f8fafc]">
                          {item.met ? (
                            <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                          ) : (
                            <AlertCircle size={14} className="text-amber-400 shrink-0" />
                          )}
                          <span>{item.label}</span>
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                            item.met
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : 'bg-red-500/15 text-red-300 border-red-500/35'
                          }`}
                        >
                          {item.met ? 'Teljesült' : 'Hiányzik'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <p className="text-[11px] text-gray-400">
                  Az automatikusan generált jelenléti ív PDF önmagában nem teljesíti az aláírt, szkennelt jelenléti ív feltételét.
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/10">
              {selectedEvent.status === 'completed' && canManageSelectedEvent && (
                <button
                  type="button"
                  disabled={!allClosePrerequisitesMet || closingEvent}
                  onClick={() => {
                    setCloseEventError(null);
                    setIsCloseConfirmOpen(true);
                  }}
                  className="px-4 py-2 bg-[#5ce1e6] hover:bg-[#49cdd2] text-[#07090d] rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Lock size={14} /> Lezárás
                </button>
              )}
              {selectedEvent.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedEvent;
                    setSelectedEvent(null);
                    openEditModal(target);
                  }}
                  className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit2 size={14} />
                  {selectedEvent.status === 'closed' ? 'Helyesbítés' : 'Szerkesztés'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Létrehozó / Szerkesztő / Helyesbítő modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSave(e)}
            className="max-w-2xl w-full bg-[#0f172a] border border-[#2b3f6b] rounded-3xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h4 className="text-base sm:text-lg font-black text-[#f8fafc]">
                {!editingEvent
                  ? 'Új oktatási esemény'
                  : editingEvent.status === 'closed'
                  ? 'Lezárt esemény indokolt helyesbítése'
                  : 'Oktatási esemény szerkesztése'}
              </h4>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="p-1.5 rounded-lg bg-[#12161f] text-gray-300 hover:text-white border border-[#2b3f6b] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2 space-y-1">
                <label className="font-bold text-gray-300">Esemény címe *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={200}
                  disabled={editingEvent?.status === 'completed'}
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc] disabled:opacity-50"
                  placeholder="Pl. Éves munkavédelmi oktatás – Ács brigád"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Partnercég *</label>
                <select
                  required
                  disabled={Boolean(editingEvent) && ['completed', 'closed'].includes(editingEvent!.status)}
                  value={form.partner_id}
                  onChange={(e) => setForm((f) => ({ ...f, partner_id: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc] disabled:opacity-50"
                >
                  <option value="">Válassz partnert...</option>
                  {editingEvent &&
                    !assignablePartners.some((p) => p.id === editingEvent.partner_id) && (
                      <option value={editingEvent.partner_id}>
                        {partnerMap.get(editingEvent.partner_id)?.name || editingEvent.partner_id}
                      </option>
                    )}
                  {assignablePartners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Oktatás típusa</label>
                <select
                  disabled={editingEvent?.status === 'completed' || editingEvent?.status === 'closed'}
                  value={form.training_type}
                  onChange={(e) => setForm((f) => ({ ...f, training_type: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc] disabled:opacity-50"
                >
                  {TRAINING_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Prezentáció *</label>
                <select
                  required={!editingEvent}
                  disabled={editingEvent?.status === 'completed' || editingEvent?.status === 'closed'}
                  value={form.presentation_id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setForm((f) => ({
                      ...f,
                      presentation_id: nextId,
                      presentation_version_id: '',
                    }));
                    void loadVersionsForPresentation(nextId);
                  }}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc] disabled:opacity-50"
                >
                  <option value="">Válassz prezentációt...</option>
                  {presentations.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">
                  Prezentációverzió * {loadingVersions ? '(betöltés...)' : ''}
                </label>
                <select
                  required={!editingEvent}
                  disabled={editingEvent?.status === 'completed' || editingEvent?.status === 'closed'}
                  value={form.presentation_version_id}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, presentation_version_id: e.target.value }))
                  }
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc] disabled:opacity-50"
                >
                  <option value="">Válassz verziót...</option>
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      v{v.version} ({formatDateTimeHu(v.created_at)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Helyszín</label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc]"
                  placeholder="Pl. Budapest XI., építési terület"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Státusz</label>
                <select
                  disabled={
                    editingEvent?.status === 'completed' || editingEvent?.status === 'closed'
                  }
                  value={form.status}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      status: e.target.value as SafetyTrainingEventStatus,
                    }))
                  }
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc] disabled:opacity-50"
                >
                  {(editingEvent
                    ? getAllowedNextStatuses(editingEvent.status)
                    : (['draft', 'scheduled', 'in_progress'] as SafetyTrainingEventStatus[])
                  ).map((st) => (
                    <option key={st} value={st}>
                      {STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Ütemezett időpont</label>
                <input
                  type="datetime-local"
                  disabled={editingEvent?.status === 'completed' || editingEvent?.status === 'closed'}
                  value={form.scheduled_at}
                  onChange={(e) => setForm((f) => ({ ...f, scheduled_at: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc] disabled:opacity-50"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Megtartás időpontja</label>
                <input
                  type="datetime-local"
                  value={form.held_at}
                  onChange={(e) => setForm((f) => ({ ...f, held_at: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc]"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="font-bold text-gray-300">Megjegyzések</label>
                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc]"
                  placeholder="Oktatással kapcsolatos megjegyzések..."
                />
              </div>

              {editingEvent?.status === 'closed' && (
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-bold text-[#c4b5fd]">
                    Helyesbítés indoklása * (min. 5 karakter)
                  </label>
                  <input
                    type="text"
                    required
                    minLength={5}
                    value={form.correction_reason}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, correction_reason: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-[#221933] border border-[#3b2c59] rounded-xl text-[#f8fafc]"
                    placeholder="Pl. Helyszín pontosítása a jelenléti ív alapján"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 py-2 bg-[#12161f] text-gray-300 border border-[#2b3f6b] rounded-xl text-xs font-bold cursor-pointer"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Save size={14} /> {saving ? 'Mentés...' : 'Mentés'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Esemény lezárásának visszaigazolása */}
      {isCloseConfirmOpen && selectedEvent && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0f172a] border border-[#2b3f6b] rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div className="space-y-1">
                <h4 className="text-base font-black text-[#f8fafc] flex items-center gap-2">
                  <Lock size={16} className="text-[#5ce1e6]" />
                  Esemény végleges lezárása
                </h4>
                <p className="text-xs text-gray-300">{selectedEvent.title}</p>
              </div>
              <button
                type="button"
                disabled={closingEvent}
                onClick={() => setIsCloseConfirmOpen(false)}
                className="p-1.5 rounded-lg bg-[#12161f] text-gray-300 hover:text-white border border-[#2b3f6b] cursor-pointer disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            <div className="bg-[#12161f] border border-[#2b3f6b] rounded-xl p-3 text-xs text-gray-200 space-y-1.5">
              <p>
                A lezárás után az esemény <span className="font-bold text-[#5ce1e6]">Lezárt (closed)</span> állapotba kerül.
              </p>
              <p className="text-gray-400">
                A résztvevők és az esemény adatai ezután csak naplózott helyesbítéssel módosíthatók, a dokumentumok törlése pedig tiltott lesz.
              </p>
            </div>

            {closeEventError && (
              <div className="bg-red-950/50 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
                <span>{closeEventError}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={closingEvent}
                onClick={() => setIsCloseConfirmOpen(false)}
                className="px-4 py-2 bg-[#12161f] text-gray-300 border border-[#2b3f6b] rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                Mégse
              </button>
              <button
                type="button"
                disabled={closingEvent}
                onClick={() => void handleCloseEvent()}
                className="px-4 py-2 bg-[#5ce1e6] hover:bg-[#49cdd2] text-[#07090d] rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Lock size={14} />
                {closingEvent ? 'Lezárás...' : 'Lezárás véglegesítése'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lezárt esemény résztvevőjének helyesbítése */}
      {correctingAttendee && selectedEvent && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleCorrectAttendee(e)}
            className="max-w-lg w-full bg-[#0f172a] border border-[#2b3f6b] rounded-3xl p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h4 className="text-base font-black text-[#f8fafc]">
                  Résztvevő helyesbítése
                </h4>
                <p className="text-xs text-gray-400">{selectedEvent.title}</p>
              </div>
              <button
                type="button"
                disabled={correctAttendeeSaving}
                onClick={() => setCorrectingAttendee(null)}
                className="p-1.5 rounded-lg bg-[#12161f] text-gray-300 hover:text-white border border-[#2b3f6b] cursor-pointer disabled:opacity-40"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-bold text-gray-300">Teljes név *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={correctAttendeeName}
                  onChange={(e) => setCorrectAttendeeName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Munkakör</label>
                <input
                  type="text"
                  maxLength={120}
                  value={correctAttendeeJobTitle}
                  onChange={(e) => setCorrectAttendeeJobTitle(e.target.value)}
                  placeholder="Üresen hagyható"
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc]"
                />
              </div>

              <div className="space-y-1">
                <label className="font-bold text-gray-300">Jelenléti státusz *</label>
                {correctingAttendee.attendance_status === 'invited' && (
                  <p className="text-[11px] text-amber-300 bg-amber-950/40 border border-amber-500/35 rounded-lg px-2.5 py-1.5">
                    Ez a résztvevő történetileg még „Meghívva” (invited) státuszban maradt. A helyesbítéshez kötelező tényleges végleges státuszt választani.
                  </p>
                )}
                <select
                  required
                  value={correctAttendeeStatus}
                  onChange={(e) =>
                    setCorrectAttendeeStatus(e.target.value as AttendanceStatus | '')
                  }
                  className="w-full px-3 py-2 bg-[#12161f] border border-[#2b3f6b] rounded-xl text-[#f8fafc]"
                >
                  {correctingAttendee.attendance_status === 'invited' && (
                    <option value="">Válassz végleges státuszt...</option>
                  )}
                  {CLOSED_CORRECTION_ATTENDANCE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {ATTENDANCE_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-bold text-[#c4b5fd]">
                  Helyesbítés indoka * (min. 5 karakter)
                </label>
                <textarea
                  required
                  rows={3}
                  value={correctAttendeeReason}
                  onChange={(e) => setCorrectAttendeeReason(e.target.value)}
                  placeholder="Pl. Aláírt jelenléti ív alapján státusz és munkakör pontosítása"
                  className="w-full px-3 py-2 bg-[#221933] border border-[#3b2c59] rounded-xl text-[#f8fafc]"
                />
              </div>

              {correctAttendeeError && (
                <div className="bg-red-950/50 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
                  <span>{correctAttendeeError}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                disabled={correctAttendeeSaving}
                onClick={() => setCorrectingAttendee(null)}
                className="px-4 py-2 bg-[#12161f] text-gray-300 border border-[#2b3f6b] rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={correctAttendeeSaving || !correctAttendeeStatus}
                className="px-5 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Save size={14} />
                {correctAttendeeSaving ? 'Mentés...' : 'Helyesbítés mentése'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteEventTarget)}
        title="Oktatási esemény végleges törlése"
        message={
          deleteEventTarget
            ? `Biztosan véglegesen törlöd a(z) "${deleteEventTarget.title}" oktatási eseményt (partner: ${
                partnerMap.get(deleteEventTarget.partner_id)?.name || deleteEventTarget.partner_id
              })? Figyelem: az eseményhez tartozó résztvevői bejegyzések is véglegesen törlődnek.`
            : ''
        }
        confirmLabel="Végleges törlés"
        destructive
        onConfirm={async () => {
          const target = deleteEventTarget;
          setDeleteEventTarget(null);
          if (target) await handleDeleteEvent(target);
        }}
        onCancel={() => setDeleteEventTarget(null)}
      />

      <TrainingAttendeeQrModal
        open={Boolean(qrModalState)}
        attendeeName={qrModalState?.attendeeName || ''}
        eventTitle={qrModalState?.eventTitle || ''}
        issued={qrModalState?.issued || null}
        onClose={() => setQrModalState(null)}
      />
    </div>
  );
}
