import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  User,
  GraduationCap,
  Building2,
  Clock,
  Sliders,
  CheckCircle2,
  Save,
  Lock,
  Download,
  AlertTriangle,
  Search,
  LayoutGrid,
  Trash2,
  BookOpen,
  School,
  KeyRound,
  Users,
  BarChart2,
  CheckSquare,
  Award,
  TrendingUp,
  Play,
  LayoutDashboard,
  FileCheck,
  Bookmark,
  ChevronRight,
  LogOut,
  HelpCircle,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { isStudentDashboardUser } from '../lib/permissions';
import { supabase } from '../lib/supabase';
import { getUserDetailedProfile, updateUserDetailedProfile, type UserDetailedProfile } from '../services/userProfileService';
import { deleteUser } from '../services/userService';
import { getTradeItems } from '../services/tradeService';
import { redeemStudentInvitationCode, getStudentCodeInfo } from '../services/partnerService';
import { fetchStudentAssignedClassMaterials, getUserCertificates } from '../services/educationService';
import {
  getFlashcardsLocal,
  fetchFlashcardsFromCloud,
  saveFlashcardsLocal,
  listCourses,
  getCourseProgress,
  fetchQuizAttemptsFromCloud,
  listQuizzes,
} from '../services/learningService';
import TermDetailModal from '../components/TermDetailModal';
import type { GlossaryTermFromJson } from '../lib/glossaryJsonService';
import type { UserCertificate, CourseProgress, QuizAttempt, LearningCourse, Quiz } from '../lib/supabase';
import { useToast } from '../components/ToastProvider';
import { useSafeTimeouts } from '../hooks/useSafeTimeouts';


interface ProfilePageProps {
  onNavigate?: (page: string, params?: { articleSlug?: string; slug?: string; quizId?: string; partnerSlug?: string }) => void;
}

type MainSection = 'overview' | 'materials' | 'flashcards' | 'my-class' | 'progress' | 'tests' | 'school-link' | 'settings' | 'help';
type SettingsSubTab = 'profile_data' | 'trade_profile' | 'notifications' | 'security' | 'appearance' | 'privacy';

function parseProfileTabFromHash(): MainSection {
  try {
    const hash = window.location.hash;
    if (hash.includes('tab=')) {
      const tab = hash.split('tab=')[1].split('&')[0];
      if (['overview', 'materials', 'flashcards', 'my-class', 'progress', 'tests', 'school-link', 'settings', 'help'].includes(tab)) {
        return tab as MainSection;
      }
      if (tab === 'learning' || tab === 'saved') return 'materials';
      if (tab === 'history') return 'progress';
      if (tab === 'school_link' || tab === 'school-link') return 'school-link';
    }
  } catch {
    // Ignore invalid hash state
  }
  return 'overview';
}

const EXPERIENCE_LEVELS = [
  { id: 'beginner', label: 'Kezdő', desc: 'Pályakezdő vagy alapszintű ismeretek' },
  { id: 'basic', label: 'Alapszintű', desc: 'Néhány év tapasztalat, alapvető feladatok' },
  { id: 'experienced', label: 'Gyakorlott', desc: 'Önálló munkavégzés, rutin feladatok' },
  { id: 'advanced', label: 'Haladó', desc: 'Összetett szerkezetek és technológiák' },
  { id: 'expert', label: 'Szakértő', desc: 'Mesterszintű tudás, művezetés / tanácsadás' },
];

const INTEREST_TOPICS = [
  'Anyagismeret',
  'Szerszámismeret',
  'Technológia',
  'Szerkezetek',
  'Szakmaalapok',
  'Számítások',
  'Munkavédelem',
  'Felületkezelés',
  'Hibakeresés',
  'Hibajavítás',
  'Új technológiák',
  'Szabványok és előírások',
];

