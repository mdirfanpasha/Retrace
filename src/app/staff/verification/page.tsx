"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ShieldCheck, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingState } from "@/components/ui/loading-state";
import type { VerificationSession } from "@/types/domain";

export default function StaffVerificationReviewPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [desk, setDesk] = React.useState("Nova Campus Security Desk — Main Lobby");
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  const { data, isLoading } = useQuery<{ verifications: VerificationSession[] }>({
    queryKey: ["staff-verification-list", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/verification", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function decide(v: VerificationSession, approved: boolean) {
    setMsg(null);
    setErr(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/recovery/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          caseId: v.caseId,
          matchId: v.matchId,
          approved,
          collectionLocation: desk,
        }),
      });
      const json = (await res.json()) as { recovery?: { recoveryId: string }; error?: string };
      if (!res.ok) throw new Error(json.error || "Decision failed");
      setMsg(
        approved
          ? `Recovery authorised (${json.recovery?.recoveryId}) at ${desk}.`
          : `Claim rejected for case ${v.caseId}.`
      );
      await qc.invalidateQueries();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Action failed");
    }
  }

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Ownership Verification Review"
      subtitle="Review claimant verification answers and authorise or decline item recovery."
    >
      <div className="space-y-4">
        {msg && <Alert tone="success">{msg}</Alert>}
        {err && <Alert tone="danger">{err}</Alert>}

        <Card>
          <CardContent className="p-5">
            <Label htmlFor="desk">Default Collection Desk Location for Approvals</Label>
            <Input id="desk" value={desk} onChange={(e) => setDesk(e.target.value)} />
          </CardContent>
        </Card>

        {isLoading ? (
          <LoadingState label="Loading verification sessions…" cards={2} />
        ) : !data?.verifications.length ? (
          <EmptyState
            icon={<ShieldCheck className="h-6 w-6" aria-hidden="true" />}
            title="No verification sessions yet"
            description="When a claimant completes private ownership questions on a case, their session appears here for staff review."
          />
        ) : (
          data.verifications.map((v) => (
            <Card key={v.verificationId}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#087578]">
                    {v.verificationId}
                  </p>
                  <CardTitle className="mt-1">
                    Case {v.caseId} · Claimant {v.claimantId}
                  </CardTitle>
                  <CardDescription>
                    Attempts: {v.attempts}/{v.maxAttempts}
                  </CardDescription>
                </div>
                <Badge
                  variant={
                    v.status === "VERIFIED"
                      ? "emerald"
                      : v.status === "VERIFICATION_FAILED"
                        ? "danger"
                        : "amber"
                  }
                >
                  {v.status}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {v.evaluationNotes.map((n, i) => (
                  <p key={i} className="text-[#334B46]">
                    • {n}
                  </p>
                ))}
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button size="sm" onClick={() => void decide(v, true)}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Approve Recovery
                  </Button>
                  <Button variant="danger" size="sm" onClick={() => void decide(v, false)}>
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Reject Claim
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
