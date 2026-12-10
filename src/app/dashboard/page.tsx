"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  FolderSearch,
  Image as ImageIcon,
  PackageCheck,
  PlusCircle,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { subscribeToUserCases, subscribeToUserNotifications } from "@/lib/supabase/realtime";
import { formatTimestamp } from "@/lib/utils";
import type { CandidateMatch, CaseRecord, CaseStatus, NotificationItem } from "@/types/domain";

interface DashboardSummary {
  cases: CaseRecord[];
  matches: CandidateMatch[];
  notifications: NotificationItem[];
  lostCount: number;
  foundCount: number;
  activeReportsCount?: number;
  recoveredCount?: number;
  recentActivity?: Array<{
    id: string;
    caseId?: string;
    itemName: string;
    type: "Lost" | "Found";
    date: string;
    status: CaseStatus;
    thumbnailUrl?: string;
    href: string;
  }>;
  potentialMatchCards?: Array<{
    matchId: string;
    caseId: string;
    itemName: string;
    thumbnailUrl?: string;
    evidenceSummary: string;
    status: CaseStatus;
  }>;
  adminPrivilegesActive?: boolean;
}

export default function DashboardPage() {
  const { getAuthHeaders, user, authMode } = useAuth();

  const { data, isLoading, error, refetch } = useQuery<DashboardSummary>({
    queryKey: ["dashboard-summary", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/dashboard", { headers, cache: "no-store" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(json.error || "Failed to load dashboard data");
      }
      return res.json();
    },
    enabled: Boolean(user),
  });

  React.useEffect(() => {
    if (authMode !== "supabase" || !user?.uid) return;
    const unsubCases = subscribeToUserCases(user.uid, () => {
      void refetch();
    });
    const unsubNotifs = subscribeToUserNotifications(user.uid, () => {
      void refetch();
    });
    return () => {
      unsubCases();
      unsubNotifs();
    };
  }, [authMode, user?.uid, refetch]);

  const activeCount = data?.activeReportsCount ?? data?.lostCount ?? 0;
  const possibleMatchCount =
    data?.matches.filter((m) => m.status !== "REJECTED").length ?? 0;
  const recoveredCount = data?.recoveredCount ?? 0;

  return (
    <AppShell title="Dashboard" welcomeHeading>
      <div className="space-y-6">
        {error && (
          <Alert tone="danger" title="Dashboard Sync">
            <div className="flex items-center justify-between gap-3">
              <span>
                {error instanceof Error ? error.message : "Could not load your latest reports right now."}
              </span>
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {authMode === "supabase" && data?.adminPrivilegesActive === false && (
          <Alert tone="warning" title="Supabase RLS Mode Active (Secret Key Unconfigured)">
            Your profile and personal lost/found reports persist directly in Supabase PostgreSQL
            and Storage under Row Level Security. Server-privileged cross-user matching and staff
            approval require <code>SUPABASE_SECRET_KEY</code>.{" "}
            <Link href="/settings" className="font-semibold underline">
              Run Supabase Connectivity Check →
            </Link>
          </Alert>
        )}

        {/* Row 1: Two-Column Balanced Card Layout — Card 1 (Quick Actions) + Card 2 (Recovery Overview) */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* CARD 1 — Quick Actions */}
          <Card className="lg:col-span-7">
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#087578]">
                Quick Actions
              </p>
              <CardTitle>What would you like to do?</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col justify-between rounded-[20px] bg-gradient-to-br from-[#D4EEEA] to-white/90 p-5 border border-white">
                <div className="space-y-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#168B8D] text-white shadow-xs">
                    <Search className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#087578]">
                    Report Lost
                  </p>
                  <p className="text-sm font-medium text-[#213D37]">
                    I lost something. Help me find it.
                  </p>
                </div>
                <Link href="/report-lost" className="mt-4">
                  <Button className="w-full">
                    <PlusCircle className="h-4 w-4" aria-hidden="true" />
                    Report Lost Item
                  </Button>
                </Link>
              </div>

              <div className="flex flex-col justify-between rounded-[20px] bg-gradient-to-br from-[#E4E7F5] to-white/90 p-5 border border-white">
                <div className="space-y-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#5F6CD8] text-white shadow-xs">
                    <PackageCheck className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-indigo-800">
                    Report Found
                  </p>
                  <p className="text-sm font-medium text-[#213D37]">
                    I found something. Help return it.
                  </p>
                </div>
                <Link href="/report-found" className="mt-4">
                  <Button variant="secondary" className="w-full">
                    Report Found Item
                  </Button>
                </Link>
              </div>
            </CardContent>
          </Card>

          {/* CARD 2 — Recovery Overview */}
          <Card className="lg:col-span-5">
            <CardHeader>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#087578]">
                Summary
              </p>
              <CardTitle>Your recovery overview</CardTitle>
              <CardDescription>Live status across your lost and found activity.</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <LoadingState cards={1} label="Loading your recovery overview…" />
              ) : !data?.lostCount && !data?.foundCount ? (
                <div className="rounded-2xl bg-white/75 p-5 text-center border border-white">
                  <p className="text-sm font-medium text-[#213D37]">No reports yet</p>
                  <p className="mt-1 text-xs text-[#546D67]">
                    Submit a lost or found item to begin automatic matching.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl bg-white/85 p-4 text-center border border-white">
                    <p className="text-2xl font-bold text-[#213D37]">{activeCount}</p>
                    <p className="mt-1 text-[11px] font-medium text-[#546D67]">Active Reports</p>
                  </div>
                  <div className="rounded-2xl bg-[#D4EEEA]/70 p-4 text-center border border-white">
                    <p className="text-2xl font-bold text-[#087578]">{possibleMatchCount}</p>
                    <p className="mt-1 text-[11px] font-medium text-[#087578]">Possible Matches</p>
                  </div>
                  <div className="rounded-2xl bg-emerald-50/90 p-4 text-center border border-white">
                    <p className="text-2xl font-bold text-emerald-700">{recoveredCount}</p>
                    <p className="mt-1 text-[11px] font-medium text-emerald-800">
                      Successfully Recovered
                    </p>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Row 2: Card 3 (Recent Activity) + Card 4 (Potential Matches) */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* CARD 3 — My Recent Reports */}
          <Card className="lg:col-span-7">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Recent Activity</CardTitle>
                <CardDescription>Your latest lost and found submissions.</CardDescription>
              </div>
              <Link
                href="/my-lost-reports"
                className="text-xs font-semibold text-[#087578] hover:underline"
              >
                View all
              </Link>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <LoadingState cards={2} label="Loading recent reports…" />
              ) : !data?.recentActivity?.length ? (
                <EmptyState
                  icon={<FolderSearch className="h-6 w-6" aria-hidden="true" />}
                  title="No reports submitted yet"
                  description="When you report a lost or found item, it will appear here with live matching status."
                  action={
                    <Link href="/report-lost">
                      <Button size="sm">Report Lost Item</Button>
                    </Link>
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#168B8D]/15 text-[#546D67]">
                        <th className="pb-2.5 font-semibold">Item</th>
                        <th className="pb-2.5 font-semibold">Type</th>
                        <th className="pb-2.5 font-semibold hidden sm:table-cell">Date</th>
                        <th className="pb-2.5 font-semibold">Status</th>
                        <th className="pb-2.5 text-right font-semibold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#168B8D]/10">
                      {data.recentActivity.map((item) => (
                        <tr key={item.id} className="hover:bg-white/50 transition-colors">
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2.5">
                              {item.thumbnailUrl ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={item.thumbnailUrl}
                                  alt={item.itemName}
                                  className="h-9 w-9 shrink-0 rounded-xl object-cover border border-white"
                                />
                              ) : (
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#D4EEEA] text-[#087578]">
                                  <ImageIcon className="h-4 w-4" aria-hidden="true" />
                                </span>
                              )}
                              <span className="font-semibold text-[#213D37] line-clamp-1">
                                {item.itemName}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <Badge variant={item.type === "Lost" ? "cyan" : "emerald"}>
                              {item.type}
                            </Badge>
                          </td>
                          <td className="py-3 pr-3 text-[#546D67] hidden sm:table-cell whitespace-nowrap">
                            {formatTimestamp(item.date)}
                          </td>
                          <td className="py-3 pr-3">
                            <StatusBadge status={item.status} />
                          </td>
                          <td className="py-3 text-right">
                            <Link
                              href={item.href}
                              className="inline-flex items-center gap-1 font-semibold text-[#087578] hover:underline"
                            >
                              Open
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* CARD 4 — Potential Matches */}
          <Card className="lg:col-span-5">
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle>Potential Matches</CardTitle>
                <CardDescription>Items that resemble what you lost.</CardDescription>
              </div>
              <Link
                href="/matches"
                className="text-xs font-semibold text-[#087578] hover:underline"
              >
                View all
              </Link>
            </CardHeader>
            <CardContent className="space-y-3">
              {isLoading ? (
                <LoadingState cards={1} label="Checking candidate matches…" />
              ) : !data?.potentialMatchCards?.length ? (
                <EmptyState
                  icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
                  title="No matches yet"
                  description="We automatically notify you whenever a newly found item resembles yours."
                />
              ) : (
                data.potentialMatchCards.map((m) => (
                  <div
                    key={m.matchId}
                    className="flex items-start justify-between gap-3 rounded-2xl bg-white/85 p-3.5 border border-white transition-all hover:shadow-sm"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {m.thumbnailUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={m.thumbnailUrl}
                          alt={m.itemName}
                          className="h-12 w-12 shrink-0 rounded-xl object-cover border border-white"
                        />
                      ) : (
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#D4EEEA] text-[#087578]">
                          <Sparkles className="h-5 w-5" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <p className="truncate text-sm font-semibold text-[#213D37]">
                          {m.itemName}
                        </p>
                        <p className="line-clamp-2 text-xs text-[#546D67]">{m.evidenceSummary}</p>
                        <StatusBadge status={m.status} />
                      </div>
                    </div>
                    <Link
                      href={`/investigations/${m.caseId}`}
                      className="shrink-0 text-xs font-semibold text-[#087578] hover:underline pt-1"
                    >
                      View Details
                    </Link>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        {/* CARD 5 — Helpful Promotional Banner */}
        <div className="relative overflow-hidden rounded-[24px] bg-gradient-to-r from-[#168B8D] via-[#269B9C] to-[#7484DC] p-6 sm:p-8 text-white shadow-lg shadow-[#168B8D]/20">
          <div className="relative z-10 flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-xl space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Continuous Smart Matching</span>
              </div>
              <h2 className="text-xl font-bold text-white sm:text-2xl">
                Your next recovery could be one step away.
              </h2>
              <p className="text-sm text-white/90">
                RETRACE continuously connects new found-item reports with existing lost reports.
              </p>
              <div className="pt-2">
                <Link href="/matches">
                  <Button variant="secondary" size="lg">
                    View My Searches
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Link>
              </div>
            </div>

            {/* Clean 3D-style Object & Trail SVG Illustration */}
            <svg
              viewBox="0 0 180 120"
              className="h-28 w-44 shrink-0 opacity-95"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="bagGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#D4EEEA" stopOpacity="0.85" />
                </linearGradient>
              </defs>
              <rect x="20" y="24" width="140" height="76" rx="20" fill="rgba(255,255,255,0.16)" />
              <path
                d="M42 78 C72 48, 108 86, 138 46"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="3"
                strokeDasharray="5 5"
                strokeLinecap="round"
              />
              <rect x="64" y="34" width="52" height="54" rx="14" fill="url(#bagGrad)" />
              <path
                d="M78 34 V28 A12 12 0 0 1 102 28 V34"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="3.5"
              />
              <circle cx="90" cy="61" r="9" fill="#168B8D" />
              <path
                d="M86 61 l3 3 l5 -5"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="42" cy="78" r="5" fill="#FFFFFF" />
              <circle cx="138" cy="46" r="6" fill="#A7F3D0" />
            </svg>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
