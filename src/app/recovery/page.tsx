"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, PackageCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { formatTimestamp } from "@/lib/utils";
import type { RecoveryRecord } from "@/types/domain";

export default function RecoveryStatusPage() {
  const { user, getAuthHeaders } = useAuth();

  const { data, isLoading } = useQuery<{ recoveries: RecoveryRecord[] }>({
    queryKey: ["my-recoveries", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/recovery", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Failed to fetch recovery records");
      return res.json();
    },
    enabled: Boolean(user),
  });

  return (
    <AppShell
      title="Recovery Status"
      subtitle="Track staff-approved collection desks, reference IDs, and completed handovers."
    >
      <div className="mx-auto max-w-4xl space-y-4">
        {isLoading ? (
          <LoadingState label="Loading recovery records…" cards={2} />
        ) : !data?.recoveries.length ? (
          <EmptyState
            icon={<PackageCheck className="h-6 w-6" aria-hidden="true" />}
            title="No scheduled recoveries yet"
            description="Complete ownership verification on a matched case to schedule collection with campus staff."
            action={
              <Link href="/matches">
                <Button size="sm">View Potential Matches</Button>
              </Link>
            }
          />
        ) : (
          data.recoveries.map((r) => (
            <Card key={r.recoveryId}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#087578]">{r.recoveryId}</p>
                  <CardTitle className="mt-1">Case {r.caseId}</CardTitle>
                  <CardDescription>Collection Desk: {r.collectionLocation}</CardDescription>
                </div>
                <Badge variant={r.handoverConfirmed ? "emerald" : "amber"}>
                  {r.handoverConfirmed ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Handover Completed
                    </>
                  ) : (
                    <>
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Ready for Collection
                    </>
                  )}
                </Badge>
              </CardHeader>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 text-xs text-[#546D67]">
                <div className="space-y-0.5">
                  {r.scheduledCollectionTime && (
                    <p>Scheduled: {formatTimestamp(r.scheduledCollectionTime)}</p>
                  )}
                  {r.completionTimestamp && (
                    <p className="font-medium text-emerald-700">
                      Completed: {formatTimestamp(r.completionTimestamp)}
                    </p>
                  )}
                </div>
                <Link href={`/investigations/${r.caseId}`}>
                  <Button variant="secondary" size="sm">
                    Open Case Details
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
