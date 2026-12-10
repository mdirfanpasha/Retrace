"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  HardDrive,
  RefreshCw,
} from "lucide-react";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { runSupabaseStorageDiagnostic } from "@/lib/supabase/storage-client";

interface StepResult {
  step: string;
  ok: boolean;
  detail: string;
}

export function SupabaseConnectivityDiagnostic() {
  const { user, supabaseUser, authMode } = useAuth();
  const [running, setRunning] = React.useState(false);
  const [checkedAt, setCheckedAt] = React.useState<string | null>(null);
  const [dbSteps, setDbSteps] = React.useState<StepResult[] | null>(null);
  const [storageResult, setStorageResult] = React.useState<{ ok: boolean; detail: string } | null>(
    null
  );
  const [serverHealth, setServerHealth] = React.useState<{
    supabaseConfigured: boolean;
    supabaseAdminConfigured: boolean;
    persistenceMode: string;
  } | null>(null);

  async function runChecks() {
    setRunning(true);
    const now = new Date().toISOString();
    const steps: StepResult[] = [];

    try {
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        setDbSteps([
          {
            step: "Supabase Browser Client",
            ok: false,
            detail: "NEXT_PUBLIC_SUPABASE_URL or publishable key is not configured.",
          },
        ]);
        setCheckedAt(now);
        return;
      }

      const { data: userData, error: authErr } = await supabase.auth.getUser();
      const { data: claimsData } = await supabase.auth.getClaims();

      steps.push({
        step: "1. Verify Supabase Auth user & JWT claims",
        ok: Boolean(!authErr && userData.user),
        detail: userData.user
          ? `Signed in as ${userData.user.email} (sub=${claimsData?.claims?.sub || userData.user.id})`
          : authErr?.message || "No active Supabase user session.",
      });

      if (userData.user) {
        const { data: prof, error: profErr } = await supabase
          .from("profiles")
          .select("id, full_name, role, updated_at")
          .eq("id", userData.user.id)
          .maybeSingle();

        steps.push({
          step: "2. Read public.profiles under RLS",
          ok: Boolean(!profErr && prof),
          detail: prof
            ? `Loaded profile '${prof.full_name}' (role=${prof.role})`
            : profErr?.message || "Profile row missing.",
        });

        const { error: updErr } = await supabase
          .from("profiles")
          .update({ updated_at: now })
          .eq("id", userData.user.id);

        steps.push({
          step: "3. Update permitted profile timestamp (RLS)",
          ok: !updErr,
          detail: updErr ? updErr.message : `Updated updated_at=${now}`,
        });

        const { error: lostErr } = await supabase.from("lost_reports").select("id").limit(1);

        steps.push({
          step: "4. Query public.lost_reports under RLS",
          ok: !lostErr,
          detail: lostErr ? lostErr.message : "SELECT succeeded under owner RLS policy.",
        });
      }

      const [stRes, healthRes] = await Promise.all([
        runSupabaseStorageDiagnostic(),
        fetch("/api/v1/health", { cache: "no-store" })
          .then((r) => r.json())
          .catch(() => null),
      ]);

      setDbSteps(steps);
      setStorageResult(stRes);
      if (healthRes?.integrations) {
        setServerHealth(healthRes.integrations);
      }
      setCheckedAt(now);
    } finally {
      setRunning(false);
    }
  }

  const dbAllOk = dbSteps !== null && dbSteps.length > 0 && dbSteps.every((s) => s.ok);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-[#087578]" aria-hidden="true" />
            Supabase Auth, PostgreSQL RLS &amp; Storage Diagnostic
          </CardTitle>
          <CardDescription>
            Verifies Supabase Auth session/claims, reads &amp; updates <code>public.profiles</code>,
            queries PostgreSQL under RLS, and tests private <code>item-images</code> Storage
            uploads.
          </CardDescription>
        </div>

        <Button
          size="sm"
          disabled={running || authMode !== "supabase"}
          onClick={() => void runChecks()}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${running ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          {running ? "Testing Supabase…" : "Run Supabase Diagnostic"}
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5">
            <p className="font-medium text-[#546D67]">Supabase Auth Session</p>
            <div className="mt-1.5 flex items-center gap-2">
              <Badge variant={supabaseUser ? "emerald" : "amber"}>
                {supabaseUser ? "Authenticated" : "Inactive"}
              </Badge>
              <span className="truncate text-[#213D37]">
                {supabaseUser?.email || user?.email || "No session"}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5">
            <p className="font-medium text-[#546D67]">PostgreSQL + RLS Status</p>
            <div className="mt-1.5 flex items-center gap-2">
              {dbSteps === null ? (
                <Badge variant="neutral">Not Tested Yet</Badge>
              ) : dbAllOk ? (
                <Badge variant="emerald">Connected (Verified)</Badge>
              ) : (
                <Badge variant="danger">Error / Blocked</Badge>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5">
            <p className="font-medium text-[#546D67]">Supabase Storage Status</p>
            <div className="mt-1.5 flex items-center gap-2">
              {storageResult === null ? (
                <Badge variant="neutral">Not Tested Yet</Badge>
              ) : storageResult.ok ? (
                <Badge variant="emerald">Connected (Verified)</Badge>
              ) : (
                <Badge variant="danger">Error / Blocked</Badge>
              )}
            </div>
          </div>
        </div>

        {authMode !== "supabase" && (
          <Alert tone="warning" title="Supabase Environment Variables Unset">
            Configure <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to connect to Supabase Auth,
            PostgreSQL, Storage, and Realtime.
          </Alert>
        )}

        {dbSteps && checkedAt && (
          <div className="space-y-2 rounded-2xl border border-white bg-white/80 p-4 text-xs">
            <p className="font-semibold text-[#213D37] flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-[#087578]" aria-hidden="true" />
              Supabase Verification Steps ({new Date(checkedAt).toLocaleTimeString()})
            </p>
            {dbSteps.map((s) => (
              <div
                key={s.step}
                className="flex flex-wrap items-start justify-between gap-2 border-t border-[#168B8D]/10 pt-2"
              >
                <span className="font-medium text-[#213D37] flex items-center gap-1.5">
                  {s.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-rose-700" aria-hidden="true" />
                  )}
                  {s.step}
                </span>
                <span className={s.ok ? "text-[#546D67]" : "text-rose-800 font-medium"}>
                  {s.detail}
                </span>
              </div>
            ))}
          </div>
        )}

        {storageResult && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white bg-white/80 p-4 text-xs">
            <span className="font-semibold text-[#213D37] flex items-center gap-1.5">
              <HardDrive className="h-4 w-4 text-[#087578]" aria-hidden="true" />
              Private Storage (<code>item-images</code>) Upload / Signed URL / Delete
            </span>
            <span className={storageResult.ok ? "text-emerald-800" : "text-rose-800 font-medium"}>
              {storageResult.detail}
            </span>
          </div>
        )}

        {serverHealth && (
          <Alert
            tone={serverHealth.supabaseAdminConfigured ? "success" : "warning"}
            title={`Backend Persistence Mode: ${serverHealth.persistenceMode}`}
          >
            {serverHealth.supabaseAdminConfigured
              ? "SUPABASE_SECRET_KEY is configured for server-privileged cross-user matching, notifications, recovery approvals, and audit logging."
              : "Set SUPABASE_SECRET_KEY in server environment variables to enable cross-user candidate matching, notifications, and staff approvals."}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
