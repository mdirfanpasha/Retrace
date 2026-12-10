"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PackageSearch, PlusCircle, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ItemCard } from "@/components/ui/item-card";
import { LoadingState } from "@/components/ui/loading-state";
import { subscribeToUserLostReports } from "@/lib/supabase/realtime";
import type { LostReport } from "@/types/domain";

export default function MyLostReportsPage() {
  const { user, authMode, getAuthHeaders } = useAuth();

  const { data, isLoading, error, refetch } = useQuery<{ reports: LostReport[] }>({
    queryKey: ["my-lost-reports", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/reports/lost", { headers, cache: "no-store" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error || "Failed to load lost reports");
      }
      return res.json();
    },
    enabled: Boolean(user),
  });

  React.useEffect(() => {
    if (authMode !== "supabase" || !user?.uid) return;
    return subscribeToUserLostReports(user.uid, () => {
      void refetch();
    });
  }, [authMode, user?.uid, refetch]);

  const reports = data?.reports ?? [];
  const combinedError =
    error instanceof Error ? error.message : error ? "Unable to load reports." : null;

  return (
    <AppShell
      title="My Reports"
      subtitle="Track missing items you reported and review recovery progress."
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-full bg-white/75 p-1 border border-white shadow-xs">
            <Link
              href="/my-lost-reports"
              className="rounded-full bg-[#168B8D] px-4 py-1.5 text-xs font-semibold text-white shadow-xs"
            >
              Lost Items
            </Link>
            <Link
              href="/my-found-reports"
              className="rounded-full px-4 py-1.5 text-xs font-medium text-[#546D67] hover:text-[#213D37]"
            >
              Found Items
            </Link>
          </div>

          <Link href="/report-lost">
            <Button size="sm">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Report Lost Item
            </Button>
          </Link>
        </div>

        {combinedError && (
          <Alert tone="danger" title="Database Sync Issue">
            <div className="flex items-center justify-between gap-3">
              <span>{combinedError}</span>
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {isLoading ? (
          <LoadingState label="Loading your lost item reports…" cards={2} />
        ) : !reports.length ? (
          <EmptyState
            icon={<PackageSearch className="h-6 w-6" aria-hidden="true" />}
            title="No lost reports yet"
            description="When you submit a lost item report, it is saved in Supabase PostgreSQL and scanned for matches."
            action={
              <Link href="/report-lost">
                <Button size="sm">
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Report Lost Item
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {reports.map((r) => (
              <ItemCard
                key={r.reportId}
                idLabel={r.caseId}
                title={r.publicAttributes.itemName}
                category={r.category}
                location={r.lastSeenLocation.label}
                timestamp={r.lastSeenTimestamp}
                description={r.description}
                status={r.status}
                thumbnailUrl={r.thumbnailUrl}
                href={`/investigations/${r.caseId}`}
                actionLabel="View Progress"
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
