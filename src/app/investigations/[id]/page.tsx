"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  ChevronDown,
  Fingerprint,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { CampusMap } from "@/components/maps/campus-map";
import { buildInvestigationMapData } from "@/lib/maps/trail-markers";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadingState } from "@/components/ui/loading-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { subscribeToUserCases } from "@/lib/supabase/realtime";
import { formatTimestamp } from "@/lib/utils";
import type {
  AgentRunRecord,
  CameraRecord,
  CandidateMatch,
  CaseRecord,
  FoundReport,
  LostReport,
  RecoveryRecord,
  SightingRecord,
  VerificationSession,
} from "@/types/domain";
import type { ReconstructedTrail, TrailSegmentCheck } from "@/lib/agents/trail-builder";

interface InvestigationBundle {
  caseRecord: CaseRecord;
  lostReport: LostReport;
  foundReports?: FoundReport[];
  matches: CandidateMatch[];
  sightings: SightingRecord[];
  trails: {
    trails: ReconstructedTrail[];
    rejectedTransitions: TrailSegmentCheck[];
  };
  cameras: CameraRecord[];
  cameraRecordingCounts?: Record<string, number>;
  agentRuns: AgentRunRecord[];
  verification: VerificationSession | null;
  recovery: RecoveryRecord | null;
}

