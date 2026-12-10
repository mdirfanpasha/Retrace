"use client";

import * as React from "react";
import type { Session, User as SupabaseUser } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { isSupabaseClientConfigured } from "@/lib/env";
import type { UserProfile, UserRole } from "@/types/domain";

interface AuthContextValue {
  user: UserProfile | null;
  supabaseUser: SupabaseUser | null;
  loading: boolean;
  authMode: "supabase" | "local_test";
  googleOAuthEnabled: boolean;
  registerWithEmail: (
    displayName: string,
    email: string,
    password: string,
    institutionSlug?: string
  ) => Promise<{ emailConfirmationRequired: boolean }>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInLocalDemo: (personaId: string) => Promise<void>;
  signOut: () => Promise<void>;
  getAuthHeaders: () => Promise<Record<string, string>>;
  hasRole: (roles: UserRole[]) => boolean;
  error: string | null;
}

const AuthContext = React.createContext<AuthContextValue | undefined>(undefined);

const LOCAL_TOKEN_STORAGE_KEY = "retrace_local_eval_token";

export function resolveAuthRedirectUrl(pathWithQuery: string): string | undefined {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (typeof window !== "undefined") {
    const currentOrigin = window.location.origin;
    if (
      currentOrigin &&
      !currentOrigin.includes("localhost") &&
      !currentOrigin.includes("127.0.0.1")
    ) {
      return `${currentOrigin}${pathWithQuery}`;
    }
    if (configured) {
      return `${configured}${pathWithQuery}`;
    }
    if (currentOrigin) {
      return `${currentOrigin}${pathWithQuery}`;
    }
  }
  return configured ? `${configured}${pathWithQuery}` : undefined;
}

