"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Camera, CheckCircle2, FileSearch, Film, RotateCcw, Shield } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { CaseRecord, RecoveryRecord, VerificationSession } from "@/types/domain";

export default function StaffDashboardPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [resetMsg, setResetMsg] = React.useState<string | null>(null);
  const [resetting, setResetting] = React.useState(false);

  const { data: dash } = useQuery<{ cases: CaseRecord[]; cameraCount: number }>({
    queryKey: ["staff-dash", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/dashboard", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
    enabled: Boolean(user),
  });

  const { data: vers } = useQuery<{ verifications: VerificationSession[] }>({
    queryKey: ["staff-vers", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/verification", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  const { data: recs } = useQuery<{ recoveries: RecoveryRecord[] }>({
    queryKey: ["staff-recs", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/recovery", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function handleResetDemo() {
    setResetting(true);
    setResetMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/demo/reset", { method: "POST", headers });
      const json = (await res.json()) as {
        message?: string;
        lostCount?: number;
        foundCount?: number;
        cameraCount?: number;
        matchCount?: number;
      };
      if (!res.ok) throw new Error("Reset failed");
      setResetMsg(
        `${json.message} (${json.lostCount} lost, ${json.foundCount} found, ${json.cameraCount} cameras, ${json.matchCount} evaluated matches)`
      );
      await qc.invalidateQueries();
    } catch {
      setResetMsg("Failed to reset Nova Campus demo data.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Staff Operations"
      subtitle="Authorised institutional case oversight, camera search, verification, and handover approval."
    >
      <div className="space-y-6">
        {resetMsg && (
          <Alert tone="info" title="Nova Campus Demo Reset">
            {resetMsg}
          </Alert>
        )}

        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#D4EEEA] text-[#087578]">
                <Shield className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#213D37]">
                  Nova Campus Demonstration Controls
                </p>
                <p className="text-xs text-[#546D67]">
                  Restore the initial 3 lost reports, 4 found reports (with decoys), and 5 synthetic
                  cameras.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              disabled={resetting}
              onClick={() => void handleResetDemo()}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {resetting ? "Resetting…" : "RESET DEMO DATA"}
            </Button>
          </div>
        </Card>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader>
              <CardDescription>Institutional Cases</CardDescription>
              <CardTitle className="text-3xl font-bold text-[#213D37]">
                {dash?.cases.length ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link href="/staff/cases">
                <Button variant="secondary" size="sm" className="w-full">
                  <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                  All Cases
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>Verification Sessions</CardDescription>
              <CardTitle className="text-3xl font-bold text-[#213D37]">
                {vers?.verifications.length ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link href="/staff/verification">
                <Button variant="secondary" size="sm" className="w-full">
                  Review Ownership
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>Authorised Cameras</CardDescription>
              <CardTitle className="text-3xl font-bold text-[#213D37]">
                {dash?.cameraCount ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link href="/staff/cameras">
                <Button variant="secondary" size="sm" className="w-full">
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Camera Registry
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardDescription>Recovery Records</CardDescription>
              <CardTitle className="text-3xl font-bold text-[#213D37]">
                {recs?.recoveries.length ?? 0}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <Link href="/staff/recovery">
                <Button variant="secondary" size="sm" className="w-full">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Manage Handovers
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Camera Search &amp; Audit Shortcuts</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-3">
            <Link href="/staff/footage">
              <Button>
                <Film className="h-4 w-4" aria-hidden="true" />
                Camera Search &amp; Footage
              </Button>
            </Link>
            <Link href="/staff/agents">
              <Button variant="secondary">
                <Bot className="h-4 w-4" aria-hidden="true" />
                Live 6-Agent Monitor
              </Button>
            </Link>
            <Link href="/staff/candidates">
              <Button variant="secondary">Candidate Match Review</Button>
            </Link>
            <Link href="/staff/audit">
              <Button variant="outline">Audit History</Button>
            </Link>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
