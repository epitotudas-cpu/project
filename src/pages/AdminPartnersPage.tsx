import { useState, useEffect, useRef } from 'react';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Plus,
  Globe,
  Edit2,
  Trash2,
  Mail,
  Copy,
  Check,
  KeyRound,
  XCircle,
  Users,
  UserPlus,
  Inbox,
  UserCheck,
  UserX,
  Send,
  AlertTriangle,
  Archive,
  RotateCcw,
  Tag,
  ShieldCheck,
  Search,
} from 'lucide-react';
import {
  listPartners,
  createPartner,
  updatePartner,
  deletePartner,
  getAllPartnerOffers,
  updatePartnerOffer,
  deletePartnerOffer,
  getCategoryLabel,
  assignInstructorTrade,
  listInstructorTrades,
  listSchoolInstructors,
  generateStudentInvitationCode,
  listStudentInvitationCodes,
  type PartnerCategory,
  type ExtendedPartner,
  type PartnerOfferItem,
  type PartnerUserTrade,
  type StudentInvitationCode,
} from '../services/partnerService';
import { getTradeItems } from '../services/tradeService';
import PartnerEditorModal from '../components/PartnerEditorModal';
import {
  createInvitation,
  listInvitations,
  revokeInvitation,
  updateInvitation,
  deleteInvitation,
  sendInvitationEmail,
  generateEmailTemplate,
  type PartnerInvitation,
} from '../services/partnerInvitationService';
import {
  listPartnerApplications,
  updateApplicationStatus,
  approveAndOnboardPartnerApplication,
  type PartnerApplication,
} from '../services/partnerApplicationService';
import { checkEmailExists } from '../services/userService';
import {
  listSafetyExperts,
  grantSafetyExpertAccess,
  revokeSafetyExpertAccess,
  partitionSafetyExpertsByStatus,
  type SafetyExpertRecord,
} from '../services/safetyStudioService';
import { supabase, type Partner } from '../lib/supabase';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';
import { copyTextToClipboard } from '../lib/clipboard';
import { useSafeTimeouts } from '../hooks/useSafeTimeouts';

interface AdminPartnersPageProps {
  initialSearchQuery?: string;
}

interface PartnerStaffMember {
  partner_id: string;
  member_role: 'owner' | 'member' | string;
  created_at: string;
  profiles: {
    id: string;
    full_name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
  } | null;
}

interface SafetyExpertOption extends SafetyExpertRecord {
  full_name: string | null;
  email: string | null;
}

interface ExpertCandidateProfile {
  id: string;
  full_name: string | null;
  email: string | null;
}

interface SafetyExpertPartnerAssignmentRow {
  partner_id: string;
  expert_user_id: string;
  status: 'active' | 'revoked';
  assigned_by: string | null;
  created_at: string;
  updated_at: string;
}

