import type { Profile } from './supabase';

export function isAdmin(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin';
}

export function isEditor(profile: Profile | null | undefined): boolean {
  return profile?.role === 'editor';
}

export function isEditorOnly(profile: Profile | null | undefined): boolean {
  return profile?.role === 'editor';
}

export function isPartner(profile: Profile | null | undefined): boolean {
  return profile?.role === 'partner' || profile?.role === 'contact';
}

export function canEdit(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin' || profile?.role === 'editor';
}

export function canDelete(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin';
}

export function isUser(profile: Profile | null | undefined): boolean {
  return profile?.role === 'user' || profile?.role === 'student' || !profile?.role;
}

export function isModerator(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin' || profile?.role === 'editor';
}

export function isIskola(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin' || profile?.role === 'school';
}

export function isTeacher(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin' || profile?.role === 'teacher';
}

export function isTanar(profile: Profile | null | undefined): boolean {
  return isTeacher(profile);
}

type RoleTarget =
  | string
  | {
      role?: string | null;
      user_type?: string;
      userType?: string;
      user_metadata?: { user_type?: string; role?: string };
    }
  | null
  | undefined;

export function isSzakember(target?: RoleTarget): boolean {
  if (!target) return false;
  if (typeof target === 'string') {
    return target === 'szakember';
  }
  const userType = target?.user_metadata?.user_type || target?.user_type || target?.userType;
  if (userType) {
    return userType === 'szakember';
  }
  return target?.role === 'admin' || target?.role === 'editor';
}

export function isStudent(target?: RoleTarget): boolean {
  if (!target) return false;
  if (typeof target === 'string') {
    return target === 'tanulo' || target === 'student' || target === 'user';
  }
  const role = target?.role || target?.user_metadata?.role;
  if (role) {
    if (role === 'student' || role === 'tanulo' || role === 'user') return true;
  }
  const userType = target?.user_metadata?.user_type || target?.user_type || target?.userType;
  if (userType) {
    if (userType === 'tanulo' || userType === 'student') return true;
  }
  return false;
}

export function isTanulo(target?: RoleTarget): boolean {
  return isStudent(target);
}

export function canAccessAdminPanel(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin';
}

export function canAccessEditorPanel(profile: Profile | null | undefined): boolean {
  return profile?.role === 'admin' || profile?.role === 'editor';
}

export function isContact(profile: Profile | null | undefined): boolean {
  return profile?.role === 'contact';
}

export interface StudentClassificationInput {
  hasUser: boolean;
  role?: string | null;
  rawRole?: string | null;
  userType?: string | null;
  partnerMemberRole?: string | null;
  isPartnerMember?: boolean;
  isPartnerContact?: boolean;
  isInstructor?: boolean;
  requireExplicitStudentMarker?: boolean;
}

/**
 * Determines whether an authenticated user should see the student dashboard/menu.
 * Explicit non-student roles (including partner `member` and `contact`) take
 * precedence over any legacy `user_type: 'tanulo'` metadata.
 */
export function isStudentDashboardUser(input: StudentClassificationInput): boolean {
  if (!input.hasUser) return false;

  const r = input.role ?? undefined;
  const rawR = input.rawRole ?? undefined;
  const ut = input.userType ?? undefined;
  const hasExplicitStudentMarker = ut === 'tanulo' || r === 'student' || r === 'tanulo';

  if (
    r === 'admin' ||
    (r === 'editor' && !hasExplicitStudentMarker) ||
    r === 'partner' ||
    r === 'school' ||
    r === 'teacher' ||
    r === 'contact' ||
    r === 'szakember' ||
    rawR === 'contact' ||
    ut === 'szakember' ||
    input.partnerMemberRole === 'member' ||
    Boolean(input.isPartnerMember) ||
    Boolean(input.isPartnerContact) ||
    Boolean(input.isInstructor)
  ) {
    return false;
  }

  if (input.requireExplicitStudentMarker) {
    return hasExplicitStudentMarker;
  }

  return true;
}

export function canAccessPartnerPanel(
  profile: Profile | null | undefined,
  memberRole?: string | null,
  _userMetadata?: unknown
): boolean {
  void _userMetadata;
  if (memberRole === 'member') {
    return false;
  }
  if (memberRole && ['owner', 'admin', 'school_admin', 'partner_admin', 'instructor'].includes(memberRole)) {
    return true;
  }
  if (!profile) return false;
  return (
    profile.role === 'admin' ||
    profile.role === 'partner' ||
    profile.role === 'school' ||
    profile.role === 'teacher' ||
    profile.role === 'contact'
  );
}



