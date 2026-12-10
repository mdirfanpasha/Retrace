"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { PackageSearch, PlusCircle, RefreshCw, Search, XCircle } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { ItemCard } from "@/components/ui/item-card";
import { LoadingState } from "@/components/ui/loading-state";
import { subscribeToUserLostReports } from "@/lib/supabase/realtime";
import type { LostReport } from "@/types/domain";

export default function MyLostReportsPage() {
  const { user, authMode, getAuthHeaders } = useAuth();
  const [searchText, setSearchText] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [withdrawingId, setWithdrawingId] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);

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

  const reports = React.useMemo(() => {
    const raw = data?.reports ?? [];
    const q = searchText.trim().toLowerCase();
    return raw.filter((r) => {
      if (statusFilter !== "ALL" && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.publicAttributes.itemName.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.lastSeenLocation.label.toLowerCase().includes(q) ||
        r.caseId.toLowerCase().includes(q)
      );
    });
  }, [data?.reports, searchText, statusFilter]);

  async function handleWithdraw(reportId: string) {
    setActionError(null);
    setWithdrawingId(reportId);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/reports/lost/${reportId}`, {
        method: "DELETE",
        headers,
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || "Unable to withdraw report.");
      await refetch();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Failed to withdraw report.");
    } finally {
      setWithdrawingId(null);
    }
  }

  const combinedError =
    actionError ||
    (error instanceof Error ? error.message : error ? "Unable to load reports." : null);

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

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#657C76]"
              aria-hidden="true"
            />
            <Input
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search by item name, category, location, or case ID…"
              aria-label="Search lost reports"
              className="pl-9"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
            {[
              { id: "ALL", label: "All" },
              { id: "PENDING", label: "Searching" },
              { id: "POTENTIAL_MATCH", label: "Potential Match" },
              { id: "RECOVERED", label: "Recovered" },
              { id: "CLOSED", label: "Closed" },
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
              <div key={r.reportId} className="space-y-2">
                <ItemCard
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
                {r.status !== "RECOVERED" && r.status !== "CLOSED" && (
                  <div className="flex justify-end px-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={withdrawingId === r.reportId}
                      onClick={() => void handleWithdraw(r.reportId)}
                      className="text-xs text-[#657C76] hover:text-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      {withdrawingId === r.reportId ? "Withdrawing…" : "Withdraw Report"}
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
