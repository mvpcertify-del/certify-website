import { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { classifyOtpRequestError, LOGIN_OTP_ENABLED, OAUTH_PROVIDER_IDS, OAUTH_GATE_KEY, oauthGateActive } from '../config/loginMode';
import { apiPost } from '../lib/apiClient';
import { ROLES, getRegionFromCountryAsync, setCustomPermissionOverrides } from '../utils/roles';

// Fetch role×permission overrides and install them into the roles module so
// hasPermission() reflects runtime toggles everywhere in the app.
async function loadPermissionOverrides() {
  try {
    const { data, error } = await supabase
      .from('custom_permissions')
      .select('role, permission, enabled');
    if (error || !data) return;
    const map = {};
    for (const row of data) {
      if (!map[row.role]) map[row.role] = {};
      map[row.role][row.permission] = !!row.enabled;
    }
    setCustomPermissionOverrides(map);
  } catch {
    // Table may not exist yet (pre-migration) — fall back to baseline.
  }
}

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  // ---------------------------------------------------
  // Initialize Session
  // ---------------------------------------------------
  useEffect(() => {
    let mounted = true;
    // Becomes true once the very first profile load resolves. After that we
    // never flip the global `loading` flag again — see the auth listener below.
    let initialized = false;

    // Started NOW, not after the session resolves. Every authenticated page
    // used to wait on three requests in a row before rendering anything:
    // getSession, then this, then the profile read. This one depends on
    // neither of the others, so it runs alongside them and one full round trip
    // comes off the wait. fetchProfile still awaits it before clearing
    // `loading`, so the guarantee that permission overrides are installed
    // before the first authenticated render is unchanged.
    const overridesReady = loadPermissionOverrides();

    // If the visitor took the anonymous gap analysis before signing up, the
    // score is sitting in localStorage. Persist it into their profile the first
    // time we see them as a client without a saved score.
    const hydrateAnonGapScore = async (sessionUser, profile) => {
      if (!profile || profile.role !== 'client') return profile;
      if (profile.gap_analysis_score != null) return profile;
      let raw = null;
      try { raw = localStorage.getItem('gap_analysis_score_anon'); } catch { /* ignore */ }
      if (raw == null) return profile;
      const score = Number(raw);
      if (Number.isNaN(score)) return profile;
      const { error } = await supabase
        .from('profiles')
        .update({ gap_analysis_score: score })
        .eq('id', sessionUser.id);
      if (error) return profile;
      try { localStorage.removeItem('gap_analysis_score_anon'); } catch { /* ignore */ }
      // Mirror to the per-user cache key the dashboard reads as a fallback.
      try { localStorage.setItem(`gap_analysis_score_${sessionUser.id}`, String(score)); } catch { /* ignore */ }
      return { ...profile, gap_analysis_score: score };
    };

    // Helper to fetch profile
    const fetchProfile = async (sessionUser) => {
      // Back from Google or LinkedIn with code login on: nobody is signed in until the emailed code is
      // typed on /auth/callback. Do not load or create a profile from the provider session.
      if (oauthGateActive()) {
        if (mounted) { setUser(null); setLoading(false); }
        initialized = true;
        return;
      }
      try {
        let { data: profile } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", sessionUser.id)
          .maybeSingle();
        profile = await hydrateAnonGapScore(sessionUser, profile);

        // First sign-in through LinkedIn: the profile has no role yet. Ask the API to create it from the
        // registration door the person used (kept in sessionStorage across the LinkedIn round-trip). The
        // API decides the role; the browser only names the door. A failure must not block sign-in.
        const isOAuthUser = OAUTH_PROVIDER_IDS.includes(sessionUser.app_metadata?.provider);
        if (isOAuthUser && (!profile || !profile.role)) {
          try {
            let pendingType = null;
            try { pendingType = sessionStorage.getItem('pendingStakeholderType'); } catch { /* storage blocked */ }
            const meta = sessionUser.user_metadata || {};
            await apiPost('/api/user', {
              action: 'update-profile',
              userId: sessionUser.id,
              full_name: meta.name || meta.full_name || profile?.full_name || '',
              stakeholder_type: pendingType || profile?.stakeholder_type || 'client',
            });
            try { sessionStorage.removeItem('pendingStakeholderType'); } catch { /* ignore */ }
            const { data: refreshed } = await supabase.from('profiles').select('*').eq('id', sessionUser.id).maybeSingle();
            profile = await hydrateAnonGapScore(sessionUser, refreshed);
          } catch (bootstrapErr) {
            console.error('Provider profile setup failed', bootstrapErr);
          }
        }

        if (profile && mounted) {
          setUser({ ...sessionUser, ...profile });
        } else if (mounted) {
          setUser(sessionUser); // Fallback if no profile yet
        }
      } catch (err) {
        console.error("Profile fetch error", err);
      } finally {
        // hasPermission() must already reflect the runtime overrides by the
        // time a route renders, so the two run in parallel but this one waits.
        await overridesReady;
        if (mounted) setLoading(false);
        initialized = true;
      }
    };

    // 1. Initial Session Check
    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      if (mounted) setSession(currentSession);
      if (currentSession?.user) {
        fetchProfile(currentSession.user);
      } else {
        // Signed out: nothing is permission-gated, so don't hold the public
        // pages behind the overrides request.
        if (mounted) setLoading(false);
      }
    });

    // 2. Auth State Listener
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, currentSession) => {
        // A password-reset link signs the person in for one purpose. Even if Supabase sent them to the
        // home page (a redirect address that is not on its allow list), take them to the reset form.
        if (_event === 'PASSWORD_RECOVERY' && window.location.pathname !== '/reset-password') {
          window.location.assign('/reset-password');
          return;
        }
        if (mounted) setSession(currentSession);
        if (currentSession?.user) {
          // Refresh the profile in the background. We only show the full-screen
          // `loading` state for the FIRST resolution. Supabase fires this
          // listener with TOKEN_REFRESHED every time the browser tab regains
          // focus; flipping `loading` there would unmount the whole app via
          // <ProtectedRoute> and wipe any open form (e.g. the CB add/edit modal),
          // which looked to users like an unexpected logout / lost data.
          if (mounted && !initialized) setLoading(true);
          fetchProfile(currentSession.user);
        } else {
          if (mounted) {
            setUser(null);
            setLoading(false);
          }
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // ---------------------------------------------------
  // Auth actions
  // ---------------------------------------------------

  // Refuses a signed-in user whose account may not be used yet: deactivated, or
  // registration still pending / declined. Signs them out again when it does.
  // Shared by the password login and the emailed-code login so both apply the
  // same rules.
  const accountGate = async (authUser) => {
    if (!authUser) return { ok: true };
    const { data: profile } = await supabase
      .from('profiles')
      .select('approval_status, is_active')
      .eq('id', authUser.id)
      .maybeSingle();

    if (profile?.is_active === false) {
      await supabase.auth.signOut();
      return { ok: false, error: 'Your account has been deactivated. Please contact a Certify.cx™ administrator.' };
    }
    if (profile?.approval_status === 'pending') {
      await supabase.auth.signOut();
      return { ok: false, error: 'Your registration is pending approval. A Certify.cx™ administrator will review and verify your account shortly.' };
    }
    if (profile?.approval_status === 'rejected') {
      await supabase.auth.signOut();
      return { ok: false, error: 'Your registration has been declined. Please contact support at support@certify.cx for more information.' };
    }
    return { ok: true };
  };

  // LinkedIn sign-up and sign-in (Supabase provider "linkedin_oidc"). `stakeholderType` is the
  // registration door (/register/<type>); it survives the redirect in sessionStorage.
  const signInWithProvider = async (provider, redirectPath = '/auth/callback', stakeholderType = null) => {
    try {
      if (stakeholderType) sessionStorage.setItem('pendingStakeholderType', stakeholderType);
      else sessionStorage.removeItem('pendingStakeholderType');
      // Code login: the callback page will ask for the emailed code before anyone is signed in.
      if (LOGIN_OTP_ENABLED) sessionStorage.setItem(OAUTH_GATE_KEY, '1');
    } catch { /* sessionStorage may be unavailable */ }
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: `${window.location.origin}${redirectPath}` },
    });
    if (error) {
      try { sessionStorage.removeItem(OAUTH_GATE_KEY); } catch { /* ignore */ }
      return { success: false, error: error.message };
    }
    return { success: true };
  };
  const signInWithLinkedIn = (redirectPath, stakeholderType) => signInWithProvider('linkedin_oidc', redirectPath, stakeholderType);
  const signInWithGoogle = (redirectPath, stakeholderType) => signInWithProvider('google', redirectPath, stakeholderType);

  // Google One Tap gives an ID token instead of a redirect. Supabase turns it into a session; the caller then
  // goes to /auth/callback exactly like the redirect flow (code step included when code login is on).
  const signInWithGoogleIdToken = async (idToken, nonce, stakeholderType = null) => {
    try {
      if (stakeholderType) sessionStorage.setItem('pendingStakeholderType', stakeholderType);
      else sessionStorage.removeItem('pendingStakeholderType');
      if (LOGIN_OTP_ENABLED) sessionStorage.setItem(OAUTH_GATE_KEY, '1');
    } catch { /* sessionStorage may be unavailable */ }
    const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken, nonce });
    if (error) {
      try { sessionStorage.removeItem(OAUTH_GATE_KEY); } catch { /* ignore */ }
      return { success: false, error: error.message };
    }
    return { success: true };
  };

  const login = async (email, password) => {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      // Email verification was removed (client, 25 Jul). New users are created
      // already-confirmed, so this error should no longer occur — but if a
      // legacy unconfirmed account still trips it (before the one-time backfill
      // runs), do NOT block them for verification: surface a generic sign-in
      // failure instead of sending them to look for a link that never comes.
      if (error.message === 'Email not confirmed') {
        return { success: false, error: 'Could not sign you in. Please check your details and try again.' };
      }
      return { success: false, error: error.message };
    }

    const gate = await accountGate(data?.user);
    if (!gate.ok) return { success: false, error: gate.error };

    return { success: true, data };
  };

  // ---- Emailed one-time code (code-login mode, see config/loginMode.js) ----
  // Supabase generates, expires, rate-limits and checks the six-digit code.
  // shouldCreateUser:false means a code is only ever sent to an address that
  // already has an account: accounts are created by the sign-up form, never by
  // asking for a code.
  const requestLoginOtp = async (email) => {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    });
    const kind = classifyOtpRequestError(error);
    if (kind === 'rate_limited') return { success: false, rateLimited: true, error: String(error.message || '') };
    // No such account: report success so the page does not reveal which
    // addresses are registered.
    if (kind === 'unknown_account') return { success: true };
    if (kind === 'failed') return { success: false, error: 'We could not send a code right now. Please try again.' };
    return { success: true };
  };

  const verifyLoginOtp = async (email, token) => {
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error || !data?.user) {
      return { success: false, error: 'That code is incorrect or has expired. Request a new one and try again.' };
    }
    const gate = await accountGate(data.user);
    if (!gate.ok) return { success: false, error: gate.error };
    return { success: true, data };
  };

  // Code sign-up, step 1: email a six-digit code to an address that may not have an account yet.
  // Supabase creates the (unconfirmed) account when the code is requested; nothing else exists
  // until the code is typed and /api/create-user adds the profile.
  const requestSignupCode = async (email) => {
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    const kind = classifyOtpRequestError(error);
    // A code went out a moment ago: show the code box anyway.
    if (kind === 'ok' || kind === 'rate_limited') return { success: true, rateLimited: kind === 'rate_limited' };
    return { success: false, error: 'We could not send a code right now. Please try again.' };
  };

  // Code sign-up, step 2: check the code. On success the browser holds a session for the verified
  // address; its access token is the proof that /api/create-user requires.
  const verifySignupCode = async (email, token) => {
    let { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error) ({ data, error } = await supabase.auth.verifyOtp({ email, token, type: 'signup' }));
    if (error || !data?.session) {
      return { success: false, error: 'That code is not right or has expired. Please try again.' };
    }
    return { success: true, session: data.session };
  };

  const signup = async ({
    name, email, password,
    company_name, activity, number_of_employees,
    number_of_locations, website, city, country,
    contact_number, contact_role, certification_types,
    referral_code, role, stakeholder_type,
    custom_fields, marketing_opt_in, neutral_existing, access_token,
  }) => {
    const region = await getRegionFromCountryAsync(country, supabase);
    const assignedRole = role || ROLES.CLIENT;
    // Client rule: auditors, affiliates/referrals, CBs and consultancies can log
    // in as soon as they finish registering and confirm their email — there is
    // no separate admin-approval gate. Email verification (email_confirm:false
    // on the created user) is the only barrier to first login.
    //
    // Contractor is the one exception (client, 28 Oct — "Each approved
    // contractor will have access to the dashboard"): self-registration
    // uploads documents and signs the agreement, but login() itself refuses
    // a 'pending' profile until a Super Admin approves it.
    const needsApproval = assignedRole === ROLES.CONTRACTOR;
    const approvalStatus = needsApproval ? 'pending' : 'approved';

    // Route signup through the service-role API. The user is created already
    // confirmed — email verification was removed (client, 25 Jul), so there is
    // no "check your email" step and the caller can sign in immediately.
    const signupRes = await fetch('/api/create-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        // Proof of the mailbox from the code step (code sign-up only).
        ...(access_token ? { Authorization: `Bearer ${access_token}` } : {}),
      },
      body: JSON.stringify({
        selfSignup: true,
        email, password, name, role: assignedRole,
        company_name, activity,
        number_of_employees, number_of_locations, website,
        city, country, region, contact_number, contact_role,
        stakeholder_type: stakeholder_type || 'client',
        approval_status: approvalStatus,
        custom_fields: custom_fields || null,
        marketing_opt_in: marketing_opt_in === true,
        neutralExisting: neutral_existing === true,
      }),
    });
    const signupJson = await signupRes.json().catch(() => ({}));

    if (!signupRes.ok || !signupJson.success) {
      return { success: false, error: signupJson.error || 'Signup failed' };
    }

    // Address already registered (code sign-up only): say nothing, the page
    // goes on to email a sign-in code exactly as for a new account.
    if (signupJson.existing) return { success: true, existing: true };

    const createdUser = signupJson.user;

    // Record referral if user signed up via a referral link (non-blocking)
    if (referral_code && createdUser?.id) {
      fetch('/api/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record',
          referralCode: referral_code,
          referredId: createdUser.id,
          referredEmail: email,
        }),
      }).catch(() => {});
    }

    // No verification step. The caller signs in right after this returns (see
    // SignUp.jsx). needsApproval stays for the pay-first client path, which is
    // a separate admin gate, not email verification.
    return {
      success: true,
      data: { user: createdUser },
      needsApproval,
    };
  };

  const logout = async () => {
    await supabase.auth.signOut();
  };

  const resetPassword = async (email) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  };

  const updatePassword = async (newPassword) => {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  };

  const getRoleDashboard = (role) => {
    const map = {
      // Super Admin lands on the new Main Dashboard overview first; the
      // Certification dashboard remains one click away in the sidebar.
      [ROLES.SUPER_ADMIN]: '/main-dashboard',
      [ROLES.REGIONAL_ADMIN]: '/admin/dashboard',
      [ROLES.AUDITOR]: '/auditor/dashboard',
      [ROLES.CERTIFICATION_BODY]: '/cert-body/dashboard',
      [ROLES.CLIENT]: '/client/dashboard',
      // Partners land on the Referral Program Dashboard from 6 Sep — the box
      // grid the client asked for, mirroring the Super Admin above. The client
      // list they used to land on is one box away.
      [ROLES.REFERRAL]: '/referral-dashboard',
      [ROLES.CONSULTANCY]: '/referral-dashboard',
      // Lands on the main dashboard (phase45, 28 Oct — matches the client's
      // mockup). Signing the contract, if one is pending, is still just one
      // click away via the sidebar.
      [ROLES.CONTRACTOR]: '/contractor/dashboard',
      [ROLES.FINANCE]: '/finance/payments',
      [ROLES.CRM_INTERN]: '/crm',
      [ROLES.ISMS_DEVELOPER]: '/isms-workspace',
    };
    return map[role] || '/dashboard';
  };

  // ---------------------------------------------------
  // Context value
  // ---------------------------------------------------
  const refreshPermissions = async () => {
    await loadPermissionOverrides();
    // Bump a state field so consumers reading hasPermission() re-render.
    setUser(u => (u ? { ...u } : u));
  };

  const value = {
    user,
    session,
    loading,
    isAuthenticated: !!session,
    login,
    signup,
    requestLoginOtp,
    requestSignupCode,
    verifySignupCode,
    signInWithLinkedIn,
    signInWithGoogle,
    signInWithGoogleIdToken,
    verifyLoginOtp,
    logout,
    resetPassword,
    updatePassword,
    getRoleDashboard,
    refreshPermissions,
    supabase,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