export default function ProfilePage({ onNavigate }: ProfilePageProps) {
  const toast = useToast();
  const scheduleTimeout = useSafeTimeouts();
  const { user, profile: authProfile, signOut, updatePassword, updateProfile } = useAuth();
  const [profile, setProfile] = useState<UserDetailedProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isInstructor, setIsInstructor] = useState(false);
  const [isPartnerContact, setIsPartnerContact] = useState(false);
  const [selectedSavedTerm, setSelectedSavedTerm] = useState<GlossaryTermFromJson | null>(null);
  const [savedTermModalOpen, setSavedTermModalOpen] = useState(false);

  // Dynamic Learning & Certificate States (TSK-P3-03)
  const [certificates, setCertificates] = useState<UserCertificate[]>([]);
  const [userCourses, setUserCourses] = useState<Array<{ course: LearningCourse; progress: CourseProgress }>>([]);
  const [quizAttempts, setQuizAttempts] = useState<QuizAttempt[]>([]);
  const [availableQuizzes, setAvailableQuizzes] = useState<Quiz[]>([]);

  useEffect(() => {
    async function checkPartnerContact() {
      if (!user) return;
      try {
        const isEdu = (category?: string | null, partnerType?: string | null) => {
          const cat = (category || '').toLowerCase();
          const type = (partnerType || '').toLowerCase();
          return (
            cat === 'iskola' ||
            cat === 'oktato' ||
            cat === 'oktatasi_intezmeny' ||
            type.includes('iskola') ||
            type.includes('oktatá') ||
            type.includes('intezmen') ||
            type.includes('intézmén')
          );
        };

        const { data: puData } = await supabase
          .from('partner_users')
          .select('partner_id, member_role')
          .eq('user_id', user.id);

        let isSchoolCat = false;
        if (puData && puData.length > 0) {
          for (const pu of puData) {
            if (pu.partner_id) {
              const { data: pRec } = await supabase
                .from('partners')
                .select('category, partner_type')
                .eq('id', pu.partner_id)
                .maybeSingle();

              if (pRec && isEdu(pRec.category, pRec.partner_type)) {
                isSchoolCat = true;
                break;
              }
            }
          }
        }

        const { data: partnerData } = await supabase
          .from('partners')
          .select('id, category, partner_type')
          .eq('contact_email', user.email);

        const { data: appData } = await supabase
          .from('partner_applications')
          .select('id, category')
          .eq('email', user.email);

        const userType = user.user_metadata?.user_type;
        const userRole = user.user_metadata?.role;

        const isInstructorRole =
          (isSchoolCat && puData?.some((p) => p.member_role === 'instructor' || p.member_role === 'member' || p.member_role === 'teacher')) ||
          userType === 'oktato';

        const isSchoolAdminRole =
          (isSchoolCat && puData?.some((p) => p.member_role === 'owner' || p.member_role === 'admin')) ||
          (partnerData && partnerData.some((p) => isEdu(p.category, p.partner_type))) ||
          userType === 'iskola';

        const isCommercialPartner =
          (puData && puData.some((p) => !isSchoolCat && (p.member_role === 'owner' || p.member_role === 'admin'))) ||
          (partnerData && partnerData.some((p) => !isEdu(p.category, p.partner_type))) ||
          (appData && appData.length > 0) ||
          userType === 'partner' ||
          userRole === 'partner' ||
          userRole === 'admin';

        if (isInstructorRole) setIsInstructor(true);
        if (isSchoolAdminRole || isCommercialPartner) setIsPartnerContact(true);
      } catch {
        // Ignore partner contact check error
      }
    }
    checkPartnerContact();
  }, [user]);

  const isTeacher =
    isInstructor ||
    isPartnerContact ||
    (authProfile?.role as string) === 'teacher' ||
    (authProfile?.role as string) === 'instructor' ||
    (authProfile?.role as string) === 'oktato' ||
    user?.user_metadata?.user_type === 'oktato' ||
    user?.user_metadata?.user_type === 'iskola';

  // Tab State Management
  const [activeMainSection, setActiveMainSection] = useState<MainSection>(parseProfileTabFromHash);

  useEffect(() => {
    const syncTab = () => {
      if (window.location.hash.includes('profile')) {
        setActiveMainSection(parseProfileTabFromHash());
      }
    };
    window.addEventListener('hashchange', syncTab);
    window.addEventListener('popstate', syncTab);
    return () => {
      window.removeEventListener('hashchange', syncTab);
      window.removeEventListener('popstate', syncTab);
    };
  }, []);

  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsSubTab>('profile_data');

  // School Link & Class Code State
  const [classCodeInput, setClassCodeInput] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [verifiedCodeInfo, setVerifiedCodeInfo] = useState<(Awaited<ReturnType<typeof getStudentCodeInfo>> & { grade?: string | number | null }) | null>(null);
  const [redeemingCode, setRedeemingCode] = useState(false);
  const [classCodeMsg, setClassCodeMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [studentEnrollments, setStudentEnrollments] = useState<
    Array<{
      id: string;
      status: string;
      joined_at: string;
      trade_id?: string | null;
      class_id?: string | null;
      school?: { id?: string; name?: string | null } | null;
      instructor?: { id?: string; full_name?: string | null } | null;
      school_class?: { id?: string; name?: string | null; grade?: number | null } | null;
    }>
  >([]);

  // Classmates & Class Materials State
  const [classmates, setClassmates] = useState<
    Array<{
      id: string;
      joined_at: string;
      status: string;
      student_id: string;
      student?: { id?: string; full_name?: string | null } | null;
    }>
  >([]);
  const [classMaterials, setClassMaterials] = useState<Awaited<ReturnType<typeof fetchStudentAssignedClassMaterials>>>([]);

  // Personal Flashcards State
  const [flashcards, setFlashcards] = useState<ReturnType<typeof getFlashcardsLocal>>([]);
  const [practiceModalCard, setPracticeModalCard] = useState<ReturnType<typeof getFlashcardsLocal>[number] | null>(null);
  const [practiceFlipped, setPracticeFlipped] = useState(false);
  const [flashcardSyncing, setFlashcardSyncing] = useState(false);
  const [flashcardCloudBlocked, setFlashcardCloudBlocked] = useState(false);

  const handleGoToPracticeFlashcards = () => {
    if (onNavigate) {
      onNavigate('learning?tab=flashcards');
    } else {
      window.location.hash = '#learning?tab=flashcards';
    }
  };

  useEffect(() => {
    let active = true;
    const uId = user?.id || 'anon_guest';

    const loadCards = async () => {
      try {
        const loaded = await fetchFlashcardsFromCloud(uId);
        if (active) {
          setFlashcards(loaded);
          setFlashcardCloudBlocked(false);
        }
      } catch (err) {
        if (active) {
          setFlashcardCloudBlocked(true);
          const msg = err instanceof Error && err.message ? err.message : 'Ismeretlen hiba';
          toast.error(`A felhőbeli tanulókártyák betöltése sikertelen volt: ${msg}`);
        }
      }
    };

    void loadCards();

    const handleLearningUpdate = () => {
      setFlashcards(getFlashcardsLocal(uId));
    };
    window.addEventListener('learning-updated', handleLearningUpdate);
    return () => {
      active = false;
      window.removeEventListener('learning-updated', handleLearningUpdate);
    };
  }, [user?.id, toast]);

  const handleDeleteProfileFlashcard = async (cardId: string) => {
    if (flashcardSyncing || flashcardCloudBlocked) return;
    const uId = user?.id || 'anon_guest';
    const previous = flashcards;
    const nextList = flashcards.filter((c) => c.id !== cardId);
    setFlashcardSyncing(true);
    try {
      await saveFlashcardsLocal(uId, nextList);
      setFlashcards(nextList);
    } catch (err) {
      setFlashcards(previous);
      const msg = err instanceof Error && err.message ? err.message : 'Ismeretlen hiba';
      toast.error(`A tanulókártya törlése sikertelen volt: ${msg}`);
    } finally {
      setFlashcardSyncing(false);
    }
  };

  const handlePracticeFlashcardVote = async (cardId: string, knewIt: boolean) => {
    if (flashcardSyncing || flashcardCloudBlocked) return;
    const uId = user?.id || 'anon_guest';
    const previous = flashcards;
    const nextList = flashcards.map((c) => {
      if (c.id === cardId) {
        const nextLevel = knewIt ? Math.min(5, c.master_level + 1) : Math.max(0, c.master_level - 1);
        return {
          ...c,
          master_level: nextLevel,
          last_reviewed_at: new Date().toISOString(),
        };
      }
      return c;
    });

    setFlashcardSyncing(true);
    try {
      await saveFlashcardsLocal(uId, nextList);
      setFlashcards(nextList);
      if (knewIt) {
        setPracticeModalCard(null);
      } else {
        setPracticeFlipped(false);
      }
    } catch (err) {
      setFlashcards(previous);
      const msg = err instanceof Error && err.message ? err.message : 'Ismeretlen hiba';
      toast.error(`A tanulókártya haladásának mentése sikertelen volt: ${msg}`);
    } finally {
      setFlashcardSyncing(false);
    }
  };

  // Filters State
  const [materialsFilter, setMaterialsFilter] = useState<'all' | 'in_progress' | 'completed' | 'not_started'>('all');
  const [materialsSearch, setMaterialsSearch] = useState('');

  const loadClassmates = useCallback(async (classId: string) => {
    if (!classId) return;
    try {
      const { data } = await supabase
        .from('school_students')
        .select('id, joined_at, status, student_id, student:student_id(id, full_name)')
        .eq('class_id', classId)
        .eq('status', 'active')
        .order('joined_at', { ascending: false });

      if (data) setClassmates(data as unknown as typeof classmates);
    } catch (err) {
      console.warn('Error loading classmates:', err);
    }
  }, []);

  const loadClassMaterials = useCallback(async (_classId?: string) => {
    void _classId;
    if (!user?.id) return;
    try {
      const items = await fetchStudentAssignedClassMaterials(user.id);
      setClassMaterials(items);
    } catch (err) {
      console.warn('Error loading class materials:', err);
    }
  }, [user?.id]);

  const loadStudentEnrollments = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { data, error } = await supabase
        .from('school_students')
        .select('id, status, joined_at, trade_id, class_id, school:school_id(id, name), instructor:instructor_id(id, full_name), school_class:class_id(id, name, grade)')
        .eq('student_id', user.id)
        .order('joined_at', { ascending: false });

      if (!error && data) {
        setStudentEnrollments(data as unknown as typeof studentEnrollments);
        if (data.length > 0 && data[0].class_id) {
          loadClassmates(data[0].class_id);
          loadClassMaterials(data[0].class_id);
        }
      }
    } catch (err) {
      console.warn('Error loading student enrollments:', err);
    }
  }, [user?.id, loadClassmates, loadClassMaterials]);

  const loadLearningData = useCallback(async () => {
    if (!user?.id) return;
    try {
      const certs = await getUserCertificates(user.id);
      setCertificates(certs);

      const allCourses = await listCourses({ status: 'published', scope: 'public' });
      const userCourseList = allCourses.map((c) => ({
        course: c,
        progress: getCourseProgress(user.id, c.id),
      }));
      setUserCourses(userCourseList);

      const attempts = await fetchQuizAttemptsFromCloud(user.id);
      setQuizAttempts(attempts);

      const qList = await listQuizzes({ status: 'published', scope: 'public' });
      setAvailableQuizzes(qList);
    } catch (err) {
      console.warn('Error loading learning data:', err);
    }
  }, [user?.id]);

  useEffect(() => {
    if (user?.id) {
      loadStudentEnrollments();
      loadLearningData();
    }
  }, [user?.id, loadStudentEnrollments, loadLearningData]);

  const learningStats = useMemo(() => {
    const activeOrCompleted = userCourses.filter((uc) => uc.progress.progress_percent > 0);
    const completedCourses = userCourses.filter((uc) => uc.progress.progress_percent >= 100 || uc.progress.status === 'completed');

    const avgProgress = activeOrCompleted.length > 0
      ? Math.round(activeOrCompleted.reduce((sum, uc) => sum + uc.progress.progress_percent, 0) / activeOrCompleted.length)
      : 0;

    const avgQuizScore = quizAttempts.length > 0
      ? Math.round(quizAttempts.reduce((sum, a) => sum + a.percentage, 0) / quizAttempts.length)
      : null;

    return {
      activeCount: activeOrCompleted.length,
      completedCount: completedCourses.length,
      avgProgress,
      avgQuizScore,
      totalQuizzesAttempted: quizAttempts.length,
    };
  }, [userCourses, quizAttempts]);

  const handleVerifyClassCode = async () => {
    if (!classCodeInput.trim()) return;
    setVerifyingCode(true);
    setClassCodeMsg(null);
    setVerifiedCodeInfo(null);
    try {
      const info = await getStudentCodeInfo(classCodeInput.trim());
      if (info.valid) {
        setVerifiedCodeInfo(info);
      } else {
        setClassCodeMsg({ type: 'error', text: info.error || 'A megadott osztálykód érvénytelen vagy lejárt.' });
      }
    } catch (err: unknown) {
      setClassCodeMsg({ type: 'error', text: err instanceof Error ? err.message : 'Hiba történt a kód ellenőrzésekor.' });
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleRedeemClassCode = async () => {
    if (!classCodeInput.trim()) return;
    setRedeemingCode(true);
    setClassCodeMsg(null);
    try {
      const res = await redeemStudentInvitationCode(classCodeInput.trim());
      const msg = res.message || (res.already_enrolled
        ? `Ön már csatlakozott a(z) ${res.class_name || 'kiválasztott'} osztályhoz!`
        : `Sikeresen csatlakoztál a(z) ${res.class_name || 'kiválasztott'} osztályhoz!`);
      setClassCodeMsg({ type: 'success', text: msg });
      setClassCodeInput('');
      setVerifiedCodeInfo(null);
      await loadStudentEnrollments();
    } catch (err: unknown) {
      setClassCodeMsg({ type: 'error', text: err instanceof Error ? err.message : 'A csatlakozás nem sikerült. Ellenőrizze az osztálykódot!' });
    } finally {
      setRedeemingCode(false);
    }
  };

  // Sync tab state dynamically on hashchange / popstate
  useEffect(() => {
    function handleTabSync() {
      try {
        const hash = window.location.hash;
        if (hash.includes('tab=')) {
          const tab = hash.split('tab=')[1].split('&')[0];
          if (['overview', 'materials', 'flashcards', 'my-class', 'progress', 'tests', 'school-link', 'settings', 'help'].includes(tab)) {
            setActiveMainSection(tab as MainSection);
          } else if (tab === 'learning' || tab === 'saved') {
            setActiveMainSection('materials');
          } else if (tab === 'history') {
            setActiveMainSection('progress');
          } else if (tab === 'school_link' || tab === 'school-link') {
            setActiveMainSection('school-link');
          } else if (['profile_data', 'trade_profile', 'notifications', 'security', 'appearance', 'privacy'].includes(tab)) {
            setActiveMainSection('settings');
            setActiveSettingsTab(tab as SettingsSubTab);
          }
        }
      } catch {
        // Ignore hash sync error
      }
    }

    handleTabSync();
    window.addEventListener('hashchange', handleTabSync);
    window.addEventListener('popstate', handleTabSync);
    return () => {
      window.removeEventListener('hashchange', handleTabSync);
      window.removeEventListener('popstate', handleTabSync);
    };
  }, []);



  // Form Fields State
  const [fullName, setFullName] = useState('');
  const [specialization, setSpecialization] = useState('');
  const [experienceLevel, setExperienceLevel] = useState('');
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [contentPersonalization, setContentPersonalization] = useState({ news: false, articles: false, guides: false, knowledge: false, learning: false, tools: false });
  const [companyName, setCompanyName] = useState('');
  const [bio, setBio] = useState('');

  // Password reset modal state
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Notifications state
  const [notifications, setNotifications] = useState({
    systemMessages: true,
    learningReminders: true,
    newArticles: true,
    newCourses: false,
    newsletters: true,
  });

  // Delete account state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDeleteAccount() {
    if (!user) return;
    try {
      setDeletingAccount(true);
      setDeleteError(null);
      await deleteUser(user.id);
      try {
        localStorage.removeItem(`epitotudas_user_pref_${user.id}`);
      } catch {
        // Ignore localStorage error
      }
      setDeleteModalOpen(false);
      await signOut();
      if (onNavigate) onNavigate('home');
    } catch (err) {
      console.error('Hiba a fiók törlésekor:', err);
      const msg = err instanceof Error ? err.message : 'A fiók törlése nem sikerült. Kérjük, próbálja újra később.';
      setDeleteError(msg);
    } finally {
      setDeletingAccount(false);
    }
  }

  // Available Trades List
  const availableTrades = useMemo(() => {
    const additionalProfileTrades = [
      'Asztalos',
      'Állványozó',
      'Betonozó',
      'Vasszerelő',
      'Épületszigetelő',
      'Nyílászáró-szerelő',
      'Parkettázó',
      'Kőfaragó',
      'Épületlakatos',
      'Üveges',
      'Térburkoló',
      'Mélyépítő',
      'Útépítő',
      'Földmunkagép-kezelő',
      'Építőipari gépkezelő',
      'Bontó szakmunkás',
      'Klíma- és légtechnikai szerelő',
      'Víz-, gáz- és fűtésszerelő',
      'Kéményépítő és -karbantartó',
      'Kert- és parképítő',
      'Felvonószerelő',
      'Bádogos',
      'Tetőfedő',
    ];

    try {
      const configuredTrades = getTradeItems().map((trade) => trade.name);
      return Array.from(new Set([...configuredTrades, ...additionalProfileTrades])).sort((a, b) => a.localeCompare(b, 'hu'));
    } catch {
      return Array.from(new Set([
        'Ács és Zsaluzó ács',
        'Asztalos',
        'Burkoló',
        'Festő, Mázoló és Tapétázó',
        'Kőműves',
        'Villanyszerelő',
        'Víz-, gáz- és fűtésszerelő',
        'Épületgépész',
        'Tetőfedő és Bádogos',
        ...additionalProfileTrades,
        'Egyéb',
      ])).sort((a, b) => a.localeCompare(b, 'hu'));
    }
  }, []);

  useEffect(() => {
    async function loadData() {
      if (!user) {
        setLoading(false);
        return;
      }
      try {
        setLoading(true);
        const userType = user.user_metadata?.user_type;
        const initialName = authProfile?.full_name || user.user_metadata?.full_name;
        const data = await getUserDetailedProfile(user.id, user.email, initialName, 'user', userType);
        setProfile(data);
        setFullName(data.fullName || initialName || '');

        const isPartnerOrOktato = isPartnerContact || userType === 'partner' || userType === 'oktato' || userType === 'iskola';
        const effectiveSpecialization = isPartnerOrOktato
          ? (data.specialization === 'Tanuló' ? '' : (data.specialization || ''))
          : (userType === 'tanulo' && (!data.specialization || data.specialization === 'Építőipari Szakember'))
            ? 'Tanuló'
            : (data.specialization || '');
        setSpecialization(effectiveSpecialization);
        setCompanyName(data.companyName || '');

        const effectiveBio = (userType === 'tanulo' && (!data.bio || data.bio === 'Elhivatott építőipari szakember és a hazai tudásmegosztás aktív támogatója.'))
          ? 'Tanulni és fejlődni vágyó diák.'
          : (data.bio || '');
        setBio(effectiveBio);

        const cloudPref = user.user_metadata?.preferences as
          | { experienceLevel?: string; selectedInterests?: string[]; notifications?: Record<string, boolean>; contentPersonalization?: Partial<{ news: boolean; articles: boolean; guides: boolean; knowledge: boolean; learning: boolean; tools: boolean }> }
          | undefined;
        if (cloudPref) {
          if (cloudPref.experienceLevel) setExperienceLevel(cloudPref.experienceLevel);
          if (Array.isArray(cloudPref.selectedInterests)) setSelectedInterests(cloudPref.selectedInterests);
          if (cloudPref.contentPersonalization) setContentPersonalization((prev) => ({ ...prev, ...cloudPref.contentPersonalization }));
          if (cloudPref.notifications) setNotifications((prev) => ({ ...prev, ...cloudPref.notifications }));
        } else {
          try {
            const storedPref = localStorage.getItem(`epitotudas_user_pref_${user.id}`);
            if (storedPref) {
              const parsed = JSON.parse(storedPref);
              if (parsed.experienceLevel) setExperienceLevel(parsed.experienceLevel);
              if (parsed.selectedInterests) setSelectedInterests(parsed.selectedInterests);
              if (parsed.contentPersonalization) setContentPersonalization((prev) => ({ ...prev, ...parsed.contentPersonalization }));
              if (parsed.notifications) setNotifications((prev) => ({ ...prev, ...parsed.notifications }));
            }
          } catch {
            // Ignore malformed local preference JSON
          }
        }
      } catch {
        setErrorMsg('Hiba történt a profil adatok betöltésekor.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [user, authProfile, isPartnerContact]);



  async function handleSaveProfile() {
    if (!user || !profile) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const userType = user.user_metadata?.user_type;
      const targetSpecialization = (userType === 'tanulo' && (!specialization.trim() || specialization === 'Építőipari Szakember'))
        ? 'Tanuló'
        : specialization;

      const trimmedName = fullName.trim();

      if (trimmedName && trimmedName !== (authProfile?.full_name || '')) {
        const authRes = await updateProfile({ full_name: trimmedName });
        if (authRes.error) {
          throw authRes.error;
        }
      }

      const updated = await updateUserDetailedProfile(user.id, {
        fullName: trimmedName,
        specialization: targetSpecialization,
        companyName,
        bio,
        userType,
      });

      const prefData = {
        experienceLevel,
        selectedInterests,
        contentPersonalization,
        notifications,
      };
      const { error: prefErr } = await supabase.auth.updateUser({
        data: { preferences: prefData },
      });
      if (prefErr) {
        throw prefErr;
      }
      localStorage.setItem(`epitotudas_user_pref_${user.id}`, JSON.stringify(prefData));

      setProfile(updated);
      setSpecialization(updated.specialization || targetSpecialization);
      if (updated.bio) setBio(updated.bio);
      setSuccessMsg('A beállítások sikeresen mentve lettek!');
      scheduleTimeout(() => setSuccessMsg(null), 3500);
    } catch {
      setErrorMsg('Nem sikerült a beállítások mentése.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordResetSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordMsg(null);

    if (!newPassword || newPassword.length < 8) {
      setPasswordMsg({ type: 'error', text: 'A jelszónak legalább 8 karakterből kell állnia.' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'A két jelszó nem egyezik meg.' });
      return;
    }

    setPasswordSaving(true);
    const res = await updatePassword(newPassword);
    setPasswordSaving(false);

    if (res.error) {
      setPasswordMsg({ type: 'error', text: res.error });
    } else {
      setPasswordMsg({ type: 'success', text: 'A jelszavad sikeresen megváltozott!' });
      setNewPassword('');
      setConfirmPassword('');
    }
  }

  function toggleInterest(topic: string) {
    setSelectedInterests((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  }

  function exportUserDataJSON() {
    if (!user || !profile) return;
    const exportData = {
      user_id: user.id,
      email: user.email,
      full_name: fullName,
      specialization,
      experience_level: experienceLevel,
      interests: selectedInterests,
      company: companyName,
      bio,
      created_at: profile.createdAt,
      exported_at: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `epitotudas_tanulo_adatok_${user.id.substring(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activeEnrollment = useMemo(() => {
    return studentEnrollments.length > 0 ? studentEnrollments[0] : null;
  }, [studentEnrollments]);

  const isStudent = useMemo(() => {
    const ut = (user?.user_metadata?.user_type || profile?.userType) as string | undefined;
    const r = (profile?.role || (user as { role?: string } | null)?.role) as string | undefined;
    return isStudentDashboardUser({
      hasUser: Boolean(user),
      role: r,
      userType: ut,
      isPartnerContact,
      isInstructor,
      requireExplicitStudentMarker: true,
    });
  }, [user, profile, isPartnerContact, isInstructor]);

  useEffect(() => {
    if (!isStudent && ['materials', 'flashcards', 'my-class', 'progress', 'tests', 'school-link'].includes(activeMainSection)) {
      setActiveMainSection('overview');
      if (typeof window !== 'undefined' && window.location.hash.includes('tab=')) {
        window.history.replaceState(null, '', '#profile');
      }
    }
  }, [isStudent, activeMainSection]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center text-gray-400">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-[#4165b4] border-r-transparent mb-2" />
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <div className="min-h-screen bg-[#0A0A0A] flex items-center justify-center p-6 text-white">
        <div className="max-w-md w-full bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center space-y-4">
          <h2 className="text-xl font-bold">Bejelentkezés szükséges</h2>
          <p className="text-sm text-gray-400">
            A profil oldal megtekintéséhez kérjük, jelentkezzen be fiókjába.
          </p>
          <a
            href="#login"
            className="inline-flex items-center justify-center px-5 py-2.5 bg-[#4165b4] hover:bg-[#34549a] text-white text-sm font-bold rounded-xl transition-colors"
          >
            Bejelentkezés
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white pb-20 selection:bg-[#4165b4] selection:text-white">
      {/* TOP BANNER HEADER (CLEAN BLUE & WHITE DESIGN) */}
      <div className="bg-[#141414] border-b border-[#262626]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-[#60a5fa] font-medium text-sm mb-1">
                <School className="w-4 h-4 text-[#60a5fa]" />
                <span>{activeEnrollment?.school?.name || (isStudent ? 'Oktatási Rendszer' : 'ÉpítőTudás Fiók')}</span>
                <span className="text-gray-600">•</span>
                <span className="text-gray-400">{isStudent ? 'Tanuló panel' : 'Fiókom'}</span>
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white flex items-center gap-3">
                {isStudent ? <GraduationCap className="w-8 h-8 text-[#60a5fa]" /> : <User className="w-8 h-8 text-[#60a5fa]" />}
                {activeMainSection === 'overview' &&
                  (isStudent ? 'Tanulói Vezérlőpult' : 'Saját Fiók Vezérlőpult')}
                {activeMainSection === 'materials' && isStudent && 'Tananyagaink Könyvtára'}
                {activeMainSection === 'my-class' && isStudent && 'Saját Osztályom'}
                {activeMainSection === 'progress' && isStudent && 'Tanulási Haladásom'}
                {activeMainSection === 'tests' && isStudent && 'Tesztek & Kvízek'}
                {activeMainSection === 'school-link' && isStudent && 'Iskolai Kapcsolat'}
                {activeMainSection === 'settings' && 'Fiók Beállítások'}
              </h1>
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {isPartnerContact && !isInstructor && (
                <button
                  onClick={() => onNavigate?.('partner')}
                  className="px-4 py-2 text-xs font-semibold text-gray-300 hover:text-white bg-[#1F1F1F] hover:bg-[#262626] border border-[#333] rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <Building2 className="w-4 h-4 text-blue-400" />
                  Szervezeti Vezérlőpult
                </button>
              )}
              {isInstructor && (
                <button
                  onClick={() => onNavigate?.('teacher')}
                  className="px-4 py-2 text-xs font-semibold text-gray-300 hover:text-white bg-[#1F1F1F] hover:bg-[#262626] border border-[#333] rounded-xl transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4 text-blue-400" />
                  Tanári Vezérlőpult
                </button>
              )}
              <button
                onClick={() => {
                  setActiveMainSection('settings');
                  setActiveSettingsTab('profile_data');
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-semibold text-xs rounded-xl transition-all shadow-lg shadow-blue-500/10 cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
                Beállítások
              </button>
              <button
                onClick={() => signOut()}
                className="flex items-center gap-2 px-4 py-2.5 bg-[#1F1F1F] hover:bg-red-950/50 text-gray-300 hover:text-red-300 border border-[#333] hover:border-red-500/40 font-semibold text-xs rounded-xl transition-all cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Kijelentkezés
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* SUB-NAVIGATION TAB BAR */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="flex items-center gap-2 p-1.5 bg-[#141414] border border-[#262626] rounded-2xl overflow-x-auto">
          <button
            onClick={() => setActiveMainSection('overview')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'overview'
              ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
              : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
              }`}
          >
            <LayoutGrid size={15} /> Áttekintés
          </button>

          {isStudent && (
            <button
              onClick={() => setActiveMainSection('materials')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'materials'
                ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
                : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
                }`}
            >
              <BookOpen size={15} /> Tananyagaink
            </button>
          )}

          {isStudent && (
            <button
              onClick={() => setActiveMainSection('flashcards')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'flashcards'
                ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
                : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
                }`}
            >
              <Bookmark size={15} /> Tanulókártyáim ({flashcards.length})
            </button>
          )}

          {isStudent && (
            <button
              onClick={() => setActiveMainSection('my-class')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'my-class'
                ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
                : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
                }`}
            >
              <Users size={15} /> Osztályom
            </button>
          )}

          {isStudent && (
            <button
              onClick={() => setActiveMainSection('progress')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'progress'
                ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
                : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
                }`}
            >
              <TrendingUp size={15} /> Haladásom
            </button>
          )}

          {isStudent && (
            <button
              onClick={() => setActiveMainSection('tests')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'tests'
                ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
                : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
                }`}
            >
              <CheckSquare size={15} /> Tesztek
            </button>
          )}

          {isStudent && (
            <button
              onClick={() => setActiveMainSection('school-link')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'school-link'
                ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
                : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
                }`}
            >
              <School size={15} /> Iskolai kapcsolat
            </button>
          )}

          <button
            onClick={() => setActiveMainSection('settings')}
            className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-2 ${activeMainSection === 'settings'
              ? 'bg-[#4165b4] text-white shadow-md font-extrabold'
              : 'text-gray-400 hover:text-white hover:bg-[#1F1F1F]'
              }`}
          >
            <Sliders size={15} /> Beállítások
          </button>
        </div>
      </div>

      {/* NOTICES */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-2">
        {successMsg && (
          <div className="p-4 bg-emerald-950/60 border border-emerald-500/30 rounded-2xl text-emerald-300 text-xs font-bold flex items-center justify-between shadow-md">
            <span>✓ {successMsg}</span>
            <button onClick={() => setSuccessMsg(null)} className="text-xs text-emerald-400 hover:text-white cursor-pointer">✕</button>
          </div>
        )}
        {errorMsg && (
          <div className="p-4 bg-red-950/60 border border-red-500/30 rounded-2xl text-red-300 text-xs font-bold flex items-center justify-between shadow-md">
            <span>⚠️ {errorMsg}</span>
            <button onClick={() => setErrorMsg(null)} className="text-xs text-red-400 hover:text-white cursor-pointer">✕</button>
          </div>
        )}
      </div>

      {/* MAIN CONTAINER CONTENT */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        {/* VIEW 1: ÁTTEKINTÉS */}
        {activeMainSection === 'overview' && (
          <div className="space-y-8">
            {/* 6 STATISTICAL SUMMARY TILES */}
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-4 flex items-center gap-2">
                <LayoutDashboard className="w-4 h-4 text-[#60a5fa]" />
                Áttekintő Statisztikák
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {/* Tile 1: Kiosztott Tananyagok */}
                <div
                  onClick={() => setActiveMainSection('materials')}
                  className="bg-[#141414] border border-[#262626] hover:border-[#4165b4]/50 p-6 rounded-2xl transition-all cursor-pointer group shadow-lg"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Kiosztott Tananyagok</span>
                    <div className="p-2.5 bg-[#4165b4]/20 border border-[#4165b4]/40 rounded-xl text-[#60a5fa] group-hover:bg-[#4165b4] group-hover:text-white transition-colors">
                      <BookOpen className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="text-3xl font-black text-white group-hover:text-[#60a5fa] transition-colors">
                    {classMaterials.length || 0}
                  </div>
                  <p className="text-xs text-gray-400 mt-2">Összes elérhető kurzus és segédanyag</p>
                </div>

                {/* Tile: Mentett Tanulókártyák */}
                <div
                  onClick={() => setActiveMainSection('flashcards')}
                  className="bg-[#141414] border border-[#262626] hover:border-amber-500/50 p-6 rounded-2xl transition-all cursor-pointer group shadow-lg"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Mentett Tanulókártyák</span>
                    <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-400 group-hover:bg-amber-500 group-hover:text-white transition-colors">
                      <Bookmark className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="text-3xl font-black text-white group-hover:text-amber-400 transition-colors">
                    {flashcards.length}
                  </div>
                  <p className="text-xs text-gray-400 mt-2">Mentett szakmai fogalom és kártya</p>
                </div>

                {/* Tile 2: Folyamatban Lévő */}
                <div
                  onClick={() => setActiveMainSection('materials')}
                  className="bg-[#141414] border border-[#262626] hover:border-blue-500/50 p-6 rounded-2xl transition-all cursor-pointer group shadow-lg"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Folyamatban Lévő</span>
                    <div className="p-2.5 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-400 group-hover:bg-blue-500 group-hover:text-white transition-colors">
                      <Clock className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="text-3xl font-black text-white group-hover:text-blue-400 transition-colors">
                    {learningStats.activeCount}
                  </div>
                  <p className="text-xs text-gray-400 mt-2">Megkezdett tananyagok</p>
                </div>

                {/* Tile 3: Befejezett */}
                <div
                  onClick={() => setActiveMainSection('materials')}
                  className="bg-[#141414] border border-[#262626] hover:border-emerald-500/50 p-6 rounded-2xl transition-all cursor-pointer group shadow-lg"
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Befejezett</span>
                    <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition-colors">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                  </div>
                  <div className="text-3xl font-black text-white group-hover:text-emerald-400 transition-colors">
                    {learningStats.completedCount}
                  </div>
                  <p className="text-xs text-gray-400 mt-2">Sikeresen teljesített tananyagok</p>
                </div>

                {/* Tile 4: Összesített Előrehaladás */}
                {!isTeacher && (
                  <div
                    onClick={() => setActiveMainSection('progress')}
                    className="bg-[#141414] border border-[#262626] hover:border-purple-500/50 p-6 rounded-2xl transition-all cursor-pointer group shadow-lg"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Összesített Előrehaladás</span>
                      <div className="p-2.5 bg-purple-500/10 border border-purple-500/20 rounded-xl text-purple-400 group-hover:bg-purple-500 group-hover:text-white transition-colors">
                        <TrendingUp className="w-5 h-5" />
                      </div>
                    </div>
                    <div className="text-3xl font-black text-white group-hover:text-purple-400 transition-colors">
                      {`${learningStats.avgProgress}%`}
                    </div>
                    <p className="text-xs text-gray-400 mt-2">Általános modul teljesítés</p>
                  </div>
                )}

                {/* Tile 5: Kitöltött Tesztek */}
                {isStudent && (
                  <div
                    onClick={() => setActiveMainSection('tests')}
                    className="bg-[#141414] border border-[#262626] hover:border-rose-500/50 p-6 rounded-2xl transition-all cursor-pointer group shadow-lg"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Kitöltött Tesztek</span>
                      <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 group-hover:bg-rose-500 group-hover:text-white transition-colors">
                        <FileCheck className="w-5 h-5" />
                      </div>
                    </div>
                    <div className="text-3xl font-black text-white group-hover:text-rose-400 transition-colors">
                      {learningStats.totalQuizzesAttempted}
                    </div>
                    <p className="text-xs text-gray-400 mt-2">Sikeresen megírt teszt</p>
                  </div>
                )}

                {/* Tile 6: Iskolai Osztály */}
                {isStudent && (
                  <div
                    onClick={() => setActiveMainSection('school-link')}
                    className="bg-[#141414] border border-[#262626] hover:border-[#4165b4]/50 p-6 rounded-2xl transition-all cursor-pointer group shadow-lg"
                  >
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-bold text-gray-400 uppercase tracking-wider">Iskolai Osztály</span>
                      <div className="p-2.5 bg-[#4165b4]/20 border border-[#4165b4]/40 rounded-xl text-[#60a5fa] group-hover:bg-[#4165b4] group-hover:text-white transition-colors">
                        <School className="w-5 h-5" />
                      </div>
                    </div>
                    <div className="text-xl font-bold text-white group-hover:text-[#60a5fa] transition-colors truncate">
                      {activeEnrollment?.school_class?.name || 'Még nincs'}
                    </div>
                    <p className="text-xs text-gray-400 mt-2">
                      {activeEnrollment ? `${activeEnrollment.school?.name}` : 'Kattints az osztálykód megadásához'}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* AKTUÁLIS TANULÁSI ÁLLAPOT */}
            {isStudent && (
              <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <GraduationCap className="text-[#60a5fa]" size={20} /> Aktuális Tanulási Állapot
                </h3>

                {activeEnrollment ? (
                  <div className="bg-[#1F1F1F] border border-[#333] p-6 rounded-xl space-y-4">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                      <div>
                        <span className="text-xs font-bold text-[#60a5fa] uppercase tracking-wider">Aktív Osztály</span>
                        <h4 className="text-lg font-bold text-white">{activeEnrollment.school?.name}</h4>
                        <p className="text-xs text-gray-400 mt-0.5">
                          Osztály: {activeEnrollment.school_class?.name} ({activeEnrollment.school_class?.grade || '-'}. évfolyam) · Oktató: {activeEnrollment.instructor?.full_name || 'Nincs megadva'}
                        </p>
                      </div>
                      <button
                        onClick={() => setActiveMainSection('materials')}
                        className="px-5 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2 self-start md:self-auto shadow-lg shadow-blue-500/10"
                      >
                        <Play size={14} /> Tananyagok Megnyitása
                      </button>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-[#333]">
                      <div className="flex justify-between text-xs text-gray-300">
                        <span>Általános előrehaladás:</span>
                        <span className="font-bold text-[#60a5fa]">{learningStats.avgProgress}%</span>
                      </div>
                      <div className="w-full bg-[#2A2A2A] rounded-full h-2.5">
                        <div className="bg-[#4165b4] h-2.5 rounded-full" style={{ width: `${learningStats.avgProgress}%` }} />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-6 bg-[#1F1F1F] border border-[#4165b4]/40 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <School className="text-[#60a5fa]" size={16} /> Még nem csatlakoztál iskolai osztályhoz
                      </h4>
                      <p className="text-xs text-gray-400">
                        Adja meg az oktatójától kapott osztálykódot a tananyagokhoz és feladatokhoz való hozzáféréshez.
                      </p>
                    </div>
                    <button
                      onClick={() => setActiveMainSection('school-link')}
                      className="px-4 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-bold text-xs rounded-xl transition-all cursor-pointer whitespace-nowrap"
                    >
                      Osztálykód Megadása
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* LEGUTÓBBI AKTIVITÁS */}
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-4 shadow-lg">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Clock className="text-blue-400" size={20} /> Legutóbbi Aktivitások
              </h3>

              <div className="space-y-3">
                {activeEnrollment ? (
                  <div className="flex items-center gap-3 p-4 bg-[#1F1F1F] border border-[#333] rounded-xl text-xs">
                    <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                    <div className="grow min-w-0">
                      <p className="text-white font-semibold">Sikeres iskolai csatlakozás</p>
                      <p className="text-gray-400 text-[11px]">{activeEnrollment.school?.name} · {activeEnrollment.school_class?.name}</p>
                    </div>
                    <span className="text-gray-500 text-[11px] shrink-0">
                      {new Date(activeEnrollment.joined_at || Date.now()).toLocaleDateString('hu-HU')}
                    </span>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 p-4 bg-[#1F1F1F] border border-[#333] rounded-xl text-xs text-gray-400">
                    <Clock size={16} className="text-gray-500 shrink-0" />
                    <span>Még nincs rögzített tanulási aktivitásod.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: TANANYAGAINK */}
        {activeMainSection === 'materials' && isStudent && (
          <div className="space-y-6">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="text-xl font-black text-white flex items-center gap-2">
                    <BookOpen className="text-[#60a5fa]" size={22} /> Tananyagaink Könyvtára
                  </h3>
                  <p className="text-xs text-gray-400 mt-1">
                    Az osztályodhoz és képzésedhez kiosztott tananyagok, modulok és segédanyagok.
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={() => setMaterialsFilter('all')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${materialsFilter === 'all' ? 'bg-[#4165b4] text-white' : 'bg-[#1F1F1F] text-gray-400 hover:text-white'}`}
                  >
                    Összes
                  </button>
                  <button
                    onClick={() => setMaterialsFilter('in_progress')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${materialsFilter === 'in_progress' ? 'bg-[#4165b4] text-white' : 'bg-[#1F1F1F] text-gray-400 hover:text-white'}`}
                  >
                    Folyamatban
                  </button>
                  <button
                    onClick={() => setMaterialsFilter('completed')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${materialsFilter === 'completed' ? 'bg-[#4165b4] text-white' : 'bg-[#1F1F1F] text-gray-400 hover:text-white'}`}
                  >
                    Befejezett
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
                <input
                  type="text"
                  value={materialsSearch}
                  onChange={(e) => setMaterialsSearch(e.target.value)}
                  placeholder="Tananyag keresése cím vagy témakör alapján..."
                  className="w-full bg-[#1F1F1F] border border-[#333] focus:border-[#4165b4] rounded-xl pl-10 pr-4 py-2.5 text-xs text-white placeholder-gray-500 focus:outline-none"
                />
              </div>

              {(() => {
                const q = materialsSearch.trim().toLowerCase();
                const filteredMaterials = classMaterials.filter((cm) => {
                  const cmExtras = cm as typeof cm & { status?: string; completed_at?: string };
                  const isCompleted = cmExtras.status === 'completed' || Boolean(cmExtras.completed_at);
                  if (materialsFilter === 'completed' && !isCompleted) return false;
                  if (materialsFilter === 'in_progress' && isCompleted) return false;
                  if (!q) return true;
                  const title = (cm.material?.title || '').toLowerCase();
                  const desc = (cm.material?.description || '').toLowerCase();
                  const cat = (cm.material?.category || '').toLowerCase();
                  return title.includes(q) || desc.includes(q) || cat.includes(q);
                });
                return filteredMaterials.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredMaterials.map((cm) => (
                      <div key={cm.id} className="bg-[#1F1F1F] border border-[#333] hover:border-[#4165b4]/50 rounded-xl p-5 space-y-4 transition-all">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-[#4165b4]/20 text-[#60a5fa] border border-[#4165b4]/40">
                              {cm.material?.category || 'Szakmai tananyag'}
                            </span>
                            <h4 className="text-base font-bold text-white mt-1.5">{cm.material?.title || 'Cím nélkül'}</h4>
                          </div>
                          <span className="text-xs font-bold text-[#60a5fa] bg-[#4165b4]/20 px-2 py-0.5 rounded border border-[#4165b4]/40 shrink-0">
                            Folyamatban
                          </span>
                        </div>

                        <p className="text-xs text-gray-400 line-clamp-2">{cm.material?.description || 'Nincs leírás.'}</p>

                        <div className="pt-2 border-t border-[#2A2A2A] flex items-center justify-between text-xs">
                          <span className="text-gray-500">Iskola: {activeEnrollment?.school?.name || 'Iskolámból'}</span>
                          <button
                            onClick={() => {
                              const targetSlug = cm.material?.slug || cm.slug || cm.content_id;
                              const cmFile = cm as typeof cm & { file_url?: string };
                              const matFile = cm.material as (typeof cm.material & { file_url?: string }) | undefined;
                              const directUrl = cmFile.file_url || matFile?.file_url;
                              const isPdfFile =
                                directUrl ||
                                targetSlug.toLowerCase().endsWith('.pdf') ||
                                targetSlug.includes('/docs/') ||
                                targetSlug.startsWith('http://') ||
                                targetSlug.startsWith('https://');

                              if (isPdfFile) {
                                const openUrl = directUrl || (targetSlug.startsWith('http') || targetSlug.startsWith('/') ? targetSlug : '/' + targetSlug);
                                window.open(openUrl, '_blank');
                              } else if (cm.content_type === 'course') {
                                if (onNavigate) {
                                  onNavigate('course-detail', { slug: targetSlug });
                                } else {
                                  window.location.hash = `#course-detail?slug=${targetSlug}`;
                                }
                              } else if (cm.content_type === 'article') {
                                if (onNavigate) {
                                  onNavigate('article', { articleSlug: targetSlug });
                                } else {
                                  window.location.hash = `#article?slug=${targetSlug}`;
                                }
                              } else if (cm.content_type === 'book') {
                                window.location.hash = '#books';
                              } else if (cm.content_type === 'material') {
                                window.location.hash = '#materials';
                              } else if (cm.content_type === 'tool') {
                                window.location.hash = '#tool';
                              } else {
                                window.location.hash = '#courses';
                              }
                            }}
                            className="px-3 py-1.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold rounded-lg transition-all flex items-center gap-1.5 text-xs cursor-pointer"
                          >
                            <Play size={12} /> Megnyitás
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-12 space-y-3 bg-[#1F1F1F] rounded-xl border border-[#333] p-6">
                    <BookOpen size={40} className="mx-auto text-gray-500 opacity-60" />
                    <h4 className="text-sm font-bold text-white">
                      {classMaterials.length > 0 ? 'Nincs a szűrésnek megfelelő tananyag' : 'Még nincs kiosztott tananyagod'}
                    </h4>
                    <p className="text-xs text-gray-400 max-w-sm mx-auto">
                      {classMaterials.length > 0
                        ? 'Próbálj meg más keresőszót vagy szűrőt választani.'
                        : 'Amint az oktatód tananyagot rendel az osztályodhoz, azok azonnal megjelennének itt.'}
                    </p>
                    <button
                      onClick={() => onNavigate?.('courses')}
                      className="px-4 py-2 bg-[#4165b4] hover:bg-[#325296] text-white font-bold text-xs rounded-xl transition-all inline-flex items-center gap-2 cursor-pointer mt-2"
                    >
                      <Search size={14} /> Nyilvános Kurzusok Böngészése
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        )}

        {/* VIEW: TANULÓKÁRTYÁIM */}
        {activeMainSection === 'flashcards' && isStudent && (
          <div className="space-y-6">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                  <h3 className="text-xl font-black text-white flex items-center gap-2">
                    <Bookmark className="text-amber-400" size={22} /> Mentett Tanulókártyáim ({flashcards.length})
                  </h3>
                  <p className="text-xs text-gray-400 mt-1">
                    Az olvasott leckékből és kurzusokból 1 kattintással mentett szakmai fogalmak és leírások.
                  </p>
                </div>

                <button
                  onClick={handleGoToPracticeFlashcards}
                  className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-extrabold text-xs rounded-xl transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20 whitespace-nowrap self-start md:self-auto"
                >
                  <Play size={14} /> Kártyák Gyakorlása az Interaktív Tanulásban
                </button>
              </div>

              {flashcards.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {flashcards.map((card) => (
                    <div key={card.id} className="bg-[#1F1F1F] border border-[#333] hover:border-amber-500/40 rounded-xl p-5 space-y-3 transition-all flex flex-col justify-between">
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                            {card.category || 'Fogalom'}
                          </span>
                          <button
                            onClick={() => handleDeleteProfileFlashcard(card.id)}
                            disabled={flashcardSyncing || flashcardCloudBlocked}
                            title="Kártya törlése"
                            className="text-gray-500 hover:text-red-400 p-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <h4 className="text-base font-bold text-white">{card.term}</h4>
                        <p className="text-xs text-gray-300 font-medium leading-relaxed">{card.definition}</p>

                        {card.explanation && (
                          <p className="text-[11px] text-gray-400 bg-[#141414] p-2.5 rounded-lg border border-[#262626] italic">
                            💡 {card.explanation}
                          </p>
                        )}

                        {card.example && (
                          <p className="text-[11px] text-amber-300/80 bg-amber-500/5 p-2 rounded border border-amber-500/10">
                            Példa: {card.example}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#2A2A2A] flex items-center justify-between text-[11px] text-gray-400 mt-2">
                        <span>Tudásszint: Level {card.master_level || 0}/5</span>
                        <button
                          onClick={() => {
                            setPracticeModalCard(card);
                            setPracticeFlipped(false);
                          }}
                          className="text-amber-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
                        >
                          Gyakorlás →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-12 space-y-3 bg-[#1F1F1F] rounded-xl border border-[#333] p-6">
                  <Bookmark size={40} className="mx-auto text-amber-400 opacity-60" />
                  <h4 className="text-sm font-bold text-white">Még nincs mentett tanulókártyád</h4>
                  <p className="text-xs text-gray-400 max-w-sm mx-auto">
                    A kurzusok és leckék olvasása közben a "Fontos Fogalmak" résznél 1 kattintással elmentheted a kifejezéseket, és azok itt jelennek meg!
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* INTERACTIVE FLASHCARD PRACTICE MODAL */}
        {practiceModalCard && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl max-w-lg w-full p-6 space-y-6 shadow-2xl relative">
              <div className="flex items-center justify-between border-b border-[#262626] pb-3">
                <span className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Bookmark size={14} /> Kártya Gyakorlása
                </span>
                <button
                  onClick={() => setPracticeModalCard(null)}
                  className="text-gray-400 hover:text-white text-xs font-bold px-2.5 py-1 bg-[#1F1F1F] hover:bg-[#2A2A2A] rounded-lg border border-[#333] cursor-pointer"
                >
                  Bezárás ✕
                </button>
              </div>

              <div
                onClick={() => setPracticeFlipped(!practiceFlipped)}
                className="bg-[#1F1F1F] border border-amber-500/30 hover:border-amber-500/60 rounded-xl p-8 min-h-[200px] flex flex-col items-center justify-center text-center cursor-pointer transition-all shadow-inner space-y-3"
              >
                {!practiceFlipped ? (
                  <>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-1 rounded bg-amber-500/10 text-amber-400 border border-amber-500/30">
                      {practiceModalCard.category || 'Fogalom'}
                    </span>
                    <h3 className="text-2xl font-black text-white">{practiceModalCard.term}</h3>
                    <p className="text-xs text-amber-400/80 font-semibold pt-4 animate-pulse">
                      💡 Kattints a kártyára a válasz/definíció megfordításához!
                    </p>
                  </>
                ) : (
                  <>
                    <span className="text-[10px] font-extrabold uppercase tracking-widest px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                      Definíció & Részletek
                    </span>
                    <p className="text-sm font-bold text-white leading-relaxed">{practiceModalCard.definition}</p>
                    {practiceModalCard.explanation && (
                      <p className="text-xs text-gray-300 italic bg-[#141414] p-3 rounded-lg border border-[#262626] w-full text-left">
                        💡 {practiceModalCard.explanation}
                      </p>
                    )}
                    {practiceModalCard.example && (
                      <p className="text-xs text-amber-300 bg-amber-500/10 p-2.5 rounded border border-amber-500/20 w-full text-left">
                        Példa: {practiceModalCard.example}
                      </p>
                    )}
                  </>
                )}
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => handlePracticeFlashcardVote(practiceModalCard.id, false)}
                  disabled={flashcardSyncing || flashcardCloudBlocked}
                  className="flex-1 py-3 bg-red-950/60 border border-red-500/40 hover:bg-red-900 text-red-300 font-extrabold text-xs rounded-xl transition-all cursor-pointer text-center disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Nem tudtam ✗
                </button>
                <button
                  onClick={() => handlePracticeFlashcardVote(practiceModalCard.id, true)}
                  disabled={flashcardSyncing || flashcardCloudBlocked}
                  className="flex-1 py-3 bg-emerald-950/60 border border-emerald-500/40 hover:bg-emerald-900 text-emerald-300 font-extrabold text-xs rounded-xl transition-all cursor-pointer text-center disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  Tudtam! ✓
                </button>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: OSZTÁLYOM */}
        {activeMainSection === 'my-class' && (
          <div className="space-y-6">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
              <h3 className="text-xl font-black text-white flex items-center gap-2">
                <Users className="text-[#60a5fa]" size={22} /> Saját Osztályom
              </h3>

              {activeEnrollment ? (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-[#1F1F1F] border border-[#333] p-6 rounded-xl space-y-3">
                      <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block">Iskola & Osztály</span>
                      <h4 className="text-lg font-bold text-white">{activeEnrollment.school?.name}</h4>
                      <div className="space-y-1 text-xs text-gray-300">
                        <p><strong>Osztály:</strong> {activeEnrollment.school_class?.name}</p>
                        <p><strong>Évfolyam:</strong> {activeEnrollment.school_class?.grade || '-'}. évfolyam</p>
                      </div>
                    </div>

                    <div className="bg-[#1F1F1F] border border-[#333] p-6 rounded-xl space-y-3">
                      <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block">Oktató</span>
                      <h4 className="text-lg font-bold text-white">{activeEnrollment.instructor?.full_name || 'Nincs megadva'}</h4>
                      <p className="text-xs text-gray-400">Felelős szaktanár / oktató</p>
                    </div>
                  </div>

                  <div className="space-y-3 pt-4 border-t border-[#262626]">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Users size={16} className="text-blue-400" /> Osztálytársak ({classmates.length})
                    </h4>

                    {classmates.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {classmates.map((c) => (
                          <div key={c.id} className="p-3.5 bg-[#1F1F1F] border border-[#333] rounded-xl flex items-center gap-3">
                            <div className="w-8 h-8 rounded-full bg-[#4165b4]/20 text-[#60a5fa] font-bold text-xs flex items-center justify-center shrink-0">
                              {(c.student?.full_name || 'D').charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{c.student?.full_name || 'Tanuló'}</p>
                              <p className="text-[10px] text-gray-500">Csatlakozott: {new Date(c.joined_at).toLocaleDateString('hu-HU')}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-gray-400 bg-[#1F1F1F] p-4 rounded-xl border border-[#333]">
                        Még nem csatlakoztak más tanulók ehhez az osztályhoz.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div className="text-center py-12 space-y-4 bg-[#1F1F1F] rounded-xl border border-[#333] p-6">
                  <School size={48} className="mx-auto text-[#60a5fa] opacity-80" />
                  <div className="space-y-1 max-w-md mx-auto">
                    <h4 className="text-base font-bold text-white">Még nem csatlakoztál osztályhoz</h4>
                    <p className="text-xs text-gray-400">
                      A tanárodtól kapott 6 jegyű osztálykóddal tudsz csatlakozni az osztályodhoz az Iskolai kapcsolat menüpontban.
                    </p>
                  </div>
                  <button
                    onClick={() => setActiveMainSection('school-link')}
                    className="px-5 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer inline-flex items-center gap-2"
                  >
                    <School size={15} /> Csatlakozás Osztálykóddal
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 4: HALADÁSOM */}
        {activeMainSection === 'progress' && isStudent && (
          <div className="space-y-6">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
              <h3 className="text-xl font-black text-white flex items-center gap-2">
                <TrendingUp className="text-[#60a5fa]" size={22} /> Tanulási Haladásom
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-[#1F1F1F] border border-[#333] p-6 rounded-xl space-y-3">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block">Átlagos Teljesítés</span>
                  <div className="text-3xl font-black text-[#60a5fa]">{learningStats.avgProgress}%</div>
                  <div className="w-full bg-[#2A2A2A] rounded-full h-2">
                    <div className="bg-[#4165b4] h-2 rounded-full transition-all" style={{ width: `${learningStats.avgProgress}%` }} />
                  </div>
                </div>

                <div className="bg-[#1F1F1F] border border-[#333] p-6 rounded-xl space-y-2">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block">Befejezett Kurzusok</span>
                  <span className="text-2xl font-black text-white block">{learningStats.completedCount} / {userCourses.length || classMaterials.length || 0}</span>
                  <p className="text-xs text-gray-400">Modulok és leckék teljesítve</p>
                </div>

                <div className="bg-[#1F1F1F] border border-[#333] p-6 rounded-xl space-y-2">
                  <span className="text-xs font-bold text-gray-400 uppercase tracking-wider block">Teszt Átlageredmény</span>
                  <span className="text-2xl font-black text-emerald-400 block">{learningStats.avgQuizScore !== null ? `${learningStats.avgQuizScore}%` : '-'}</span>
                  <p className="text-xs text-gray-400">{learningStats.totalQuizzesAttempted} kitöltött teszt alapján</p>
                </div>
              </div>

              {/* MEGSZERZETT SZAKMAI OKLEVELEK & TANÚSÍTVÁNYOK */}
              <div className="space-y-4 pt-6 border-t border-[#262626]">
                <h4 className="text-sm font-bold text-white flex items-center justify-between">
                  <span className="flex items-center gap-2">
                    <Award size={18} className="text-[#FFC400]" />
                    <span>Megszerzett Szakmai Oklevelek &amp; Tanúsítványok ({certificates.length})</span>
                  </span>
                  {certificates.length > 0 && (
                    <span className="text-[11px] font-bold text-emerald-400 bg-emerald-900/30 border border-emerald-800 px-2.5 py-0.5 rounded-full">
                      Hivatalos ÉpítőTudás Oklevél
                    </span>
                  )}
                </h4>

                {certificates.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {certificates.map((cert) => {
                      const matchedCourse = userCourses.find((uc) => uc.course.id === cert.course_id)?.course;
                      return (
                        <div
                          key={cert.id}
                          className="bg-gradient-to-br from-[#1C1A14] to-[#161616] border border-[#FFC400]/40 p-5 rounded-2xl space-y-3 shadow-md"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black text-[#FFC400] bg-[#FFC400]/10 border border-[#FFC400]/30 px-2 py-0.5 rounded-md uppercase tracking-wider">
                              Tanúsítvány: {cert.certificate_code}
                            </span>
                            <span className="text-xs font-bold text-emerald-400">
                              {cert.score_achieved}% eredmény
                            </span>
                          </div>
                          <div>
                            <h5 className="text-sm font-extrabold text-white">
                              {matchedCourse?.title || 'Sikeres Szakmai Kurzus'}
                            </h5>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                              Kiállítva: {new Date(cert.issued_at).toLocaleDateString('hu-HU')}
                            </p>
                          </div>
                          <div className="pt-2 border-t border-[#333] flex items-center justify-between text-xs">
                            <span className="text-gray-400 flex items-center gap-1">
                              <CheckCircle2 size={13} className="text-emerald-400" /> Érvényes tanúsítvány
                            </span>
                            <button
                              onClick={() => {
                                toast.info(`Oklevél azonosító: ${cert.certificate_code} | Eredmény: ${cert.score_achieved}% | Kiállítva: ${new Date(cert.issued_at).toLocaleDateString('hu-HU')}`);
                              }}
                              className="text-xs font-bold text-[#FFC400] hover:underline cursor-pointer"
                            >
                              Megtekintés &rarr;
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="p-6 bg-[#1F1F1F] rounded-xl border border-[#333] text-center space-y-2">
                    <p className="text-xs text-gray-400">Még nincs megszerzett szakmai okleveled.</p>
                    <button
                      onClick={() => onNavigate?.('courses')}
                      className="px-4 py-2 bg-[#4165b4] hover:bg-[#325296] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <GraduationCap size={14} />
                      <span>Kurzusvizsgák böngészése</span>
                    </button>
                  </div>
                )}
              </div>

              {/* KURZUSOK ÉS TANANYAGOK HALADÁSA */}
              <div className="space-y-3 pt-6 border-t border-[#262626]">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <BarChart2 size={16} className="text-blue-400" /> Kurzusok és Tananyagok Haladása
                </h4>

                {userCourses.length > 0 ? (
                  <div className="space-y-3">
                    {userCourses.map((uc) => (
                      <div key={uc.course.id} className="p-4 bg-[#1F1F1F] border border-[#333] hover:border-[#4165b4]/40 rounded-xl space-y-3 transition-colors">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-900/30 text-blue-300 border border-blue-800">
                                {uc.course.subcategory_name || uc.course.category_name || 'Tananyag'}
                              </span>
                              <span className="text-xs font-bold text-white">{uc.course.title}</span>
                            </div>
                            <span className="text-[11px] text-gray-400 block">
                              {uc.progress.completed_chapter_ids.length} fejezet elvégezve a(z) {uc.course.chapters?.length || 0}-ból
                            </span>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs font-extrabold text-[#60a5fa]">{uc.progress.progress_percent}%</span>
                            <button
                              onClick={() => onNavigate?.('course-detail', { slug: uc.course.slug })}
                              className="px-3 py-1.5 bg-[#4165b4] hover:bg-[#325296] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                            >
                              <span>{uc.progress.progress_percent > 0 ? 'Folytatás' : 'Indítás'}</span>
                              <ChevronRight size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="w-full bg-[#2A2A2A] rounded-full h-2">
                          <div
                            className="bg-[#4165b4] h-2 rounded-full transition-all"
                            style={{ width: `${uc.progress.progress_percent}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 bg-[#1F1F1F] rounded-xl border border-[#333] text-center text-xs text-gray-400">
                    Nincs megjeleníthető tananyag haladás.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 5: TESZTEK */}
        {activeMainSection === 'tests' && (
          <div className="space-y-6">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xl font-black text-white flex items-center gap-2">
                  <CheckSquare className="text-[#60a5fa]" size={22} /> Tesztek és Kvízek Eredményei
                </h3>
                <button
                  onClick={() => onNavigate?.('learning?tab=quizzes')}
                  className="px-4 py-2 bg-[#4165b4] hover:bg-[#325296] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Search size={14} />
                  <span>Összes Teszt Felfedezése</span>
                </button>
              </div>

              {/* Kitöltött tesztek */}
              {quizAttempts.length > 0 ? (
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                    Eddigi Tesztkitöltéseid ({quizAttempts.length})
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {quizAttempts.map((attempt) => (
                      <div
                        key={attempt.id}
                        className="p-4 bg-[#1F1F1F] border border-[#333] rounded-xl flex items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${attempt.passed
                                ? 'bg-emerald-900/40 text-emerald-300 border border-emerald-700/50'
                                : 'bg-red-900/40 text-red-300 border border-red-700/50'
                                }`}
                            >
                              {attempt.passed ? 'Sikeres' : 'Nem sikerült'}
                            </span>
                            <span className="text-xs font-extrabold text-white">
                              {attempt.percentage}% ({attempt.score}/{attempt.max_score})
                            </span>
                          </div>
                          <span className="text-[11px] text-gray-400 block">
                            Kitöltve: {new Date(attempt.completed_at).toLocaleDateString('hu-HU')}
                          </span>
                        </div>

                        <button
                          onClick={() => onNavigate?.('quiz-player', { quizId: attempt.quiz_id })}
                          className="px-3 py-1.5 bg-[#2A2A2A] hover:bg-[#333] text-gray-200 text-xs font-bold rounded-lg transition-colors cursor-pointer shrink-0"
                        >
                          Újrakitöltés
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-center py-10 space-y-3 bg-[#1F1F1F] rounded-xl border border-[#333] p-6">
                  <Award size={40} className="mx-auto text-blue-400 opacity-60" />
                  <div className="space-y-1 max-w-md mx-auto">
                    <h4 className="text-base font-bold text-white">Még nem töltöttél ki önálló kvízt</h4>
                    <p className="text-xs text-gray-400">
                      Tedd próbára tudásodat a szakmai kvízekkel és szerezz oklevelet!
                    </p>
                  </div>
                </div>
              )}

              {/* Elérhető tesztek */}
              {availableQuizzes.length > 0 && (
                <div className="space-y-3 pt-6 border-t border-[#262626]">
                  <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider">
                    Ajánlott Szakmai Tesztek
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {availableQuizzes.slice(0, 6).map((q) => (
                      <div
                        key={q.id}
                        className="p-4 bg-[#1F1F1F] border border-[#333] hover:border-[#4165b4]/50 rounded-xl flex flex-col justify-between space-y-3 transition-colors"
                      >
                        <div className="space-y-1">
                          <span className="text-[10px] font-bold text-[#60a5fa] uppercase tracking-wider block">
                            {q.category_name || 'Építőipari Teszt'}
                          </span>
                          <h5 className="text-xs font-bold text-white leading-snug">
                            {q.title}
                          </h5>
                          {q.description && (
                            <p className="text-[11px] text-gray-400 line-clamp-2">
                              {q.description}
                            </p>
                          )}
                        </div>

                        <button
                          onClick={() => onNavigate?.('quiz-player', { quizId: q.id })}
                          className="w-full py-2 bg-[#4165b4] hover:bg-[#325296] text-white text-xs font-bold rounded-lg transition-colors cursor-pointer text-center"
                        >
                          Teszt Kitöltése &rarr;
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* VIEW 6: ISKOLAI KAPCSOLAT */}
        {activeMainSection === 'school-link' && (
          <div className="space-y-6">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
              <div>
                <h3 className="text-xl font-black text-white flex items-center gap-2">
                  <School className="text-[#60a5fa]" size={22} /> Iskolai Kapcsolat és Osztálykód
                </h3>
                <p className="text-xs text-gray-400 mt-1">
                  Kezeld az iskolai és tanulói kapcsolataidat, vagy csatlakozz új osztályhoz kód segítségével.
                </p>
              </div>

              {activeEnrollment && (
                <div className="p-6 bg-[#1F1F1F] border border-emerald-500/30 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> Aktív Iskolai Kapcsolat
                    </span>
                    <span className="text-[11px] text-gray-500">
                      Csatlakozva: {new Date(activeEnrollment.joined_at).toLocaleDateString('hu-HU')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 text-xs">
                    <div>
                      <span className="text-gray-400 block">Iskola:</span>
                      <strong className="text-white text-sm block mt-0.5">{activeEnrollment.school?.name}</strong>
                    </div>
                    <div>
                      <span className="text-gray-400 block">Osztály:</span>
                      <strong className="text-white text-sm block mt-0.5">{activeEnrollment.school_class?.name} ({activeEnrollment.school_class?.grade}. évf.)</strong>
                    </div>
                    <div>
                      <span className="text-gray-400 block">Oktató:</span>
                      <strong className="text-white text-sm block mt-0.5">{activeEnrollment.instructor?.full_name || 'Nincs megadva'}</strong>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-6 bg-[#1F1F1F] border border-[#333] rounded-xl space-y-4">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <KeyRound size={16} className="text-[#60a5fa]" /> Csatlakozás Új Osztályhoz
                </h4>
                <p className="text-xs text-gray-300">
                  Írd be az oktatódtól kapott 6 karakteres csatlakozási kódot:
                </p>

                <div className="flex flex-col sm:flex-row gap-3 max-w-md">
                  <input
                    type="text"
                    value={classCodeInput}
                    onChange={(e) => {
                      setClassCodeInput(e.target.value.toUpperCase());
                      setVerifiedCodeInfo(null);
                      setClassCodeMsg(null);
                    }}
                    placeholder="Pl. ABC123"
                    maxLength={10}
                    className="bg-[#141414] border border-[#333] focus:border-[#4165b4] rounded-xl px-4 py-2.5 text-sm font-mono text-white placeholder-gray-500 uppercase tracking-widest focus:outline-none grow"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyClassCode}
                    disabled={verifyingCode || !classCodeInput.trim()}
                    className="px-4 py-2.5 bg-[#262626] border border-[#333] hover:border-[#4165b4] text-white font-bold text-xs rounded-xl disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {verifyingCode ? 'Ellenőrzés...' : 'Kód Ellenőrzése'}
                  </button>
                </div>

                {verifiedCodeInfo && (
                  <div className="p-4 bg-[#141414] border border-[#4165b4]/40 rounded-xl space-y-3">
                    <span className="text-xs font-bold text-[#60a5fa] uppercase tracking-wider block">Kód ellenőrizve ✓</span>
                    <div className="grid grid-cols-2 gap-2 text-xs text-gray-300">
                      <p><strong>Iskola:</strong> {verifiedCodeInfo.school_name}</p>
                      <p><strong>Osztály:</strong> {verifiedCodeInfo.class_name}</p>
                      <p><strong>Évfolyam:</strong> {verifiedCodeInfo.grade || '-'}</p>
                      <p><strong>Oktató:</strong> {verifiedCodeInfo.instructor_name}</p>
                    </div>
                    <button
                      type="button"
                      onClick={handleRedeemClassCode}
                      disabled={redeemingCode}
                      className="w-full py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer shadow-lg shadow-blue-500/10"
                    >
                      {redeemingCode ? 'Csatlakozás...' : 'Csatlakozás az Osztályhoz'}
                    </button>
                  </div>
                )}

                {classCodeMsg && (
                  <div className={`p-3 rounded-xl text-xs font-bold ${classCodeMsg.type === 'success' ? 'bg-emerald-950/60 border border-emerald-500/30 text-emerald-300' : 'bg-red-950/60 border border-red-500/30 text-red-300'}`}>
                    {classCodeMsg.text}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 7: BEÁLLÍTÁSOK */}
        {activeMainSection === 'settings' && (
          <div className="space-y-6">
            <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
              <h3 className="text-xl font-black text-white flex items-center gap-2">
                <Sliders className="text-[#60a5fa]" size={22} /> Fiók Beállítások
              </h3>

              <div className="flex items-center gap-2 border-b border-[#262626] pb-3 overflow-x-auto text-xs">
                <button
                  onClick={() => setActiveSettingsTab('profile_data')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${activeSettingsTab === 'profile_data' ? 'bg-[#4165b4] text-white' : 'text-gray-400 hover:text-white'}`}
                >
                  Személyes Adatok
                </button>
                <button
                  onClick={() => setActiveSettingsTab('trade_profile')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${activeSettingsTab === 'trade_profile' ? 'bg-[#4165b4] text-white' : 'text-gray-400 hover:text-white'}`}
                >
                  Szakmai Profil
                </button>
                <button
                  onClick={() => setActiveSettingsTab('notifications')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${activeSettingsTab === 'notifications' ? 'bg-[#4165b4] text-white' : 'text-gray-400 hover:text-white'}`}
                >
                  Értesítések
                </button>
                <button
                  onClick={() => setActiveSettingsTab('security')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${activeSettingsTab === 'security' ? 'bg-[#4165b4] text-white' : 'text-gray-400 hover:text-white'}`}
                >
                  Biztonság
                </button>
              </div>

              {activeSettingsTab === 'profile_data' && (
                <div className="space-y-4 max-w-lg">
                  <div>
                    <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">Teljes Név</label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full bg-[#1F1F1F] border border-[#333] focus:border-[#4165b4] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">E-mail Cím</label>
                    <input
                      type="email"
                      value={user?.email || ''}
                      disabled
                      className="w-full bg-[#1A1A1A] border border-[#262626] rounded-xl px-4 py-2.5 text-xs text-gray-500 cursor-not-allowed font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">Bemutatkozás / Biográfia</label>
                    <textarea
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      rows={3}
                      className="w-full bg-[#1F1F1F] border border-[#333] focus:border-[#4165b4] rounded-xl p-3 text-xs text-white focus:outline-none"
                    />
                  </div>

                  <button
                    onClick={handleSaveProfile}
                    disabled={saving}
                    className="px-5 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2"
                  >
                    <Save size={14} /> {saving ? 'Mentés...' : 'Beállítások Mentése'}
                  </button>
                </div>
              )}

              {activeSettingsTab === 'trade_profile' && (
                <div className="space-y-4 max-w-lg">
                  <div>
                    <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">Szakma / Szakterület</label>
                    <select
                      value={specialization}
                      onChange={(e) => setSpecialization(e.target.value)}
                      className="w-full bg-[#1F1F1F] border border-[#333] focus:border-[#4165b4] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none"
                    >
                      <option value="">Válassz szakmát...</option>
                      {availableTrades.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>

                  {!isTeacher && (
                    <div>
                      <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">Tapasztalati Szint</label>
                      <select
                        value={experienceLevel}
                        onChange={(e) => setExperienceLevel(e.target.value)}
                        className="w-full bg-[#1F1F1F] border border-[#333] focus:border-[#4165b4] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none"
                      >
                        <option value="">Válassz szintet...</option>
                        {EXPERIENCE_LEVELS.map((lvl) => (
                          <option key={lvl.id} value={lvl.id}>{lvl.label} - {lvl.desc}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-2">Érdeklődési Körök</label>
                    <div className="flex flex-wrap gap-2">
                      {INTEREST_TOPICS.map((topic) => {
                        const active = selectedInterests.includes(topic);
                        return (
                          <button
                            key={topic}
                            type="button"
                            onClick={() => toggleInterest(topic)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${active ? 'bg-[#4165b4] text-white font-bold' : 'bg-[#1F1F1F] border border-[#333] text-gray-300 hover:text-white'}`}
                          >
                            {topic}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#333] space-y-3">
                    <div>
                      <h3 className="text-xs font-extrabold text-white uppercase tracking-wider">Tartalmi személyre szabás</h3>
                      <p className="text-xs text-gray-400 mt-1">A szakmádhoz és érdeklődési köreidhez illő tartalmak előrébb kerülnek. Más tartalmak továbbra is láthatók maradnak.</p>
                    </div>
                    {([
                      ['news', 'Hírek'],
                      ['articles', 'Szakmai cikkek'],
                      ['guides', 'Kivitelezési útmutatók'],
                    ] as const).map(([key, label]) => (
                      <label key={key} className="flex items-center justify-between gap-3 p-3 bg-[#1F1F1F] border border-[#333] rounded-xl cursor-pointer">
                        <span className="text-xs font-semibold text-white">{label}</span>
                        <input
                          type="checkbox"
                          checked={contentPersonalization[key]}
                          onChange={(e) => setContentPersonalization((prev) => ({ ...prev, [key]: e.target.checked }))}
                          className="rounded accent-[#4165b4]"
                        />
                      </label>
                    ))}
                  </div>

                  <button
                    onClick={handleSaveProfile}
                    disabled={saving}
                    className="px-5 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2 mt-4"
                  >
                    <Save size={14} /> {saving ? 'Mentés...' : 'Szakmai Profil Mentése'}
                  </button>
                </div>
              )}

              {activeSettingsTab === 'notifications' && (
                <div className="space-y-4 max-w-lg">
                  <div className="space-y-3">
                    <label className="flex items-center justify-between p-3.5 bg-[#1F1F1F] border border-[#333] rounded-xl cursor-pointer">
                      <span className="text-xs font-semibold text-white">Tanulási emlékeztetők</span>
                      <input
                        type="checkbox"
                        checked={notifications.learningReminders}
                        onChange={(e) => setNotifications({ ...notifications, learningReminders: e.target.checked })}
                        className="rounded accent-[#4165b4]"
                      />
                    </label>
                    <label className="flex items-center justify-between p-3.5 bg-[#1F1F1F] border border-[#333] rounded-xl cursor-pointer">
                      <span className="text-xs font-semibold text-white">Rendszerüzenetek és frissítések</span>
                      <input
                        type="checkbox"
                        checked={notifications.systemMessages}
                        disabled
                        className="rounded accent-[#4165b4] cursor-not-allowed"
                      />
                    </label>
                  </div>

                  <button
                    onClick={handleSaveProfile}
                    disabled={saving}
                    className="px-5 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2"
                  >
                    <Save size={14} /> Értesítések Mentése
                  </button>
                </div>
              )}

              {activeSettingsTab === 'security' && (
                <div className="space-y-6 max-w-lg">
                  <form onSubmit={handlePasswordResetSubmit} className="space-y-4">
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Lock size={16} className="text-[#60a5fa]" /> Jelszó Módosítása
                    </h4>

                    <div>
                      <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">Új Jelszó</label>
                      <input
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min. 8 karakter"
                        className="w-full bg-[#1F1F1F] border border-[#333] focus:border-[#4165b4] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">Új Jelszó Megerősítése</label>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Új jelszó újra"
                        className="w-full bg-[#1F1F1F] border border-[#333] focus:border-[#4165b4] rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none"
                      />
                    </div>

                    {passwordMsg && (
                      <div className={`p-3 rounded-xl text-xs font-bold ${passwordMsg.type === 'success' ? 'bg-emerald-950/60 border border-emerald-500/30 text-emerald-300' : 'bg-red-950/60 border border-red-500/30 text-red-300'}`}>
                        {passwordMsg.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={passwordSaving}
                      className="px-5 py-2.5 bg-[#4165b4] hover:bg-[#325296] text-white font-extrabold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2"
                    >
                      <KeyRound size={14} /> {passwordSaving ? 'Módosítás...' : 'Jelszó Módosítása'}
                    </button>
                  </form>

                  <div className="pt-6 border-t border-[#262626] space-y-3">
                    <h4 className="text-sm font-bold text-white">Fiók Adatok Exportálása & Kezelése</h4>
                    <div className="flex flex-wrap gap-3">
                      <button
                        type="button"
                        onClick={exportUserDataJSON}
                        className="px-4 py-2 bg-[#1F1F1F] border border-[#333] hover:border-[#4165b4] text-gray-200 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Download size={14} /> Adatok letöltése (JSON)
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteModalOpen(true)}
                        className="px-4 py-2 bg-red-950/40 border border-red-500/30 hover:bg-red-900/40 text-red-400 font-bold text-xs rounded-xl transition-all cursor-pointer flex items-center gap-2"
                      >
                        <Trash2 size={14} /> Fiók Törlése
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeMainSection === 'help' && (
          <div className="bg-[#141414] border border-[#262626] rounded-2xl p-6 md:p-8 space-y-6 shadow-lg">
            <div className="flex items-center gap-3">
              <HelpCircle className="text-sky-400" size={24} />
              <div>
                <h3 className="text-xl font-black text-white">Segítség és Támogatás</h3>
                <p className="text-xs text-gray-400">Gyors elérés a tudástárhoz, dokumentumokhoz és az ügyfélszolgálathoz.</p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => onNavigate?.('tudastar')}
                className="p-4 bg-[#1F1F1F] hover:bg-[#252525] border border-[#333] rounded-xl text-left space-y-1.5 transition-colors cursor-pointer"
              >
                <p className="text-sm font-bold text-white">Tudástár &amp; Útmutatók</p>
                <p className="text-xs text-gray-400">Szakmai cikkek, szabványok és fogalomtár böngészése.</p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('about')}
                className="p-4 bg-[#1F1F1F] hover:bg-[#252525] border border-[#333] rounded-xl text-left space-y-1.5 transition-colors cursor-pointer"
              >
                <p className="text-sm font-bold text-white">Rólunk &amp; Kapcsolat</p>
                <p className="text-xs text-gray-400">Platform információk és elérhetőségek megtekintése.</p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate?.('jogi')}
                className="p-4 bg-[#1F1F1F] hover:bg-[#252525] border border-[#333] rounded-xl text-left space-y-1.5 transition-colors cursor-pointer"
              >
                <p className="text-sm font-bold text-white">Jogi &amp; Adatvédelem</p>
                <p className="text-xs text-gray-400">Felhasználási feltételek, adatkezelés és süti szabályzat.</p>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* DELETE ACCOUNT CONFIRMATION MODAL */}
      {deleteModalOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#141414] border border-red-500/40 rounded-2xl p-6 md:p-8 max-w-md w-full space-y-6 shadow-2xl">
            <div className="flex items-center gap-3 text-red-400">
              <AlertTriangle size={28} />
              <h3 className="text-lg font-black text-white">Biztosan törölni szeretnéd a fiókodat?</h3>
            </div>
            <p className="text-xs text-gray-300 leading-relaxed">
              Ez a művelet végleges és nem visszavonható. Minden mentett adatóid és iskolai kapcsolataid törlésre kerülnek.
            </p>
            {deleteError && (
              <div className="p-3 rounded-xl bg-red-950/60 border border-red-500/40 text-xs text-red-300">
                {deleteError}
              </div>
            )}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => setDeleteModalOpen(false)}
                className="px-4 py-2.5 bg-[#1F1F1F] border border-[#333] text-gray-300 font-bold text-xs rounded-xl hover:text-white cursor-pointer"
              >
                Mégse
              </button>
              <button
                onClick={handleDeleteAccount}
                disabled={deletingAccount}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-extrabold text-xs rounded-xl shadow-lg shadow-red-600/20 cursor-pointer"
              >
                {deletingAccount ? 'Törlés...' : 'Igen, törlöm a fiókom'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GLOSSARY TERM DETAIL MODAL */}
      {selectedSavedTerm && (
        <TermDetailModal
          term={selectedSavedTerm}
          isOpen={savedTermModalOpen}
          onClose={() => {
            setSavedTermModalOpen(false);
            setSelectedSavedTerm(null);
          }}
        />
      )}
    </div>
  );
}
