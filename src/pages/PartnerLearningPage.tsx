import { useState, useEffect, useCallback, useRef } from 'react';
import { Pencil, XCircle, Plus, BookOpen, HelpCircle, AlertCircle, Send, Presentation, Calendar, Users, UserPlus, UserCheck, Trash2, Check, X, FileText, Download, Upload, Camera, MapPin, Clock, RefreshCw, ShieldCheck, Ban, Play, QrCode } from 'lucide-react';
import {
  listActiveSafetyExpertsForPartner,
  listPartnerExpertCollaborations,
  requestExpertPartnerCollaboration,
  acceptExpertPartnerCollaboration,
  rejectExpertPartnerCollaboration,
  terminateExpertPartnerCollaboration,
  type ActiveSafetyExpertSummary,
  type ExpertPartnerCollaborationRecord,
} from '../services/safetyStudioService';
import {
  getSafetyTrainingDocumentUrl,
  uploadSafetyTrainingDocument,
  type SafetyTrainingDocumentType,
} from '../services/safetyTrainingDocumentsService';
import {
  areAllRegisteredAttendeesVerified,
  classifyTrainingAttendeeGroup,
  generateTrainingAttendanceSheetPdf,
  type TrainingAttendancePdfMode,
} from '../services/safetyPdfExporter';
import { useAuth } from '../contexts/AuthContext';
import { isAdmin } from '../lib/permissions';
import { supabase, type LearningCourse, type Quiz, type LearningStatus } from '../lib/supabase';
import {
  listCourses,
  listQuizzes,
  setCourseStatus,
  setQuizStatus,
  deleteCourse,
  deleteQuiz,
} from '../services/learningService';
import EditCourseModal from '../components/EditCourseModal';
import EditQuizModal from '../components/EditQuizModal';
import ConfirmDialog from '../components/ConfirmDialog';
import PartnerSharedPresentationsTab from '../components/PartnerSharedPresentationsTab';
import SafetyPresentationPlayerModal, {
  type TrainingEventPresentationPlayerSource,
} from '../components/SafetyPresentationPlayerModal';
import TrainingAttendeeQrModal from '../components/TrainingAttendeeQrModal';
import SafetyTrainingReportsView from '../components/SafetyTrainingReportsView';
import {
  getPartnerTrainingEventPresentation,
  startPartnerTrainingEvent,
  issueTrainingAttendeeCheckinToken,
  type IssuedAttendeeCheckinToken,
} from '../services/safetyTrainingCheckinService';
import { useToast } from '../components/ToastProvider';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';

const STATUS_BADGE: Record<LearningStatus, { label: string; class: string }> = {
  draft: { label: 'Piszkozat', class: 'bg-slate-800 text-slate-300 border-slate-700' },
  pending: { label: 'Jóváhagyásra vár', class: 'bg-amber-500/10 text-amber-300 border-amber-500/30' },
  review: { label: 'Felülvizsgálat', class: 'bg-amber-500/10 text-amber-300 border-amber-500/30' },
  approved: { label: 'Jóváhagyva', class: 'bg-blue-500/10 text-blue-300 border-blue-500/30' },
  published: { label: 'Közzétéve', class: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' },
  rejected: { label: 'Elutasítva', class: 'bg-red-500/10 text-red-300 border-red-500/30' },
  archived: { label: 'Archivált', class: 'bg-slate-800 text-slate-400 border-slate-700' },
};

interface PartnerLearningPageProps {
  partnerId?: string;
  partnerName?: string;
  portalMode?: 'admin' | 'partner';
}

type PartnerAttendanceStatus = 'invited' | 'present' | 'absent' | 'excused';

interface PartnerAdminTrainingEvent {
  event_id: string;
  partner_id: string;
  title: string;
  training_type: string;
  location: string | null;
  scheduled_at: string | null;
  held_at: string | null;
  status: string;
  presentation_id: string | null;
  presentation_version: number;
  trainer_name: string;
  closed_at: string | null;
  created_at: string;
  updated_at: string;
}

interface PartnerTrainingAttendee {
  id: string;
  event_id: string;
  partner_id: string;
  user_id: string | null;
  full_name: string;
  job_title: string | null;
  attendance_status: PartnerAttendanceStatus;
  verification_method?: 'manual' | 'qr_token' | null;
  recorded_at?: string | null;
  created_at: string;
  updated_at: string;
}

interface PartnerTeamMemberRpcRow {
  user_id: string;
  full_name?: string | null;
}

interface PartnerTeamMembersRpcResponse {
  data: PartnerTeamMemberRpcRow[] | null;
  error: { message: string } | null;
}

const partnerTeamMembersRpc = supabase as unknown as {
  rpc: (
    functionName: 'list_partner_team_members',
    args: { p_partner_id: string }
  ) => Promise<PartnerTeamMembersRpcResponse>;
};

interface PartnerMemberOption {
  userId: string;
  fullName: string;
}

const PARTNER_ATTENDEE_STATUS_LABELS: Record<PartnerAttendanceStatus, string> = {
  invited: 'Meghívva',
  present: 'Jelen volt',
  absent: 'Hiányzott',
  excused: 'Igazoltan hiányzott',
};

const PARTNER_EVENT_STATUS_LABELS: Record<string, string> = {
  draft: 'Piszkozat',
  scheduled: 'Ütemezett',
  in_progress: 'Folyamatban',
  completed: 'Befejezett',
  closed: 'Lezárt',
  cancelled: 'Lemondott',
};

interface PartnerTrainingDocumentItem {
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

const PARTNER_DOC_TYPE_LABELS: Record<SafetyTrainingDocumentType, string> = {
  attendance_sheet_pdf: 'Jelenléti ív (PDF)',
  signed_attendance_scan: 'Aláírt jelenléti ív (szkennelt)',
  supporting_doc: 'Kiegészítő dokumentum',
};

interface OwnAttendeeRecord {
  id: string;
  event_id: string;
  full_name: string;
  job_title: string | null;
  attendance_status: PartnerAttendanceStatus;
  recorded_at: string | null;
}

interface PartnerTrainingEventBasicRow {
  event_id: string;
  partner_id: string;
  title: string;
  training_type: string;
  location: string | null;
  scheduled_at: string | null;
  held_at: string | null;
  status: string;
  trainer_name: string;
  created_at: string;
}

interface PartnerTrainingEventSummaryRow {
  event_id: string;
  total_attendees: number;
  present_count: number;
  absent_count: number;
  excused_count: number;
  invited_count: number;
}

interface MyTrainingCardItem {
  attendee: OwnAttendeeRecord;
  event: PartnerTrainingEventBasicRow;
  summary: PartnerTrainingEventSummaryRow | null;
}

const VISIBLE_MEMBER_EVENT_STATUSES = new Set([
  'scheduled',
  'in_progress',
  'completed',
  'closed',
]);

const MY_EVENT_STATUS_META: Record<string, { label: string; cls: string }> = {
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
};

const MY_ATTENDANCE_STATUS_META: Record<
  PartnerAttendanceStatus,
  { label: string; cls: string }
> = {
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
    label: 'Igazoltan távol',
    cls: 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]',
  },
};

const TRAINING_TYPE_LABELS_HU: Record<string, string> = {
  general: 'Általános munkavédelmi oktatás',
  onboarding: 'Belépő / új belépő oktatás',
  periodic: 'Ismétlődő időszakos oktatás',
  special: 'Rendkívüli / munkakör-specifikus oktatás',
};

