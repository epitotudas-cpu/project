import { createContext, useContext, useEffect, useState, useCallback, useRef, ReactNode } from 'react';
import type { Session, User, AuthChangeEvent } from '@supabase/supabase-js';
import * as authClient from '../lib/authClient';
import * as userService from '../services/userService';
import { acceptInvitation } from '../services/partnerInvitationService';
import { redeemStudentInvitationCode } from '../services/partnerService';
import { supabase, type Profile } from '../lib/supabase';

interface AuthContextType {
  user: User | null;
  profile: Profile | null;
  session: Session | null;
  loading: boolean;
  authEvent: AuthChangeEvent | null;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signUp: (email: string, password: string, fullName: string, userType?: 'tanulo' | 'szakember') => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ error?: string }>;
  updatePassword: (password: string) => Promise<{ error?: string }>;
  updateProfile: (data: { full_name?: string }) => Promise<{ error?: string }>;
  resendVerificationEmail: (email: string) => Promise<{ error?: string }>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [authEvent, setAuthEvent] = useState<AuthChangeEvent | null>(null);
  const inviteCheckInFlightRef = useRef(false);

  const checkPendingInvitation = useCallback(async (userObj?: User | null) => {
    if (inviteCheckInFlightRef.current) return;
    inviteCheckInFlightRef.current = true;
    try {
      // 1. Check for pending student class invitation code
      let redeemedAny = false;
      const pendingStudentCode = sessionStorage.getItem('pending_student_invite_code');
      if (pendingStudentCode) {
        sessionStorage.removeItem('pending_student_invite_code');
        sessionStorage.removeItem('pending_invite_code');
        try {
          await redeemStudentInvitationCode(pendingStudentCode);
          redeemedAny = true;
        } catch (sErr) {
          console.warn('Pending student code redemption notice:', sErr);
        }
      }

      // 2. Check for pending partner staff invitation code
      let redeemedPending = false;
      const pendingCode = sessionStorage.getItem('pending_invite_code');
      if (pendingCode) {
        sessionStorage.removeItem('pending_invite_code');
        await acceptInvitation(pendingCode);
        redeemedPending = true;
        redeemedAny = true;
      }

      const activeEmail = userObj?.email;
      if (activeEmail && !redeemedPending) {
        const { data: activeInv } = await supabase
          .from('partner_invitations')
          .select('code')
          .ilike('email', activeEmail.trim())
          .eq('status', 'active')
          .gt('expires_at', new Date().toISOString())
          .limit(1)
          .maybeSingle();

        if (activeInv?.code) {
          await acceptInvitation(activeInv.code);
          redeemedPending = true;
          redeemedAny = true;
        }
      }

      if (redeemedAny && userObj?.id) {
        await loadProfile(userObj.id, userObj);
        if (redeemedPending && typeof window !== 'undefined') {
          window.dispatchEvent(new Event('partner-membership-updated'));
        }
      }
    } catch (err) {
      console.warn('Pending invitation accept info:', err);
    } finally {
      inviteCheckInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    authClient.getSession().then(({ data: { session }, error }) => {
      if (error) {
        // Clear invalid auth tokens if session recovery fails
        setSession(null);
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        loadProfile(session.user.id, session.user).finally(() => setLoading(false));
        checkPendingInvitation(session.user);
      } else {
        setLoading(false);
      }
    }).catch(() => {
      setSession(null);
      setUser(null);
      setProfile(null);
      setLoading(false);
    });

    const { data: { subscription } } = authClient.onAuthStateChange((event, session) => {
      setAuthEvent(event);

      if (event === 'PASSWORD_RECOVERY') {
        try {
          sessionStorage.setItem('password_recovery_active', 'true');
        } catch {
          // Ignore sessionStorage errors
        }
      } else if (event === 'SIGNED_OUT') {
        try {
          sessionStorage.removeItem('password_recovery_active');
        } catch {
          // Ignore sessionStorage errors
        }
      }

      // Handle email verification callback hash cleanly
      if (typeof window !== 'undefined') {
        const hash = window.location.hash || '';
        const search = window.location.search || '';
        const fullUrl = hash + search;
        if (fullUrl.includes('confirmed=true') || fullUrl.includes('type=signup') || fullUrl.includes('type=email_change')) {
          try {
            sessionStorage.setItem('email_confirmed_success', 'true');
            if (window.history && window.history.replaceState) {
              window.history.replaceState(null, '', window.location.pathname);
            }
          } catch {
            // Ignore history/sessionStorage errors
          }
        }
      }

      setSession(session);
      setUser(session?.user ?? null);

      (async () => {
        try {
          if (session?.user) {
            await loadProfile(session.user.id, session.user);
            await checkPendingInvitation(session.user);
          } else {
            setProfile(null);
          }
        } finally {
          setLoading(false);
        }
      })();
    });

    return () => subscription.unsubscribe();
  }, [checkPendingInvitation]);

  async function loadProfile(userId: string, authUser?: User | null) {
    try {
      const data = await userService.getProfile(userId);
      if (data) {
        let metaUserType = authUser?.user_metadata?.user_type;
        if (!metaUserType) {
          try {
            const currentSession = await authClient.getSession();
            metaUserType = currentSession?.data?.session?.user?.user_metadata?.user_type;
          } catch {
            // Ignore history/sessionStorage errors
          }
        }
        setProfile({
          ...data,
          ...(metaUserType ? { user_type: metaUserType, userType: metaUserType } : {}),
        } as Profile & { userType?: string });
      } else {
        setProfile(data);
      }
    } catch {
      setProfile(null);
    }
  }

  const signIn = async (email: string, password: string) => {
    const { data, error } = await authClient.signInWithPassword(email, password);

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('email not confirmed') || msg.includes('email not verified') || msg.includes('erősítse meg email')) {
        return { error: 'Kérjük, erősítse meg email-címét a bejelentkezés előtt! Ellenőrizze a fiókjához tartozó bejövő üzeneteket és a Spam mappát.' };
      }
      if (msg.includes('invalid login credentials')) {
        return { error: 'Hibás email-cím vagy jelszó.' };
      }
      return { error: error.message };
    }

    if (data?.user && !data.user.email_confirmed_at) {
      await authClient.signOut();
      return { error: 'Kérjük, erősítse meg email-címét a bejelentkezés előtt! Ellenőrizze a fiókjához tartozó bejövő üzeneteket és a Spam mappát.' };
    }

    await checkPendingInvitation(data?.user ?? null);
    return {};
  };

  const signUp = async (email: string, password: string, fullName: string, userType: 'tanulo' | 'szakember' = 'tanulo') => {
    const trimmedEmail = email ? email.trim() : '';
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return { error: 'Kérjük, adj meg érvényes e-mail-címet.' };
    }

    const isExisting = await userService.checkEmailExists(trimmedEmail);
    if (isExisting) {
      return { error: 'Ez az e-mail-cím már regisztrálva van.' };
    }

    try {
      localStorage.setItem('pending_verify_email', trimmedEmail);
    } catch {
      // Ignore localStorage errors
    }

    const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/#confirmed=true` : undefined;
    const { data, error } = await authClient.signUp(trimmedEmail, password, {
      data: {
        full_name: fullName,
        user_type: userType,
      },
      emailRedirectTo: redirectUrl,
    });
    if (error) {
      const msg = error.message.toLowerCase();
      if (
        msg.includes('already') ||
        msg.includes('exists') ||
        msg.includes('duplicate') ||
        msg.includes('unique') ||
        msg.includes('in_use') ||
        msg.includes('in use') ||
        msg.includes('taken') ||
        msg.includes('registered')
      ) {
        return { error: 'Ez az e-mail-cím már regisztrálva van.' };
      }
      if (
        msg.includes('invalid email') ||
        msg.includes('email address is invalid') ||
        msg.includes('format') ||
        msg.includes('unable to validate email')
      ) {
        return { error: 'Kérjük, adj meg érvényes e-mail-címet.' };
      }
      return { error: error.message };
    }

    // Supabase Auth behavior when email confirmation is ON and user already exists:
    // GoTrue returns error = null and data.user with empty identities[] or already confirmed timestamps.
    if (data?.user) {
      const identities = data.user.identities;
      const isIdentitiesEmpty = !identities || (Array.isArray(identities) && identities.length === 0);
      const isConfirmed = !!(data.user.email_confirmed_at || data.user.confirmed_at || data.user.last_sign_in_at);

      if (isIdentitiesEmpty || isConfirmed) {
        return { error: 'Ez az e-mail-cím már regisztrálva van.' };
      }
    }

    if (data?.session || (data?.user && !data.user.email_confirmed_at)) {
      await authClient.signOut();
    }

    // A megerősítő levelet kizárólag a Supabase Auth tokenes email-megerősítési folyamata küldi ki.

    return {};
  };

  const signOut = async () => {
    try {
      await authClient.signOut();
    } catch (err) {
      console.error('Kijelentkezési hiba:', err);
    } finally {
      // Purge all auth tokens & cached state from localStorage & sessionStorage
      try {
        sessionStorage.removeItem('epitotudas_active_page');
        const localKeysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && (key.includes('supabase') || key.includes('sb-') || key.includes('auth') || key.includes('token') || key.includes('session'))) {
            localKeysToRemove.push(key);
          }
        }
        localKeysToRemove.forEach((k) => localStorage.removeItem(k));

        const sessionKeysToRemove: string[] = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i);
          if (key && (key.includes('supabase') || key.includes('sb-') || key.includes('auth') || key.includes('token') || key.includes('session'))) {
            sessionKeysToRemove.push(key);
          }
        }
        sessionKeysToRemove.forEach((k) => sessionStorage.removeItem(k));
      } catch {
        // ignore storage errors
      }

      setUser(null);
      setProfile(null);
      setSession(null);

      if (typeof window !== 'undefined') {
        window.location.replace('/');
      }
    }
  };

  const requestPasswordReset = async (email: string) => {
    const { error } = await authClient.resetPasswordForEmail(email, {
      redirectTo: window.location.origin,
    });
    if (error) return { error: error.message };
    return {};
  };

  const updatePassword = async (password: string) => {
    const { error } = await authClient.updateUser({ password });
    if (error) return { error: error.message };
    return {};
  };

  const updateProfile = async (data: { full_name?: string }) => {
    if (!user) return { error: 'Nincs bejelentkezett felhasználó.' };
    try {
      if (data.full_name !== undefined) {
        await userService.updateProfile(user.id, { full_name: data.full_name });
        const { data: updatedAuthUser, error: authErr } = await authClient.updateUser({ data: { full_name: data.full_name } });
        if (!authErr && updatedAuthUser?.user) {
          setUser(updatedAuthUser.user);
        }
      }
      await loadProfile(user.id, user);
      return {};
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Profil frissítése sikertelen.';
      return { error: message };
    }
  };

  const resendVerificationEmail = async (email: string) => {
    const { error } = await authClient.resendVerificationEmail(email);
    if (error) return { error: error.message };
    return {};
  };

  return (
    <AuthContext.Provider value={{
      user, profile, session, loading, authEvent,
      signIn, signUp, signOut, requestPasswordReset, updatePassword, updateProfile, resendVerificationEmail,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
