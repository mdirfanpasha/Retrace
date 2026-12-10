"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, PackageCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatTimestamp } from "@/lib/utils";
import type { RecoveryRecord } from "@/types/domain";

export default function StaffRecoveryPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  const { data } = useQuery<{ recoveries: RecoveryRecord[] }>({
    queryKey: ["staff-recovery-mgmt", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/recovery", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function confirmHandover(recoveryId: string) {
    setMsg(null);
    setErr(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/recovery/handover", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          recoveryId,
          handoverNotes: "Verified claimant ID checked at desk; item handed over.",
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Handover failed");
      setMsg(`Handover confirmed for ${recoveryId}. Case officially closed.`);
      await qc.invalidateQueries();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Handover failed");
    }
  }

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Recovery Desk"
      subtitle="Confirm physical handovers and close verified recovery cases."
    >
      <div className="space-y-4">
        {msg && <Alert tone="success">{msg}</Alert>}
        {err && <Alert tone="danger">{err}</Alert>}

        {!data?.recoveries.length ? (
          <EmptyState
            icon={<PackageCheck className="h-6 w-6" aria-hidden="true" />}
            title="No pending handovers"
            description="Approve a verified claim under Ownership Verification Review to create a collection record."
          />
        ) : (
          data.recoveries.map((r) => (
            <Card key={r.recoveryId}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#087578]">{r.recoveryId}</p>
                  <CardTitle className="mt-1">
                    Case {r.caseId} · Claimant {r.verifiedClaimantId}
                  </CardTitle>
                  <CardDescription>Collection Desk: {r.collectionLocation}</CardDescription>
                </div>
                <Badge variant={r.handoverConfirmed ? "emerald" : "amber"}>
                  {r.handoverConfirmed ? "Closed & Handed Over" : "Awaiting Handover"}
                </Badge>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#546D67]">
                <span>Approved by: {r.staffApproverId}</span>
                {r.handoverConfirmed ? (
                  <span className="flex items-center gap-1 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    Completed {r.completionTimestamp ? formatTimestamp(r.completionTimestamp) : ""}
                  </span>
                ) : (
                  <Button size="sm" onClick={() => void confirmHandover(r.recoveryId)}>
                    <PackageCheck className="h-4 w-4" aria-hidden="true" />
                    Confirm Handover &amp; Close Case
                  </Button>
                )}
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