function formatTrainingDateTimeHu(iso: string | null | undefined): string {
  if (!iso) return 'Nincs megadva';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Nincs megadva';
  return d.toLocaleString('hu-HU', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPartnerDocSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const PARTNER_ADMIN_ROLES = new Set(['owner', 'admin', 'school_admin', 'partner_admin']);

const PARTNER_LEARNING_TAB_KEY = 'epitotudas_partner_learning_tab';
const PARTNER_LEARNING_EVENT_KEY = 'epitotudas_partner_learning_event_id';
type PartnerLearningTab =
  | 'courses'
  | 'quizzes'
  | 'presentations'
  | 'training_events'
  | 'attendance_reports'
  | 'my_trainings'
  | 'safety_experts';
const VALID_PARTNER_LEARNING_TABS = new Set<PartnerLearningTab>([
  'courses',
  'quizzes',
  'presentations',
  'training_events',
  'attendance_reports',
  'my_trainings',
  'safety_experts',
]);

export default function PartnerLearningPage({
  partnerId: propPartnerId,
  partnerName,
  portalMode = 'partner',
}: PartnerLearningPageProps = {}) {
  const toast = useToast();
  const { user, profile } = useAuth();
  const currentUserId = user?.id || profile?.id;
  const { cardHighlight, cardBorder, inputBg, textColor, mutedTextColor, badgeTextColor, badgeBgColor } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);
  const isAdminTheme = portalMode === 'admin';
  const profilePartnerId = (profile as (typeof profile & { partner_id?: string }) | null)?.partner_id;
  const [resolvedPartnerId, setResolvedPartnerId] = useState<string | undefined>(propPartnerId || profilePartnerId);
  const currentPartnerId = propPartnerId || resolvedPartnerId || profilePartnerId;
  const hasPartnerAccess = Boolean(currentPartnerId) || isAdmin(profile);
  const currentPartnerName = partnerName || profile?.full_name || 'Partner Kft.';

  useEffect(() => {
    if (propPartnerId || profilePartnerId || !profile?.id) {
      setResolvedPartnerId(propPartnerId || profilePartnerId);
      return;
    }
    let active = true;
    void supabase
      .from('partner_users')
      .select('partner_id')
      .eq('user_id', profile.id)
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (active && data?.partner_id) {
          setResolvedPartnerId(data.partner_id);
        }
      });
    return () => {
      active = false;
    };
  }, [propPartnerId, profilePartnerId, profile?.id]);

  const [activeTab, setActiveTab] = useState<PartnerLearningTab>(() => {
    try {
      const saved = sessionStorage.getItem(PARTNER_LEARNING_TAB_KEY) as PartnerLearningTab | null;
      if (saved && VALID_PARTNER_LEARNING_TABS.has(saved)) return saved;
    } catch {
      // Ignore sessionStorage errors in restricted browser modes
    }
    return 'courses';
  });

  useEffect(() => {
    try {
      sessionStorage.setItem(PARTNER_LEARNING_TAB_KEY, activeTab);
    } catch {
      // Ignore sessionStorage errors in restricted browser modes
    }
  }, [activeTab]);
  const [isPartnerAdminUser, setIsPartnerAdminUser] = useState<boolean>(() => isAdmin(profile));
  const [isActualPartnerAdmin, setIsActualPartnerAdmin] = useState<boolean>(false);

  // Partneradmin oktatási események és résztvevők állapota
  const [trainingEvents, setTrainingEvents] = useState<PartnerAdminTrainingEvent[]>([]);
  const [trainingEventsLoading, setTrainingEventsLoading] = useState(false);
  const [trainingEventsError, setTrainingEventsError] = useState<string | null>(null);
  const [selectedTrainingEvent, setSelectedTrainingEvent] = useState<PartnerAdminTrainingEvent | null>(null);
  const [eventAttendees, setEventAttendees] = useState<PartnerTrainingAttendee[]>([]);
  const [attendeesLoading, setAttendeesLoading] = useState(false);
  const [attendeesError, setAttendeesError] = useState<string | null>(null);
  const [partnerMembers, setPartnerMembers] = useState<PartnerMemberOption[]>([]);
  const [attendeeMode, setAttendeeMode] = useState<'registered' | 'external'>('registered');
  const [newAttendeeUserId, setNewAttendeeUserId] = useState('');
  const [newAttendeeName, setNewAttendeeName] = useState('');
  const [newAttendeeJobTitle, setNewAttendeeJobTitle] = useState('');
  const [newAttendeeStatus, setNewAttendeeStatus] = useState<PartnerAttendanceStatus>('invited');
  const [attendeeSaving, setAttendeeSaving] = useState(false);
  const [editingAttendeeId, setEditingAttendeeId] = useState<string | null>(null);
  const [editAttendeeName, setEditAttendeeName] = useState('');
  const [editAttendeeJobTitle, setEditAttendeeJobTitle] = useState('');
  const [editAttendeeStatus, setEditAttendeeStatus] = useState<PartnerAttendanceStatus>('invited');
  const [deletingAttendeeId, setDeletingAttendeeId] = useState<string | null>(null);
  const [eventDocuments, setEventDocuments] = useState<PartnerTrainingDocumentItem[]>([]);
  const [docActionId, setDocActionId] = useState<string | null>(null);
  const [pdfGeneratingMode, setPdfGeneratingMode] = useState<TrainingAttendancePdfMode | null>(null);
  const [autoPdfUploading, setAutoPdfUploading] = useState(false);
  const [autoPdfError, setAutoPdfError] = useState<string | null>(null);
  const [signedScanUploading, setSignedScanUploading] = useState(false);
  const [pendingSignedScan, setPendingSignedScan] = useState<{
    file: File;
    previewUrl: string | null;
    isCamera: boolean;
  } | null>(null);
  const signedScanInputRef = useRef<HTMLInputElement | null>(null);
  const signedCameraInputRef = useRef<HTMLInputElement | null>(null);
  const autoPdfAttemptedKeyRef = useRef<string | null>(null);
  const [eventPlayerSource, setEventPlayerSource] = useState<TrainingEventPresentationPlayerSource | null>(null);
  const [launchingEventPresentation, setLaunchingEventPresentation] = useState(false);
  const [issuingQrAttendeeId, setIssuingQrAttendeeId] = useState<string | null>(null);
  const [qrModalState, setQrModalState] = useState<{
    attendeeName: string;
    eventTitle: string;
    issued: IssuedAttendeeCheckinToken;
  } | null>(null);
  const trainingEventsReqIdRef = useRef(0);
  const attendeesReqIdRef = useRef(0);

  // Saját oktatásaim (normál partnerfelhasználó saját résztvevői adatai + esemény RPC-k)
  const [myTrainings, setMyTrainings] = useState<MyTrainingCardItem[]>([]);
  const [myTrainingsLoading, setMyTrainingsLoading] = useState(false);
  const [myTrainingsError, setMyTrainingsError] = useState<string | null>(null);
  const [myTrainingsPartialWarning, setMyTrainingsPartialWarning] = useState<string | null>(null);
  const myTrainingsReqIdRef = useRef(0);

  // Kölcsönös szakértő–partner együttműködések (kizárólag tényleges partneradmin számára)
  const [activeSafetyExpertsList, setActiveSafetyExpertsList] = useState<ActiveSafetyExpertSummary[]>([]);
  const [partnerCollaborations, setPartnerCollaborations] = useState<ExpertPartnerCollaborationRecord[]>([]);
  const [partnerCollabLoading, setPartnerCollabLoading] = useState(false);
  const [partnerCollabError, setPartnerCollabError] = useState<string | null>(null);
  const [partnerCollabActionKey, setPartnerCollabActionKey] = useState<string | null>(null);
  const partnerCollabReqIdRef = useRef(0);
  const [courses, setCourses] = useState<LearningCourse[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  // Modals
  const [courseModalOpen, setCourseModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<LearningCourse | null>(null);

  const [quizModalOpen, setQuizModalOpen] = useState(false);
  const [editingQuiz, setEditingQuiz] = useState<Quiz | null>(null);

  const loadData = useCallback(async () => {
    const adminUser = isAdmin(profile);
    if (!currentPartnerId && !adminUser) {
      setCourses([]);
      setQuizzes([]);
      return;
    }
    try {
      const filter = currentPartnerId
        ? { partnerId: currentPartnerId, scope: adminUser ? ('admin' as const) : ('partner' as const) }
        : { scope: 'admin' as const };
      const [cData, qData] = await Promise.all([
        listCourses(filter),
        listQuizzes(filter),
      ]);
      setCourses(cData);
      setQuizzes(qData);
    } catch (e) {
      console.warn('Hiba a partner oktatási adatok betöltésekor:', e);
      toast.error('Nem sikerült betölteni a partner oktatási anyagokat.');
    }
  }, [currentPartnerId, profile, toast]);

  useEffect(() => {
    loadData();
    window.addEventListener('learning-updated', loadData);
    return () => window.removeEventListener('learning-updated', loadData);
  }, [loadData]);

  useEffect(() => {
    if (!profile?.id || !currentPartnerId) {
      setIsPartnerAdminUser(isAdmin(profile));
      setIsActualPartnerAdmin(false);
      return;
    }
    let active = true;
    void supabase
      .from('partner_users')
      .select('member_role, role')
      .eq('partner_id', currentPartnerId)
      .eq('user_id', profile.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!active) return;
        const row = data as { member_role?: string | null; role?: string | null } | null;
        const partnerAdminMatch = Boolean(
          (row?.member_role && PARTNER_ADMIN_ROLES.has(row.member_role)) ||
            (row?.role && PARTNER_ADMIN_ROLES.has(row.role))
        );
        setIsActualPartnerAdmin(partnerAdminMatch);
        setIsPartnerAdminUser(isAdmin(profile) || partnerAdminMatch);
      });
    return () => {
      active = false;
    };
  }, [profile, currentPartnerId]);

  const loadPartnerSafetyCollaborations = useCallback(async () => {
    const reqId = ++partnerCollabReqIdRef.current;
    if (!isActualPartnerAdmin || !currentPartnerId) {
      setActiveSafetyExpertsList([]);
      setPartnerCollaborations([]);
      setPartnerCollabError(null);
      return;
    }
    setPartnerCollabLoading(true);
    setPartnerCollabError(null);
    try {
      const [expertsList, collabList] = await Promise.all([
        listActiveSafetyExpertsForPartner(currentPartnerId),
        listPartnerExpertCollaborations(currentPartnerId),
      ]);
      if (partnerCollabReqIdRef.current !== reqId) return;
      setActiveSafetyExpertsList(expertsList);
      setPartnerCollaborations(collabList);
    } catch (err) {
      if (partnerCollabReqIdRef.current !== reqId) return;
      setPartnerCollabError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a munkavédelmi szakértőket.'
      );
    } finally {
      if (partnerCollabReqIdRef.current === reqId) {
        setPartnerCollabLoading(false);
      }
    }
  }, [isActualPartnerAdmin, currentPartnerId]);

  useEffect(() => {
    if (activeTab === 'safety_experts') {
      if (isActualPartnerAdmin && currentPartnerId) {
        void loadPartnerSafetyCollaborations();
      } else {
        setActiveTab('courses');
      }
    }
  }, [activeTab, isActualPartnerAdmin, currentPartnerId, loadPartnerSafetyCollaborations]);

  useEffect(() => {
    if (activeTab === 'attendance_reports' && (!isActualPartnerAdmin || !currentPartnerId)) {
      setActiveTab('courses');
    }
  }, [activeTab, isActualPartnerAdmin, currentPartnerId]);

  const handleRequestExpertCollab = async (expertUserId: string) => {
    if (!currentPartnerId || !isActualPartnerAdmin || partnerCollabActionKey !== null) return;
    setPartnerCollabActionKey(`request:${expertUserId}`);
    try {
      await requestExpertPartnerCollaboration(currentPartnerId, expertUserId, 'partner');
      toast.success('Együttműködési felkérés elküldve a szakértőnek.');
      await loadPartnerSafetyCollaborations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült elküldeni a felkérést.');
    } finally {
      setPartnerCollabActionKey(null);
    }
  };

  const handleRespondExpertCollab = async (
    record: ExpertPartnerCollaborationRecord,
    accept: boolean
  ) => {
    if (!currentPartnerId || !isActualPartnerAdmin || partnerCollabActionKey !== null) return;
    setPartnerCollabActionKey(`respond:${record.expert_user_id}`);
    try {
      if (accept) {
        await acceptExpertPartnerCollaboration(currentPartnerId, record.expert_user_id, 'partner');
        toast.success('Szakértői felkérés elfogadva. Az együttműködés aktív.');
      } else {
        await rejectExpertPartnerCollaboration(currentPartnerId, record.expert_user_id, 'partner');
        toast.success('Szakértői felkérés elutasítva.');
      }
      await loadPartnerSafetyCollaborations();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült feldolgozni a felkérést.');
    } finally {
      setPartnerCollabActionKey(null);
    }
  };

  const handleTerminateExpertCollab = (
    record: ExpertPartnerCollaborationRecord,
    expertName: string
  ) => {
    if (!currentPartnerId || !isActualPartnerAdmin || partnerCollabActionKey !== null) return;
    setConfirmState({
      title: 'Szakértői együttműködés megszüntetése',
      message: `Biztosan megszünteted az aktív együttműködést a(z) "${expertName}" munkavédelmi szakértővel? Megszüntetés után a szakértő nem hozhat létre új oktatási eseményeket ehhez a partnerhez.`,
      onConfirm: async () => {
        setPartnerCollabActionKey(`terminate:${record.expert_user_id}`);
        try {
          await terminateExpertPartnerCollaboration(
            currentPartnerId,
            record.expert_user_id,
            'partner'
          );
          toast.success('Szakértői együttműködés megszüntetve.');
          await loadPartnerSafetyCollaborations();
        } catch (err) {
          toast.error(
            err instanceof Error ? err.message : 'Nem sikerült megszüntetni az együttműködést.'
          );
        } finally {
          setPartnerCollabActionKey(null);
        }
      },
    });
  };

  useEffect(() => {
    trainingEventsReqIdRef.current += 1;
    attendeesReqIdRef.current += 1;
    myTrainingsReqIdRef.current += 1;
    setTrainingEvents([]);
    setTrainingEventsError(null);
    setTrainingEventsLoading(false);
    setSelectedTrainingEvent(null);
    setEventAttendees([]);
    setEventDocuments([]);
    setPartnerMembers([]);
    setAttendeesError(null);
    setAttendeesLoading(false);
    setEditingAttendeeId(null);
    setNewAttendeeUserId('');
    setNewAttendeeName('');
    setNewAttendeeJobTitle('');
    setNewAttendeeStatus('invited');
    setMyTrainings([]);
    setMyTrainingsError(null);
    setMyTrainingsPartialWarning(null);
    setMyTrainingsLoading(false);
  }, [currentPartnerId, currentUserId]);

  const loadPartnerTrainingEvents = useCallback(async () => {
    const reqId = ++trainingEventsReqIdRef.current;
    if (!isPartnerAdminUser || !currentPartnerId) {
      setTrainingEvents([]);
      setSelectedTrainingEvent(null);
      setPartnerMembers([]);
      setEventAttendees([]);
      setTrainingEventsLoading(false);
      return;
    }
    setTrainingEventsLoading(true);
    setTrainingEventsError(null);
    try {
      const { data, error } = await supabase.rpc('list_partner_admin_training_events', {
        p_partner_id: currentPartnerId,
      });
      if (trainingEventsReqIdRef.current !== reqId) return;
      if (error) throw new Error(error.message);
      const rows = (data || []) as PartnerAdminTrainingEvent[];
      setTrainingEvents(rows);
      if (rows.length === 0) {
        setSelectedTrainingEvent(null);
        setEventAttendees([]);
        setPartnerMembers([]);
      } else {
        let savedEventId: string | null = null;
        try {
          savedEventId = sessionStorage.getItem(PARTNER_LEARNING_EVENT_KEY);
        } catch {
          // Ignore sessionStorage errors
        }
        setSelectedTrainingEvent((prev) => {
          const targetId = prev?.event_id || savedEventId;
          return targetId ? rows.find((r) => r.event_id === targetId) || rows[0] || null : rows[0] || null;
        });
      }
    } catch (err) {
      if (trainingEventsReqIdRef.current !== reqId) return;
      setTrainingEventsError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni az oktatási eseményeket.'
      );
      setTrainingEvents([]);
      setSelectedTrainingEvent(null);
      setEventAttendees([]);
      setPartnerMembers([]);
    } finally {
      if (trainingEventsReqIdRef.current === reqId) {
        setTrainingEventsLoading(false);
      }
    }
  }, [isPartnerAdminUser, currentPartnerId]);

  const loadPartnerEventAttendees = useCallback(
    async (ev: PartnerAdminTrainingEvent, options?: { silent?: boolean }) => {
      if (!currentPartnerId) return;
      const silent = options?.silent === true;
      const reqId = ++attendeesReqIdRef.current;
      if (!silent) {
        setAttendeesLoading(true);
        setAttendeesError(null);
      }
      try {
        const [attRes, membersRes, docsRes] = await Promise.all([
          supabase
            .from('safety_training_attendees')
            .select(
              'id, event_id, partner_id, user_id, full_name, job_title, attendance_status, verification_method, recorded_at, created_at, updated_at'
            )
            .eq('event_id', ev.event_id)
            .order('created_at', { ascending: true }),
          partnerTeamMembersRpc.rpc('list_partner_team_members', {
            p_partner_id: currentPartnerId,
          }),
          supabase
            .from('safety_training_documents')
            .select(
              'id, event_id, partner_id, document_type, original_filename, mime_type, size_bytes, delete_status, created_at'
            )
            .eq('event_id', ev.event_id)
            .eq('delete_status', 'active')
            .order('created_at', { ascending: false }),
        ]);

        if (attendeesReqIdRef.current !== reqId) return;
        if (attRes.error) throw new Error(attRes.error.message);
        setEventAttendees((attRes.data || []) as PartnerTrainingAttendee[]);
        setEventDocuments(
          !docsRes.error ? ((docsRes.data || []) as PartnerTrainingDocumentItem[]) : []
        );

        if (!membersRes.error && Array.isArray(membersRes.data)) {
          const mapped: PartnerMemberOption[] = (membersRes.data ?? []).map((m) => {
            const ownName = m.user_id === profile?.id ? profile.full_name?.trim() : '';
            const memberName = m.full_name?.trim() || ownName || '';
            return {
              userId: m.user_id,
              fullName: memberName || `Tag (${m.user_id.slice(0, 8)})`,
            };
          });
          setPartnerMembers(mapped);
        } else {
          setPartnerMembers([]);
        }
      } catch (err) {
        if (attendeesReqIdRef.current !== reqId) return;
        if (!silent) {
          setAttendeesError(
            err instanceof Error ? err.message : 'Nem sikerült betölteni a résztvevőket.'
          );
          setEventAttendees([]);
        }
      } finally {
        if (!silent && attendeesReqIdRef.current === reqId) {
          setAttendeesLoading(false);
        }
      }
    },
    [currentPartnerId, profile?.id, profile?.full_name]
  );

  useEffect(() => {
    if (activeTab === 'training_events' && isPartnerAdminUser) {
      void loadPartnerTrainingEvents();
    }
  }, [activeTab, isPartnerAdminUser, loadPartnerTrainingEvents]);

  useEffect(() => {
    attendeesReqIdRef.current += 1;
    setEventAttendees([]);
    setEventDocuments([]);
    setAttendeesError(null);
    setEditingAttendeeId(null);
    if (activeTab !== 'training_events' || !selectedTrainingEvent) {
      setPartnerMembers([]);
      setAttendeesLoading(false);
      return;
    }
    void loadPartnerEventAttendees(selectedTrainingEvent);
  }, [activeTab, selectedTrainingEvent, loadPartnerEventAttendees]);

  useEffect(() => {
    if (!selectedTrainingEvent?.event_id) return;
    try {
      sessionStorage.setItem(PARTNER_LEARNING_EVENT_KEY, selectedTrainingEvent.event_id);
    } catch {
      // Ignore sessionStorage errors in restricted browser modes
    }
  }, [selectedTrainingEvent?.event_id]);

  // Csendes automatikus résztvevőlista-frissítés folyamatban lévő esemény vagy nyitott QR-modal alatt
  useEffect(() => {
    if (
      activeTab !== 'training_events' ||
      !selectedTrainingEvent ||
      (selectedTrainingEvent.status !== 'in_progress' && !qrModalState)
    ) {
      return;
    }

    const refreshQuietly = () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      void loadPartnerEventAttendees(selectedTrainingEvent, { silent: true });
    };

    const intervalId = window.setInterval(refreshQuietly, 4000);
    const handleFocus = () => {
      void loadPartnerEventAttendees(selectedTrainingEvent, { silent: true });
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void loadPartnerEventAttendees(selectedTrainingEvent, { silent: true });
      }
    };

    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeTab, selectedTrainingEvent, qrModalState, loadPartnerEventAttendees]);

  const loadMyTrainings = useCallback(async () => {
    if (!currentUserId || !currentPartnerId) {
      setMyTrainings([]);
      setMyTrainingsError(null);
      setMyTrainingsPartialWarning(null);
      setMyTrainingsLoading(false);
      return;
    }

    const reqId = ++myTrainingsReqIdRef.current;
    setMyTrainingsLoading(true);
    setMyTrainingsError(null);
    setMyTrainingsPartialWarning(null);

    try {
      const { data: attData, error: attErr } = await supabase
        .from('safety_training_attendees')
        .select('id, event_id, full_name, job_title, attendance_status, recorded_at')
        .eq('user_id', currentUserId)
        .eq('partner_id', currentPartnerId)
        .order('recorded_at', { ascending: false });

      if (myTrainingsReqIdRef.current !== reqId) return;
      if (attErr) throw new Error(attErr.message);

      const ownRecords = (attData || []) as OwnAttendeeRecord[];
      if (ownRecords.length === 0) {
        setMyTrainings([]);
        return;
      }

      const uniqueEventIds = Array.from(new Set(ownRecords.map((r) => r.event_id)));
      const basicResults = await Promise.allSettled(
        uniqueEventIds.map(async (eventId) => ({
          eventId,
          res: await supabase.rpc('get_partner_training_event_basic', {
            p_event_id: eventId,
          }),
        }))
      );

      if (myTrainingsReqIdRef.current !== reqId) return;

      const basicMap = new Map<string, PartnerTrainingEventBasicRow>();
      let failedBasicCount = 0;

      for (const item of basicResults) {
        if (item.status === 'fulfilled') {
          const { eventId, res } = item.value;
          if (!res.error) {
            const row = (Array.isArray(res.data) ? res.data[0] : res.data) as
              | PartnerTrainingEventBasicRow
              | undefined;
            if (
              row &&
              row.event_id === eventId &&
              row.partner_id === currentPartnerId &&
              VISIBLE_MEMBER_EVENT_STATUSES.has(row.status)
            ) {
              basicMap.set(eventId, row);
            }
          } else {
            failedBasicCount += 1;
          }
        } else {
          failedBasicCount += 1;
        }
      }

      const validEventIds = Array.from(basicMap.keys());
      const summaryResults =
        validEventIds.length > 0
          ? await Promise.allSettled(
              validEventIds.map(async (eventId) => ({
                eventId,
                res: await supabase.rpc('get_partner_training_event_summary', {
                  p_event_id: eventId,
                }),
              }))
            )
          : [];

      if (myTrainingsReqIdRef.current !== reqId) return;

      const summaryMap = new Map<string, PartnerTrainingEventSummaryRow>();
      let failedSummaryCount = 0;

      for (const item of summaryResults) {
        if (item.status === 'fulfilled') {
          const { eventId, res } = item.value;
          if (!res.error) {
            const sumRow = (Array.isArray(res.data) ? res.data[0] : res.data) as
              | PartnerTrainingEventSummaryRow
              | undefined;
            if (sumRow && sumRow.event_id === eventId) {
              summaryMap.set(eventId, sumRow);
            }
          } else {
            failedSummaryCount += 1;
          }
        } else {
          failedSummaryCount += 1;
        }
      }

      const cards: MyTrainingCardItem[] = [];
      for (const att of ownRecords) {
        const ev = basicMap.get(att.event_id);
        if (!ev) continue;
        cards.push({
          attendee: att,
          event: ev,
          summary: summaryMap.get(att.event_id) || null,
        });
      }

      setMyTrainings(cards);

      if (failedBasicCount > 0 && cards.length === 0) {
        setMyTrainingsError(
          'Nem sikerült betölteni a saját oktatási események adatait.'
        );
      } else if (failedBasicCount > 0 || failedSummaryCount > 0) {
        setMyTrainingsPartialWarning(
          'Néhány esemény részadata vagy összesítő statisztikája jelenleg nem érhető el.'
        );
      }
    } catch (err) {
      if (myTrainingsReqIdRef.current !== reqId) return;
      setMyTrainingsError(
        err instanceof Error
          ? err.message
          : 'Nem sikerült betölteni a saját oktatásokat.'
      );
      setMyTrainings([]);
    } finally {
      if (myTrainingsReqIdRef.current === reqId) {
        setMyTrainingsLoading(false);
      }
    }
  }, [currentUserId, currentPartnerId]);

  useEffect(() => {
    if (activeTab === 'my_trainings' && currentUserId && currentPartnerId) {
      void loadMyTrainings();
    }
  }, [activeTab, currentUserId, currentPartnerId, loadMyTrainings]);

  const handlePartnerAddAttendee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTrainingEvent || !currentPartnerId) return;
    if (!['scheduled', 'in_progress'].includes(selectedTrainingEvent.status)) {
      toast.error('Csak ütemezett vagy folyamatban lévő esemény résztvevői módosíthatók.');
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
      if (eventAttendees.some((a) => a.user_id === newAttendeeUserId)) {
        toast.error('Ez a regisztrált partnerfelhasználó már szerepel az esemény résztvevői között.');
        return;
      }
      if (newAttendeeStatus === 'present') {
        toast.error('Regisztrált dolgozó jelenléte kizárólag saját QR-hitelesítéssel igazolható.');
        return;
      }
    }

    setAttendeeSaving(true);
    try {
      const { error } = await supabase.from('safety_training_attendees').insert({
        event_id: selectedTrainingEvent.event_id,
        partner_id: currentPartnerId,
        user_id: attendeeMode === 'registered' ? newAttendeeUserId : null,
        full_name: trimmedName,
        job_title: trimmedJob || null,
        attendance_status: newAttendeeStatus,
      });
      if (error) {
        if (error.code === '23505' || /uq_sta_event_user|duplicate key/i.test(error.message)) {
          throw new Error(
            'Ez a regisztrált partnerfelhasználó már szerepel az esemény résztvevői között.'
          );
        }
        throw new Error(error.message);
      }
      toast.success('Résztvevő hozzáadva.');
      setNewAttendeeUserId('');
      setNewAttendeeName('');
      setNewAttendeeJobTitle('');
      setNewAttendeeStatus('invited');
      await loadPartnerEventAttendees(selectedTrainingEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült hozzáadni a résztvevőt.');
    } finally {
      setAttendeeSaving(false);
    }
  };

  const handlePartnerSaveAttendeeEdit = async (row: PartnerTrainingAttendee) => {
    if (!selectedTrainingEvent || !['scheduled', 'in_progress'].includes(selectedTrainingEvent.status)) {
      toast.error('Csak ütemezett vagy folyamatban lévő esemény résztvevői módosíthatók.');
      return;
    }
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
    if (row.user_id && editAttendeeStatus === 'present' && row.attendance_status !== 'present') {
      toast.error('Regisztrált dolgozó jelenléte kizárólag saját QR-hitelesítéssel igazolható.');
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
      await loadPartnerEventAttendees(selectedTrainingEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült frissíteni a résztvevőt.');
    } finally {
      setAttendeeSaving(false);
    }
  };

  const handlePartnerQuickAttendance = async (
    row: PartnerTrainingAttendee,
    nextStatus: PartnerAttendanceStatus
  ) => {
    if (!selectedTrainingEvent || !['scheduled', 'in_progress'].includes(selectedTrainingEvent.status)) {
      toast.error('Csak ütemezett vagy folyamatban lévő esemény résztvevői módosíthatók.');
      return;
    }
    if (row.user_id && nextStatus === 'present' && row.attendance_status !== 'present') {
      toast.error('Regisztrált dolgozó jelenléte kizárólag saját QR-hitelesítéssel igazolható.');
      return;
    }
    setAttendeeSaving(true);
    try {
      const { error } = await supabase
        .from('safety_training_attendees')
        .update({ attendance_status: nextStatus })
        .eq('id', row.id);
      if (error) throw new Error(error.message);
      toast.success('Jelenléti státusz frissítve.');
      await loadPartnerEventAttendees(selectedTrainingEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült módosítani a státuszt.');
    } finally {
      setAttendeeSaving(false);
    }
  };

  const handlePartnerDeleteAttendee = async (row: PartnerTrainingAttendee) => {
    if (!selectedTrainingEvent || !['scheduled', 'in_progress'].includes(selectedTrainingEvent.status)) {
      toast.error('Csak ütemezett vagy folyamatban lévő esemény résztvevői módosíthatók.');
      return;
    }
    setDeletingAttendeeId(row.id);
    try {
      const { error } = await supabase
        .from('safety_training_attendees')
        .delete()
        .eq('id', row.id);
      if (error) throw new Error(error.message);
      toast.success('Résztvevő eltávolítva.');
      await loadPartnerEventAttendees(selectedTrainingEvent);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült törölni a résztvevőt.');
    } finally {
      setDeletingAttendeeId(null);
    }
  };

  const handlePartnerOpenDocument = async (doc: PartnerTrainingDocumentItem) => {
    if (!selectedTrainingEvent || selectedTrainingEvent.status === 'cancelled') {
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

  const buildPartnerAttendancePdfInput = useCallback(
    (
      ev: PartnerAdminTrainingEvent,
      attendees: PartnerTrainingAttendee[],
      mode: TrainingAttendancePdfMode
    ) => {
      const dateRaw = ev.held_at || ev.scheduled_at;
      const eventDateText = dateRaw ? new Date(dateRaw).toLocaleString('hu-HU') : 'Nincs megadva';
      return {
        eventTitle: ev.title,
        partnerName: partnerName || 'Partnercég',
        location: ev.location,
        eventDateText,
        trainerName: ev.trainer_name || 'Munkavédelmi oktató',
        presentationTitle: ev.presentation_id
          ? 'Csatolt munkavédelmi prezentáció'
          : 'Nincs csatolt prezentáció',
        presentationVersion: ev.presentation_version || 1,
        mode,
        attendees: attendees.map((a) => ({
          fullName: a.full_name,
          jobTitle: a.job_title,
          attendanceStatus: a.attendance_status,
          userId: a.user_id,
          verificationMethod: a.verification_method ?? null,
          recordedAt: a.recorded_at ?? null,
        })),
      };
    },
    [partnerName]
  );

  const handleAutoArchiveDigitalPdf = useCallback(
    async (ev: PartnerAdminTrainingEvent, attendees: PartnerTrainingAttendee[]) => {
      setAutoPdfUploading(true);
      setAutoPdfError(null);
      try {
        const result = await generateTrainingAttendanceSheetPdf(
          buildPartnerAttendancePdfInput(ev, attendees, 'digital_summary')
        );
        const file = new File([result.blob], result.fileName, { type: result.mimeType });
        await uploadSafetyTrainingDocument({
          eventId: ev.event_id,
          documentType: 'attendance_sheet_pdf',
          file,
        });
        toast.success('A digitális jelenléti PDF automatikusan archiválásra került.');
        await loadPartnerEventAttendees(ev, { silent: true });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Nem sikerült automatikusan archiválni a digitális jelenléti PDF-et.';
        setAutoPdfError(message);
        toast.error(message);
      } finally {
        setAutoPdfUploading(false);
      }
    },
    [buildPartnerAttendancePdfInput, loadPartnerEventAttendees, toast]
  );

  useEffect(() => {
    setAutoPdfError(null);
    setPendingSignedScan((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
  }, [selectedTrainingEvent?.event_id]);

  useEffect(() => {
    if (activeTab !== 'training_events' || !selectedTrainingEvent) return;
    if (
      selectedTrainingEvent.status === 'closed' ||
      selectedTrainingEvent.status === 'cancelled' ||
      selectedTrainingEvent.status === 'draft'
    ) {
      return;
    }
    if (attendeesLoading || autoPdfUploading) return;
    const groupType = classifyTrainingAttendeeGroup(eventAttendees);
    if (groupType !== 'registered_only' && groupType !== 'mixed') return;
    if (!areAllRegisteredAttendeesVerified(eventAttendees)) return;

    const hasActiveAttendancePdf = eventDocuments.some(
      (doc) => doc.document_type === 'attendance_sheet_pdf' && doc.delete_status === 'active'
    );
    if (hasActiveAttendancePdf) return;

    const attemptKey = `${selectedTrainingEvent.event_id}:${eventAttendees
      .map((a) => `${a.id}:${a.attendance_status}:${a.recorded_at ?? ''}`)
      .join('|')}`;
    if (autoPdfAttemptedKeyRef.current === attemptKey) return;
    autoPdfAttemptedKeyRef.current = attemptKey;

    void handleAutoArchiveDigitalPdf(selectedTrainingEvent, eventAttendees);
  }, [
    activeTab,
    selectedTrainingEvent,
    eventAttendees,
    eventDocuments,
    attendeesLoading,
    autoPdfUploading,
    handleAutoArchiveDigitalPdf,
  ]);

  const handleManualDownloadAttendancePdf = async (mode: 'digital_summary' | 'paper_signature') => {
    if (!selectedTrainingEvent || pdfGeneratingMode) return;
    setPdfGeneratingMode(mode);
    try {
      const result = await generateTrainingAttendanceSheetPdf(
        buildPartnerAttendancePdfInput(selectedTrainingEvent, eventAttendees, mode)
      );
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült legenerálni a jelenléti ívet.');
    } finally {
      setPdfGeneratingMode(null);
    }
  };

  const handleCancelSignedScanPreview = useCallback(() => {
    setPendingSignedScan((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return null;
    });
    if (signedScanInputRef.current) signedScanInputRef.current.value = '';
    if (signedCameraInputRef.current) signedCameraInputRef.current.value = '';
  }, []);

  const handleSelectSignedScanFile = (file: File | undefined, isCamera: boolean) => {
    if (!file || signedScanUploading) return;
    const isPreviewable =
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      file.name.toLowerCase().endsWith('.pdf');
    const previewUrl = isPreviewable ? URL.createObjectURL(file) : null;
    setPendingSignedScan((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return { file, previewUrl, isCamera };
    });
  };

  const handleConfirmSignedScanUpload = async () => {
    if (!pendingSignedScan || !selectedTrainingEvent || signedScanUploading) return;
    setSignedScanUploading(true);
    try {
      await uploadSafetyTrainingDocument({
        eventId: selectedTrainingEvent.event_id,
        documentType: 'signed_attendance_scan',
        file: pendingSignedScan.file,
      });
      toast.success('Az aláírt jelenléti ív feltöltése sikeres.');
      handleCancelSignedScanPreview();
      await loadPartnerEventAttendees(selectedTrainingEvent, { silent: true });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült feltölteni az aláírt jelenléti ívet.'
      );
    } finally {
      setSignedScanUploading(false);
    }
  };

  const handleLaunchPartnerEventPresentation = async (ev: PartnerAdminTrainingEvent) => {
    if (launchingEventPresentation || ev.status === 'cancelled' || ev.status === 'draft') return;
    setLaunchingEventPresentation(true);
    try {
      if (ev.status === 'scheduled') {
        const started = await startPartnerTrainingEvent(ev.event_id);
        setTrainingEvents((prev) =>
          prev.map((item) =>
            item.event_id === ev.event_id
              ? { ...item, status: started.status, held_at: started.held_at }
              : item
          )
        );
        setSelectedTrainingEvent((prev) =>
          prev && prev.event_id === ev.event_id
            ? { ...prev, status: started.status, held_at: started.held_at }
            : prev
        );
      }

      const pres = await getPartnerTrainingEventPresentation(ev.event_id);
      setEventPlayerSource({
        eventId: pres.event_id,
        versionSnapshot: pres.presentation_snapshot,
      });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült elindítani az esemény prezentációját.'
      );
    } finally {
      setLaunchingEventPresentation(false);
    }
  };

  const handleIssuePartnerAttendeeQr = async (att: PartnerTrainingAttendee) => {
    if (!selectedTrainingEvent || issuingQrAttendeeId) return;
    setIssuingQrAttendeeId(att.id);
    try {
      const issued = await issueTrainingAttendeeCheckinToken(att.id);
      setQrModalState({
        attendeeName: att.full_name,
        eventTitle: selectedTrainingEvent.title,
        issued,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült kiadni a QR jelenléti kódot.');
    } finally {
      setIssuingQrAttendeeId(null);
    }
  };

  const renderPartnerTrainingEventsSection = () => {
    if (!isPartnerAdminUser || !currentPartnerId) return null;
    const isSelectedMutable = Boolean(
      selectedTrainingEvent &&
        ['scheduled', 'in_progress'].includes(selectedTrainingEvent.status)
    );

    return (
      <div className="space-y-4">
        {trainingEventsLoading ? (
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 text-xs text-slate-300">
            Oktatási események betöltése...
          </div>
        ) : trainingEventsError ? (
          <div className="bg-slate-900/80 border border-red-500/40 rounded-2xl p-5 flex items-center justify-between gap-3 text-xs text-red-200">
            <span>{trainingEventsError}</span>
            <button
              type="button"
              onClick={() => void loadPartnerTrainingEvents()}
              className="px-3 py-1.5 bg-blue-500 text-slate-950 font-bold rounded-lg cursor-pointer"
            >
              Újrapróbálás
            </button>
          </div>
        ) : trainingEvents.length === 0 ? (
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
            Ehhez a partnerhez még nincs közzétett oktatási esemény.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="space-y-2">
              {trainingEvents.map((ev) => {
                const isSelected = selectedTrainingEvent?.event_id === ev.event_id;
                return (
                  <button
                    key={ev.event_id}
                    type="button"
                    onClick={() => setSelectedTrainingEvent(ev)}
                    className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                      isSelected
                        ? 'bg-[#0f172a] border-[#5ce1e6] shadow-md'
                        : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#4165b4]/20 text-[#93c5fd] border border-[#4165b4]/40">
                        {PARTNER_EVENT_STATUS_LABELS[ev.status] || ev.status}
                      </span>
                      <span className="text-[10px] font-mono text-[#c4b5fd]">
                        v{ev.presentation_version}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-100">{ev.title}</p>
                    <p className="text-[11px] text-slate-400">Oktató: {ev.trainer_name}</p>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              {selectedTrainingEvent && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-black text-slate-100 flex items-center gap-2">
                        <Users size={16} className="text-[#5ce1e6]" />
                        {selectedTrainingEvent.title} – Résztvevők ({eventAttendees.length})
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        Státusz:{' '}
                        {PARTNER_EVENT_STATUS_LABELS[selectedTrainingEvent.status] ||
                          selectedTrainingEvent.status}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedTrainingEvent.status !== 'cancelled' &&
                        selectedTrainingEvent.status !== 'draft' && (
                          <button
                            type="button"
                            disabled={launchingEventPresentation}
                            onClick={() =>
                              void handleLaunchPartnerEventPresentation(selectedTrainingEvent)
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#5ce1e6] hover:bg-[#49cdd2] text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <Play size={13} />
                            {launchingEventPresentation
                              ? 'Betöltés...'
                              : selectedTrainingEvent.status === 'scheduled'
                              ? 'Oktatás indítása és lejátszása'
                              : selectedTrainingEvent.status === 'in_progress'
                              ? 'Prezentáció lejátszása'
                              : 'Prezentáció visszanézése'}
                          </button>
                        )}
                      {!isSelectedMutable && (
                        <span className="text-[11px] text-[#c4b5fd] bg-[#221933] border border-[#3b2c59] px-2.5 py-1 rounded-full">
                          Írásvédett eseményállapot
                        </span>
                      )}
                    </div>
                  </div>

                  {isSelectedMutable && (
                    <form
                      onSubmit={(e) => void handlePartnerAddAttendee(e)}
                      className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5 text-xs"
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
                              : 'bg-slate-800 text-slate-300 border border-slate-700'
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
                              : 'bg-slate-800 text-slate-300 border border-slate-700'
                          }`}
                        >
                          Külső résztvevő
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {attendeeMode === 'registered' && (
                          <div className="sm:col-span-2 space-y-1">
                            <label className="text-[11px] font-bold text-slate-300">
                              Partner tagja *
                            </label>
                            <select
                              required
                              value={newAttendeeUserId}
                              onChange={(e) => {
                                const uid = e.target.value;
                                setNewAttendeeUserId(uid);
                                const match = partnerMembers.find((m) => m.userId === uid);
                                setNewAttendeeName(
                                  uid && match && !match.fullName.startsWith('Tag (')
                                    ? match.fullName
                                    : ''
                                );
                              }}
                              className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                            >
                              <option value="">Válassz partnerfelhasználót...</option>
                              {partnerMembers
                                .filter((m) => !eventAttendees.some((a) => a.user_id === m.userId))
                                .map((m) => (
                                  <option key={m.userId} value={m.userId}>
                                    {m.fullName}
                                  </option>
                                ))}
                            </select>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-300">Teljes név *</label>
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={150}
                            value={newAttendeeName}
                            onChange={(e) => setNewAttendeeName(e.target.value)}
                            placeholder="Pl. Szabó Péter"
                            className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-300">
                            Munkakör (opcionális)
                          </label>
                          <input
                            type="text"
                            maxLength={120}
                            value={newAttendeeJobTitle}
                            onChange={(e) => setNewAttendeeJobTitle(e.target.value)}
                            placeholder="Pl. Villamosmérnök"
                            className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-slate-300">
                            Jelenléti státusz
                          </label>
                          <select
                            value={newAttendeeStatus}
                            onChange={(e) =>
                              setNewAttendeeStatus(e.target.value as PartnerAttendanceStatus)
                            }
                            className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                          >
                            {(
                              Object.keys(
                                PARTNER_ATTENDEE_STATUS_LABELS
                              ) as PartnerAttendanceStatus[]
                            )
                              .filter((st) => !(attendeeMode === 'registered' && st === 'present'))
                              .map((st) => (
                                <option key={st} value={st}>
                                  {PARTNER_ATTENDEE_STATUS_LABELS[st]}
                                </option>
                              ))}
                          </select>
                        </div>

                        <div className="flex items-end">
                          <button
                            type="submit"
                            disabled={attendeeSaving}
                            className="w-full px-3 py-1.5 bg-[#5ce1e6] hover:bg-[#49cdd2] text-slate-950 rounded-lg font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                          >
                            <UserPlus size={13} />
                            {attendeeSaving ? 'Mentés...' : 'Résztvevő felvétele'}
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {attendeesLoading ? (
                    <p className="text-xs text-slate-400">Résztvevők betöltése...</p>
                  ) : attendeesError ? (
                    <p className="text-xs text-red-300">{attendeesError}</p>
                  ) : eventAttendees.length === 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      Még nincs rögzített résztvevő ehhez az eseményhez.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {eventAttendees.map((att) => {
                        const isEditing = editingAttendeeId === att.id;
                        return (
                          <div
                            key={att.id}
                            className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 text-xs space-y-2"
                          >
                            {isEditing ? (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <input
                                  type="text"
                                  value={editAttendeeName}
                                  onChange={(e) => setEditAttendeeName(e.target.value)}
                                  className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                                  placeholder="Teljes név"
                                />
                                <input
                                  type="text"
                                  value={editAttendeeJobTitle}
                                  onChange={(e) => setEditAttendeeJobTitle(e.target.value)}
                                  className="px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                                  placeholder="Munkakör"
                                />
                                <div className="flex items-center gap-1.5">
                                  <select
                                    value={editAttendeeStatus}
                                    onChange={(e) =>
                                      setEditAttendeeStatus(
                                        e.target.value as PartnerAttendanceStatus
                                      )
                                    }
                                    className="flex-1 px-2 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-slate-100"
                                  >
                                    {(
                                      Object.keys(
                                        PARTNER_ATTENDEE_STATUS_LABELS
                                      ) as PartnerAttendanceStatus[]
                                    ).map((st) => (
                                      <option
                                        key={st}
                                        value={st}
                                        disabled={
                                          Boolean(att.user_id) &&
                                          st === 'present' &&
                                          att.attendance_status !== 'present'
                                        }
                                      >
                                        {PARTNER_ATTENDEE_STATUS_LABELS[st]}
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    disabled={attendeeSaving}
                                    onClick={() => void handlePartnerSaveAttendeeEdit(att)}
                                    className="p-1.5 rounded-lg bg-[#5ce1e6] text-slate-950 cursor-pointer disabled:opacity-40"
                                    title="Mentés"
                                  >
                                    <Check size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingAttendeeId(null)}
                                    className="p-1.5 rounded-lg bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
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
                                    <span className="font-bold text-slate-100">
                                      {att.full_name}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#4165b4]/20 text-[#93c5fd] border border-[#4165b4]/40">
                                      {PARTNER_ATTENDEE_STATUS_LABELS[att.attendance_status]}
                                    </span>
                                    {att.attendance_status === 'present' && att.verification_method && (
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                          att.verification_method === 'qr_token'
                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                            : 'bg-slate-800 text-slate-300 border-slate-700'
                                        }`}
                                      >
                                        {att.verification_method === 'qr_token'
                                          ? 'QR-igazolva'
                                          : 'Kézi rögzítés'}
                                      </span>
                                    )}
                                    <span className="px-2 py-0.5 rounded-md text-[10px] bg-slate-800 text-slate-300 border border-slate-700">
                                      {att.user_id ? 'Regisztrált tag' : 'Külső'}
                                    </span>
                                  </div>
                                  {att.job_title && (
                                    <p className="text-[11px] text-slate-400">
                                      Munkakör: {att.job_title}
                                    </p>
                                  )}
                                </div>

                                {isSelectedMutable && (
                                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                    {selectedTrainingEvent?.status === 'in_progress' &&
                                      att.attendance_status === 'invited' && (
                                        <button
                                          type="button"
                                          disabled={issuingQrAttendeeId === att.id}
                                          onClick={() => void handleIssuePartnerAttendeeQr(att)}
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
                                        void handlePartnerQuickAttendance(
                                          att,
                                          e.target.value as PartnerAttendanceStatus
                                        )
                                      }
                                      className="px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg text-[11px] text-slate-100 disabled:opacity-40"
                                    >
                                      {(
                                        Object.keys(
                                          PARTNER_ATTENDEE_STATUS_LABELS
                                        ) as PartnerAttendanceStatus[]
                                      ).map((st) => (
                                        <option
                                          key={st}
                                          value={st}
                                          disabled={
                                            Boolean(att.user_id) &&
                                            st === 'present' &&
                                            att.attendance_status !== 'present'
                                          }
                                        >
                                          {PARTNER_ATTENDEE_STATUS_LABELS[st]}
                                        </option>
                                      ))}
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
                                      <Pencil size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={deletingAttendeeId === att.id}
                                      onClick={() => void handlePartnerDeleteAttendee(att)}
                                      className="p-1.5 rounded-lg bg-red-500/15 text-red-300 border border-red-500/35 cursor-pointer disabled:opacity-40"
                                      title="Törlés"
                                    >
                                      <Trash2 size={12} />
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

                  {/* Partneradmin dokumentumok (listázás, letöltés, PDF generálás és aláírt ív feltöltés) */}
                  <div className="pt-3 border-t border-slate-800 space-y-2.5">
                    {(() => {
                      const groupType = classifyTrainingAttendeeGroup(eventAttendees);
                      const hasActiveAttendancePdf = eventDocuments.some(
                        (doc) =>
                          doc.document_type === 'attendance_sheet_pdf' &&
                          doc.delete_status === 'active'
                      );
                      const hasActiveSignedScan = eventDocuments.some(
                        (doc) =>
                          doc.document_type === 'signed_attendance_scan' &&
                          doc.delete_status === 'active'
                      );
                      const canManageEventDocs =
                        selectedTrainingEvent.status !== 'cancelled' &&
                        selectedTrainingEvent.status !== 'draft';
                      const canUploadScan =
                        canManageEventDocs && selectedTrainingEvent.status !== 'closed';
                      const allRegVerified = areAllRegisteredAttendeesVerified(eventAttendees);

                      return (
                        <>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-xs font-black text-slate-100 flex items-center gap-1.5">
                              <FileText size={14} className="text-[#5ce1e6]" />
                              Dokumentumok ({eventDocuments.length})
                            </h4>

                            {canManageEventDocs && groupType !== 'empty' && (
                              <div className="flex flex-wrap items-center gap-2">
                                {(groupType === 'registered_only' || groupType === 'mixed') && (
                                  <button
                                    type="button"
                                    disabled={pdfGeneratingMode !== null}
                                    onClick={() =>
                                      void handleManualDownloadAttendancePdf('digital_summary')
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-200 border border-cyan-500/40 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                  >
                                    <Download size={12} />
                                    {pdfGeneratingMode === 'digital_summary'
                                      ? 'Generálás...'
                                      : 'Digitális jelenléti PDF'}
                                  </button>
                                )}

                                {(groupType === 'external_only' || groupType === 'mixed') && (
                                  <button
                                    type="button"
                                    disabled={pdfGeneratingMode !== null}
                                    onClick={() =>
                                      void handleManualDownloadAttendancePdf('paper_signature')
                                    }
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                  >
                                    <Download size={12} />
                                    {pdfGeneratingMode === 'paper_signature'
                                      ? 'Generálás...'
                                      : 'Külső aláírási ív PDF'}
                                  </button>
                                )}

                                {(groupType === 'external_only' || groupType === 'mixed') &&
                                  canUploadScan && (
                                    <>
                                      <input
                                        ref={signedCameraInputRef}
                                        type="file"
                                        accept="image/*"
                                        capture="environment"
                                        className="hidden"
                                        onChange={(e) =>
                                          handleSelectSignedScanFile(e.target.files?.[0], true)
                                        }
                                      />
                                      <button
                                        type="button"
                                        disabled={signedScanUploading || hasActiveSignedScan}
                                        title={
                                          hasActiveSignedScan
                                            ? 'Már van aktív aláírt jelenléti ív feltöltve ehhez az eseményhez.'
                                            : 'Hátsó kamera megnyitása az aláírt ív lefényképezéséhez'
                                        }
                                        onClick={() => signedCameraInputRef.current?.click()}
                                        className="px-2.5 py-1.5 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-200 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                      >
                                        <Camera size={12} />
                                        {hasActiveSignedScan
                                          ? 'Aláírt ív feltöltve'
                                          : 'Aláírt jelenléti ív lefényképezése'}
                                      </button>
                                      <input
                                        ref={signedScanInputRef}
                                        type="file"
                                        accept=".pdf,image/jpeg,image/png,image/webp"
                                        className="hidden"
                                        onChange={(e) =>
                                          handleSelectSignedScanFile(e.target.files?.[0], false)
                                        }
                                      />
                                      <button
                                        type="button"
                                        disabled={signedScanUploading || hasActiveSignedScan}
                                        title={
                                          hasActiveSignedScan
                                            ? 'Már van aktív aláírt jelenléti ív feltöltve ehhez az eseményhez.'
                                            : undefined
                                        }
                                        onClick={() => signedScanInputRef.current?.click()}
                                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                      >
                                        <Upload size={12} />
                                        Fájl kiválasztása
                                      </button>
                                    </>
                                  )}
                              </div>
                            )}
                          </div>

                          {canManageEventDocs &&
                            (groupType === 'registered_only' || groupType === 'mixed') && (
                              <div className="text-[11px] rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-slate-950/60 border-slate-800 text-slate-300">
                                {hasActiveAttendancePdf ? (
                                  <span className="text-emerald-300 font-semibold">
                                    A digitális jelenléti PDF automatikusan archiválásra került.
                                  </span>
                                ) : autoPdfUploading ? (
                                  <span className="text-cyan-300 font-semibold">
                                    Digitális jelenléti PDF automatikus generálása és archiválása...
                                  </span>
                                ) : autoPdfError ? (
                                  <>
                                    <span className="text-rose-300">
                                      Automatikus archiválási hiba: {autoPdfError}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        autoPdfAttemptedKeyRef.current = null;
                                        void handleAutoArchiveDigitalPdf(
                                          selectedTrainingEvent,
                                          eventAttendees
                                        );
                                      }}
                                      className="px-2.5 py-1 rounded-lg bg-rose-950/70 hover:bg-rose-900/70 text-rose-200 border border-rose-500/40 font-bold cursor-pointer"
                                    >
                                      Újrapróbálás
                                    </button>
                                  </>
                                ) : allRegVerified ? (
                                  <span>
                                    Minden regisztrált résztvevő igazolva – digitális jelenléti PDF előkészítése.
                                  </span>
                                ) : (
                                  <span>
                                    Minden regisztrált résztvevő jelenléti igazolása után a digitális jelenléti PDF automatikusan elkészül.
                                  </span>
                                )}
                              </div>
                            )}

                          {pendingSignedScan && canUploadScan && (
                            <div className="rounded-xl border border-emerald-500/40 bg-slate-950/90 p-3 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-bold text-emerald-300">
                                  Aláírt jelenléti ív előnézete (jóváhagyás szükséges)
                                </span>
                                <span className="text-[11px] text-slate-400">
                                  {pendingSignedScan.file.name} (
                                  {formatPartnerDocSize(pendingSignedScan.file.size)})
                                </span>
                              </div>
                              {pendingSignedScan.previewUrl &&
                              pendingSignedScan.file.type.startsWith('image/') ? (
                                <img
                                  src={pendingSignedScan.previewUrl}
                                  alt="Aláírt jelenléti ív előnézet"
                                  className="max-h-72 w-full object-contain rounded-lg border border-slate-800 bg-black/40"
                                />
                              ) : pendingSignedScan.previewUrl ? (
                                <div className="space-y-1.5">
                                  <iframe
                                    src={pendingSignedScan.previewUrl}
                                    title="Aláírt jelenléti ív PDF előnézet"
                                    className="h-72 w-full rounded-lg border border-slate-800 bg-white"
                                  />
                                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                                    <span>PDF dokumentum: {pendingSignedScan.file.name}</span>
                                    <a
                                      href={pendingSignedScan.previewUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-cyan-300 hover:underline font-semibold"
                                    >
                                      Megnyitás új lapon
                                    </a>
                                  </div>
                                </div>
                              ) : (
                                <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/70 text-xs text-slate-300">
                                  Dokumentum kiválasztva: {pendingSignedScan.file.name}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <button
                                  type="button"
                                  disabled={signedScanUploading}
                                  onClick={() =>
                                    pendingSignedScan.isCamera
                                      ? signedCameraInputRef.current?.click()
                                      : signedScanInputRef.current?.click()
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-40"
                                >
                                  {pendingSignedScan.isCamera ? 'Újrafényképezés' : 'Másik fájl'}
                                </button>
                                <button
                                  type="button"
                                  disabled={signedScanUploading}
                                  onClick={handleCancelSignedScanPreview}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-40"
                                >
                                  Mégse
                                </button>
                                <button
                                  type="button"
                                  disabled={signedScanUploading}
                                  onClick={() => void handleConfirmSignedScanUpload()}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                                >
                                  <Check size={12} />
                                  {signedScanUploading
                                    ? 'Feltöltés...'
                                    : 'Jóváhagyás és feltöltés'}
                                </button>
                              </div>
                            </div>
                          )}

                          {canManageEventDocs && groupType === 'mixed' && (
                            <p className="text-[11px] text-amber-300/90 bg-amber-950/30 border border-amber-500/30 rounded-xl px-3 py-2">
                              Vegyes csoport: a regisztrált dolgozók digitális jelenléti PDF-je és a külső résztvevők aláírási íve külön kezelendő.
                            </p>
                          )}

                          {canManageEventDocs && groupType === 'external_only' && (
                            <p className="text-[11px] text-slate-300 bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2">
                              Külső résztvevők esetén töltsd le a papíralapú aláírási ívet, majd töltsd fel az aláírt jelenléti ívet.
                            </p>
                          )}
                        </>
                      );
                    })()}
                    {eventDocuments.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">
                        Nincs elérhető dokumentum ehhez az eseményhez.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {eventDocuments.map((doc) => (
                          <div
                            key={doc.id}
                            className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-100 break-all">
                                  {doc.original_filename}
                                </span>
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#4165b4]/20 text-[#93c5fd] border border-[#4165b4]/40">
                                  {PARTNER_DOC_TYPE_LABELS[doc.document_type] || doc.document_type}
                                </span>
                              </div>
                              <p className="text-[11px] text-slate-400">
                                {formatPartnerDocSize(doc.size_bytes)}
                              </p>
                            </div>

                            {selectedTrainingEvent.status !== 'cancelled' && (
                              <button
                                type="button"
                                disabled={docActionId === doc.id}
                                onClick={() => void handlePartnerOpenDocument(doc)}
                                className="px-2.5 py-1.5 rounded-lg bg-[#4165b4]/20 hover:bg-[#4165b4]/35 text-[#93c5fd] border border-[#4165b4]/40 font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                              >
                                <Download size={12} /> Megnyitás
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderMyTrainingsSection = () => {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/80 border border-slate-800 rounded-2xl p-4">
          <div className="space-y-0.5">
            <h3 className="text-sm font-black text-slate-100 flex items-center gap-2">
              <Calendar size={16} className="text-[#5ce1e6]" />
              Saját oktatásaim
            </h3>
            <p className="text-xs text-slate-400">
              Azok a munkavédelmi oktatások, amelyeken résztvevőként szerepelsz, valamint a saját jelenléti állapotod.
            </p>
          </div>
          <button
            type="button"
            disabled={myTrainingsLoading}
            onClick={() => void loadMyTrainings()}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <RefreshCw size={13} className={myTrainingsLoading ? 'animate-spin' : ''} />
            Frissítés
          </button>
        </div>

        {myTrainingsPartialWarning && (
          <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-3.5 text-xs text-amber-200 flex items-center gap-2">
            <AlertCircle size={15} className="text-amber-400 shrink-0" />
            <span>{myTrainingsPartialWarning}</span>
          </div>
        )}

        {myTrainingsLoading ? (
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 text-xs text-slate-300">
            Saját oktatások és jelenléti adatok betöltése...
          </div>
        ) : myTrainingsError ? (
          <div className="bg-slate-900/80 border border-red-500/40 rounded-2xl p-5 flex items-center justify-between gap-3 text-xs text-red-200">
            <span className="flex items-center gap-2">
              <AlertCircle size={15} className="text-red-400 shrink-0" />
              {myTrainingsError}
            </span>
            <button
              type="button"
              onClick={() => void loadMyTrainings()}
              className="px-3 py-1.5 bg-blue-500 text-slate-950 font-bold rounded-lg cursor-pointer shrink-0"
            >
              Újrapróbálás
            </button>
          </div>
        ) : myTrainings.length === 0 ? (
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
            <Calendar size={28} className="mx-auto text-slate-500" />
            <p className="text-sm font-bold text-slate-200">
              Még nincs hozzád rendelt oktatási esemény
            </p>
            <p className="text-xs text-slate-400">
              Ha egy munkavédelmi oktatásra meghívnak vagy rögzítik a részvételedet, itt fog megjelenni.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {myTrainings.map(({ attendee, event, summary }) => {
              const evMeta = MY_EVENT_STATUS_META[event.status] || {
                label: event.status,
                cls: 'bg-slate-800 text-slate-300 border-slate-700',
              };
              const attMeta = MY_ATTENDANCE_STATUS_META[attendee.attendance_status] || {
                label: attendee.attendance_status,
                cls: 'bg-slate-800 text-slate-300 border-slate-700',
              };
              const typeLabel =
                TRAINING_TYPE_LABELS_HU[event.training_type] || event.training_type;

              return (
                <div
                  key={`${attendee.id}-${event.event_id}`}
                  className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3 shadow-lg"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${evMeta.cls}`}
                    >
                      {evMeta.label}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${attMeta.cls}`}
                    >
                      Saját jelenlét: {attMeta.label}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h4 className="text-base font-black text-slate-100 break-words">
                      {event.title}
                    </h4>
                    <p className="text-xs text-[#c4b5fd] font-semibold">{typeLabel}</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                    <div className="space-y-0.5">
                      <p className="text-[11px] text-slate-400">Oktató</p>
                      <p className="text-slate-100 font-semibold">{event.trainer_name}</p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] text-slate-400 flex items-center gap-1">
                        <MapPin size={11} className="text-[#5ce1e6]" /> Helyszín
                      </p>
                      <p className="text-slate-100">
                        {event.location || 'Nincs megadva'}
                      </p>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Clock size={11} className="text-[#93c5fd]" /> Tervezett időpont
                      </p>
                      <p className="text-slate-100">
                        {formatTrainingDateTimeHu(event.scheduled_at)}
                      </p>
                    </div>
                    {event.held_at && (
                      <div className="space-y-0.5">
                        <p className="text-[11px] text-slate-400 flex items-center gap-1">
                          <Clock size={11} className="text-emerald-400" /> Megtartás időpontja
                        </p>
                        <p className="text-slate-100">
                          {formatTrainingDateTimeHu(event.held_at)}
                        </p>
                      </div>
                    )}
                  </div>

                  {summary && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300 pt-1">
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800">
                        Összesen: <strong className="text-slate-100">{summary.total_attendees}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800">
                        Jelen volt: <strong className="text-emerald-300">{summary.present_count}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800">
                        Hiányzott: <strong className="text-red-300">{summary.absent_count}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800">
                        Igazoltan távol: <strong className="text-[#c4b5fd]">{summary.excused_count}</strong>
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800">
                        Meghívva: <strong className="text-[#93c5fd]">{summary.invited_count}</strong>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const handleSubmitForReviewCourse = async (id: string) => {
    try {
      await setCourseStatus(id, 'pending');
      toast.success('Tananyag beküldve ellenőrzésre.');
      await loadData();
    } catch (e) {
      console.warn('Hiba a tananyag beküldésekor:', e);
      toast.error(e instanceof Error ? e.message : 'Hiba a tananyag beküldésekor.');
    }
  };

  const handleSubmitForReviewQuiz = async (id: string) => {
    try {
      await setQuizStatus(id, 'pending');
      toast.success('Teszt beküldve ellenőrzésre.');
      await loadData();
    } catch (e) {
      console.warn('Hiba a teszt beküldésekor:', e);
      toast.error(e instanceof Error ? e.message : 'Hiba a teszt beküldésekor.');
    }
  };

  const handleDeleteCourse = (id: string) => {
    setConfirmState({
      title: 'Tananyag törlése',
      message: 'Biztosan törölni szeretnéd ezt a saját tananyagot?',
      onConfirm: async () => {
        try {
          await deleteCourse(id);
          toast.success('Tananyag törölve.');
          await loadData();
        } catch (e) {
          console.warn('Hiba a tananyag törlésekor:', e);
          toast.error(e instanceof Error ? e.message : 'Hiba a tananyag törlésekor.');
        }
      },
    });
  };

  const handleDeleteQuiz = (id: string) => {
    setConfirmState({
      title: 'Teszt törlése',
      message: 'Biztosan törölni szeretnéd ezt a saját tesztet?',
      onConfirm: async () => {
        try {
          await deleteQuiz(id);
          toast.success('Teszt törölve.');
          await loadData();
        } catch (e) {
          console.warn('Hiba a teszt törlésekor:', e);
          toast.error(e instanceof Error ? e.message : 'Hiba a teszt törlésekor.');
        }
      },
    });
  };

  const renderPartnerSafetyExpertsSection = () => {
    if (!isActualPartnerAdmin || !currentPartnerId) return null;

    const expertNameById = new Map<string, string>();
    for (const ex of activeSafetyExpertsList) {
      expertNameById.set(ex.user_id, ex.full_name);
    }
    const collabByExpertId = new Map<string, ExpertPartnerCollaborationRecord>();
    for (const rec of partnerCollaborations) {
      collabByExpertId.set(rec.expert_user_id, rec);
    }

    const incomingExpertRequests = partnerCollaborations.filter(
      (c) => c.status === 'pending' && c.initiated_by_side === 'expert'
    );
    const activeExperts = partnerCollaborations.filter((c) => c.status === 'active');
    const outgoingPartnerRequests = partnerCollaborations.filter(
      (c) =>
        (c.status === 'pending' && c.initiated_by_side === 'partner') ||
        c.status === 'rejected' ||
        c.status === 'revoked'
    );
    const selectableExperts = activeSafetyExpertsList.filter((ex) => {
      const existing = collabByExpertId.get(ex.user_id);
      return !existing || (existing.status !== 'active' && existing.status !== 'pending');
    });

    const busy = partnerCollabActionKey !== null;

    return (
      <div className="space-y-5">
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck size={18} className="text-[#5ce1e6]" />
              Munkavédelmi szakértők
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Válassz aktív munkavédelmi szakértőt, vagy bíráld el a beérkező együttműködési felkéréseket. A kapcsolat csak mindkét fél elfogadásával válik aktívvá.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadPartnerSafetyCollaborations()}
            disabled={partnerCollabLoading || busy}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-[#93c5fd] border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 self-start sm:self-auto"
          >
            <RefreshCw size={13} className={partnerCollabLoading ? 'animate-spin' : ''} />
            Frissítés
          </button>
        </div>

        {partnerCollabError && (
          <div className="p-3 rounded-xl bg-red-950/50 border border-red-500/35 text-xs text-red-200 flex items-center gap-2">
            <AlertCircle size={14} className="text-red-300 shrink-0" />
            <span>{partnerCollabError}</span>
          </div>
        )}

        {partnerCollabLoading ? (
          <div className="p-8 text-center text-xs text-slate-400 bg-slate-900/50 border border-slate-800 rounded-2xl">
            Munkavédelmi szakértők és együttműködések betöltése...
          </div>
        ) : (
          <div className="space-y-5">
            {/* Beérkező szakértői felkérések */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#5ce1e6]">
                Beérkező szakértői felkérések ({incomingExpertRequests.length})
              </h3>
              {incomingExpertRequests.length === 0 ? (
                <p className="text-xs text-slate-400">Nincs beérkező, elbírálásra váró szakértői felkérés.</p>
              ) : (
                <div className="space-y-2">
                  {incomingExpertRequests.map((rec) => {
                    const name =
                      expertNameById.get(rec.expert_user_id) ||
                      `Szakértő (${rec.expert_user_id.slice(0, 8)})`;
                    return (
                      <div
                        key={`in-${rec.expert_user_id}`}
                        className="p-3 rounded-xl bg-slate-950/70 border border-[#2b3f6b] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white">{name}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#162738] text-[#5ce1e6] border border-[#5ce1e6]/40">
                            Függőben – Beérkező felkérés
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRespondExpertCollab(rec, true)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <Check size={13} /> Elfogadás
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRespondExpertCollab(rec, false)}
                            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/35 flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            <XCircle size={13} /> Elutasítás
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Aktív szakértők */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                Aktív szakértők ({activeExperts.length})
              </h3>
              {activeExperts.length === 0 ? (
                <p className="text-xs text-slate-400">Jelenleg nincs aktív munkavédelmi szakértői együttműködés.</p>
              ) : (
                <div className="space-y-2">
                  {activeExperts.map((rec) => {
                    const name =
                      expertNameById.get(rec.expert_user_id) ||
                      `Szakértő (${rec.expert_user_id.slice(0, 8)})`;
                    return (
                      <div
                        key={`act-${rec.expert_user_id}`}
                        className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-white">{name}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                            Aktív együttműködés
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleTerminateExpertCollab(rec, name)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/35 flex items-center gap-1 cursor-pointer disabled:opacity-40 self-start sm:self-auto"
                        >
                          <Ban size={13} /> Együttműködés megszüntetése
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Kimenő partneri felkérések és előzmények */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#c4b5fd]">
                Kimenő partneri felkérések és előzmények ({outgoingPartnerRequests.length})
              </h3>
              {outgoingPartnerRequests.length === 0 ? (
                <p className="text-xs text-slate-400">Nincs függőben lévő kimenő felkérés vagy lezárt előzmény.</p>
              ) : (
                <div className="space-y-2">
                  {outgoingPartnerRequests.map((rec) => {
                    const name =
                      expertNameById.get(rec.expert_user_id) ||
                      `Szakértő (${rec.expert_user_id.slice(0, 8)})`;
                    const statusMeta =
                      rec.status === 'pending'
                        ? { label: 'Függőben (szakértő válaszára vár)', cls: 'bg-[#162033] text-[#93c5fd] border-[#2b3f6b]' }
                        : rec.status === 'rejected'
                        ? { label: 'Elutasítva', cls: 'bg-red-500/15 text-red-300 border-red-500/35' }
                        : { label: 'Megszüntetve', cls: 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]' };
                    return (
                      <div
                        key={`out-${rec.expert_user_id}`}
                        className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2"
                      >
                        <span className="text-xs font-bold text-white">{name}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Aktív szakértők listája */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-white">
                Aktív munkavédelmi szakértők ({selectableExperts.length})
              </h3>
              {selectableExperts.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Jelenleg nincs további választható aktív munkavédelmi szakértő.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {selectableExperts.map((expert) => {
                    const prev = collabByExpertId.get(expert.user_id);
                    return (
                      <div
                        key={expert.user_id}
                        className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{expert.full_name}</p>
                          <p className="text-[11px] text-slate-400">Aktív munkavédelmi szakértő</p>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleRequestExpertCollab(expert.user_id)}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#4165b4] hover:bg-[#365496] text-white shrink-0 cursor-pointer disabled:opacity-40"
                        >
                          {prev ? 'Újbóli felkérés' : 'Együttműködés kérése'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  if (!hasPartnerAccess) {
    if (isAdminTheme) {
      return (
        <div
          style={{ borderColor: cardBorder, color: textColor }}
          className="et-admin-glass max-w-lg mx-auto border rounded-2xl p-6 text-center space-y-2"
        >
          <AlertCircle className="mx-auto text-amber-400" size={28} />
          <h2 style={{ color: textColor }} className="text-lg font-bold">Nincs jogosult partnerfiók</h2>
          <p style={{ color: mutedTextColor }} className="text-sm">
            A partner oktatási anyagok eléréséhez érvényes partner-hozzárendelés vagy adminisztrátori jogosultság szükséges.
          </p>
        </div>
      );
    }

    return (
      <div className="p-6">
        <div className="max-w-lg mx-auto bg-slate-900/80 border border-slate-800 rounded-2xl p-6 text-center space-y-2 shadow-sm">
          <AlertCircle className="mx-auto text-amber-400" size={28} />
          <h2 className="text-lg font-bold text-slate-100">Nincs jogosult partnerfiók</h2>
          <p className="text-sm text-slate-400">
            A partner oktatási anyagok eléréséhez érvényes partner-hozzárendelés vagy adminisztrátori jogosultság szükséges.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      style={isAdminTheme ? { color: textColor } : undefined}
      className={isAdminTheme ? 'space-y-6 animate-fadeIn' : 'space-y-6 sm:space-y-8 animate-fadeIn text-slate-100'}
    >
      {isAdminTheme ? (
        <>
          <AdminPageHeader
            title="Partneri Oktatási Tananyagok & Tesztek"
            description="Hozz létre oktatási anyagokat és teszteket, majd küldd be őket ellenőrzésre az adminisztrátornak."
            icon={<BookOpen size={20} />}
            badge={
              currentPartnerName ? (
                <span
                  style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}40`, color: badgeTextColor }}
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
                >
                  {currentPartnerName}
                </span>
              ) : undefined
            }
            cardBorder={cardBorder}
            cardHighlight={cardHighlight}
            textColor={textColor}
            mutedTextColor={mutedTextColor}
            actions={
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingCourse(null);
                    setCourseModalOpen(true);
                  }}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring border px-4 py-2 text-xs sm:text-sm"
                >
                  <Plus size={15} /> Új Saját Tananyag
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuiz(null);
                    setQuizModalOpen(true);
                  }}
                  style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                  className="et-admin-btn-primary et-focus-ring px-5 py-2 text-xs sm:text-sm"
                >
                  <Plus size={15} /> Új Saját Teszt
                </button>
              </div>
            }
          />

          {/* Tabs Bar */}
          <div
            style={{ borderColor: cardBorder }}
            className="et-admin-glass rounded-2xl p-3 sm:p-4 border flex flex-wrap items-center gap-2 sm:gap-3"
          >
            <button
              type="button"
              onClick={() => setActiveTab('courses')}
              style={
                activeTab === 'courses'
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`${activeTab === 'courses' ? 'et-admin-btn-primary' : 'et-admin-btn-secondary border'} et-focus-ring px-4 py-2 text-xs`}
            >
              <BookOpen size={14} /> Saját Tananyagok ({courses.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('quizzes')}
              style={
                activeTab === 'quizzes'
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`${activeTab === 'quizzes' ? 'et-admin-btn-primary' : 'et-admin-btn-secondary border'} et-focus-ring px-4 py-2 text-xs`}
            >
              <HelpCircle size={14} /> Saját Tesztek ({quizzes.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('presentations')}
              style={
                activeTab === 'presentations'
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`${activeTab === 'presentations' ? 'et-admin-btn-primary' : 'et-admin-btn-secondary border'} et-focus-ring px-4 py-2 text-xs`}
            >
              <Presentation size={14} /> Munkavédelmi prezentációk
            </button>
            {isPartnerAdminUser && (
              <button
                type="button"
                onClick={() => setActiveTab('training_events')}
                style={
                  activeTab === 'training_events'
                    ? { backgroundColor: cardHighlight, color: highlightTextColor }
                    : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
                }
                className={`${activeTab === 'training_events' ? 'et-admin-btn-primary' : 'et-admin-btn-secondary border'} et-focus-ring px-4 py-2 text-xs`}
              >
                <Calendar size={14} /> Oktatási események
              </button>
            )}
            {isActualPartnerAdmin && currentPartnerId && (
              <button
                type="button"
                onClick={() => setActiveTab('attendance_reports')}
                style={
                  activeTab === 'attendance_reports'
                    ? { backgroundColor: cardHighlight, color: highlightTextColor }
                    : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
                }
                className={`${activeTab === 'attendance_reports' ? 'et-admin-btn-primary' : 'et-admin-btn-secondary border'} et-focus-ring px-4 py-2 text-xs`}
              >
                <UserCheck size={14} /> Jelenléti kimutatások
              </button>
            )}
            {isActualPartnerAdmin && currentPartnerId && (
              <button
                type="button"
                onClick={() => setActiveTab('safety_experts')}
                style={
                  activeTab === 'safety_experts'
                    ? { backgroundColor: cardHighlight, color: highlightTextColor }
                    : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
                }
                className={`${activeTab === 'safety_experts' ? 'et-admin-btn-primary' : 'et-admin-btn-secondary border'} et-focus-ring px-4 py-2 text-xs`}
              >
                <ShieldCheck size={14} /> Munkavédelmi szakértők
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('my_trainings')}
              style={
                activeTab === 'my_trainings'
                  ? { backgroundColor: cardHighlight, color: highlightTextColor }
                  : { backgroundColor: inputBg, borderColor: cardBorder, color: textColor }
              }
              className={`${activeTab === 'my_trainings' ? 'et-admin-btn-primary' : 'et-admin-btn-secondary border'} et-focus-ring px-4 py-2 text-xs`}
            >
              <Calendar size={14} /> Saját oktatásaim
            </button>
          </div>

          {/* COURSES CARDS (ADMIN THEME) */}
          {activeTab === 'courses' && (
            <div className="et-admin-grid grid grid-cols-1 md:grid-cols-2">
              {courses.length === 0 ? (
                <div className="md:col-span-2">
                  <AdminEmptyState
                    icon={<BookOpen size={24} />}
                    title="Még nincs saját tananyagod"
                    description="Hozz létre egy új tananyagot a fenti gombra kattintva!"
                    cardBorder={cardBorder}
                    cardHighlight={cardHighlight}
                    textColor={textColor}
                    mutedTextColor={mutedTextColor}
                  />
                </div>
              ) : (
                courses.map((course) => {
                  const badge = STATUS_BADGE[course.status] || {
                    label: 'Elbírálás alatt',
                    class: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
                  };

                  return (
                    <div
                      key={course.id}
                      style={{ borderColor: cardBorder, color: textColor }}
                      className="et-admin-glass et-dashboard-enter rounded-2xl border p-5 sm:p-6 space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                          <span style={{ color: mutedTextColor }} className="et-admin-muted font-semibold">
                            {course.chapters?.length || 0} fejezet
                          </span>
                        </div>

                        <h3 style={{ color: textColor }} className="text-base sm:text-lg font-bold">{course.title}</h3>
                        <p style={{ color: mutedTextColor }} className="text-xs font-medium line-clamp-2">{course.excerpt}</p>

                        {course.status === 'rejected' && course.rejection_note && (
                          <div className="bg-red-950/40 border border-red-500/30 rounded-xl p-3 text-xs space-y-1">
                            <span className="font-extrabold text-red-300 flex items-center gap-1">
                              <AlertCircle size={14} /> Adminisztrátori Indoklás Az Elutasításról:
                            </span>
                            <p className="text-red-200 font-medium">{course.rejection_note}</p>
                          </div>
                        )}
                      </div>

                      <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex flex-wrap items-center justify-between gap-2">
                        {course.status === 'draft' || course.status === 'rejected' ? (
                          <button
                            type="button"
                            onClick={() => handleSubmitForReviewCourse(course.id)}
                            style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                            className="et-admin-btn-primary et-focus-ring px-3.5 py-2 text-xs"
                          >
                            <Send size={13} /> Beküldés Ellenőrzésre
                          </button>
                        ) : (
                          <span style={{ color: mutedTextColor }} className="text-[11px] font-semibold italic">Beküldve ellenőrzésre</span>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCourse(course);
                              setCourseModalOpen(true);
                            }}
                            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                            className="et-admin-btn-secondary et-focus-ring border !p-2"
                            title="Szerkesztés"
                            aria-label="Tananyag szerkesztése"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCourse(course.id)}
                            className="et-admin-btn-danger et-focus-ring !p-2"
                            title="Törlés"
                            aria-label="Tananyag törlése"
                          >
                            <XCircle size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* QUIZZES CARDS (ADMIN THEME) */}
          {activeTab === 'quizzes' && (
            <div className="et-admin-grid grid grid-cols-1 md:grid-cols-2">
              {quizzes.length === 0 ? (
                <div className="md:col-span-2">
                  <AdminEmptyState
                    icon={<HelpCircle size={24} />}
                    title="Még nincs saját teszted"
                    description="Hozz létre egy új tesztet a fenti gombra kattintva!"
                    cardBorder={cardBorder}
                    cardHighlight={cardHighlight}
                    textColor={textColor}
                    mutedTextColor={mutedTextColor}
                  />
                </div>
              ) : (
                quizzes.map((quiz) => {
                  const badge = STATUS_BADGE[quiz.status] || {
                    label: 'Elbírálás alatt',
                    class: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
                  };

                  return (
                    <div
                      key={quiz.id}
                      style={{ borderColor: cardBorder, color: textColor }}
                      className="et-admin-glass et-dashboard-enter rounded-2xl border p-5 sm:p-6 space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                          <span style={{ color: mutedTextColor }} className="et-admin-muted font-semibold">
                            {quiz.questions?.length || 0} kérdés
                          </span>
                        </div>

                        <h3 style={{ color: textColor }} className="text-base sm:text-lg font-bold">{quiz.title}</h3>
                        <p style={{ color: mutedTextColor }} className="text-xs font-medium line-clamp-2">{quiz.description}</p>

                        {quiz.status === 'rejected' && quiz.rejection_note && (
                          <div className="bg-red-950/40 border border-red-500/30 rounded-xl p-3 text-xs space-y-1">
                            <span className="font-extrabold text-red-300 flex items-center gap-1">
                              <AlertCircle size={14} /> Adminisztrátori Indoklás Az Elutasításról:
                            </span>
                            <p className="text-red-200 font-medium">{quiz.rejection_note}</p>
                          </div>
                        )}
                      </div>

                      <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex flex-wrap items-center justify-between gap-2">
                        {quiz.status === 'draft' || quiz.status === 'rejected' ? (
                          <button
                            type="button"
                            onClick={() => handleSubmitForReviewQuiz(quiz.id)}
                            style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                            className="et-admin-btn-primary et-focus-ring px-3.5 py-2 text-xs"
                          >
                            <Send size={13} /> Beküldés Ellenőrzésre
                          </button>
                        ) : (
                          <span style={{ color: mutedTextColor }} className="text-[11px] font-semibold italic">Beküldve ellenőrzésre</span>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingQuiz(quiz);
                              setQuizModalOpen(true);
                            }}
                            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                            className="et-admin-btn-secondary et-focus-ring border !p-2"
                            title="Szerkesztés"
                            aria-label="Teszt szerkesztése"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuiz(quiz.id)}
                            className="et-admin-btn-danger et-focus-ring !p-2"
                            title="Törlés"
                            aria-label="Teszt törlése"
                          >
                            <XCircle size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'presentations' && <PartnerSharedPresentationsTab />}
          {activeTab === 'training_events' && renderPartnerTrainingEventsSection()}
          {activeTab === 'attendance_reports' && isActualPartnerAdmin && currentPartnerId && (
            <SafetyTrainingReportsView scope="partner" partnerId={currentPartnerId} />
          )}
          {activeTab === 'safety_experts' && renderPartnerSafetyExpertsSection()}
          {activeTab === 'my_trainings' && renderMyTrainingsSection()}
        </>
      ) : (
        <>
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-blue-950/40 to-slate-900 border border-blue-500/20 rounded-2xl p-4 sm:p-6 md:p-8 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4 sm:gap-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold uppercase tracking-wider">
                <BookOpen size={13} /> {currentPartnerName ? `${currentPartnerName} • ` : ''}Oktatás &amp; Tesztek
              </div>
              <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-white tracking-tight">
                Saját Oktatási Tananyagok &amp; Tesztek
              </h1>
              <p className="text-slate-400 text-xs sm:text-sm max-w-2xl leading-relaxed">
                Hozz létre oktatási anyagokat és teszteket, majd küldd be őket ellenőrzésre az adminisztrátornak.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                onClick={() => {
                  setEditingCourse(null);
                  setCourseModalOpen(true);
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus size={15} /> Új Saját Tananyag
              </button>
              <button
                onClick={() => {
                  setEditingQuiz(null);
                  setQuizModalOpen(true);
                }}
                className="w-full sm:w-auto px-5 py-2.5 bg-blue-500 hover:bg-blue-400 text-slate-950 font-bold text-xs sm:text-sm rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-lg shadow-blue-500/20"
              >
                <Plus size={15} /> Új Saját Teszt
              </button>
            </div>
          </div>

          {/* Tabs Bar */}
          <div className="bg-slate-900/80 rounded-2xl p-3 sm:p-4 border border-slate-800 shadow-lg flex flex-wrap items-center gap-2 sm:gap-3">
            <button
              onClick={() => setActiveTab('courses')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'courses'
                  ? 'bg-blue-500 text-slate-950 shadow-md'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <BookOpen size={14} /> Saját Tananyagok ({courses.length})
            </button>
            <button
              onClick={() => setActiveTab('quizzes')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'quizzes'
                  ? 'bg-blue-500 text-slate-950 shadow-md'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <HelpCircle size={14} /> Saját Tesztek ({quizzes.length})
            </button>
            <button
              onClick={() => setActiveTab('presentations')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'presentations'
                  ? 'bg-blue-500 text-slate-950 shadow-md'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <Presentation size={14} /> Munkavédelmi prezentációk
            </button>
            {isPartnerAdminUser && (
              <button
                onClick={() => setActiveTab('training_events')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'training_events'
                    ? 'bg-blue-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                }`}
              >
                <Calendar size={14} /> Oktatási események
              </button>
            )}
            {isActualPartnerAdmin && currentPartnerId && (
              <button
                type="button"
                onClick={() => setActiveTab('attendance_reports')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'attendance_reports'
                    ? 'bg-blue-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                }`}
              >
                <UserCheck size={14} /> Jelenléti kimutatások
              </button>
            )}
            {isActualPartnerAdmin && currentPartnerId && (
              <button
                type="button"
                onClick={() => setActiveTab('safety_experts')}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                  activeTab === 'safety_experts'
                    ? 'bg-blue-500 text-slate-950 shadow-md'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
                }`}
              >
                <ShieldCheck size={14} /> Munkavédelmi szakértők
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('my_trainings')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                activeTab === 'my_trainings'
                  ? 'bg-blue-500 text-slate-950 shadow-md'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-700'
              }`}
            >
              <Calendar size={14} /> Saját oktatásaim
            </button>
          </div>

          {/* COURSES CARDS */}
          {activeTab === 'courses' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              {courses.length === 0 ? (
                <div className="md:col-span-2 bg-slate-900/80 rounded-2xl border border-slate-800 p-10 sm:p-12 text-center space-y-3 shadow-lg">
                  <BookOpen size={48} className="mx-auto text-slate-600" />
                  <h3 className="text-lg font-bold text-slate-200">Még nincs saját tananyagod</h3>
                  <p className="text-slate-400 text-xs">Hozz létre egy új tananyagot a fenti gombra kattintva!</p>
                </div>
              ) : (
                courses.map((course) => {
                  const badge = STATUS_BADGE[course.status] || {
                    label: 'Elbírálás alatt',
                    class: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
                  };

                  return (
                    <div
                      key={course.id}
                      className="bg-slate-900/80 rounded-2xl border border-slate-800 p-5 sm:p-6 shadow-lg space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400">
                            {course.chapters?.length || 0} fejezet
                          </span>
                        </div>

                        <h3 className="text-base sm:text-lg font-bold text-white">{course.title}</h3>
                        <p className="text-xs text-slate-400 font-medium line-clamp-2">{course.excerpt}</p>

                        {/* REJECTION NOTE CALLOUT IF REJECTED BY ADMIN */}
                        {course.status === 'rejected' && course.rejection_note && (
                          <div className="bg-red-950/40 border border-red-500/30 rounded-xl p-3 text-xs space-y-1">
                            <span className="font-extrabold text-red-300 flex items-center gap-1">
                              <AlertCircle size={14} /> Adminisztrátori Indoklás Az Elutasításról:
                            </span>
                            <p className="text-red-200 font-medium">{course.rejection_note}</p>
                          </div>
                        )}
                      </div>

                      <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        {course.status === 'draft' || course.status === 'rejected' ? (
                          <button
                            onClick={() => handleSubmitForReviewCourse(course.id)}
                            className="px-3.5 py-2 bg-blue-500 hover:bg-blue-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send size={13} /> Beküldés Ellenőrzésre
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-semibold italic">Beküldve ellenőrzésre</span>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              setEditingCourse(course);
                              setCourseModalOpen(true);
                            }}
                            className="p-2 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl cursor-pointer"
                            title="Szerkesztés"
                            aria-label="Tananyag szerkesztése"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => handleDeleteCourse(course.id)}
                            className="p-2 text-slate-300 hover:text-red-400 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl cursor-pointer"
                            title="Törlés"
                            aria-label="Tananyag törlése"
                          >
                            <XCircle size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* QUIZZES CARDS */}
          {activeTab === 'quizzes' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
              {quizzes.length === 0 ? (
                <div className="md:col-span-2 bg-slate-900/80 rounded-2xl border border-slate-800 p-10 sm:p-12 text-center space-y-3 shadow-lg">
                  <HelpCircle size={48} className="mx-auto text-slate-600" />
                  <h3 className="text-lg font-bold text-slate-200">Még nincs saját teszted</h3>
                  <p className="text-slate-400 text-xs">Hozz létre egy új tesztet a fenti gombra kattintva!</p>
                </div>
              ) : (
                quizzes.map((quiz) => {
                  const badge = STATUS_BADGE[quiz.status] || {
                    label: 'Elbírálás alatt',
                    class: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
                  };

                  return (
                    <div
                      key={quiz.id}
                      className="bg-slate-900/80 rounded-2xl border border-slate-800 p-5 sm:p-6 shadow-lg space-y-4 flex flex-col justify-between"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400">
                            {quiz.questions?.length || 0} kérdés
                          </span>
                        </div>

                        <h3 className="text-base sm:text-lg font-bold text-white">{quiz.title}</h3>
                        <p className="text-xs text-slate-400 font-medium line-clamp-2">{quiz.description}</p>

                        {quiz.status === 'rejected' && quiz.rejection_note && (
                          <div className="bg-red-950/40 border border-red-500/30 rounded-xl p-3 text-xs space-y-1">
                            <span className="font-extrabold text-red-300 flex items-center gap-1">
                              <AlertCircle size={14} /> Adminisztrátori Indoklás Az Elutasításról:
                            </span>
                            <p className="text-red-200 font-medium">{quiz.rejection_note}</p>
                          </div>
                        )}
                      </div>

                      <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        {quiz.status === 'draft' || quiz.status === 'rejected' ? (
                          <button
                            onClick={() => handleSubmitForReviewQuiz(quiz.id)}
                            className="px-3.5 py-2 bg-blue-500 hover:bg-blue-400 text-slate-950 font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send size={13} /> Beküldés Ellenőrzésre
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-semibold italic">Beküldve ellenőrzésre</span>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => {
                              setEditingQuiz(quiz);
                              setQuizModalOpen(true);
                            }}
                            className="p-2 text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl cursor-pointer"
                            title="Szerkesztés"
                            aria-label="Teszt szerkesztése"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={() => handleDeleteQuiz(quiz.id)}
                            className="p-2 text-slate-300 hover:text-red-400 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl cursor-pointer"
                            title="Törlés"
                            aria-label="Teszt törlése"
                          >
                            <XCircle size={15} />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'presentations' && <PartnerSharedPresentationsTab />}
          {activeTab === 'training_events' && renderPartnerTrainingEventsSection()}
          {activeTab === 'attendance_reports' && isActualPartnerAdmin && currentPartnerId && (
            <SafetyTrainingReportsView scope="partner" partnerId={currentPartnerId} />
          )}
          {activeTab === 'safety_experts' && renderPartnerSafetyExpertsSection()}
          {activeTab === 'my_trainings' && renderMyTrainingsSection()}
        </>
      )}

      {/* EDIT MODALS */}
      <EditCourseModal
        course={editingCourse}
        isOpen={courseModalOpen}
        onClose={() => setCourseModalOpen(false)}
        onSaved={loadData}
        partnerId={currentPartnerId}
        partnerName={currentPartnerName}
        forceAdminTheme={isAdminTheme}
      />

      <EditQuizModal
        quiz={editingQuiz}
        isOpen={quizModalOpen}
        onClose={() => setQuizModalOpen(false)}
        onSaved={loadData}
        partnerId={currentPartnerId}
        partnerName={currentPartnerName}
        forceAdminTheme={isAdminTheme}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          if (!confirmState) return;
          try {
            await confirmState.onConfirm();
          } finally {
            setConfirmState(null);
          }
        }}
        onCancel={() => setConfirmState(null)}
      />

      <SafetyPresentationPlayerModal
        open={Boolean(eventPlayerSource)}
        trainingEvent={eventPlayerSource}
        onClose={() => setEventPlayerSource(null)}
      />

      <TrainingAttendeeQrModal
        open={Boolean(qrModalState)}
        attendeeName={qrModalState?.attendeeName || ''}
        eventTitle={qrModalState?.eventTitle || ''}
        issued={qrModalState?.issued || null}
        onClose={() => {
          setQrModalState(null);
          if (selectedTrainingEvent) {
            void loadPartnerEventAttendees(selectedTrainingEvent, { silent: true });
          }
        }}
      />

    </div>
  );
}
