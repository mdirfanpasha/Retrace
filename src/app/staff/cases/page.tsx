"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/loading-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatTimestamp } from "@/lib/utils";
import type { CaseRecord } from "@/types/domain";

export default function StaffCasesPage() {
  const { user, getAuthHeaders } = useAuth();

  const { data, isLoading } = useQuery<{ cases: CaseRecord[] }>({
    queryKey: ["staff-all-cases", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/dashboard", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="All Cases"
      subtitle="Full institutional case queue across Nova Campus."
    >
      <div className="space-y-3">
        {isLoading ? (
          <LoadingState label="Loading institutional cases…" cards={2} />
        ) : (
          (data?.cases ?? []).map((c) => (
            <Card key={c.caseId}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="space-y-0.5">
                  <p className="font-mono text-xs font-semibold text-[#087578]">{c.caseId}</p>
                  <p className="text-sm font-semibold text-[#213D37]">
                    Lost Report: {c.lostReportId} · Stage: {c.workflowStage.replaceAll("_", " ")}
                  </p>
                  <p className="text-xs text-[#546D67]">
                    Owner: {c.ownerId} · Updated: {formatTimestamp(c.updatedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={c.status} />
                  <Link href={`/investigations/${c.caseId}`}>
                    <Button variant="secondary" size="sm">
                      Inspect
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
