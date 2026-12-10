"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Chrome,
  KeyRound,
  Lock,
  Mail,
  Radar,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

const DEV_DEMO_PERSONAS = [
  {
    id: "user-student-1",
    label: "Maya Lin (USER — Student)",
    desc: "Lost item reporter on Nova Campus (shown only when Supabase is unconfigured).",
    role: "USER",
  },
  {
    id: "user-finder-1",
    label: "Jordan Patel (USER — Finder)",
    desc: "Found item reporter when Supabase is unconfigured.",
    role: "USER",
  },
  {
    id: "staff-nova-1",
    label: "Officer Elena Vance (STAFF)",
    desc: "Staff account for candidate review and recovery approval.",
    role: "STAFF",
  },
  {
    id: "admin-nova-1",
    label: "Dr. Aris Thorne (ADMIN)",
    desc: "Admin account for configuration & health checks.",
    role: "ADMIN",
  },
];

type AuthTab = "signin" | "register" | "reset";

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next") || "/dashboard";
  const nextPath = rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : "/dashboard";
  const urlError = searchParams.get("error");
  const isEmailVerified = searchParams.get("verified") === "1";
  const {
    user,
    authMode,
    googleOAuthEnabled,
    registerWithEmail,
    signInWithEmail,
    sendPasswordReset,
    signInWithGoogle,
    signInLocalDemo,
    error,
  } = useAuth();

  const [tab, setTab] = React.useState<AuthTab>("signin");
  const [displayName, setDisplayName] = React.useState("");
  const [institutionSlug, setInstitutionSlug] = React.useState("nova-campus");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [localError, setLocalError] = React.useState<string | null>(urlError);
  const [notice, setNotice] = React.useState<string | null>(
    isEmailVerified
      ? "Your email address has been verified. Please sign in below to continue."
      : null
  );

  React.useEffect(() => {
    if (user && typeof window !== "undefined") {
      window.location.assign(nextPath);
    }
  }, [user, nextPath]);

  async function handleEmailSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setLocalError("Enter your email and password.");
      return;
    }
    setBusy(true);
    try {
      await signInWithEmail(email, password);
      if (typeof window !== "undefined") {
        window.location.assign(nextPath);
      } else {
        router.replace(nextPath);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Sign-in failed.");
      setBusy(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);
    if (displayName.trim().length < 2) {
      setLocalError("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!email.trim()) {
      setLocalError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setLocalError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setLocalError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await registerWithEmail(displayName, email, password, institutionSlug);
      if (res.emailConfirmationRequired) {
        setNotice(`Verification email sent to ${email.trim()}. Confirm your email, then sign in.`);
        setTab("signin");
      } else {
        router.replace(nextPath);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Registration failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setNotice(null);
    if (!email.trim()) {
      setLocalError("Enter the email address for your account.");
      return;
    }
    setBusy(true);
    try {
      await sendPasswordReset(email);
      setNotice(
        `Password reset instructions sent to ${email.trim()}. Follow the link in your email to choose a new password.`
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Password reset failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setBusy(true);
    setLocalError(null);
    setNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Google sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLocalPersona(personaId: string) {
    setBusy(true);
    setLocalError(null);
    try {
      await signInLocalDemo(personaId);
      router.replace(nextPath);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Local session failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      id="main-content"
      className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center px-4 py-10"
    >
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[#087578]">
              <Radar className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-widest">
                RETRACE Account
              </span>
            </div>
            <Badge variant={authMode === "supabase" ? "emerald" : "amber"}>
              {authMode === "supabase"
                ? "Supabase Authentication Active"
                : "Offline Test Mode (Supabase Unset)"}
            </Badge>
          </div>
          <h1 className="pt-2 text-2xl font-bold text-[#213D37]">
            {tab === "signin"
              ? "Sign in to RETRACE"
              : tab === "register"
                ? "Create your RETRACE Account"
                : "Reset your Password"}
          </h1>
          <CardDescription>
            {authMode === "supabase"
              ? "Secured with Supabase Auth and PostgreSQL Row Level Security."
              : "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env."}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {notice && (
            <Alert tone="success" title="Account Notification">
              {notice}
            </Alert>
          )}
          {(error || localError) && (
            <Alert tone="danger" title="Authentication Error">
              {localError || error}
            </Alert>
          )}

          {authMode === "supabase" ? (
            <>
              <div
                className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#EAF7F4] p-1 border border-white"
                role="tablist"
                aria-label="Authentication methods"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "signin"}
                  onClick={() => {
                    setTab("signin");
                    setLocalError(null);
                  }}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                    tab === "signin"
                      ? "bg-[#168B8D] text-white shadow-xs"
                      : "text-[#546D67] hover:text-[#213D37]"
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "register"}
                  onClick={() => {
                    setTab("register");
                    setLocalError(null);
                  }}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                    tab === "register"
                      ? "bg-[#168B8D] text-white shadow-xs"
                      : "text-[#546D67] hover:text-[#213D37]"
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "reset"}
                  onClick={() => {
                    setTab("reset");
                    setLocalError(null);
                  }}
                  className={`rounded-xl px-3 py-2 text-xs font-semibold transition-all ${
                    tab === "reset"
                      ? "bg-[#168B8D] text-white shadow-xs"
                      : "text-[#546D67] hover:text-[#213D37]"
                  }`}
                >
                  Forgot Password
                </button>
              </div>

              {tab === "signin" && (
                <form onSubmit={handleEmailSignIn} className="space-y-4">
                  <div>
                    <Label htmlFor="signinEmail">Email Address</Label>
                    <Input
                      id="signinEmail"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="you@university.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="signinPassword">Password</Label>
                      <button
                        type="button"
                        onClick={() => {
                          setTab("reset");
                          setLocalError(null);
                        }}
                        className="mb-1.5 text-xs font-medium text-[#087578] hover:underline"
                      >
                        Forgot password?
                      </button>
                    </div>
                    <Input
                      id="signinPassword"
                      type="password"
                      autoComplete="current-password"
                      required
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    <Mail className="h-4 w-4" aria-hidden="true" />
                    {busy ? "Signing in…" : "Sign In with Email"}
                  </Button>
                </form>
              )}

              {tab === "register" && (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="regName">Full Name</Label>
                      <Input
                        id="regName"
                        type="text"
                        autoComplete="name"
                        required
                        placeholder="Alex Rivera"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="regInst">Institution</Label>
                      <Select
                        id="regInst"
                        value={institutionSlug}
                        onChange={(e) => setInstitutionSlug(e.target.value)}
                      >
                        <option value="nova-campus">Nova Campus</option>
                      </Select>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="regEmail">Email Address</Label>
                    <Input
                      id="regEmail"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="alex@university.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="regPassword">Password</Label>
                      <Input
                        id="regPassword"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        placeholder="Min 8 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                      />
                    </div>
                    <div>
                      <Label htmlFor="regConfirm">Confirm Password</Label>
                      <Input
                        id="regConfirm"
                        type="password"
                        autoComplete="new-password"
                        required
                        minLength={8}
                        placeholder="Re-enter password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                      />
                    </div>
                  </div>
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    {busy ? "Creating account…" : "Create Account"}
                  </Button>
                </form>
              )}

              {tab === "reset" && (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div>
                    <Label htmlFor="resetEmail">Account Email Address</Label>
                    <Input
                      id="resetEmail"
                      type="email"
                      autoComplete="email"
                      required
                      placeholder="you@university.edu"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                  <Button type="submit" size="lg" className="w-full" disabled={busy}>
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    {busy ? "Sending reset link…" : "Send Password Reset Email"}
                  </Button>
                </form>
              )}

              {googleOAuthEnabled && (
                <div className="border-t border-[#168B8D]/15 pt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    size="default"
                    className="w-full"
                    disabled={busy}
                    onClick={() => void handleGoogle()}
                  >
                    <Chrome className="h-4 w-4" aria-hidden="true" />
                    Continue with Google
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#213D37]">
                  Offline Development Demo Personas
                </h2>
                <span className="flex items-center gap-1 text-xs text-[#546D67]">
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  Supabase unset
                </span>
              </div>
              <div className="grid gap-2.5">
                {DEV_DEMO_PERSONAS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleLocalPersona(p.id)}
                    className="flex items-start justify-between gap-3 rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5 text-left transition-all hover:border-[#168B8D]/40 hover:bg-white disabled:opacity-50"
                  >
                    <div className="space-y-1">
                      <p className="flex items-center gap-2 text-sm font-semibold text-[#213D37]">
                        <UserCheck className="h-4 w-4 text-[#087578]" aria-hidden="true" />
                        {p.label}
                      </p>
                      <p className="text-xs text-[#546D67]">{p.desc}</p>
                    </div>
                    <Badge
                      variant={
                        p.role === "ADMIN" ? "violet" : p.role === "STAFF" ? "cyan" : "neutral"
                      }
                    >
                      {p.role}
                    </Badge>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#168B8D]/25 bg-[#D4EEEA]/65 p-3.5 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-[#213D37]">Evaluating RETRACE?</p>
              <p className="text-[#546D67]">
                Inspect synthetic Nova Campus matching, trails, and agents without signing in.
              </p>
            </div>
            <Link href="/demo">
              <Button type="button" variant="secondary" size="sm">
                Explore RETRACE Demo
              </Button>
            </Link>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-white bg-white/75 p-3.5 text-xs text-[#546D67]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>
              New accounts always start with the <strong>USER</strong> role in PostgreSQL{" "}
              <code>profiles</code>. Staff and Admin privileges cannot be self-assigned.
            </span>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}

export default function SignInPage() {
  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />
      <React.Suspense
        fallback={
          <div className="flex flex-1 items-center justify-center text-sm text-[#546D67]">
            Loading sign-in…
          </div>
        }
      >
        <SignInContent />
      </React.Suspense>
      <Footer />
    </div>
  );
}
