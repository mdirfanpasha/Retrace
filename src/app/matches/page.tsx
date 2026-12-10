"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Sparkles } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { MatchCard } from "@/components/ui/match-card";
import type { CandidateMatch } from "@/types/domain";

interface EnrichedCandidateMatch extends CandidateMatch {
  lostSummary?: {
    itemName: string;
    category: string;
    primaryColor: string;
    secondaryColor: string;
    lastSeenLabel: string;
    lastSeenTimestamp: string;
    thumbnailUrl?: string;
  } | null;
  foundSummary?: {
    itemName: string;
    category: string;
    primaryColor: string;
    secondaryColor: string;
    distinctiveFeatures: string[];
    foundLocationLabel: string;
    foundTimestamp: string;
    thumbnailUrl?: string;
  } | null;
}

export default function MatchesPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [rerunning, setRerunning] = React.useState(false);
  const isStaffOrAdmin = user?.role === "STAFF" || user?.role === "ADMIN";

  const { data, isLoading, error, refetch } = useQuery<{
    matches: EnrichedCandidateMatch[];
    weights?: Record<string, number>;
  }>({
    queryKey: ["matches-list", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/matches/run", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load candidate matches");
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function handleReevaluateAll() {
    setRerunning(true);
    try {
      const headers = await getAuthHeaders();
      const uniqueLostIds = [...new Set((data?.matches ?? []).map((m) => m.lostReportId))];
      for (const lostReportId of uniqueLostIds) {
        await fetch("/api/v1/matches/run", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify({ lostReportId }),
        });
      }
      await qc.invalidateQueries({ queryKey: ["matches-list", user?.uid] });
    } finally {
      setRerunning(false);
    }
  }

  return (
    <AppShell
      title="Potential Matches"
      subtitle="Candidate items connected to your reports with clear visual clues and differences to verify."
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Alert
            tone="info"
            title={
              isStaffOrAdmin
                ? "Deterministic Ranking Weights (Staff View)"
                : "How RETRACE Compares Items"
            }
            className="flex-1"
          >
            {isStaffOrAdmin
              ? "Image similarity (35%) · Visual & description agreement (25%) · Location compatibility (20%) · Time compatibility (10%) · Distinctive features (10%), minus contradiction penalties."
              : "RETRACE compares photos, colours, distinctive markings, time, and location. Candidate matches require ownership verification before release."}
          </Alert>
          {Boolean(data?.matches.length) && (
            <Button
              variant="secondary"
              size="sm"
              disabled={rerunning}
              onClick={() => void handleReevaluateAll()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${rerunning ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              {rerunning ? "Checking…" : "Re-run Matching"}
            </Button>
          )}
        </div>

        {error && (
          <Alert tone="danger" title="Unable to Load Matches">
            <div className="flex items-center justify-between gap-3">
              <span>{error instanceof Error ? error.message : "Error fetching matches."}</span>
              <Button variant="secondary" size="sm" onClick={() => void refetch()}>
                Retry
              </Button>
            </div>
          </Alert>
        )}

        {isLoading ? (
          <LoadingState label="Checking candidate matches…" cards={2} />
        ) : !data?.matches.length ? (
          <EmptyState
            icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
            title="No candidate matches yet"
            description="When a found item shares visual or location clues with your lost report, it will appear here for review."
            action={
              <Link href="/report-lost">
                <Button size="sm">Report a Lost Item</Button>
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {data.matches.map((m) => (
              <MatchCard
                key={m.matchId}
                match={m}
                lostSummary={m.lostSummary}
                foundSummary={m.foundSummary}
                showTechnicalDetails={isStaffOrAdmin}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
