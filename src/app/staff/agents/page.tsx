"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Bot, Clock, RefreshCw, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LoadingState } from "@/components/ui/loading-state";
import { subscribeToAgentRuns } from "@/lib/supabase/realtime";
import { formatTimestamp } from "@/lib/utils";
import type { AgentId, AgentRunRecord } from "@/types/domain";

const AGENT_DIRECTORY: {
  agentId: AgentId;
  title: string;
  responsibility: string;
}[] = [
  {
    agentId: "AGENT_1_INTAKE",
    title: "Intake Agent",
    responsibility:
      "Validates lost/found submissions, normalizes text, detects missing details, and isolates private clues.",
  },
  {
    agentId: "AGENT_2_VISUAL_INTELLIGENCE",
    title: "Visual Intelligence Agent",
    responsibility:
      "Extracts structured visual descriptors via Gemini + image quality & 64-D/multimodal embeddings.",
  },
  {
    agentId: "AGENT_3_MATCHING",
    title: "Matching Agent",
    responsibility:
      "Computes deterministic 35/25/20/10/10 candidate rankings, contradiction penalties, and match explanations.",
  },
  {
    agentId: "AGENT_4_INVESTIGATION",
    title: "Investigation Agent",
    responsibility:
      "Queries authorised institution cameras/recordings, runs video worker when active, and validates trail speed/time bounds.",
  },
  {
    agentId: "AGENT_5_OWNERSHIP_VERIFICATION",
    title: "Ownership Verification Agent",
    responsibility:
      "Drafts non-leaking verification questions and evaluates answers against protected evidence.",
  },
  {
    agentId: "AGENT_6_RECOVERY",
    title: "Recovery Agent",
    responsibility:
      "Enforces staff approval gates, anti-self-approval rules, atomic recovery handover, and audit logs.",
  },
];

type HonestStatus =
  | "IDLE"
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "RETRYING"
  | "BLOCKED"
  | "NEEDS_HUMAN_REVIEW";

function extractLifecycleStatus(run?: AgentRunRecord): HonestStatus {
  if (!run) return "IDLE";
  const raw = run.structuredOutput?.lifecycleStatus;
  if (
    raw === "IDLE" ||
    raw === "QUEUED" ||
    raw === "RUNNING" ||
    raw === "COMPLETED" ||
    raw === "FAILED" ||
    raw === "RETRYING" ||
    raw === "BLOCKED" ||
    raw === "NEEDS_HUMAN_REVIEW"
  ) {
    return raw;
  }
  if (run.executionStatus === "SUCCESS") return "COMPLETED";
  if (run.executionStatus === "FAILED") return "FAILED";
  return "BLOCKED";
}

function statusVariant(status: HonestStatus): "emerald" | "amber" | "danger" | "cyan" | "neutral" {
  if (status === "COMPLETED") return "emerald";
  if (status === "FAILED") return "danger";
  if (status === "BLOCKED" || status === "NEEDS_HUMAN_REVIEW") return "amber";
  if (status === "RUNNING" || status === "RETRYING") return "cyan";
  return "neutral";
}

