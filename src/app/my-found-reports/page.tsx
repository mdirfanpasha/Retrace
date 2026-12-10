"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { HandHeart, PlusCircle, RefreshCw, Search } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ItemCard } from "@/components/ui/item-card";
import { LoadingState } from "@/components/ui/loading-state";
import { subscribeToUserFoundReports } from "@/lib/supabase/realtime";
import type { FoundReport } from "@/types/domain";

export default function MyFoundReportsPage() {
  const { user, authMode, getAuthHeaders } = useAuth();
  const [searchText, setSearchText] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");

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

  const reports = React.useMemo(() => {
    const raw = data?.reports ?? [];
    const q = searchText.trim().toLowerCase();
    return raw.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.publicAttributes.itemName.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.foundLocation.label.toLowerCase().includes(q) ||
        r.reportId.toLowerCase().includes(q)
      );
    });
  }, [data?.reports, searchText, statusFilter]);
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

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#657C76]"
              aria-hidden="true"
            />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search found reports by item, category, or location…"
              aria-label="Search found reports"
              className="pl-9"
            />
          </div>
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="Filter found reports by status"
          >
            {[
              { id: "ALL", label: "All" },
              { id: "PENDING", label: "Active" },
              { id: "POTENTIAL_MATCH", label: "Matched" },
              { id: "RECOVERED", label: "Recovered" },
            ].map((f) => (
              <Button
                key={f.id}
                type="button"
                size="sm"
                variant={statusFilter === f.id ? "default" : "secondary"}
                onClick={() => setStatusFilter(f.id)}
              >
                {f.label}
              </Button>
            ))}
          </div>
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