export function formatSupabaseAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const lower = msg.toLowerCase();

  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password. Please check your credentials or use Forgot password.";
  }
  if (lower.includes("email not confirmed")) {
    return "Your email address is not verified yet. Check your inbox for the verification link.";
  }
  if (lower.includes("user already registered") || lower.includes("already been registered")) {
    return "An account with this email already exists. Try signing in or resetting your password.";
  }
  if (lower.includes("password should be at least") || lower.includes("weak password")) {
    return "Password is too weak. Use at least 8 characters.";
  }
  if (lower.includes("rate limit") || lower.includes("too many requests")) {
    return "Too many authentication requests. Please wait a moment and try again.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network")) {
    return "Network error while contacting Supabase Auth. Check NEXT_PUBLIC_SUPABASE_URL and connection.";
  }
  return msg || "Authentication failed.";
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<UserProfile | null>(null);
  const [supabaseUser, setSupabaseUser] = React.useState<SupabaseUser | null>(null);
  const [sessionToken, setSessionToken] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const supabaseConfigured = isSupabaseClientConfigured();
  const authMode: "supabase" | "local_test" = supabaseConfigured ? "supabase" : "local_test";
  const googleOAuthEnabled = process.env.NEXT_PUBLIC_SUPABASE_GOOGLE_AUTH_ENABLED === "true";

  const inFlightSyncRef = React.useRef<Promise<UserProfile> | null>(null);

  const syncServerProfile = React.useCallback(
    async (accessToken?: string): Promise<UserProfile> => {
      if (inFlightSyncRef.current) {
        return inFlightSyncRef.current;
      }
      const run = (async () => {
        const headers: Record<string, string> = {};
        if (accessToken) {
          headers.Authorization = `Bearer ${accessToken}`;
        }
        const res = await fetch("/api/v1/auth/session", {
          headers,
          cache: "no-store",
        });
        if (!res.ok) {
          const payload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(payload.error || `Unable to sync user profile (HTTP ${res.status})`);
        }
        const data = (await res.json()) as { user: UserProfile };
        return data.user;
      })();
      inFlightSyncRef.current = run;
      try {
        return await run;
      } finally {
        inFlightSyncRef.current = null;
      }
    },
    []
  );

  React.useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    let active = true;

    if (!supabase) {
      async function restoreLocalTestSession() {
        const savedToken =
          typeof window !== "undefined"
            ? window.localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY)
            : null;
        if (!savedToken) {
          if (active) setLoading(false);
          return;
        }
        try {
          const profile = await syncServerProfile(savedToken);
          if (active) setUser(profile);
        } catch {
          if (active) {
            window.localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
            setUser(null);
          }
        } finally {
          if (active) setLoading(false);
        }
      }
      void restoreLocalTestSession();
      return () => {
        active = false;
      };
    }

    async function hydrateFromSupabase(session: Session | null) {
      if (!active) return;
      if (!session?.user) {
        setSupabaseUser(null);
        setSessionToken(null);
        setUser(null);
        setLoading(false);
        return;
      }

      setSupabaseUser(session.user);
      setSessionToken(session.access_token);
      try {
        const profile = await syncServerProfile(session.access_token);
        if (active) setUser(profile);
      } catch (err) {
        if (active) {
          setError(formatSupabaseAuthError(err));
          setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void supabase.auth.getSession().then(({ data }) => {
      void hydrateFromSupabase(data.session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void hydrateFromSupabase(nextSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [syncServerProfile]);

  const registerWithEmail = React.useCallback(
    async (
      displayName: string,
      email: string,
      password: string,
      institutionSlug = "nova-campus"
    ): Promise<{ emailConfirmationRequired: boolean }> => {
      setError(null);
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        throw new Error("Supabase Auth client is not configured.");
      }

      const { data, error: signUpErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: resolveAuthRedirectUrl("/auth/callback?next=/dashboard"),
          data: {
            full_name: displayName.trim(),
            institution_slug: institutionSlug,
          },
        },
      });

      if (signUpErr) {
        const friendly = formatSupabaseAuthError(signUpErr);
        setError(friendly);
        throw new Error(friendly);
      }

      if (data.session && data.user) {
        setSupabaseUser(data.user);
        setSessionToken(data.session.access_token);
        const profile = await syncServerProfile(data.session.access_token);
        setUser(profile);
        return { emailConfirmationRequired: false };
      }

      return { emailConfirmationRequired: true };
    },
    [syncServerProfile]
  );

  const signInWithEmail = React.useCallback(
    async (email: string, password: string) => {
      setError(null);
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        throw new Error("Supabase Auth client is not configured.");
      }

      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInErr || !data.session || !data.user) {
        const friendly = formatSupabaseAuthError(signInErr);
        setError(friendly);
        throw new Error(friendly);
      }

      setSupabaseUser(data.user);
      setSessionToken(data.session.access_token);
      const profile = await syncServerProfile(data.session.access_token);
      setUser(profile);
    },
    [syncServerProfile]
  );

  const sendPasswordReset = React.useCallback(async (email: string) => {
    setError(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      throw new Error("Supabase Auth client is not configured.");
    }

    const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: resolveAuthRedirectUrl("/auth/callback?next=/auth/reset-password"),
    });

    if (resetErr) {
      const friendly = formatSupabaseAuthError(resetErr);
      setError(friendly);
      throw new Error(friendly);
    }
  }, []);

  const signInWithGoogle = React.useCallback(async () => {
    setError(null);
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !googleOAuthEnabled) {
      const msg =
        "Google OAuth is not configured in Supabase Auth. Use Email & Password authentication above.";
      setError(msg);
      throw new Error(msg);
    }

    const { error: oauthErr } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: resolveAuthRedirectUrl("/auth/callback?next=/dashboard"),
      },
    });
    if (oauthErr) {
      const friendly = formatSupabaseAuthError(oauthErr);
      setError(friendly);
      throw new Error(friendly);
    }
  }, [googleOAuthEnabled]);

  const signInLocalDemo = React.useCallback(async (personaId: string) => {
    setError(null);
    const res = await fetch("/api/v1/auth/local-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ personaId }),
    });
    const data = (await res.json()) as { token?: string; user?: UserProfile; error?: string };
    if (!res.ok || !data.token || !data.user) {
      const msg = data.error || "Unable to start development demo session";
      setError(msg);
      throw new Error(msg);
    }
    window.localStorage.setItem(LOCAL_TOKEN_STORAGE_KEY, data.token);
    setUser(data.user);
  }, []);

  const signOut = React.useCallback(async () => {
    setError(null);
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(LOCAL_TOKEN_STORAGE_KEY);
    }
    setSupabaseUser(null);
    setSessionToken(null);
    setUser(null);
  }, []);

  const getAuthHeaders = React.useCallback(async (): Promise<Record<string, string>> => {
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? sessionToken;
      if (token) return { Authorization: `Bearer ${token}` };
    }
    const localToken =
      typeof window !== "undefined" ? window.localStorage.getItem(LOCAL_TOKEN_STORAGE_KEY) : null;
    if (localToken) {
      return { Authorization: `Bearer ${localToken}` };
    }
    return {};
  }, [sessionToken]);

  const hasRole = React.useCallback(
    (roles: UserRole[]) => {
      if (!user) return false;
      return roles.includes(user.role);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        supabaseUser,
        loading,
        authMode,
        googleOAuthEnabled,
        registerWithEmail,
        signInWithEmail,
        sendPasswordReset,
        signInWithGoogle,
        signInLocalDemo,
        signOut,
        getAuthHeaders,
        hasRole,
        error,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