export default function AdminPartnersPage({ initialSearchQuery }: AdminPartnersPageProps = {}) {
  const toast = useToast();
  const scheduleTimeout = useSafeTimeouts();
  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    destructive?: boolean;
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [partners, setPartners] = useState<ExtendedPartner[]>([]);
  const [invitations, setInvitations] = useState<PartnerInvitation[]>([]);
  const [applications, setApplications] = useState<PartnerApplication[]>([]);
  const [staffMap, setStaffMap] = useState<Record<string, PartnerStaffMember[]>>({});

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'partners' | 'invitations' | 'applications' | 'offers' | 'assignments'>('partners');
  const [offers, setOffers] = useState<PartnerOfferItem[]>([]);
  const [safetyExperts, setSafetyExperts] = useState<SafetyExpertOption[]>([]);
  const [expertAssignments, setExpertAssignments] = useState<SafetyExpertPartnerAssignmentRow[]>([]);
  const [selectedAssignPartnerId, setSelectedAssignPartnerId] = useState('');
  const [selectedAssignExpertId, setSelectedAssignExpertId] = useState('');
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  const [expertSearchQuery, setExpertSearchQuery] = useState('');
  const [expertSearchResults, setExpertSearchResults] = useState<ExpertCandidateProfile[]>([]);
  const [expertSearchLoading, setExpertSearchLoading] = useState(false);
  const [expertSearchError, setExpertSearchError] = useState<string | null>(null);
  const [expertSearchSubmitted, setExpertSearchSubmitted] = useState(false);
  const [expertActionUserId, setExpertActionUserId] = useState<string | null>(null);
  const [safetyExpertsError, setSafetyExpertsError] = useState<string | null>(null);
  const expertSearchReqIdRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [approvingAppId, setApprovingAppId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery || '');

  // Partner Editor Modal State
  const [showEditorModal, setShowEditorModal] = useState(false);
  const [editingPartner, setEditingPartner] = useState<ExtendedPartner | null>(null);

  // Invite Modal State
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [invitePartnerMode, setInvitePartnerMode] = useState<'uncreated' | 'existing'>('uncreated');
  const [invitePartnerId, setInvitePartnerId] = useState<string>('');
  const [organizationName, setOrganizationName] = useState('');
  const [organizationCategory, setOrganizationCategory] = useState<PartnerCategory>('ceg');
  const [contactName, setContactName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number>(14);
  const [inviteLoading, setInviteLoading] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteEmailError, setInviteEmailError] = useState<string | null>(null);
  const [emailStatusNotice, setEmailStatusNotice] = useState<string | null>(null);

  const inviteEmailCheckTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleInviteEmailChange = (val: string) => {
    setInviteEmail(val);
    const trimmed = val.trim();

    if (inviteEmailCheckTimeoutRef.current) {
      clearTimeout(inviteEmailCheckTimeoutRef.current);
    }

    if (!trimmed) {
      setInviteEmailError(null);
      return;
    }

    const isValidFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
    if (!isValidFormat && (trimmed.includes('@') || trimmed.length > 5)) {
      setInviteEmailError('Kérjük, adj meg érvényes e-mail-címet.');
    } else {
      setInviteEmailError(null);
    }

    if (isValidFormat) {
      inviteEmailCheckTimeoutRef.current = scheduleTimeout(async () => {
        const exists = await checkEmailExists(trimmed);
        if (exists) {
          setInviteEmailError('Ez az e-mail-cím már regisztrálva van.');
          setInviteError('Ez az e-mail-cím már regisztrálva van.');
        } else {
          setInviteEmailError(null);
          setInviteError((prev) => (prev === 'Ez az e-mail-cím már regisztrálva van.' || prev === 'Kérjük, adj meg érvényes e-mail-címet.' ? null : prev));
        }
      }, 300);
    }
  };

  const handleInviteEmailBlur = async () => {
    const trimmed = inviteEmail.trim();
    if (!trimmed) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setInviteEmailError('Kérjük, adj meg érvényes e-mail-címet.');
      return;
    }
    const exists = await checkEmailExists(trimmed);
    if (exists) {
      setInviteEmailError('Ez az e-mail-cím már regisztrálva van.');
      setInviteError('Ez az e-mail-cím már regisztrálva van.');
    }
  };

  // Generated Invitation Template State
  const [createdInviteCode, setCreatedInviteCode] = useState<string | null>(null);
  const [createdTemplate, setCreatedTemplate] = useState<{ subject: string; body: string; inviteLink: string } | null>(null);
  const [copied, setCopied] = useState(false);

  // School Education State
  const [schoolInstructorsMap, setSchoolInstructorsMap] = useState<Record<string, Awaited<ReturnType<typeof listSchoolInstructors>>>>({});
  const [schoolCodesMap, setSchoolCodesMap] = useState<Record<string, StudentInvitationCode[]>>({});

  // Assign Trade Modal State
  const [showAssignTradeModal, setShowAssignTradeModal] = useState(false);
  const [assignTradePartnerId, setAssignTradePartnerId] = useState('');
  const [assignTradeInstructorId, setAssignTradeInstructorId] = useState('');
  const [assignTradeInstructorName, setAssignTradeInstructorName] = useState('');
  const [assignTradeSelectedId, setAssignTradeSelectedId] = useState('');
  const [assignTradeSubmitting, setAssignTradeSubmitting] = useState(false);

  // Generate Code Modal State
  const [showGenerateCodeModal, setShowGenerateCodeModal] = useState(false);
  const [codePartnerId, setCodePartnerId] = useState('');
  const [codeInstructorId, setCodeInstructorId] = useState('');
  const [codeInstructorName, setCodeInstructorName] = useState('');
  const [codeTradeId, setCodeTradeId] = useState('');
  const [codeExpiresDays, setCodeExpiresDays] = useState<number>(30);
  const [codeMaxUsesInput, setCodeMaxUsesInput] = useState<string>('');
  const [codeSubmitting, setCodeSubmitting] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [codeCopiedNotice, setCodeCopiedNotice] = useState<string | null>(null);
  const [instructorTradesForCode, setInstructorTradesForCode] = useState<PartnerUserTrade[]>([]);

  function getTradeTitle(tradeId: string): string {
    const items = getTradeItems();
    const found = items.find((t) => t.id === tradeId);
    return found ? (found.name || found.id) : tradeId;
  }

  async function loadSchoolData(schoolId: string) {
    try {
      const [insts, codes] = await Promise.all([
        listSchoolInstructors(schoolId),
        listStudentInvitationCodes(schoolId),
      ]);
      setSchoolInstructorsMap((prev) => ({ ...prev, [schoolId]: insts }));
      setSchoolCodesMap((prev) => ({ ...prev, [schoolId]: codes }));
    } catch (err) {
      console.warn('loadSchoolData notice:', err);
    }
  }

  async function handleAssignTradeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!assignTradePartnerId || !assignTradeInstructorId || !assignTradeSelectedId) return;

    try {
      setAssignTradeSubmitting(true);
      await assignInstructorTrade(assignTradePartnerId, assignTradeInstructorId, assignTradeSelectedId);
      await loadSchoolData(assignTradePartnerId);
      setShowAssignTradeModal(false);
      setAssignTradeSelectedId('');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Szakma hozzárendelése nem sikerült.');
    } finally {
      setAssignTradeSubmitting(false);
    }
  }

  async function openGenerateCodeModalForInstructor(partnerId: string, instructorId: string, instructorName?: string) {
    setCodePartnerId(partnerId);
    setCodeInstructorId(instructorId);
    setCodeInstructorName(instructorName || 'Oktató');
    setCodeExpiresDays(30);
    setCodeMaxUsesInput('');
    setCodeError(null);
    try {
      const trades = await listInstructorTrades(partnerId, instructorId);
      setInstructorTradesForCode(trades);
      if (trades.length > 0) {
        setCodeTradeId(trades[0].trade_id);
      } else {
        setCodeTradeId('');
      }
      setShowGenerateCodeModal(true);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Szakmák betöltése nem sikerült.');
    }
  }

  async function handleGenerateCodeSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!codePartnerId || !codeInstructorId || !codeTradeId) return;

    try {
      setCodeSubmitting(true);
      setCodeError(null);
      const expiresAtDate = new Date(Date.now() + codeExpiresDays * 24 * 60 * 60 * 1000).toISOString();
      const parsedMaxUses = codeMaxUsesInput.trim() ? parseInt(codeMaxUsesInput.trim(), 10) : undefined;

      await generateStudentInvitationCode({
        schoolId: codePartnerId,
        instructorId: codeInstructorId,
        tradeId: codeTradeId,
        expiresAt: expiresAtDate,
        maxUses: parsedMaxUses && !isNaN(parsedMaxUses) && parsedMaxUses > 0 ? parsedMaxUses : undefined,
      });

      await loadSchoolData(codePartnerId);
      setShowGenerateCodeModal(false);
    } catch (err: unknown) {
      setCodeError(err instanceof Error ? err.message : 'Osztálytermi kód generálása nem sikerült.');
    } finally {
      setCodeSubmitting(false);
    }
  }

  async function handleCopyCode(code: string) {
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCodeCopiedNotice(`Osztálytermi kód kimásolva: ${code}`);
      scheduleTimeout(() => setCodeCopiedNotice(null), 3500);
    } else {
      toast.error('A kód másolása nem sikerült. Kérjük, másold ki manuálisan.');
    }
  }

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCategory]);

  async function loadData() {
    try {
      setLoading(true);
      const [partnerData, inviteData, appData, offerData] = await Promise.all([
        listPartners(activeCategory === 'all' ? undefined : activeCategory, 100, { includeInactive: true }),
        listInvitations(),
        listPartnerApplications(),
        getAllPartnerOffers().catch(() => []),
      ]);
      setPartners(partnerData);
      setInvitations(inviteData);
      setApplications(appData);
      setOffers(offerData);

      if (partnerData.length > 0 && !invitePartnerId) {
        setInvitePartnerId(partnerData[0].id);
      }

      setSafetyExpertsError(null);

      // Fetch partner staff members (partner_users + profiles), safety experts & partner assignments
      const [staffRes, expertsResult, assignmentsRes] = await Promise.all([
        supabase
          .from('partner_users')
          .select('partner_id, member_role, created_at, profiles(id, full_name, email, avatar_url)'),
        listSafetyExperts()
          .then((rows) => ({ ok: true as const, rows }))
          .catch((err: unknown) => ({
            ok: false as const,
            error:
              err instanceof Error
                ? err.message
                : 'Nem sikerült betölteni a munkavédelmi szakértőket.',
          })),
        supabase
          .from('safety_expert_partner_assignments')
          .select('partner_id, expert_user_id, status, assigned_by, created_at, updated_at')
          .order('updated_at', { ascending: false }),
      ]);

      if (staffRes.data) {
        const grouped: Record<string, PartnerStaffMember[]> = {};
        for (const item of staffRes.data as unknown as PartnerStaffMember[]) {
          if (!grouped[item.partner_id]) grouped[item.partner_id] = [];
          grouped[item.partner_id].push(item);
        }
        setStaffMap(grouped);
      }

      if (!expertsResult.ok) {
        setSafetyExpertsError(expertsResult.error);
        setSafetyExperts([]);
      } else if (expertsResult.rows.length > 0) {
        const expertIds = expertsResult.rows.map((e) => e.user_id);
        const { data: expertProfiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', expertIds);
        const profileMap = new Map<string, { full_name: string | null; email: string | null }>();
        for (const prof of (expertProfiles || []) as Array<{ id: string; full_name: string | null; email: string | null }>) {
          profileMap.set(prof.id, { full_name: prof.full_name, email: prof.email });
        }
        setSafetyExperts(
          expertsResult.rows.map((e) => ({
            ...e,
            full_name: profileMap.get(e.user_id)?.full_name ?? null,
            email: profileMap.get(e.user_id)?.email ?? null,
          }))
        );
      } else {
        setSafetyExperts([]);
      }

      setExpertAssignments((assignmentsRes.data || []) as SafetyExpertPartnerAssignmentRow[]);

      const firstPublished = partnerData.find((p) => (p.status ?? 'published') === 'published');
      if (firstPublished && !selectedAssignPartnerId) {
        setSelectedAssignPartnerId(firstPublished.id);
      }

      for (const p of partnerData) {
        if (p.category === 'iskola') {
          await loadSchoolData(p.id);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  const filteredPartners = partners.filter((p) => {
    return (
      !searchQuery.trim() ||
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.description ?? '').toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  function openCreateModal() {
    setEditingPartner(null);
    setShowEditorModal(true);
  }

  function openEditModal(p: Partner) {
    setEditingPartner(p as ExtendedPartner);
    setShowEditorModal(true);
  }

  async function handleSaveRichPartner(data: Partial<ExtendedPartner>): Promise<ExtendedPartner> {
    try {
      const saved = editingPartner
        ? await updatePartner(editingPartner.id, data)
        : await createPartner(data as Parameters<typeof createPartner>[0]);
      await loadData();
      return saved;
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a partner mentésekor.');
      throw err;
    }
  }

  async function handleTogglePartnerStatus(partner: ExtendedPartner) {
    const nextStatus = (partner.status ?? 'published') === 'published' ? 'inactive' : 'published';
    try {
      await updatePartner(partner.id, { status: nextStatus });
      toast.success(
        nextStatus === 'inactive'
          ? `„${partner.name}” archiválva (inaktív).`
          : `„${partner.name}” újra publikálva.`
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült a státusz módosítása.');
    }
  }

  function handleDeletePartner(id: string) {
    setConfirmState({
      title: 'Partner szervezet törlése',
      message: 'Biztosan törölni szeretnéd ezt a partner szervezetet?',
      confirmLabel: 'Törlés',
      destructive: true,
      onConfirm: async () => {
        try {
          await deletePartner(id);
          loadData();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'A törlés nem sikerült.');
        }
      },
    });
  }

  // Handle Invitation Creation (Pre-creation or Existing)
  function openCreateInviteModal(prefillOrgName?: string, prefillEmail?: string, prefillCat?: PartnerCategory) {
    setInvitePartnerMode(prefillOrgName ? 'uncreated' : 'uncreated');
    setOrganizationName(prefillOrgName || '');
    setOrganizationCategory(prefillCat || 'ceg');
    setContactName('');
    setInviteEmail(prefillEmail || '');
    setExpiresInDays(14);
    setInviteError(null);
    setInviteEmailError(null);
    setEmailStatusNotice(null);
    setCreatedInviteCode(null);
    setCreatedTemplate(null);
    setCopied(false);

    if (partners.length > 0) {
      setInvitePartnerId(partners[0].id);
    }
    setShowInviteModal(true);
  }

  function openInviteModalForPartner(partner: Partner) {
    setInvitePartnerMode('existing');
    setOrganizationName('');
    setOrganizationCategory((partner.category as PartnerCategory) || 'ceg');
    setContactName('');
    setInviteEmail('');
    setExpiresInDays(14);
    setInviteError(null);
    setInviteEmailError(null);
    setEmailStatusNotice(null);
    setCreatedInviteCode(null);
    setCreatedTemplate(null);
    setCopied(false);
    setInvitePartnerId(partner.id);
    setShowInviteModal(true);
  }

  async function handleCreateInvitation(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim())) {
      setInviteError('Kérjük, adj meg érvényes e-mail-címet.');
      setInviteEmailError('Kérjük, adj meg érvényes e-mail-címet.');
      return;
    }

    if (invitePartnerMode === 'uncreated' && !organizationName.trim()) {
      setInviteError('Kérjük, adja meg a szervezet nevét.');
      return;
    }

    setInviteLoading(true);
    setInviteError(null);
    setInviteEmailError(null);
    setEmailStatusNotice(null);

    try {
      const selectedPartner = partners.find((p) => p.id === invitePartnerId);
      const displayOrgName =
        invitePartnerMode === 'uncreated' ? organizationName.trim() : selectedPartner?.name || 'Szervezet';

      const invPayload =
        invitePartnerMode === 'uncreated'
          ? {
            organizationName: organizationName.trim(),
            organizationCategory,
            email: inviteEmail.trim(),
            expiresInDays,
            allowExistingUser: true,
          }
          : {
            partnerId: invitePartnerId,
            organizationName: selectedPartner?.name,
            email: inviteEmail.trim(),
            expiresInDays,
            allowExistingUser: true,
          };

      const inv = await createInvitation(invPayload);

      // Generate Fallback Template
      const template = generateEmailTemplate(
        displayOrgName,
        inv.code,
        inv.email,
        inv.expires_at,
        contactName.trim() || undefined
      );

      // Trigger Automated Email via Supabase Edge Function
      const emailResult = await sendInvitationEmail(inv, contactName.trim() || undefined);

      if (emailResult.success) {
        setEmailStatusNotice('Az automatizált meghívó e-mail sikeresen kiküldésre került!');
      } else {
        const errDetail = emailResult.error ? `: ${emailResult.error}` : ' (RESEND_API_KEY hiányzik)';
        setEmailStatusNotice(
          `Az automatikus e-mail küldés sikertelen volt${errDetail}. Használja az alábbi másolható sablont!`
        );
      }

      setCreatedInviteCode(inv.code);
      setCreatedTemplate(template);
      await loadData();
    } catch (err: unknown) {
      setInviteError(err instanceof Error ? err.message : 'Hiba történt a meghívó létrehozásakor.');
    } finally {
      setInviteLoading(false);
    }
  }

  function handleRevokeInvitation(id: string) {
    setConfirmState({
      title: 'Meghívó visszavonása',
      message: 'Biztosan vissza szeretnéd vonni ezt a meghívót?',
      confirmLabel: 'Visszavonás',
      destructive: true,
      onConfirm: async () => {
        try {
          await revokeInvitation(id);
          loadData();
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'A visszavonás nem sikerült.');
        }
      },
    });
  }

  // Invitation Resend, Edit, Delete Handlers
  const [showEditInviteModal, setShowEditInviteModal] = useState(false);
  const [editingInvite, setEditingInvite] = useState<PartnerInvitation | null>(null);
  const [editInviteEmail, setEditInviteEmail] = useState('');
  const [editInviteOrgName, setEditInviteOrgName] = useState('');
  const [editInviteOrgCategory, setEditInviteOrgCategory] = useState<PartnerCategory>('ceg');
  const [editInviteExpiresDays, setEditInviteExpiresDays] = useState<number>(14);

  async function handleResendInvitation(inv: PartnerInvitation) {
    try {
      const emailResult = await sendInvitationEmail(inv);
      if (emailResult.success) {
        toast.success(`A(z) ${inv.code} meghívó e-mail sikeresen újraküldve a(z) ${inv.email} címre!`);
      } else {
        const template = generateEmailTemplate(inv.partner_name || 'Szervezet', inv.code, inv.email, inv.expires_at);
        setCreatedInviteCode(inv.code);
        setCreatedTemplate(template);
        setEmailStatusNotice(
          `Az e-mail automatikus újraküldése sikertelen volt (${emailResult.error || 'e-mail szerver hiba'}). Másolja ki az alábbi sablont!`
        );
        setShowInviteModal(true);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Az újraküldés sikertelen.');
    }
  }

  function openEditInviteModal(inv: PartnerInvitation) {
    setEditingInvite(inv);
    setEditInviteEmail(inv.email);
    setEditInviteOrgName(inv.organization_name || inv.partner_name || '');
    setEditInviteOrgCategory((inv.organization_category as PartnerCategory) || 'ceg');
    setEditInviteExpiresDays(14);
    setShowEditInviteModal(true);
  }

  async function handleSaveEditedInvitation(e: React.FormEvent) {
    e.preventDefault();
    if (!editingInvite) return;

    try {
      const newExpiresAt = new Date(Date.now() + editInviteExpiresDays * 24 * 60 * 60 * 1000).toISOString();
      await updateInvitation(editingInvite.id, {
        email: editInviteEmail.trim().toLowerCase(),
        organization_name: editInviteOrgName.trim(),
        organization_category: editInviteOrgCategory,
        expires_at: newExpiresAt,
      });

      setShowEditInviteModal(false);
      loadData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'A meghívó szerkesztése nem sikerült.');
    }
  }

  function handleDeleteInvitation(id: string) {
    setConfirmState({
      title: 'Meghívó törlése',
      message: 'Biztosan törölni szeretnéd ezt a meghívót az adatbázisból?',
      confirmLabel: 'Törlés',
      destructive: true,
      onConfirm: async () => {
        try {
          await deleteInvitation(id);
          loadData();
        } catch (err: unknown) {
          toast.error(err instanceof Error ? err.message : 'A meghívó törlése nem sikerült.');
        }
      },
    });
  }

  // Approve / Reject Applications
  async function handleApproveApplication(app: PartnerApplication) {
    setApprovingAppId(app.id);
    try {
      const result = await approveAndOnboardPartnerApplication(app);
      await loadData();

      if (result.emailSent) {
        toast.success(
          `${result.partner.name} ${result.partnerCreated ? 'létrehozva' : 'összekapcsolva'}, meghívókód (${result.invitation.code}) e-mailben kiküldve!`
        );
      } else {
        setInvitePartnerMode('existing');
        setInvitePartnerId(result.partner.id);
        setOrganizationName(result.partner.name);
        setContactName(app.contact_name || '');
        setInviteEmail(app.email);
        setInviteError(null);
        setInviteEmailError(null);
        setCopied(false);
        setCreatedInviteCode(result.invitation.code);
        setCreatedTemplate(result.emailTemplate);
        const errDetail = result.emailError ? `: ${result.emailError}` : '';
        setEmailStatusNotice(
          `A partner (${result.partner.name}) és a meghívókód (${result.invitation.code}) automatikusan létrejött, de az e-mail küldés sikertelen volt${errDetail}. Használd az alábbi másolható sablont!`
        );
        setShowInviteModal(true);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'A jelentkezés automatizált elfogadása nem sikerült.');
    } finally {
      setApprovingAppId(null);
    }
  }

  function handleRejectApplication(id: string) {
    setConfirmState({
      title: 'Jelentkezés elutasítása',
      message: 'Biztosan elutasítod ezt a partneri jelentkezést?',
      confirmLabel: 'Elutasítás',
      destructive: true,
      onConfirm: async () => {
        try {
          await updateApplicationStatus(id, 'rejected');
          await loadData();
        } catch (err: unknown) {
          toast.error(err instanceof Error ? err.message : 'Az elutasítás nem sikerült.');
        }
      },
    });
  }

  async function handleCopyTemplate() {
    if (!createdTemplate) return;
    const textToCopy = `Tárgy: ${createdTemplate.subject}\n\n${createdTemplate.body}`;
    const ok = await copyTextToClipboard(textToCopy);
    if (ok) {
      setCopied(true);
      scheduleTimeout(() => setCopied(false), 3000);
    } else {
      toast.error('A sablon másolása nem sikerült. Kérjük, másold ki manuálisan.');
    }
  }

  const {
    cardBg,
    cardHighlight,
    cardBorder,
    headerBg,
    inputBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);

  const pendingAppsCount = applications.filter((a) => a.status === 'pending').length;
  const publishedPartners = partners.filter((p) => (p.status ?? 'published') === 'published');
  const partitionedExperts = partitionSafetyExpertsByStatus(safetyExperts);
  const activeSafetyExperts = partitionedExperts.active as SafetyExpertOption[];
  const revokedSafetyExperts = partitionedExperts.revoked as SafetyExpertOption[];
  const activeExpertIds = new Set(activeSafetyExperts.map((e) => e.user_id));
  const activeAssignmentsCount = expertAssignments.filter((a) => a.status === 'active').length;

  function handleExpertSearchQueryChange(val: string) {
    expertSearchReqIdRef.current += 1;
    setExpertSearchQuery(val);
    setExpertSearchResults([]);
    setExpertSearchError(null);
    setExpertSearchSubmitted(false);
    setExpertSearchLoading(false);
  }

  async function handleSearchExpertCandidates(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = expertSearchQuery.trim();
    if (trimmed.length < 2) {
      expertSearchReqIdRef.current += 1;
      setExpertSearchError('Adj meg legalább 2 karaktert a név vagy e-mail-cím kereséséhez.');
      setExpertSearchResults([]);
      setExpertSearchSubmitted(false);
      setExpertSearchLoading(false);
      return;
    }

    const reqId = ++expertSearchReqIdRef.current;
    setExpertSearchLoading(true);
    setExpertSearchError(null);
    setExpertSearchSubmitted(true);
    try {
      const escaped = trimmed.replace(/[%_(),]/g, (ch) => `\\${ch}`);
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .or(`full_name.ilike.%${escaped}%,email.ilike.%${escaped}%`)
        .order('full_name', { ascending: true })
        .limit(15);

      if (expertSearchReqIdRef.current !== reqId) return;
      if (error) throw new Error(error.message);
      setExpertSearchResults((data || []) as ExpertCandidateProfile[]);
    } catch (err) {
      if (expertSearchReqIdRef.current !== reqId) return;
      setExpertSearchError(
        err instanceof Error ? err.message : 'Nem sikerült keresni a regisztrált felhasználók között.'
      );
      setExpertSearchResults([]);
    } finally {
      if (expertSearchReqIdRef.current === reqId) {
        setExpertSearchLoading(false);
      }
    }
  }

  async function handleGrantSafetyExpert(userId: string, isReactivation = false) {
    if (expertActionUserId) return;
    setExpertActionUserId(userId);
    try {
      await grantSafetyExpertAccess(userId);
      toast.success(
        isReactivation
          ? 'Munkavédelmi szakértői jogosultság újraaktiválva.'
          : 'Munkavédelmi szakértő sikeresen kijelölve.'
      );
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Nem sikerült megadni a munkavédelmi szakértői jogosultságot.'
      );
    } finally {
      setExpertActionUserId(null);
    }
  }

  function requestRevokeSafetyExpert(expert: SafetyExpertOption) {
    const label = expert.full_name || expert.email || expert.user_id;
    setConfirmState({
      title: 'Szakértői jogosultság visszavonása',
      message: `Biztosan visszavonod ${label} munkavédelmi szakértői jogosultságát? A meglévő partner-hozzárendelések nem törlődnek automatikusan, de a szakértői Stúdió-hozzáférés azonnal megszűnik.`,
      confirmLabel: 'Visszavonás',
      destructive: true,
      onConfirm: async () => {
        if (expertActionUserId) return;
        setExpertActionUserId(expert.user_id);
        try {
          await revokeSafetyExpertAccess(expert.user_id);
          toast.success('Munkavédelmi szakértői jogosultság visszavonva.');
          await loadData();
        } catch (err) {
          toast.error(
            err instanceof Error
              ? err.message
              : 'Nem sikerült visszavonni a szakértői jogosultságot.'
          );
        } finally {
          setExpertActionUserId(null);
        }
      },
    });
  }

  async function handleAssignExpertToPartner(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAssignPartnerId || !selectedAssignExpertId) {
      toast.error('Válassz publikált partnert és aktív szakértőt.');
      return;
    }

    const existing = expertAssignments.find(
      (a) => a.partner_id === selectedAssignPartnerId && a.expert_user_id === selectedAssignExpertId
    );
    if (existing?.status === 'active') {
      toast.info('Ez a szakértő már aktívan hozzá van rendelve ehhez a partnerhez.');
      return;
    }

    setAssignmentSaving(true);
    try {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData?.user?.id) {
        throw new Error('Hitelesített adminisztrátori munkamenet szükséges.');
      }

      if (existing) {
        const { error } = await supabase
          .from('safety_expert_partner_assignments')
          .update({
            status: 'active',
            assigned_by: authData.user.id,
            updated_at: new Date().toISOString(),
          })
          .eq('partner_id', selectedAssignPartnerId)
          .eq('expert_user_id', selectedAssignExpertId);
        if (error) throw new Error(error.message);
        toast.success('Korábban visszavont szakértői hozzárendelés újraaktiválva.');
      } else {
        const { error } = await supabase.from('safety_expert_partner_assignments').insert({
          partner_id: selectedAssignPartnerId,
          expert_user_id: selectedAssignExpertId,
          status: 'active',
          assigned_by: authData.user.id,
        });
        if (error) throw new Error(error.message);
        toast.success('Szakértő sikeresen hozzárendelve a partnerhez.');
      }

      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült menteni a hozzárendelést.');
    } finally {
      setAssignmentSaving(false);
    }
  }

  async function handleToggleAssignmentStatus(row: SafetyExpertPartnerAssignmentRow) {
    const nextStatus: 'active' | 'revoked' = row.status === 'active' ? 'revoked' : 'active';
    setAssignmentSaving(true);
    try {
      const { data: authData, error: authErr } = await supabase.auth.getUser();
      if (authErr || !authData?.user?.id) {
        throw new Error('Hitelesített adminisztrátori munkamenet szükséges.');
      }

      const { error } = await supabase
        .from('safety_expert_partner_assignments')
        .update({
          status: nextStatus,
          assigned_by: authData.user.id,
          updated_at: new Date().toISOString(),
        })
        .eq('partner_id', row.partner_id)
        .eq('expert_user_id', row.expert_user_id);
      if (error) throw new Error(error.message);

      toast.success(
        nextStatus === 'revoked'
          ? 'Szakértői hozzárendelés visszavonva.'
          : 'Szakértői hozzárendelés újraaktiválva.'
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült módosítani a hozzárendelést.');
    } finally {
      setAssignmentSaving(false);
    }
  }

  return (
    <div className="space-y-6 min-w-0 max-w-full overflow-x-hidden" style={{ color: textColor }}>
      <AdminPageHeader
        title="Partner és Iskola Szervezetek Kezelője"
        description="Gyártók, kereskedők, kivitelezők és oktatási intézmények, jelentkezések és biztonsági meghívók."
        icon={<Building2 size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openCreateInviteModal()}
              style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}55`, color: badgeTextColor }}
              className="et-admin-btn-secondary et-focus-ring border px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm"
            >
              <Mail size={16} />
              <span>Új Partner Meghívása</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
              className="et-admin-btn-primary et-focus-ring px-3.5 sm:px-4 py-2 sm:py-2.5 text-xs sm:text-sm shadow-md"
            >
              <Plus size={16} />
              <span>Szervezet Hozzáadása</span>
            </button>
          </div>
        }
      />

      {/* Tabs / Filter Controls */}
      <div className="flex flex-col gap-3">
        {/* Main Tabs */}
        <div
          className="et-admin-glass et-dashboard-enter flex items-center gap-1.5 p-1.5 rounded-2xl border overflow-x-auto"
          style={{ borderColor: cardBorder }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('partners')}
            style={
              activeTab === 'partners'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { color: mutedTextColor }
            }
            className={`et-focus-ring px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'partners' ? 'shadow-sm' : 'hover:opacity-85'
            }`}
          >
            Szervezetek ({partners.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('invitations')}
            style={
              activeTab === 'invitations'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { color: mutedTextColor }
            }
            className={`et-focus-ring px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap ${
              activeTab === 'invitations' ? 'shadow-sm' : 'hover:opacity-85'
            }`}
          >
            Meghívók ({invitations.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('applications')}
            style={
              activeTab === 'applications'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { color: mutedTextColor }
            }
            className={`et-focus-ring px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'applications' ? 'shadow-sm' : 'hover:opacity-85'
            }`}
          >
            <Inbox size={14} />
            Jelentkezések
            {pendingAppsCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 bg-red-500 text-white text-[10px] font-black rounded-full">
                {pendingAppsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('offers')}
            style={
              activeTab === 'offers'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { color: mutedTextColor }
            }
            className={`et-focus-ring px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'offers' ? 'shadow-sm' : 'hover:opacity-85'
            }`}
          >
            <Tag size={14} /> Ajánlatok ({offers.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('assignments')}
            style={
              activeTab === 'assignments'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { color: mutedTextColor }
            }
            className={`et-focus-ring px-3 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
              activeTab === 'assignments' ? 'shadow-sm' : 'hover:opacity-85'
            }`}
          >
            <ShieldCheck size={14} /> Szakértői hozzárendelések ({activeAssignmentsCount})
          </button>
        </div>

        {/* Category Filters */}
        {activeTab === 'partners' && (
          <div className="flex items-center gap-1.5 text-xs overflow-x-auto pb-1">
            {[
              { id: 'all', label: 'Összes' },
              { id: 'gyarto', label: 'Gyártó' },
              { id: 'kereskedo', label: 'Kereskedő' },
              { id: 'ceg', label: 'Kivitelező Cég' },
              { id: 'iskola', label: 'Oktatási Intézmény' },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                style={{
                  backgroundColor: activeCategory === cat.id ? `${cardHighlight}25` : cardBg,
                  borderColor: activeCategory === cat.id ? cardHighlight : cardBorder,
                  color: activeCategory === cat.id ? cardHighlight : '#9CA3AF',
                }}
                className="border font-medium px-3 py-1.5 rounded-lg transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                {cat.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: PARTNERS LIST WITH STAFF MEMBERS */}
      {activeTab === 'partners' && (
        <>
          {loading ? (
            <div className="p-8 text-center text-gray-400">
              <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-r-transparent mb-2" style={{ borderColor: `${cardHighlight} transparent ${cardHighlight} ${cardHighlight}` }} />
              <div>Szervezetek és munkatársak betöltése...</div>
            </div>
          ) : filteredPartners.length === 0 ? (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-12 text-center border rounded-2xl text-gray-400 space-y-2">
              <Building2 size={40} className="mx-auto text-gray-600 mb-2" />
              <p className="font-semibold text-base text-gray-300">Nincs találat a keresett kategóriában.</p>
              <p className="text-xs">Hozzon létre új szervezeteket a fenti gomb segítségével.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredPartners.map((partner) => {
                const staffList = staffMap[partner.id] || [];

                // Unified Contact List Building with Priority Fallback & Deduplication
                interface DisplayContact {
                  id: string;
                  name: string;
                  subtext?: string;
                  badgeLabel: string;
                  badgeStyle: string;
                }

                const displayContacts: DisplayContact[] = [];
                const seenEmails = new Set<string>();
                const seenNames = new Set<string>();

                // Priority 1: Registered Partner Staff (partner_users + profiles)
                for (const m of staffList) {
                  const pName = m.profiles?.full_name?.trim() || 'Névtelen';
                  const pEmail = m.profiles?.email?.trim() || '';
                  if (pEmail) seenEmails.add(pEmail.toLowerCase());
                  if (pName) seenNames.add(pName.toLowerCase());

                  displayContacts.push({
                    id: `staff-${m.profiles?.id || Math.random()}`,
                    name: pName,
                    subtext: pEmail || 'Nincs e-mail',
                    badgeLabel: m.member_role === 'owner' ? 'Tulajdonos' : 'Munkatárs',
                    badgeStyle: m.member_role === 'owner'
                      ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                      : 'bg-gray-500/20 text-gray-300 border-gray-500/30',
                  });
                }

                // Priority 2: Partner table contact person fields
                const pContactName = partner.contact_person_name?.trim() || '';
                const pContactEmail = partner.contact_email?.trim() || '';
                const pContactPhone = partner.contact_phone?.trim() || '';
                const pContactTitle = partner.contact_person_title?.trim() || '';

                if (pContactName || pContactEmail || pContactPhone) {
                  const emailKey = pContactEmail.toLowerCase();
                  const nameKey = pContactName.toLowerCase();
                  const isDuplicate = (emailKey && seenEmails.has(emailKey)) || (nameKey && seenNames.has(nameKey));

                  if (!isDuplicate) {
                    if (emailKey) seenEmails.add(emailKey);
                    if (nameKey) seenNames.add(nameKey);

                    const subtextParts = [pContactTitle, pContactEmail || pContactPhone].filter(Boolean);
                    displayContacts.push({
                      id: `partner-contact-${partner.id}`,
                      name: pContactName || pContactEmail || 'Kapcsolattartó',
                      subtext: subtextParts.join(' • ') || undefined,
                      badgeLabel: 'Kapcsolattartó',
                      badgeStyle: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
                    });
                  }
                }

                // Priority 3: Fallback from Applications (partner_applications)
                const matchingApp = applications.find((app) => {
                  if (!app) return false;
                  const appName = app.company_name?.trim().toLowerCase();
                  const partnerName = partner.name?.trim().toLowerCase();
                  const appEmail = app.email?.trim().toLowerCase();

                  return (
                    (appName && partnerName && appName === partnerName) ||
                    (appEmail && pContactEmail && appEmail === pContactEmail.toLowerCase())
                  );
                });

                if (matchingApp) {
                  const appContactName = matchingApp.contact_name?.trim() || '';
                  const appEmail = matchingApp.email?.trim() || '';
                  const appPhone = matchingApp.phone?.trim() || '';
                  const emailKey = appEmail.toLowerCase();
                  const nameKey = appContactName.toLowerCase();
                  const isDuplicate = (emailKey && seenEmails.has(emailKey)) || (nameKey && seenNames.has(nameKey));

                  if (!isDuplicate && (appContactName || appEmail)) {
                    if (emailKey) seenEmails.add(emailKey);
                    if (nameKey) seenNames.add(nameKey);

                    const subtextParts = [appEmail, appPhone].filter(Boolean);
                    displayContacts.push({
                      id: `app-contact-${matchingApp.id}`,
                      name: appContactName || appEmail || 'Jelentkező Kapcsolattartó',
                      subtext: subtextParts.join(' • ') || undefined,
                      badgeLabel: 'Kapcsolattartó',
                      badgeStyle: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
                    });
                  }
                }

                // Priority 4: Fallback from Invitations (partner_invitations)
                const matchingInv = invitations.find((inv) => {
                  if (!inv) return false;
                  if (inv.partner_id && inv.partner_id === partner.id) return true;
                  const invOrg = inv.organization_name?.trim().toLowerCase();
                  const partnerName = partner.name?.trim().toLowerCase();
                  return invOrg && partnerName && invOrg === partnerName;
                });

                if (matchingInv && matchingInv.email) {
                  const invEmail = matchingInv.email.trim();
                  const emailKey = invEmail.toLowerCase();
                  if (!seenEmails.has(emailKey)) {
                    seenEmails.add(emailKey);
                    displayContacts.push({
                      id: `inv-contact-${matchingInv.id}`,
                      name: invEmail,
                      subtext: 'Meghívó kiküldve',
                      badgeLabel: 'Meghívott',
                      badgeStyle: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
                    });
                  }
                }

                const totalContactsCount = displayContacts.length;

                return (
                  <div
                    id={`admin-partner-${partner.id}`}
                    key={partner.id}
                    style={{ borderColor: cardBorder }}
                    className="et-admin-glass et-admin-kpi-card et-dashboard-enter border rounded-2xl p-5 space-y-4 flex flex-col justify-between"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span style={{ backgroundColor: `${cardHighlight}15`, borderColor: `${cardHighlight}30`, color: cardHighlight }} className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border">
                              {getCategoryLabel(partner.category)}
                            </span>
                            {partner.is_verified && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded">
                                <CheckCircle2 size={10} /> Verified
                              </span>
                            )}
                          </div>
                          <h2 style={{ color: textColor }} className="text-lg font-bold leading-tight">{partner.name}</h2>
                        </div>
                      </div>

                      <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed">
                        {partner.description || 'Nincs megadva leírás.'}
                      </p>

                      {sanitizeExternalUrl(partner.website_url, { allowAutoHttps: true }) && (
                        <a
                          href={sanitizeExternalUrl(partner.website_url, { allowAutoHttps: true })}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs text-amber-400 hover:underline font-medium"
                        >
                          <Globe size={13} />
                          <span>{partner.website_url!.replace(/^https?:\/\//, '')}</span>
                          <ExternalLink size={11} />
                        </a>
                      )}

                      {/* STAFF & CONTACT SECTION */}
                      <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-bold text-gray-300 border-b pb-1.5" style={{ borderColor: cardBorder }}>
                          <span className="flex items-center gap-1.5">
                            <Users size={14} className="text-amber-400" /> Kapcsolattartók ({totalContactsCount})
                          </span>
                        </div>

                        {totalContactsCount === 0 ? (
                          <div className="text-[11px] text-gray-500 italic py-1">
                            Még nincs bejegyzett munkatárs vagy kapcsolattartó a szervezetnél.
                          </div>
                        ) : (
                          <div className="space-y-1.5 text-[11px]">
                            {displayContacts.map((c) => (
                              <div key={c.id} className="flex items-center justify-between gap-2">
                                <div className="truncate">
                                  <span className="font-semibold text-gray-200">{c.name}</span>
                                  {c.subtext && (
                                    <span className="text-gray-400 block text-[10px] truncate">{c.subtext}</span>
                                  )}
                                </div>
                                <span className={`px-1.5 py-0.5 text-[9px] font-extrabold rounded border uppercase shrink-0 ${c.badgeStyle}`}>
                                  {c.badgeLabel}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* SCHOOL INSTRUCTORS, TRADES & CLASSROOM CODES */}
                      {partner.category === 'iskola' && (
                        <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-3 mt-2">
                          <div className="flex items-center justify-between text-[11px] font-bold text-gray-300 border-b pb-1.5" style={{ borderColor: cardBorder }}>
                            <span className="flex items-center gap-1.5 text-amber-400">
                              <UserCheck size={14} /> Oktatók & Szakmák ({ (schoolInstructorsMap[partner.id] || []).length })
                            </span>
                          </div>

                          {(schoolInstructorsMap[partner.id] || []).length === 0 ? (
                            <div className="text-[11px] text-gray-500 italic py-1">
                              Még nincs regisztrált oktató a szervezetnél.
                            </div>
                          ) : (
                            <div className="space-y-2 text-[11px]">
                              {(schoolInstructorsMap[partner.id] || []).map((inst) => (
                                <div key={inst.user_id} className="p-2 rounded-lg bg-black/20 border border-white/5 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="truncate">
                                      <span className="font-semibold text-gray-200">{inst.full_name || 'Névtelen oktató'}</span>
                                      <span className="text-gray-400 block text-[10px] truncate">{inst.email || 'Nincs e-mail'}</span>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAssignTradePartnerId(partner.id);
                                          setAssignTradeInstructorId(inst.user_id);
                                          setAssignTradeInstructorName(inst.full_name || 'Oktató');
                                          setShowAssignTradeModal(true);
                                        }}
                                        className="px-2 py-0.5 text-[10px] font-bold rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 hover:bg-blue-500/30 transition-colors cursor-pointer"
                                      >
                                        + Szakma
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openGenerateCodeModalForInstructor(partner.id, inst.user_id, inst.full_name || undefined)}
                                        className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 hover:bg-amber-500/30 transition-colors cursor-pointer"
                                      >
                                        + Kód
                                      </button>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1 flex-wrap">
                                    {inst.trades && inst.trades.length > 0 ? (
                                      inst.trades.map((tId: string) => (
                                        <span key={tId} className="px-1.5 py-0.5 rounded bg-amber-400/10 text-amber-300 text-[9px] font-bold border border-amber-400/30">
                                          {getTradeTitle(tId)}
                                        </span>
                                      ))
                                    ) : (
                                      <span className="text-[10px] text-gray-500 italic">Nincs szakma hozzárendelve</span>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* CLASSROOM INVITATION CODES */}
                          <div className="pt-2 border-t border-white/5 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold text-gray-300">
                              <span className="flex items-center gap-1.5 text-blue-400">
                                <KeyRound size={13} /> Osztálytermi Kódok ({ (schoolCodesMap[partner.id] || []).length })
                              </span>
                            </div>

                            {(schoolCodesMap[partner.id] || []).length === 0 ? (
                              <div className="text-[10px] text-gray-500 italic">Még nem jött létre osztálytermi kód.</div>
                            ) : (
                              <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                                {(schoolCodesMap[partner.id] || []).map((c) => (
                                  <div key={c.id} className="flex items-center justify-between p-1.5 rounded bg-black/30 text-[10px] border border-white/5">
                                    <div className="truncate pr-2">
                                      <span className="font-mono font-bold text-amber-300">{c.code}</span>
                                      <span className="text-gray-300 block font-semibold truncate">
                                        {getTradeTitle(c.trade_id)} · {c.instructor_name || 'Oktató'}
                                      </span>
                                      <span className="text-gray-400 block text-[9px]">
                                        Lejárat: {new Date(c.expires_at).toLocaleDateString('hu-HU')} · {c.usage_count} / {c.max_uses ? `${c.max_uses} fő` : 'korlátlan'}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleCopyCode(c.code)}
                                      className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-gray-200 font-bold shrink-0 transition-colors flex items-center gap-1 cursor-pointer"
                                      title="Kód másolása"
                                    >
                                      <Copy size={11} />
                                      <span>Másolás</span>
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    <div style={{ borderColor: cardBorder }} className="pt-3 border-t flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-gray-500">ID: {partner.id.substring(0, 8)}...</span>
                        {(partner.status ?? 'published') !== 'published' && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 font-bold text-[10px] uppercase">
                            {partner.status === 'inactive' ? 'Archivált' : 'Piszkozat'}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openInviteModalForPartner(partner)}
                          className="p-1.5 text-gray-400 hover:text-emerald-400 hover:bg-emerald-400/10 rounded-lg transition-colors cursor-pointer"
                          title="Tag meghívása"
                        >
                          <UserPlus size={15} />
                        </button>
                        <button
                          onClick={() => handleTogglePartnerStatus(partner)}
                          className="p-1.5 text-gray-400 hover:text-blue-400 hover:bg-blue-400/10 rounded-lg transition-colors cursor-pointer"
                          title={(partner.status ?? 'published') === 'published' ? 'Archiválás (inaktívvá tétel)' : 'Újra publikálás'}
                        >
                          {(partner.status ?? 'published') === 'published' ? <Archive size={15} /> : <RotateCcw size={15} />}
                        </button>
                        <button
                          onClick={() => openEditModal(partner)}
                          className="p-1.5 text-gray-400 hover:text-amber-400 hover:bg-amber-400/10 rounded-lg transition-colors cursor-pointer"
                          title="Szerkesztés"
                        >
                          <Edit2 size={15} />
                        </button>
                        <button
                          onClick={() => handleDeletePartner(partner.id)}
                          className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-colors cursor-pointer"
                          title="Törlés"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* TAB 4: PARTNER OFFERS OVERSIGHT */}
      {activeTab === 'offers' && (
        <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-2xl overflow-hidden shadow-xl">
          <div className="p-4 border-b flex items-center justify-between" style={{ borderColor: cardBorder }}>
            <div>
              <h3 className="text-sm font-bold text-white">Partneri Ajánlatok Felügyelete</h3>
              <p className="text-xs text-gray-400">Összes partneri kedvezmény és promóció állapota, lejárata és moderálása.</p>
            </div>
          </div>
          {offers.length === 0 ? (
            <div className="p-10 text-center text-gray-400 text-xs">Jelenleg nincs rögzített partneri ajánlat.</div>
          ) : (
            <div className="divide-y divide-gray-800">
              {offers.map((offer) => {
                const partnerName = partners.find((p) => p.id === offer.partner_id)?.name || offer.partner_id.slice(0, 8);
                return (
                  <div key={offer.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-extrabold text-amber-400">{partnerName}</span>
                        <span className="text-xs px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 font-bold">
                          {offer.discount}
                        </span>
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-bold uppercase ${
                            offer.status === 'Aktív'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : offer.status === 'Lejárt'
                              ? 'bg-red-500/15 text-red-400'
                              : 'bg-gray-700 text-gray-300'
                          }`}
                        >
                          {offer.status}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white">{offer.title}</div>
                      <div className="text-xs text-gray-400">
                        Érvényes: {offer.expires_at || offer.valid_until} · Megtekintés: {offer.views ?? 0}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          const nextStatus = offer.status === 'Aktív' ? 'Szüneteltetve' : 'Aktív';
                          try {
                            const updated = await updatePartnerOffer(offer.id, { status: nextStatus });
                            setOffers((prev) => prev.map((o) => (o.id === offer.id ? updated : o)));
                            toast.success(`Ajánlat állapota: ${nextStatus}`);
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : 'Frissítés sikertelen.');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-xs font-bold text-gray-200 cursor-pointer"
                      >
                        {offer.status === 'Aktív' ? 'Szüneteltetés' : 'Aktiválás'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await deletePartnerOffer(offer.id);
                            setOffers((prev) => prev.filter((o) => o.id !== offer.id));
                            toast.success('Ajánlat törölve.');
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : 'Törlés sikertelen.');
                          }
                        }}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-400 hover:bg-red-400/10 cursor-pointer"
                        title="Ajánlat törlése"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INVITATIONS LIST */}
      {activeTab === 'invitations' && (
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden">
          <div className="p-4 border-b flex items-center justify-between" style={{ backgroundColor: headerBg, borderColor: cardBorder }}>
            <h2 className="text-sm font-bold flex items-center gap-2" style={{ color: textColor }}>
              <KeyRound size={18} style={{ color: badgeTextColor }} />
              Aktív és Felhasznált Szervezeti Meghívók ({invitations.length})
            </h2>
          </div>

          <div tabIndex={0} role="region" aria-label="Szervezeti meghívók táblázata" className="et-admin-table-wrap">
            <table className="et-admin-table">
              <thead style={{ backgroundColor: headerBg, color: mutedTextColor, borderColor: cardBorder }} className="border-b uppercase font-bold text-[10px] tracking-wider">
                <tr>
                  <th className="p-3.5">Kód</th>
                  <th className="p-3.5">Szervezet</th>
                  <th className="p-3.5">Címzett E-mail</th>
                  <th className="p-3.5">Státusz</th>
                  <th className="p-3.5">Lejárat</th>
                  <th className="p-3.5 text-right">Művelet</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: cardBorder }}>
                {invitations.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-gray-400">
                      Még nem hoztál létre egyetlen meghívót sem.
                    </td>
                  </tr>
                ) : (
                  invitations.map((inv) => {
                    const isExpired = new Date(inv.expires_at) < new Date();
                    return (
                      <tr key={inv.id} className="hover:bg-white/5 transition-colors">
                        <td className="p-3.5 font-mono font-bold text-amber-400">{inv.code}</td>
                        <td className="p-3.5 font-semibold" style={{ color: textColor }}>{inv.partner_name}</td>
                        <td className="p-3.5 text-gray-300">{inv.email}</td>
                        <td className="p-3.5">
                          {inv.status === 'used' ? (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded">
                              Felhasználva
                            </span>
                          ) : inv.status === 'revoked' ? (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/30 rounded">
                              Visszavonva
                            </span>
                          ) : isExpired ? (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-gray-500/20 text-gray-400 border border-gray-500/30 rounded">
                              Lejárt
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-blue-500/20 text-blue-400 border border-blue-500/30 rounded">
                              Aktív
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-gray-400">
                          {new Date(inv.expires_at).toLocaleDateString('hu-HU')}
                        </td>
                        <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                          {inv.status === 'active' && !isExpired && (
                            <>
                              <button
                                onClick={() => handleResendInvitation(inv)}
                                className="px-2 py-1 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 border border-amber-500/30 font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                                title="Meghívó Újraküldése"
                              >
                                <Send size={12} /> Újraküldés
                              </button>

                              <button
                                onClick={() => openEditInviteModal(inv)}
                                className="px-2 py-1 bg-blue-500/10 text-blue-400 hover:bg-blue-500/20 border border-blue-500/30 font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                                title="Meghívó Szerkesztése"
                              >
                                <Edit2 size={12} /> Szerkesztés
                              </button>

                              <button
                                onClick={() => handleRevokeInvitation(inv.id)}
                                className="px-2 py-1 bg-gray-500/10 text-gray-400 hover:bg-gray-500/20 border border-gray-500/30 font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                                title="Visszavonás"
                              >
                                <XCircle size={12} /> Visszavonás
                              </button>
                            </>
                          )}

                          <button
                            onClick={() => handleDeleteInvitation(inv.id)}
                            className="px-2 py-1 bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/30 font-bold rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                            title="Meghívó Törlése"
                          >
                            <Trash2 size={12} /> Törlés
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: APPLICATIONS LIST */}
      {activeTab === 'applications' && (
        <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden">
          <div className="p-4 border-b flex items-center justify-between" style={{ backgroundColor: headerBg, borderColor: cardBorder }}>
            <h2 className="text-sm font-bold flex items-center gap-2" style={{ color: textColor }}>
              <Inbox size={18} style={{ color: badgeTextColor }} />
              Beérkezett Partneri és Iskolai Jelentkezések ({applications.length})
            </h2>
          </div>

          <div tabIndex={0} role="region" aria-label="Jelentkezések táblázata" className="et-admin-table-wrap">
            <table className="et-admin-table">
              <thead style={{ backgroundColor: headerBg, color: mutedTextColor, borderColor: cardBorder }} className="border-b uppercase font-bold text-[10px] tracking-wider">
                <tr>
                  <th className="p-3.5">Szervezet Neve</th>
                  <th className="p-3.5">Típus</th>
                  <th className="p-3.5">Kapcsolattartó</th>
                  <th className="p-3.5">Elérhetőség</th>
                  <th className="p-3.5">Státusz</th>
                  <th className="p-3.5 text-right">Akciók</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: cardBorder }}>
                {applications.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-gray-400">
                      Még nem érkezett publikus partneri jelentkezés.
                    </td>
                  </tr>
                ) : (
                  applications.map((app) => (
                    <tr key={app.id} className="hover:bg-white/5 transition-colors">
                      <td className="p-3.5 font-bold" style={{ color: textColor }}>
                        {app.company_name}
                        {sanitizeExternalUrl(app.website_url, { allowAutoHttps: true }) && (
                          <a href={sanitizeExternalUrl(app.website_url, { allowAutoHttps: true })} target="_blank" rel="noreferrer" className="block text-[10px] text-amber-400 hover:underline">
                            {app.website_url!.replace(/^https?:\/\//, '')}
                          </a>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/30 rounded">
                          {getCategoryLabel(app.category)}
                        </span>
                      </td>
                      <td className="p-3.5 font-medium text-gray-200">{app.contact_name}</td>
                      <td className="p-3.5 text-gray-300">
                        <div>{app.email}</div>
                        {app.phone && <div className="text-[10px] text-gray-400">{app.phone}</div>}
                      </td>
                      <td className="p-3.5">
                        {app.status === 'pending' ? (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded">
                            Pending
                          </span>
                        ) : app.status === 'approved' ? (
                          (() => {
                            const matchedInvite =
                              (app.invitation_id ? invitations.find((i) => i.id === app.invitation_id) : undefined) ||
                              invitations.find((i) => i.email.trim().toLowerCase() === app.email.trim().toLowerCase());
                            const pipelineLabel =
                              matchedInvite?.status === 'used'
                                ? 'Jóváhagyva • Aktív fiók'
                                : matchedInvite?.status === 'active'
                                  ? `Jóváhagyva • Meghívó (${matchedInvite.code})`
                                  : 'Jóváhagyva';
                            return (
                              <span className="px-2 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded inline-block">
                                {pipelineLabel}
                              </span>
                            );
                          })()
                        ) : (
                          <span className="px-2 py-0.5 text-[10px] font-bold bg-red-500/20 text-red-400 border border-red-500/30 rounded">
                            Elutasítva
                          </span>
                        )}
                      </td>
                      <td className="p-3.5 text-right space-x-2">
                        {app.status === 'pending' && (
                          <>
                            <button
                              onClick={() => handleApproveApplication(app)}
                              disabled={approvingAppId === app.id}
                              className="px-2.5 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-50 text-emerald-400 font-bold border border-emerald-500/30 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <UserCheck size={13} />
                              {approvingAppId === app.id ? 'Folyamatban...' : 'Elfogadás & Meghívás'}
                            </button>
                            <button
                              onClick={() => handleRejectApplication(app.id)}
                              className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-400 font-bold border border-red-500/30 rounded-lg inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <UserX size={13} /> Elutasítás
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: SAFETY EXPERT PARTNER ASSIGNMENTS */}
      {activeTab === 'assignments' && (
        <div className="space-y-4">
          {/* Munkavédelmi szakértők kezelése */}
          <div style={{ borderColor: cardBorder, backgroundColor: cardBg }} className="et-admin-glass et-dashboard-enter border rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-bold flex items-center gap-2" style={{ color: textColor }}>
                <ShieldCheck size={18} style={{ color: badgeTextColor }} />
                Munkavédelmi szakértők kezelése
              </h2>
              <p className="text-xs" style={{ color: mutedTextColor }}>
                Regisztrált felhasználók kijelölése munkavédelmi szakértővé, aktív jogosultságok visszavonása és visszavont szakértők újraaktiválása.
              </p>
            </div>

            {/* Felhasználó keresése és kijelölése */}
            <form onSubmit={(e) => void handleSearchExpertCandidates(e)} className="flex flex-col sm:flex-row gap-2 text-xs">
              <input
                type="text"
                value={expertSearchQuery}
                onChange={(e) => handleExpertSearchQueryChange(e.target.value)}
                placeholder="Keresés név vagy e-mail-cím alapján (min. 2 karakter)..."
                style={{ backgroundColor: inputBg, color: inputTextColor, borderColor: cardBorder }}
                className="flex-1 px-3 py-2 rounded-xl border"
              />
              <button
                type="submit"
                disabled={expertSearchLoading}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="px-4 py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
              >
                <Search size={14} />
                {expertSearchLoading ? 'Keresés...' : 'Keresés'}
              </button>
            </form>

            {expertSearchError && (
              <div className="p-3 rounded-xl border border-red-500/35 bg-red-500/10 text-xs text-red-300">
                {expertSearchError}
              </div>
            )}

            {expertSearchSubmitted && !expertSearchLoading && !expertSearchError && (
              <div className="space-y-2">
                {expertSearchResults.length === 0 ? (
                  <p className="text-xs italic" style={{ color: mutedTextColor }}>
                    Nincs a keresésnek megfelelő regisztrált felhasználó.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {expertSearchResults.map((candidate) => {
                      const isAlreadyActive = activeExpertIds.has(candidate.id);
                      const isBusy = expertActionUserId === candidate.id;
                      return (
                        <div
                          key={candidate.id}
                          style={{ borderColor: cardBorder, backgroundColor: headerBg }}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold truncate" style={{ color: textColor }}>
                              {candidate.full_name || 'Névtelen felhasználó'}
                            </p>
                            <p className="text-[11px] truncate" style={{ color: mutedTextColor }}>
                              {candidate.email || candidate.id}
                            </p>
                          </div>
                          {isAlreadyActive ? (
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 shrink-0">
                              Már aktív szakértő
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={expertActionUserId !== null}
                              onClick={() => void handleGrantSafetyExpert(candidate.id, false)}
                              style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                              className="px-3 py-1.5 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
                            >
                              <UserPlus size={13} />
                              {isBusy ? 'Kijelölés...' : 'Szakértő kijelölése'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Aktív és visszavont szakértők listája */}
            {safetyExpertsError ? (
              <div className="p-3 rounded-xl border border-red-500/35 bg-red-500/10 text-xs text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span>{safetyExpertsError}</span>
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="px-3 py-1.5 rounded-lg font-bold bg-red-500/20 text-red-200 border border-red-500/40 cursor-pointer shrink-0"
                >
                  Újrapróbálás
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t" style={{ borderColor: cardBorder }}>
              <div className="space-y-2">
                <h3 className="text-xs font-bold flex items-center gap-1.5" style={{ color: textColor }}>
                  <UserCheck size={14} className="text-emerald-400" />
                  Aktív szakértők ({activeSafetyExperts.length})
                </h3>
                {activeSafetyExperts.length === 0 ? (
                  <p className="text-xs italic" style={{ color: mutedTextColor }}>
                    Nincs aktív munkavédelmi szakértő.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeSafetyExperts.map((ex) => {
                      const isBusy = expertActionUserId === ex.user_id;
                      return (
                        <div
                          key={ex.user_id}
                          style={{ borderColor: cardBorder, backgroundColor: headerBg }}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold truncate" style={{ color: textColor }}>
                                {ex.full_name || 'Névtelen szakértő'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                                Aktív
                              </span>
                            </div>
                            <p className="text-[11px] truncate" style={{ color: mutedTextColor }}>
                              {ex.email || ex.user_id}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={expertActionUserId !== null}
                            onClick={() => requestRevokeSafetyExpert(ex)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/15 text-red-300 border border-red-500/35 cursor-pointer disabled:opacity-40 shrink-0"
                          >
                            {isBusy ? 'Visszavonás...' : 'Visszavonás'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-bold flex items-center gap-1.5" style={{ color: textColor }}>
                  <UserX size={14} className="text-red-400" />
                  Visszavont szakértők ({revokedSafetyExperts.length})
                </h3>
                {revokedSafetyExperts.length === 0 ? (
                  <p className="text-xs italic" style={{ color: mutedTextColor }}>
                    Nincs visszavont munkavédelmi szakértő.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {revokedSafetyExperts.map((ex) => {
                      const isBusy = expertActionUserId === ex.user_id;
                      return (
                        <div
                          key={ex.user_id}
                          style={{ borderColor: cardBorder, backgroundColor: headerBg }}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold truncate" style={{ color: textColor }}>
                                {ex.full_name || 'Névtelen szakértő'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500/15 text-red-300 border border-red-500/35">
                                Visszavont
                              </span>
                            </div>
                            <p className="text-[11px] truncate" style={{ color: mutedTextColor }}>
                              {ex.email || ex.user_id}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={expertActionUserId !== null}
                            onClick={() => void handleGrantSafetyExpert(ex.user_id, true)}
                            className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                          >
                            <RotateCcw size={12} />
                            {isBusy ? 'Aktiválás...' : 'Újraaktiválás'}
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

          <div style={{ borderColor: cardBorder, backgroundColor: cardBg }} className="et-admin-glass et-dashboard-enter border rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="space-y-1">
              <h2 className="text-sm font-bold flex items-center gap-2" style={{ color: textColor }}>
                <ShieldCheck size={18} style={{ color: badgeTextColor }} />
                Munkavédelmi szakértő hozzárendelése publikált partnerhez
              </h2>
              <p className="text-xs" style={{ color: mutedTextColor }}>
                Oktatási eseményt csak aktív szakértő hozhat létre, és csak olyan publikált partnerhez, amelyhez aktív adminisztrátori hozzárendelése van.
              </p>
            </div>

            {safetyExpertsError ? (
              <div className="p-3 rounded-xl border border-red-500/35 bg-red-500/10 text-xs text-red-300">
                A szakértők betöltése sikertelen ({safetyExpertsError}), ezért a partnerhez rendelés jelenleg nem elérhető.
              </div>
            ) : activeSafetyExperts.length === 0 ? (
              <div className="p-3 rounded-xl border text-xs" style={{ borderColor: cardBorder, color: mutedTextColor }}>
                Jelenleg nincs aktív munkavédelmi szakértő a <code className="font-mono">safety_experts</code> táblában.
              </div>
            ) : (
              <form onSubmit={(e) => void handleAssignExpertToPartner(e)} className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end text-xs">
                <div className="space-y-1">
                  <label className="font-bold block" style={{ color: mutedTextColor }}>Publikált partner *</label>
                  <select
                    required
                    value={selectedAssignPartnerId}
                    onChange={(e) => setSelectedAssignPartnerId(e.target.value)}
                    style={{ backgroundColor: inputBg, color: inputTextColor, borderColor: cardBorder }}
                    className="w-full px-3 py-2 rounded-xl border"
                  >
                    <option value="">Válassz partnert...</option>
                    {publishedPartners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-bold block" style={{ color: mutedTextColor }}>Aktív munkavédelmi szakértő *</label>
                  <select
                    required
                    value={selectedAssignExpertId}
                    onChange={(e) => setSelectedAssignExpertId(e.target.value)}
                    style={{ backgroundColor: inputBg, color: inputTextColor, borderColor: cardBorder }}
                    className="w-full px-3 py-2 rounded-xl border"
                  >
                    <option value="">Válassz szakértőt...</option>
                    {activeSafetyExperts.map((ex) => (
                      <option key={ex.user_id} value={ex.user_id}>
                        {ex.full_name || ex.email || ex.user_id}
                        {ex.full_name && ex.email ? ` (${ex.email})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={assignmentSaving || !selectedAssignPartnerId || !selectedAssignExpertId}
                  style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                  className="px-4 py-2 rounded-xl font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <UserPlus size={14} /> {assignmentSaving ? 'Mentés...' : 'Hozzárendelés / Újraaktiválás'}
                </button>
              </form>
            )}
          </div>

          <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden">
            <div className="p-4 border-b flex items-center justify-between" style={{ backgroundColor: headerBg, borderColor: cardBorder }}>
              <h3 className="text-sm font-bold flex items-center gap-2" style={{ color: textColor }}>
                <Users size={16} style={{ color: badgeTextColor }} />
                Publikált partnerek szakértői hozzárendelései ({publishedPartners.length} partner)
              </h3>
            </div>

            <div className="divide-y" style={{ borderColor: cardBorder }}>
              {publishedPartners.map((partner) => {
                const partnerAssignments = expertAssignments.filter((a) => a.partner_id === partner.id);
                return (
                  <div key={partner.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold" style={{ color: textColor }}>{partner.name}</p>
                        <p className="text-[11px]" style={{ color: mutedTextColor }}>
                          {getCategoryLabel(partner.category)} • Aktív hozzárendelések: {partnerAssignments.filter((a) => a.status === 'active').length}
                        </p>
                      </div>
                    </div>

                    {partnerAssignments.length === 0 ? (
                      <p className="text-xs italic" style={{ color: mutedTextColor }}>
                        Ehhez a partnerhez még nincs szakértői hozzárendelés.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {partnerAssignments.map((row) => {
                          const expert = safetyExperts.find((e) => e.user_id === row.expert_user_id);
                          const expertLabel = expert?.full_name || expert?.email || row.expert_user_id;
                          return (
                            <div
                              key={`${row.partner_id}-${row.expert_user_id}`}
                              style={{ borderColor: cardBorder, backgroundColor: headerBg }}
                              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                    row.status === 'active'
                                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                                      : 'bg-red-500/15 text-red-300 border border-red-500/35'
                                  }`}
                                >
                                  {row.status === 'active' ? 'Aktív' : 'Visszavont'}
                                </span>
                                <span className="font-bold" style={{ color: textColor }}>
                                  {expertLabel}
                                </span>
                                {expert?.full_name && expert?.email && (
                                  <span style={{ color: mutedTextColor }}>({expert.email})</span>
                                )}
                              </div>

                              <button
                                type="button"
                                disabled={assignmentSaving}
                                onClick={() => void handleToggleAssignmentStatus(row)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-40 flex items-center gap-1 ${
                                  row.status === 'active'
                                    ? 'bg-red-500/15 text-red-300 border border-red-500/35 hover:bg-red-500/25'
                                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35 hover:bg-emerald-500/25'
                                }`}
                              >
                                {row.status === 'active' ? (
                                  <>
                                    <UserX size={13} /> Visszavonás
                                  </>
                                ) : (
                                  <>
                                    <UserCheck size={13} /> Újraaktiválás
                                  </>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* RICH PARTNER EDITOR MODAL */}
      <PartnerEditorModal
        partner={editingPartner}
        isOpen={showEditorModal}
        onClose={() => setShowEditorModal(false)}
        onSave={handleSaveRichPartner}
        isAdmin={true}
      />

      {/* CREATE INVITATION MODAL (Pre-creation or Existing) */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }} className="border rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-3">
              <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                <Mail size={20} className="text-amber-400" />
                Új Szervezeti Meghívó Generálása és Küldése
              </h2>
              <button onClick={() => setShowInviteModal(false)} className="text-gray-400 hover:text-white cursor-pointer">✕</button>
            </div>

            {!createdInviteCode ? (
              <form onSubmit={handleCreateInvitation} className="space-y-4 text-xs">
                {/* Invite Mode Selector */}
                <div className="flex items-center gap-2 p-1 bg-black/30 border rounded-xl" style={{ borderColor: cardBorder }}>
                  <button
                    type="button"
                    onClick={() => setInvitePartnerMode('uncreated')}
                    className={`flex-1 py-1.5 text-center rounded-lg font-bold transition-all cursor-pointer ${invitePartnerMode === 'uncreated'
                      ? 'bg-amber-400 text-black shadow'
                      : 'text-gray-400 hover:text-white'
                      }`}
                  >
                    Még Nem Létező Szervezet
                  </button>
                  <button
                    type="button"
                    onClick={() => setInvitePartnerMode('existing')}
                    className={`flex-1 py-1.5 text-center rounded-lg font-bold transition-all cursor-pointer ${invitePartnerMode === 'existing'
                      ? 'bg-amber-400 text-black shadow'
                      : 'text-gray-400 hover:text-white'
                      }`}
                  >
                    Már Létező Partner
                  </button>
                </div>

                {invitePartnerMode === 'uncreated' ? (
                  <>
                    <div>
                      <label className="font-semibold block mb-1">Szervezet Neve <span className="text-red-400">*</span></label>
                      <input
                        type="text"
                        required
                        value={organizationName}
                        onChange={(e) => setOrganizationName(e.target.value)}
                        placeholder="pl. BauMaster Kft."
                        style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                        className="w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none transition-colors"
                      />
                    </div>

                    <div>
                      <label className="font-semibold block mb-1">Szervezet Típusa</label>
                      <select
                        value={organizationCategory}
                        onChange={(e) => setOrganizationCategory(e.target.value as PartnerCategory)}
                        style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                        className="w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none transition-colors"
                      >
                        <option value="ceg">Kivitelező Cég / Generálkivitelező</option>
                        <option value="gyarto">Építőanyag-gyártó</option>
                        <option value="kereskedo">Kereskedő / Tüzép</option>
                        <option value="iskola">Oktatási Intézmény / Egyetem</option>
                        <option value="oktato">Oktató Központ / Tréner</option>
                        <option value="tamogato">Szakmai Támogató Szervezet</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <div>
                    <label className="font-semibold block mb-1">Cél Szervezet <span className="text-red-400">*</span></label>
                    <select
                      value={invitePartnerId}
                      onChange={(e) => setInvitePartnerId(e.target.value)}
                      style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                      className="w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none transition-colors"
                    >
                      {partners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({getCategoryLabel(p.category)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="font-semibold block mb-1">Kapcsolattartó Neve</label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="pl. Muck Péter"
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none transition-colors"
                  />
                </div>

                <div>
                  <label className="font-semibold block mb-1">Meghívott Kapcsolattartó E-mail Címe <span className="text-red-400">*</span></label>
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => handleInviteEmailChange(e.target.value)}
                    onBlur={handleInviteEmailBlur}
                    placeholder="kapcsolattarto@szervezet.hu"
                    style={{ backgroundColor: inputBg, borderColor: inviteEmailError ? '#ef4444' : cardBorder, color: inputTextColor }}
                    className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none transition-colors ${
                      inviteEmailError ? 'border-red-500 focus:border-red-500' : ''
                    }`}
                  />
                  {inviteEmailError ? (
                    <p className="text-[11px] text-red-400 font-medium mt-1">{inviteEmailError}</p>
                  ) : (
                    <p className="text-[11px] text-gray-400 mt-1">A meghívókódot kizárólag erről az e-mail címről lehet majd beváltani.</p>
                  )}
                </div>

                <div>
                  <label className="font-semibold block mb-1">Érvényesség (Napok)</label>
                  <select
                    value={expiresInDays}
                    onChange={(e) => setExpiresInDays(Number(e.target.value))}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none transition-colors"
                  >
                    <option value={7}>7 nap</option>
                    <option value={14}>14 nap</option>
                    <option value={30}>30 nap</option>
                  </select>
                </div>

                {inviteError && (
                  <p className="text-xs text-red-400 font-medium">{inviteError}</p>
                )}

                <div style={{ borderColor: cardBorder }} className="flex justify-end gap-3 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setShowInviteModal(false)}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                    className="px-4 py-2 border font-semibold rounded-xl cursor-pointer hover:opacity-90"
                  >
                    Mégse
                  </button>
                  <button
                    type="submit"
                    disabled={inviteLoading}
                    style={{ backgroundColor: cardHighlight, color: '#000000' }}
                    className="px-5 py-2 font-bold rounded-xl cursor-pointer hover:opacity-90 shadow-md disabled:opacity-50 inline-flex items-center gap-2"
                  >
                    <Send size={15} />
                    {inviteLoading ? 'Küldés...' : 'Meghívó Létrehozása és Küldése'}
                  </button>
                </div>
              </form>
            ) : (
              /* Success & Automated Email Output */
              <div className="space-y-4 text-xs">
                <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl space-y-1">
                  <div className="flex items-center gap-2 text-emerald-400 font-bold">
                    <CheckCircle2 size={16} /> Meghívó Sikeresen Létrehozva!
                  </div>
                  <div className="text-lg font-mono font-black text-amber-400 pt-1 tracking-wider">
                    {createdInviteCode}
                  </div>
                </div>

                {emailStatusNotice && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-300 text-xs font-medium flex items-start gap-2">
                    <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                    <div>{emailStatusNotice}</div>
                  </div>
                )}

                <div>
                  <label className="font-semibold block mb-1 text-gray-300">Tartalék E-mail Sablon (Automatikus Lejárattal):</label>
                  <textarea
                    readOnly
                    rows={8}
                    value={`Tárgy: ${createdTemplate?.subject}\n\n${createdTemplate?.body}`}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="w-full border rounded-xl p-3 text-xs font-mono resize-none focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    onClick={handleCopyTemplate}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-amber-400 text-black font-bold rounded-xl hover:bg-amber-300 transition-colors cursor-pointer shadow"
                  >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied ? 'Sablon Másolva!' : 'Sablon + Kód Másolása'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowInviteModal(false)}
                    className="px-4 py-2 bg-gray-700 text-white font-semibold rounded-xl hover:bg-gray-600 transition-colors cursor-pointer"
                  >
                    Bezárás
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* EDIT INVITATION MODAL */}
      {showEditInviteModal && editingInvite && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }} className="border rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl">
            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-3">
              <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                <Edit2 size={18} className="text-amber-400" />
                Meghívó Adatainak Szerkesztése
              </h2>
              <button onClick={() => setShowEditInviteModal(false)} className="text-gray-400 hover:text-white cursor-pointer">✕</button>
            </div>

            <form onSubmit={handleSaveEditedInvitation} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">Meghívókód</label>
                <input
                  type="text"
                  disabled
                  value={editingInvite.code}
                  className="w-full bg-black/40 border border-gray-700 text-amber-400 font-mono font-bold rounded-xl px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Címzett E-mail Címe <span className="text-red-400">*</span></label>
                <input
                  type="email"
                  required
                  value={editInviteEmail}
                  onChange={(e) => setEditInviteEmail(e.target.value)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                  className="w-full border rounded-xl px-3 py-2 text-sm focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Szervezet Neve</label>
                <input
                  type="text"
                  value={editInviteOrgName}
                  onChange={(e) => setEditInviteOrgName(e.target.value)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                  className="w-full border rounded-xl px-3 py-2 text-sm focus:outline-none transition-colors"
                />
              </div>

              <div>
                <label className="font-semibold block mb-1">Szervezet Típusa</label>
                <select
                  value={editInviteOrgCategory}
                  onChange={(e) => setEditInviteOrgCategory(e.target.value as PartnerCategory)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                  className="w-full border rounded-xl px-3 py-2 text-sm focus:outline-none transition-colors"
                >
                  <option value="ceg">Kivitelező Cég</option>
                  <option value="gyarto">Építőanyag-gyártó</option>
                  <option value="kereskedo">Kereskedő / Tüzép</option>
                  <option value="iskola">Oktatási Intézmény</option>
                  <option value="oktato">Oktató Központ</option>
                  <option value="tamogato">Támogató Szervezet</option>
                </select>
              </div>

              <div>
                <label className="font-semibold block mb-1">Meghosszabbítás (Napok Mától)</label>
                <select
                  value={editInviteExpiresDays}
                  onChange={(e) => setEditInviteExpiresDays(Number(e.target.value))}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                  className="w-full border rounded-xl px-3 py-2 text-sm focus:outline-none transition-colors"
                >
                  <option value={7}>+7 nap</option>
                  <option value={14}>+14 nap</option>
                  <option value={30}>+30 nap</option>
                </select>
              </div>

              <div style={{ borderColor: cardBorder }} className="flex justify-end gap-3 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowEditInviteModal(false)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-4 py-2 border font-semibold rounded-xl cursor-pointer hover:opacity-90"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 font-bold rounded-xl cursor-pointer hover:opacity-90 shadow-md"
                >
                  Változtatások Mentése
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SZAKMA HOZZÁRENDELÉSE OKTATÓHOZ */}
      {showAssignTradeModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
              <h3 className="font-extrabold text-base flex items-center gap-2" style={{ color: textColor }}>
                <UserCheck size={18} className="text-amber-400" />
                Szakma Hozzárendelése ({assignTradeInstructorName})
              </h3>
              <button onClick={() => setShowAssignTradeModal(false)} className="text-gray-400 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>

            <form onSubmit={handleAssignTradeSubmit} className="space-y-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">Választható Szakma</label>
                <select
                  value={assignTradeSelectedId}
                  onChange={(e) => setAssignTradeSelectedId(e.target.value)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                  className="w-full border rounded-xl px-3 py-2 text-xs focus:outline-none"
                  required
                >
                  <option value="">-- Válasszon szakmát --</option>
                  {getTradeItems().map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name || t.id} ({t.id})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ borderColor: cardBorder }} className="flex justify-end gap-3 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowAssignTradeModal(false)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-4 py-2 border font-semibold rounded-xl cursor-pointer hover:opacity-90"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  disabled={assignTradeSubmitting || !assignTradeSelectedId}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 font-bold rounded-xl cursor-pointer hover:opacity-90 shadow-md disabled:opacity-50"
                >
                  {assignTradeSubmitting ? 'Mentés...' : 'Szakma Hozzárendelése'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: OSZTÁLYTERMI MEGHÍVÓKÓD GENERÁLÁSA */}
      {showGenerateCodeModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-2xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
              <h3 className="font-extrabold text-base flex items-center gap-2" style={{ color: textColor }}>
                <KeyRound size={18} className="text-amber-400" />
                Osztálytermi Kód Generálása ({codeInstructorName})
              </h3>
              <button onClick={() => setShowGenerateCodeModal(false)} className="text-gray-400 hover:text-white cursor-pointer">
                ✕
              </button>
            </div>

            {codeError && (
              <div className="p-3 bg-red-950/60 border border-red-500/30 rounded-xl text-red-300 text-xs">
                ⚠️ {codeError}
              </div>
            )}

            {instructorTradesForCode.length === 0 ? (
              <div className="p-4 bg-amber-950/40 border border-amber-500/30 rounded-xl text-amber-300 text-xs space-y-2">
                <p className="font-bold">Ehhez az oktatóhoz még nincs szakma hozzárendelve!</p>
                <p className="text-gray-300">
                  Kód generálása előtt először rendeljen legalább egy szakmát az oktatóhoz a "+ Szakma" gombra kattintva.
                </p>
                <button
                  type="button"
                  onClick={() => setShowGenerateCodeModal(false)}
                  className="px-3 py-1.5 bg-amber-500 text-black font-bold rounded-lg text-xs cursor-pointer mt-2"
                >
                  Rendben
                </button>
              </div>
            ) : (
              <form onSubmit={handleGenerateCodeSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="font-semibold block mb-1">Szakma (Oktatóhoz rendelt)</label>
                  <select
                    value={codeTradeId}
                    onChange={(e) => setCodeTradeId(e.target.value)}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="w-full border rounded-xl px-3 py-2 text-xs focus:outline-none"
                    required
                  >
                    {instructorTradesForCode.map((t) => (
                      <option key={t.trade_id} value={t.trade_id}>
                        {getTradeTitle(t.trade_id)} ({t.trade_id})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-semibold block mb-1">Érvényesség lejárata</label>
                  <select
                    value={codeExpiresDays}
                    onChange={(e) => setCodeExpiresDays(Number(e.target.value))}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="w-full border rounded-xl px-3 py-2 text-xs focus:outline-none"
                  >
                    <option value={7}>7 nap</option>
                    <option value={14}>14 nap</option>
                    <option value={30}>30 nap (Alapértelmezett)</option>
                    <option value={90}>90 nap</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold block mb-1">Maximális beváltási létszám (Opcionális)</label>
                  <input
                    type="number"
                    min="1"
                    placeholder="Üres = korlátlan beváltás"
                    value={codeMaxUsesInput}
                    onChange={(e) => setCodeMaxUsesInput(e.target.value)}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                    className="w-full border rounded-xl px-3 py-2 text-xs focus:outline-none"
                  />
                  <span className="text-[10px] text-gray-400 block mt-1">
                    Ha üresen hagyja, tetszőleges számú tanuló csatlakozhat.
                  </span>
                </div>

                <div style={{ borderColor: cardBorder }} className="flex justify-end gap-3 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setShowGenerateCodeModal(false)}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                    className="px-4 py-2 border font-semibold rounded-xl cursor-pointer hover:opacity-90"
                  >
                    Mégse
                  </button>
                  <button
                    type="submit"
                    disabled={codeSubmitting || !codeTradeId}
                    style={{ backgroundColor: cardHighlight, color: '#000000' }}
                    className="px-4 py-2 font-bold rounded-xl cursor-pointer hover:opacity-90 shadow-md disabled:opacity-50"
                  >
                    {codeSubmitting ? 'Generálás...' : 'Kód Generálása'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* COPIED NOTICE TOAST */}
      {codeCopiedNotice && (
        <div
          style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
          className="et-dashboard-enter fixed bottom-6 right-6 font-extrabold px-4 py-3 rounded-2xl shadow-2xl z-50 flex items-center gap-2 text-xs"
        >
          <CheckCircle2 size={16} />
          <span>{codeCopiedNotice}</span>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        destructive={confirmState?.destructive}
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
    </div>
  );
}
