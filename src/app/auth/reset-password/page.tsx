"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, KeyRound, Radar } from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError("Supabase client is not configured.");
      return;
    }

    setBusy(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) {
        setError(updateErr.message);
        return;
      }
      setDone(true);
      setTimeout(() => router.push("/dashboard"), 1500);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />
      <main
        id="main-content"
        className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12"
      >
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-[#087578]">
              <Radar className="h-5 w-5" aria-hidden="true" />
              <span className="text-xs font-semibold uppercase tracking-widest">
                Supabase Auth Recovery
              </span>
            </div>
            <h1 className="pt-2 text-2xl font-bold text-[#213D37]">Choose a New Password</h1>
            <CardDescription>
              Update the password for your active Supabase recovery session.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {error && (
              <Alert tone="danger" title="Password Update Failed">
                {error}
              </Alert>
            )}
            {done ? (
              <Alert tone="success" title="Password Updated">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Password saved. Redirecting to your dashboard…</span>
                </div>
              </Alert>
            ) : (
              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <div>
                  <Label htmlFor="newPass">New Password</Label>
                  <Input
                    id="newPass"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                  />
                </div>
                <div>
                  <Label htmlFor="confirmPass">Confirm New Password</Label>
                  <Input
                    id="confirmPass"
                    type="password"
                    required
                    minLength={8}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    placeholder="Re-enter new password"
                  />
                </div>
                <Button type="submit" size="lg" className="w-full" disabled={busy}>
                  <KeyRound className="h-4 w-4" aria-hidden="true" />
                  {busy ? "Updating Password…" : "Save New Password"}
                </Button>
              </form>
            )}

            <div className="pt-2 text-center">
              <Link href="/sign-in" className="text-xs font-medium text-[#087578] hover:underline">
                Back to Sign In
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
      <Footer />
    </div>
  );
}