export default function InvestigationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, authMode, getAuthHeaders } = useAuth();
  const queryClient = useQueryClient();

  const isStaffOrAdmin = user?.role === "STAFF" || user?.role === "ADMIN";
  const [busyAction, setBusyAction] = React.useState<string | null>(null);
  const [actionMsg, setActionMsg] = React.useState<string | null>(null);
  const [actionErr, setActionErr] = React.useState<string | null>(null);
  const [selectedMarkerId, setSelectedMarkerId] = React.useState<string | null>(null);
  const [showAuditTrace, setShowAuditTrace] = React.useState(false);

  // Attribute correction state
  const [editColor, setEditColor] = React.useState<string | null>(null);
  const [editSecondary, setEditSecondary] = React.useState<string | null>(null);
  const [editBrand, setEditBrand] = React.useState<string | null>(null);
  const [editFeatures, setEditFeatures] = React.useState<string | null>(null);

  // Verification answers state
  const [answers, setAnswers] = React.useState<Record<string, string>>({});

  const { data, isLoading, error, refetch } = useQuery<InvestigationBundle>({
    queryKey: ["investigation", id, user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/investigations/${id}`, { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Unable to load investigation details.");
      return res.json();
    },
    enabled: Boolean(user && id),
  });

  React.useEffect(() => {
    if (authMode !== "supabase" || !user?.uid) return;
    return subscribeToUserCases(user.uid, () => {
      void refetch();
    });
  }, [authMode, user?.uid, refetch]);

  const currentColor =
    editColor ??
    data?.lostReport.visualFingerprint?.primaryColor ??
    data?.lostReport.publicAttributes.primaryColor ??
    "";
  const currentSecondary =
    editSecondary ??
    data?.lostReport.visualFingerprint?.secondaryColor ??
    data?.lostReport.publicAttributes.secondaryColor ??
    "";
  const currentBrand =
    editBrand ??
    data?.lostReport.visualFingerprint?.brand ??
    data?.lostReport.publicAttributes.brand ??
    "";
  const currentFeatures =
    editFeatures ??
    (
      data?.lostReport.visualFingerprint?.visibleFeatures ??
      data?.lostReport.publicAttributes.distinctiveFeatures ??
      []
    ).join(", ");

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["investigation", id] });
  }

  async function readJsonSafe<T>(res: Response): Promise<T & { error?: string }> {
    const raw = await res.text();
    if (!raw.trim()) return {} as T & { error?: string };
    try {
      return JSON.parse(raw) as T & { error?: string };
    } catch {
      return {} as T & { error?: string };
    }
  }

  async function handleSaveCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.lostReport) return;
    setBusyAction("correct");
    setActionErr(null);
    setActionMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/reports/lost/${data.lostReport.reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          primaryColor: currentColor,
          secondaryColor: currentSecondary,
          brand: currentBrand,
          visibleFeatures: currentFeatures
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = await readJsonSafe<Record<string, unknown>>(res);
      if (!res.ok) throw new Error(json.error || "Failed to save attribute correction");
      setActionMsg("Extracted attributes updated and matching pipeline re-evaluated.");
      await refresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunInvestigation(cameraIds?: string[]) {
    setBusyAction("investigate");
    setActionErr(null);
    setActionMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/investigations/start", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ caseId: id, cameraIds }),
      });
      const json = await readJsonSafe<{ message?: string }>(res);
      if (!res.ok) throw new Error(json.error || "Investigation run failed");
      setActionMsg(json.message || "Investigation updated.");
      await refresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Investigation failed");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleStartVerification(matchId: string) {
    setBusyAction("start-ver");
    setActionErr(null);
    setActionMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/verification/start", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ caseId: id, matchId }),
      });
      const json = await readJsonSafe<Record<string, unknown>>(res);
      if (!res.ok) throw new Error(json.error || `Failed to start verification (${res.status})`);
      setActionMsg("Private ownership verification challenge generated.");
      await refresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Failed to start verification");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSubmitVerification(verificationId: string) {
    setBusyAction("submit-ver");
    setActionErr(null);
    setActionMsg(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/verification/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ verificationId, answers }),
      });
      const json = await readJsonSafe<{ verification?: VerificationSession }>(res);
      if (!res.ok) throw new Error(json.error || `Failed to submit verification (${res.status})`);
      setActionMsg(`Verification evaluated: ${json.verification?.status}`);
      await refresh();
    } catch (err) {
      setActionErr(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setBusyAction(null);
    }
  }

  const { markers: mapMarkers, trailSegments } = React.useMemo(() => {
    if (!data) return { markers: [], trailSegments: [] };
    return buildInvestigationMapData({
      lostReport: data.lostReport,
      foundReports: data.foundReports,
      sightings: data.sightings,
      cameras: data.cameras,
      cameraRecordingCounts: data.cameraRecordingCounts,
      trails: data.trails.trails,
      recovery: data.recovery,
    });
  }, [data]);

  return (
    <AppShell
      title={`Case ${id}`}
      subtitle="Review visual details, candidate matches, ownership verification, and movement trail."
    >
      {isLoading ? (
        <LoadingState label="Loading case details…" cards={2} />
      ) : error || !data ? (
        <Alert tone="danger" title="Error">
          {error instanceof Error ? error.message : "Could not load case."}
        </Alert>
      ) : (
        <div className="space-y-6">
          {actionMsg && (
            <Alert tone="success" title="Updated">
              {actionMsg}
            </Alert>
          )}
          {actionErr && (
            <Alert tone="danger" title="Action Error">
              {actionErr}
            </Alert>
          )}

          {/* Header Summary */}
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
              <div className="flex items-center gap-4">
                {data.lostReport.thumbnailUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={data.lostReport.thumbnailUrl}
                    alt={data.lostReport.publicAttributes.itemName}
                    className="h-16 w-16 shrink-0 rounded-2xl border border-white object-cover shadow-xs"
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#087578]">
                      {data.caseRecord.caseId}
                    </span>
                    <Badge variant="violet">
                      {data.caseRecord.workflowStage.replaceAll("_", " ")}
                    </Badge>
                  </div>
                  <h2 className="mt-1 text-xl font-bold text-[#213D37]">
                    {data.lostReport.publicAttributes.itemName}
                  </h2>
                  <p className="text-xs text-[#546D67]">
                    {data.lostReport.category} · Last seen at{" "}
                    {data.lostReport.lastSeenLocation.label} (
                    {formatTimestamp(data.lostReport.lastSeenTimestamp)})
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge status={data.caseRecord.status} />
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busyAction !== null}
                  onClick={() => void handleRunInvestigation()}
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  {busyAction === "investigate" ? "Checking Cameras…" : "Run Camera Investigation"}
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Visual Attributes + Correction */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Fingerprint className="h-4 w-4 text-[#168B8D]" aria-hidden="true" />
                  Visual Clues
                </CardTitle>
                <CardDescription>
                  Extracted visual details used to spot candidate matches
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {data.lostReport.visualFingerprint ? (
                  <>
                    <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-white bg-[#EAF7F4]/80 p-4">
                      <div>
                        <p className="text-[11px] font-medium text-[#546D67]">Category</p>
                        <p className="font-semibold text-[#213D37]">
                          {data.lostReport.visualFingerprint.category}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#546D67]">Brand / Model</p>
                        <p className="font-semibold text-[#213D37]">
                          {data.lostReport.visualFingerprint.brand || "Unknown"}
                          {data.lostReport.visualFingerprint.model &&
                          data.lostReport.visualFingerprint.model !== "unknown"
                            ? ` · ${data.lostReport.visualFingerprint.model}`
                            : ""}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#546D67]">Primary Colour</p>
                        <p className="font-semibold text-[#213D37]">
                          {data.lostReport.visualFingerprint.primaryColor}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] font-medium text-[#546D67]">Secondary Colour</p>
                        <p className="font-semibold text-[#213D37]">
                          {data.lostReport.visualFingerprint.secondaryColor || "None"}
                        </p>
                      </div>
                      <div className="col-span-2">
                        <p className="text-[11px] font-medium text-[#546D67]">Visible Features</p>
                        <p className="font-semibold text-[#213D37]">
                          {data.lostReport.visualFingerprint.visibleFeatures.join(", ") || "None"}
                        </p>
                      </div>
                    </div>
                    {isStaffOrAdmin &&
                      data.lostReport.visualFingerprint.sourceNotes.map((n, i) => (
                        <p key={i} className="text-[#546D67]">
                          • {n}
                        </p>
                      ))}
                  </>
                ) : (
                  <p className="text-[#546D67]">Visual attributes have not been extracted yet.</p>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-6">
              <CardHeader>
                <CardTitle>Refine Visual Details</CardTitle>
                <CardDescription>
                  Update colours, brand, or distinctive features to refresh candidate matches.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveCorrection} className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="editColor">Primary Colour</Label>
                    <Input
                      id="editColor"
                      value={currentColor}
                      onChange={(e) => setEditColor(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="editSecondary">Secondary Colour</Label>
                    <Input
                      id="editSecondary"
                      value={currentSecondary}
                      onChange={(e) => setEditSecondary(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="editBrand">Brand</Label>
                    <Input
                      id="editBrand"
                      value={currentBrand}
                      onChange={(e) => setEditBrand(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label htmlFor="editFeatures">Visible Features (comma-separated)</Label>
                    <Input
                      id="editFeatures"
                      value={currentFeatures}
                      onChange={(e) => setEditFeatures(e.target.value)}
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end pt-1">
                    <Button
                      type="submit"
                      variant="secondary"
                      size="sm"
                      disabled={busyAction !== null}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Save Correction &amp; Re-Match
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>

          {/* Ranked Candidate Matches */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#168B8D]" aria-hidden="true" />
                Candidate Matches ({data.matches.length})
              </CardTitle>
              <CardDescription>
                Review matching features and differences before starting private ownership
                verification.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {data.matches.length === 0 ? (
                <p className="text-sm text-[#546D67]">No candidate found reports evaluated yet.</p>
              ) : (
                data.matches.map((m) => (
                  <div
                    key={m.matchId}
                    className="rounded-2xl border border-white bg-white/85 p-4 shadow-xs space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#087578]">
                          {m.foundReportId}
                        </span>
                        <Badge
                          variant={
                            m.rankingLabel === "Strong Candidate"
                              ? "emerald"
                              : m.rankingLabel === "Rejected"
                                ? "danger"
                                : "cyan"
                          }
                        >
                          {m.rankingLabel}
                          {isStaffOrAdmin ? ` · ${m.rankingScore}/100` : ""}
                        </Badge>
                      </div>
                      {m.recommendedAction !== "REJECT" && !data.verification && (
                        <Button
                          size="sm"
                          disabled={busyAction !== null}
                          onClick={() => void handleStartVerification(m.matchId)}
                        >
                          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          Start Ownership Verification
                        </Button>
                      )}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2 text-xs">
                      <div className="rounded-xl bg-emerald-50/75 border border-emerald-200/80 p-3 text-emerald-950 space-y-1">
                        {m.supportingEvidence.map((e, i) => (
                          <p key={i} className="flex items-start gap-1.5">
                            <CheckCircle2
                              className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700"
                              aria-hidden="true"
                            />
                            <span>{e}</span>
                          </p>
                        ))}
                      </div>
                      <div
                        className={`rounded-xl border p-3 space-y-1 ${
                          m.contradictions.length > 0
                            ? "bg-amber-50/85 border-amber-200 text-amber-950"
                            : "bg-slate-50/80 border-slate-200/80 text-[#546D67]"
                        }`}
                      >
                        {m.contradictions.length === 0 ? (
                          <p>No clear visual or timing differences flagged.</p>
                        ) : (
                          m.contradictions.map((c, i) => (
                            <p key={i} className="flex items-start gap-1.5">
                              <AlertTriangle
                                className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700"
                                aria-hidden="true"
                              />
                              <span>{c}</span>
                            </p>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Ownership Verification Section */}
          {data.verification && (
            <Card className="ring-1 ring-[#168B8D]/30">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#087578]" aria-hidden="true" />
                    Private Ownership Verification ({data.verification.verificationId})
                  </CardTitle>
                  <Badge
                    variant={
                      data.verification.status === "VERIFIED"
                        ? "emerald"
                        : data.verification.status === "VERIFICATION_FAILED"
                          ? "danger"
                          : "amber"
                    }
                  >
                    {data.verification.status} (Attempts: {data.verification.attempts}/
                    {data.verification.maxAttempts})
                  </Badge>
                </div>
                <CardDescription>
                  Answer based on your private ownership clues. Correct answers are never revealed.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {data.verification.questions.map((q) => (
                  <div key={q.questionId} className="space-y-1.5">
                    <Label htmlFor={q.questionId}>{q.prompt}</Label>
                    <Input
                      id={q.questionId}
                      disabled={data.verification?.status === "VERIFIED"}
                      value={
                        answers[q.questionId] ??
                        data.verification?.submittedAnswers?.[q.questionId] ??
                        ""
                      }
                      onChange={(e) =>
                        setAnswers((prev) => ({ ...prev, [q.questionId]: e.target.value }))
                      }
                      placeholder="Enter your private verification answer..."
                    />
                  </div>
                ))}

                {data.verification.evaluationNotes.length > 0 && (
                  <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5 text-xs text-[#334B46] space-y-1">
                    {data.verification.evaluationNotes.map((n, i) => (
                      <p key={i}>• {n}</p>
                    ))}
                  </div>
                )}

                {data.verification.status !== "VERIFIED" &&
                  data.verification.attempts < data.verification.maxAttempts && (
                    <Button
                      disabled={busyAction !== null}
                      onClick={() =>
                        void handleSubmitVerification(data.verification!.verificationId)
                      }
                    >
                      Submit Ownership Answers
                    </Button>
                  )}

                {data.recovery && (
                  <Alert tone="success" title={`Recovery Reference: ${data.recovery.recoveryId}`}>
                    Collection Desk: {data.recovery.collectionLocation} · Handover Confirmed:{" "}
                    {data.recovery.handoverConfirmed ? "Yes (Case Closed)" : "Awaiting Handover"}
                  </Alert>
                )}
              </CardContent>
            </Card>
          )}

          {/* Object Trail Map & Sightings */}
          <Card>
            <CardHeader>
              <CardTitle>Location &amp; Object Trail Map</CardTitle>
              <CardDescription>
                Shows last-known report location, matched found points, registered cameras,
                chronological candidate sightings, and recovery desk.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <CampusMap
                markers={mapMarkers}
                trailSegments={trailSegments}
                selectedMarkerId={selectedMarkerId}
                onSelectMarker={(m) => setSelectedMarkerId(m.id)}
                onInvestigateCamera={(cameraId) => void handleRunInvestigation([cameraId])}
              />

              {data.trails.trails.length > 0 && (
                <div className="space-y-3">
                  {data.trails.trails.map((trail) => (
                    <div
                      key={trail.trailId}
                      className="rounded-2xl border border-white bg-[#EAF7F4]/70 p-4 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-[#087578]">{trail.summaryLabel}</p>
                        {trail.sightings.some((s) => s.syntheticDemo) && (
                          <Badge variant="amber">Synthetic Demonstration Footage</Badge>
                        )}
                      </div>
                      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                        {trail.sightings.map((s) => (
                          <button
                            key={s.sightingId}
                            type="button"
                            onClick={() => setSelectedMarkerId(s.sightingId)}
                            className={`rounded-2xl border p-3 text-left text-xs transition-all ${
                              selectedMarkerId === s.sightingId
                                ? "border-[#168B8D] bg-[#D4EEEA] shadow-xs"
                                : "border-white bg-white/85 hover:border-[#168B8D]/30"
                            }`}
                          >
                            <p className="font-semibold text-[#213D37]">{s.cameraName}</p>
                            <p className="font-mono font-semibold text-[#087578] mt-0.5">
                              {new Date(s.observedAt).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </p>
                            <p className="text-[#546D67] mt-1">
                              Similarity: {Math.round(s.similarityScore * 100)}%
                            </p>
                            <p className="text-[#657C76] mt-0.5">{s.reviewStatus}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {data.trails.rejectedTransitions.length > 0 && (
                <Alert tone="warning" title="Disconnected / Incompatible Sighting Transitions">
                  {data.trails.rejectedTransitions.map((t, idx) => (
                    <p key={idx}>• {t.reason}</p>
                  ))}
                </Alert>
              )}
            </CardContent>
          </Card>

          {/* Collapsible / Staff-Focused Activity Audit */}
          <Card>
            <CardHeader>
              <button
                type="button"
                onClick={() => setShowAuditTrace((prev) => !prev)}
                aria-expanded={showAuditTrace}
                className="flex w-full items-center justify-between text-left"
              >
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#087578]" aria-hidden="true" />
                  <CardTitle>Case Processing History ({data.agentRuns.length})</CardTitle>
                </div>
                <ChevronDown
                  className={`h-4 w-4 text-[#546D67] transition-transform ${
                    showAuditTrace ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>
            </CardHeader>
            {showAuditTrace && (
              <CardContent className="space-y-2 pt-0">
                {data.agentRuns.map((run) => {
                  const lifecycleStatus =
                    typeof run.structuredOutput?.lifecycleStatus === "string"
                      ? run.structuredOutput.lifecycleStatus
                      : run.executionStatus === "SUCCESS"
                        ? "COMPLETED"
                        : run.executionStatus;
                  const durationMs =
                    typeof run.structuredOutput?.durationMs === "number"
                      ? `${run.structuredOutput.durationMs}ms`
                      : null;
                  const outputSummary =
                    typeof run.structuredOutput?.outputSummary === "string"
                      ? run.structuredOutput.outputSummary
                      : null;
                  const nextAction =
                    typeof run.structuredOutput?.nextWorkflowAction === "string"
                      ? run.structuredOutput.nextWorkflowAction
                      : null;

                  return (
                    <div
                      key={run.runId}
                      className="space-y-1.5 rounded-2xl border border-white bg-[#EAF7F4]/75 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-[#087578]">
                            {run.agentId}
                          </span>{" "}
                          · <span className="font-medium text-[#213D37]">{run.operation}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          {durationMs && (
                            <span className="font-mono text-[11px] text-[#546D67]">
                              {durationMs}
                            </span>
                          )}
                          <Badge
                            variant={
                              lifecycleStatus === "COMPLETED" || lifecycleStatus === "SUCCESS"
                                ? "emerald"
                                : lifecycleStatus === "FAILED"
                                  ? "danger"
                                  : "amber"
                            }
                          >
                            {lifecycleStatus}
                          </Badge>
                          <span className="text-[#546D67]">{formatTimestamp(run.createdAt)}</span>
                        </div>
                      </div>
                      {outputSummary && <p className="text-[#334B46]">{outputSummary}</p>}
                      {nextAction && (
                        <p className="font-mono text-[10px] text-[#657C76]">
                          Next: {nextAction} · exec {run.executionId.slice(0, 8)}
                        </p>
                      )}
                    </div>
                  );
                })}
              </CardContent>
            )}
          </Card>
        </div>
      )}
    </AppShell>
  );
}
