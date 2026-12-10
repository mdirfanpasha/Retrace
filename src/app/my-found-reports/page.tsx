"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { HandHeart, PlusCircle, RefreshCw } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ItemCard } from "@/components/ui/item-card";
import { LoadingState } from "@/components/ui/loading-state";
import { subscribeToUserFoundReports } from "@/lib/supabase/realtime";
import type { FoundReport } from "@/types/domain";

export default function MyFoundReportsPage() {
  const { user, authMode, getAuthHeaders } = useAuth();

  const { data, isLoading, error, refetch } = useQuery<{ reports: FoundReport[] }>({
    queryKey: ["my-found-reports", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/reports/found?mine=true", { headers, cache: "no-store" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error || "Failed to load found reports");
      }
      return res.json();
    },
    enabled: Boolean(user),
  });

  React.useEffect(() => {
    if (authMode !== "supabase" || !user?.uid) return;
    return subscribeToUserFoundReports(user.uid, () => {
      void refetch();
    });
  }, [authMode, user?.uid, refetch]);

  const reports = data?.reports ?? [];
  const combinedError =
    error instanceof Error ? error.message : error ? "Unable to load reports." : null;

  return (
    <AppShell
      title="My Found Reports"
      subtitle="Found belongings you registered with privacy-protected custody details."
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-full bg-white/75 p-1 border border-white shadow-xs">
            <Link
              href="/my-lost-reports"
              className="rounded-full px-4 py-1.5 text-xs font-medium text-[#546D67] hover:text-[#213D37]"
            >
              Lost Items
            </Link>
            <Link
              href="/my-found-reports"
              className="rounded-full bg-[#168B8D] px-4 py-1.5 text-xs font-semibold text-white shadow-xs"
            >
              Found Items
            </Link>
          </div>

          <Link href="/report-found">
            <Button size="sm">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              Report Found Item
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
          <LoadingState label="Loading your found item reports…" cards={2} />
        ) : !reports.length ? (
          <EmptyState
            icon={<HandHeart className="h-6 w-6" aria-hidden="true" />}
            title="No found reports submitted yet"
            description="Thank you for helping return lost belongings. Any item you log here persists in Supabase PostgreSQL."
            action={
              <Link href="/report-found">
                <Button size="sm">
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  Report Found Item
                </Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {reports.map((r) => (
              <ItemCard
                key={r.reportId}
                idLabel={r.reportId}
                title={r.publicAttributes.itemName}
                category={r.category}
                location={r.foundLocation.label}
                timestamp={r.foundTimestamp}
                description={r.description}
                status={r.status}
                thumbnailUrl={r.thumbnailUrl}
                extraNote={`Safe custody: ${r.storageLocationPrivate}`}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
