"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/loading-state";
import { StatusBadge } from "@/components/ui/status-badge";
import type { CandidateMatch } from "@/types/domain";

export default function StaffCandidatesPage() {
  const { user, getAuthHeaders } = useAuth();

  const { data, isLoading } = useQuery<{ matches: CandidateMatch[] }>({
    queryKey: ["staff-candidates", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/matches/run", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Match Review"
      subtitle="Audit ranked lost-to-found candidate pairs, supporting clues, and contradiction rejections."
    >
      <div className="space-y-4">
        {isLoading ? (
          <LoadingState label="Loading candidate pairs…" cards={2} />
        ) : (
          (data?.matches ?? []).map((m) => (
            <Card key={m.matchId}>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#087578]">
                    {m.matchId} · {m.caseId} ↔ {m.foundReportId}
                  </p>
                  <CardTitle className="mt-1 text-base">
                    Score: {m.rankingScore}/100 ({m.rankingLabel})
                  </CardTitle>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={m.status} />
                  <Link href={`/investigations/${m.caseId}`}>
                    <Button variant="secondary" size="sm">
                      Open Case
                    </Button>
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 text-xs">
                <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/75 p-3.5 space-y-1">
                  <Badge variant="emerald" className="mb-1">
                    Supporting
                  </Badge>
                  {m.supportingEvidence.map((s, i) => (
                    <p key={i} className="text-emerald-950">
                      • {s}
                    </p>
                  ))}
                </div>
                <div className="rounded-2xl border border-amber-200/80 bg-amber-50/75 p-3.5 space-y-1">
                  <Badge variant={m.contradictions.length ? "danger" : "neutral"} className="mb-1">
                    Contradictions
                  </Badge>
                  {m.contradictions.length === 0 ? (
                    <p className="text-[#546D67]">None detected</p>
                  ) : (
                    m.contradictions.map((c, i) => (
                      <p key={i} className="text-rose-800">
                        • {c}
                      </p>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
    </AppShell>
  );
}