export default function StaffAgentOperationsPage() {
  const { user, authMode, getAuthHeaders } = useAuth();
  const queryClient = useQueryClient();
  const [caseFilter, setCaseFilter] = React.useState("");
  const [liveRefresh, setLiveRefresh] = React.useState(true);

  const trimmedCase = caseFilter.trim();

  const { data, isLoading, error, isFetching, refetch } = useQuery<{ runs: AgentRunRecord[] }>({
    queryKey: ["staff-agent-runs", user?.uid, trimmedCase],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const qs = trimmedCase
        ? `?caseId=${encodeURIComponent(trimmedCase)}&limit=100`
        : "?limit=100";
      const res = await fetch(`/api/v1/agents/runs${qs}`, { headers, cache: "no-store" });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || "Failed to load agent execution history.");
      }
      return res.json();
    },
    enabled: Boolean(user),
    refetchInterval: liveRefresh ? 15_000 : false,
  });

  React.useEffect(() => {
    if (!user || authMode !== "supabase") return;
    return subscribeToAgentRuns(() => {
      void queryClient.invalidateQueries({ queryKey: ["staff-agent-runs"] });
    });
  }, [user, authMode, queryClient]);

  const runs = React.useMemo(() => data?.runs ?? [], [data?.runs]);

  const latestByAgent = React.useMemo(() => {
    const map = new Map<AgentId, AgentRunRecord>();
    for (const run of runs) {
      if (!map.has(run.agentId)) {
        map.set(run.agentId, run);
      }
    }
    return map;
  }, [runs]);

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Six-Agent Operations Monitor"
      subtitle="Real-time execution status, latencies, retries, error states, and next workflow actions across all six agents."
    >
      <div className="space-y-6">
        <Alert tone="info" title="Privacy-Safe Telemetry Only">
          Every run shown below reads persisted <code>agent_runs</code> records. Private ownership
          clues, claimant verification answers, raw passwords, and internal CCTV URLs are scrubbed
          before telemetry persistence.
        </Alert>

        <Card className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 min-w-[220px] items-center gap-2">
              <Input
                value={caseFilter}
                onChange={(e) => setCaseFilter(e.target.value)}
                placeholder="Filter by Case ID (e.g. CASE-XXXX)..."
                aria-label="Filter agent runs by Case ID"
              />
              {caseFilter && (
                <Button variant="ghost" size="sm" onClick={() => setCaseFilter("")}>
                  Clear
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant={liveRefresh ? "secondary" : "outline"}
                size="sm"
                onClick={() => setLiveRefresh((v) => !v)}
              >
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                {liveRefresh ? "Live Sync: ON" : "Live Sync: PAUSED"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void refetch()}
                disabled={isFetching}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                Refresh
              </Button>
            </div>
          </div>
        </Card>

        {error && (
          <Alert tone="danger" title="Telemetry Load Error">
            {error instanceof Error ? error.message : "Failed to fetch agent runs."}
          </Alert>
        )}

        {isLoading ? (
          <LoadingState label="Loading six-agent execution telemetry…" cards={3} />
        ) : (
          <>
            {/* Live Status Cards for All 6 Agents */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {AGENT_DIRECTORY.map((agent) => {
                const latest = latestByAgent.get(agent.agentId);
                const status = extractLifecycleStatus(latest);
                const durationMs =
                  typeof latest?.structuredOutput?.durationMs === "number"
                    ? latest.structuredOutput.durationMs
                    : null;
                const retries =
                  typeof latest?.structuredOutput?.retries === "number"
                    ? latest.structuredOutput.retries
                    : 0;
                const nextAction =
                  typeof latest?.structuredOutput?.nextWorkflowAction === "string"
                    ? latest.structuredOutput.nextWorkflowAction
                    : "AWAITING_TRIGGER";
                const outputSummary =
                  typeof latest?.structuredOutput?.outputSummary === "string"
                    ? latest.structuredOutput.outputSummary
                    : latest
                      ? latest.operation
                      : "No executions recorded in current filter.";

                return (
                  <Card key={agent.agentId} className="flex flex-col justify-between">
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#D4EEEA] text-[#087578]">
                            <Bot className="h-4 w-4" aria-hidden="true" />
                          </div>
                          <div>
                            <CardTitle className="text-sm">{agent.title}</CardTitle>
                            <p className="font-mono text-[10px] text-[#657C76]">{agent.agentId}</p>
                          </div>
                        </div>
                        <Badge variant={statusVariant(status)}>{status}</Badge>
                      </div>
                      <CardDescription className="mt-2 text-xs">
                        {agent.responsibility}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 border-t border-[#168B8D]/10 pt-3 text-xs">
                      <p className="text-[#213D37] font-medium line-clamp-2">{outputSummary}</p>
                      {latest ? (
                        <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#546D67]">
                          <span>
                            Case:{" "}
                            <Link
                              href={`/investigations/${latest.caseId}`}
                              className="font-mono text-[#087578] underline"
                            >
                              {latest.caseId}
                            </Link>
                          </span>
                          <span className="text-right font-mono">
                            {durationMs !== null ? `${durationMs}ms` : "—"} · {retries} retries
                          </span>
                          <span className="col-span-2 truncate">
                            Next: <span className="font-mono text-[#213D37]">{nextAction}</span>
                          </span>
                          <span className="col-span-2 flex items-center gap-1 text-[10px]">
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {formatTimestamp(latest.createdAt)} · exec{" "}
                            {latest.executionId.slice(0, 8)}
                          </span>
                          {latest.errors && latest.errors.length > 0 && (
                            <span className="col-span-2 rounded-lg bg-rose-50 px-2 py-1 text-rose-800">
                              Error: {latest.errors[0]}
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="text-[11px] text-[#657C76]">
                          Status: IDLE · Trigger workflow action to observe live execution
                          telemetry.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>

            {/* Full Recent Agent Execution Stream */}
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#087578]" aria-hidden="true" />
                  <CardTitle className="text-base">
                    Execution Audit Stream ({runs.length} recorded run{runs.length === 1 ? "" : "s"}
                    )
                  </CardTitle>
                </div>
                <CardDescription>
                  Chronological log of agent invocations persisted to PostgreSQL{" "}
                  <code>agent_runs</code>.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                {runs.length === 0 ? (
                  <p className="p-6 text-xs text-[#546D67]">
                    No matching agent runs found for the current filter.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#168B8D]/15 bg-[#EAF7F4] text-[#546D67]">
                      <tr>
                        <th className="p-3 font-semibold">Timestamp</th>
                        <th className="p-3 font-semibold">Agent &amp; Operation</th>
                        <th className="p-3 font-semibold">Case / Exec ID</th>
                        <th className="p-3 font-semibold">Status</th>
                        <th className="p-3 font-semibold">Metrics</th>
                        <th className="p-3 font-semibold">Summary &amp; Next Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#168B8D]/10">
                      {runs.map((run) => {
                        const status = extractLifecycleStatus(run);
                        const durationMs =
                          typeof run.structuredOutput?.durationMs === "number"
                            ? `${run.structuredOutput.durationMs}ms`
                            : "—";
                        const retries =
                          typeof run.structuredOutput?.retries === "number"
                            ? run.structuredOutput.retries
                            : 0;
                        const inputSummary =
                          typeof run.structuredOutput?.inputSummary === "string"
                            ? run.structuredOutput.inputSummary
                            : run.inputReference;
                        const outputSummary =
                          typeof run.structuredOutput?.outputSummary === "string"
                            ? run.structuredOutput.outputSummary
                            : run.operation;
                        const nextAction =
                          typeof run.structuredOutput?.nextWorkflowAction === "string"
                            ? run.structuredOutput.nextWorkflowAction
                            : "—";

                        return (
                          <tr key={run.runId} className="hover:bg-[#D4EEEA]/35 transition-colors">
                            <td className="p-3 whitespace-nowrap text-[#546D67]">
                              {formatTimestamp(run.createdAt)}
                            </td>
                            <td className="p-3">
                              <p className="font-mono font-semibold text-[#087578]">
                                {run.agentId}
                              </p>
                              <p className="text-[11px] text-[#213D37]">{run.operation}</p>
                            </td>
                            <td className="p-3 font-mono text-[11px]">
                              <Link
                                href={`/investigations/${run.caseId}`}
                                className="text-[#087578] underline"
                              >
                                {run.caseId}
                              </Link>
                              <p className="text-[#657C76]">{run.executionId.slice(0, 10)}</p>
                            </td>
                            <td className="p-3">
                              <Badge variant={statusVariant(status)}>{status}</Badge>
                            </td>
                            <td className="p-3 font-mono text-[11px] whitespace-nowrap text-[#546D67]">
                              {durationMs} · {retries}r
                            </td>
                            <td className="p-3 max-w-md space-y-0.5">
                              <p className="text-[#213D37]">{outputSummary}</p>
                              <p className="text-[10px] text-[#657C76]">In: {inputSummary}</p>
                              <p className="text-[10px] font-mono text-[#087578]">
                                Next: {nextAction}
                              </p>
                              {run.errors && run.errors.length > 0 && (
                                <p className="text-[10px] text-rose-700">Err: {run.errors[0]}</p>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
