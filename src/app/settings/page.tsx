"use client";

import Link from "next/link";
import { HelpCircle, Lock, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { SupabaseConnectivityDiagnostic } from "@/components/supabase/connectivity-diagnostic";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function SettingsPage() {
  const { user, authMode } = useAuth();

  return (
    <AppShell
      title="Profile & Settings"
      subtitle="Verified account identity, live Supabase diagnostics, and privacy controls."
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Authenticated Account</CardTitle>
            <CardDescription>
              User profiles are persisted in PostgreSQL (<code>public.profiles</code>) with default role{" "}
              <code>user</code>.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5">
                <p className="text-xs font-medium text-[#546D67]">Full Name</p>
                <p className="mt-1 font-semibold text-[#213D37]">{user?.displayName}</p>
              </div>
              <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5">
                <p className="text-xs font-medium text-[#546D67]">Email</p>
                <p className="mt-1 font-semibold text-[#213D37]">{user?.email}</p>
              </div>
              <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5">
                <p className="text-xs font-medium text-[#546D67]">Authoritative Role</p>
                <Badge className="mt-1.5" variant="cyan">
                  {user?.role}
                </Badge>
              </div>
              <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5">
                <p className="text-xs font-medium text-[#546D67]">Supabase User ID</p>
                <p className="mt-1 truncate font-mono text-xs font-semibold text-[#213D37]">
                  {user?.uid}
                </p>
              </div>
            </div>

            <Alert tone="info" title={`Auth Mode: ${authMode}`}>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                Role elevation is enforced by PostgreSQL Row Level Security and trigger guards.
              </span>
            </Alert>

            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/how-it-works">
                <Button variant="outline" size="sm">
                  <HelpCircle className="h-4 w-4" aria-hidden="true" />
                  How RETRACE Works
                </Button>
              </Link>
              <Link href="/privacy">
                <Button variant="outline" size="sm">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Privacy &amp; Safety
                </Button>
              </Link>
            </div>
          </CardContent>
        </Card>

        <SupabaseConnectivityDiagnostic />
      </div>
    </AppShell>
  );
}
