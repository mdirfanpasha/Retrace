"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { CampusMap } from "@/components/maps/campus-map";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { buildInvestigationMapData } from "@/lib/maps/trail-markers";
import type { ReconstructedTrail, TrailSegmentCheck } from "@/lib/agents/trail-builder";
import type {
  CameraRecord,
  CaseRecord,
  FoundReport,
  LostReport,
  RecoveryRecord,
  SightingRecord,
} from "@/types/domain";

export default function TrailMapPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [selectedCaseId, setSelectedCaseId] = React.useState<string>("CASE-NOVA-001");
  const [selectedMarkerId, setSelectedMarkerId] = React.useState<string | null>(null);
  const [invMsg, setInvMsg] = React.useState<string | null>(null);

  const { data: dash } = useQuery<{ cases: CaseRecord[] }>({
    queryKey: ["trail-cases", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/dashboard", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Failed to load cases");
      return res.json();
    },
    enabled: Boolean(user),
  });

  const effectiveCaseId =
    dash?.cases.length && !dash.cases.some((c) => c.caseId === selectedCaseId)
      ? dash.cases[0]!.caseId
      : selectedCaseId;

  const { data: inv } = useQuery<{
    lostReport: LostReport;
    foundReports?: FoundReport[];
    sightings: SightingRecord[];
    cameras: CameraRecord[];
    cameraRecordingCounts?: Record<string, number>;
    recovery?: RecoveryRecord | null;
    trails: { trails: ReconstructedTrail[]; rejectedTransitions: TrailSegmentCheck[] };
  }>({
    queryKey: ["trail-detail", effectiveCaseId, user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/v1/investigations/${effectiveCaseId}`, {
        headers,
        cache: "no-store",
      });
      if (!res.ok) throw new Error("Failed to load trail");
      return res.json();
    },
    enabled: Boolean(user && effectiveCaseId),
  });

  const { markers, trailSegments } = React.useMemo(() => {
    if (!inv) return { markers: [], trailSegments: [] };
    return buildInvestigationMapData({
      lostReport: inv.lostReport,
      foundReports: inv.foundReports,
      sightings: inv.sightings,
      cameras: inv.cameras,
      cameraRecordingCounts: inv.cameraRecordingCounts,
      trails: inv.trails.trails,
      recovery: inv.recovery,
    });
  }, [inv]);

  async function handleInvestigateCamera(cameraId: string) {
    setInvMsg(null);
    const headers = await getAuthHeaders();
    const res = await fetch("/api/v1/investigations/start", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ caseId: effectiveCaseId, cameraIds: [cameraId] }),
    });
    const json = (await res.json()) as { message?: string; error?: string };
    setInvMsg(json.message || json.error || "Camera investigation completed.");
    await qc.invalidateQueries({ queryKey: ["trail-detail", effectiveCaseId] });
  }

  return (
    <AppShell
      title="Object Trail Map"
      subtitle="Interactive OpenStreetMap view of reported locations, registered cameras, candidate sightings, and recovery desks."
    >
      <div className="space-y-6">
        <Alert tone="info" title="Evidence-Based Terminology">
          Markers represent possible sightings and candidate appearances extracted from prerecorded
          authorised footage — never live real-time tracking. Incompatible sighting transitions are
          never connected.
        </Alert>

        {invMsg && (
          <Alert tone="success" title="Camera Investigation">
            {invMsg}
          </Alert>
        )}

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle>Interactive Investigation Map (OpenStreetMap)</CardTitle>
              <CardDescription>
                Select a case to plot stored coordinates, camera coverage zones, and chronological
                trails.
              </CardDescription>
            </div>
            <div className="w-full sm:w-64">
              <Label htmlFor="caseSelect">Active Case</Label>
              <Select
                id="caseSelect"
                value={effectiveCaseId}
                onChange={(e) => {
                  setSelectedCaseId(e.target.value);
                  setSelectedMarkerId(null);
                }}
              >
                {(dash?.cases ?? []).map((c) => (
                  <option key={c.caseId} value={c.caseId}>
                    {c.caseId} ({c.status})
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <CampusMap
              markers={markers}
              trailSegments={trailSegments}
              selectedMarkerId={selectedMarkerId}
              onSelectMarker={(m) => setSelectedMarkerId(m.id)}
              onInvestigateCamera={(camId) => void handleInvestigateCamera(camId)}
            />

            {inv?.sightings.length ? (
              <div className="space-y-2 pt-2">
                <h2 className="text-sm font-semibold text-[#213D37]">
                  Chronological Sighting Timeline
                </h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {inv.sightings.map((s) => (
                    <button
                      key={s.sightingId}
                      type="button"
                      onClick={() => setSelectedMarkerId(s.sightingId)}
                      className={`rounded-2xl border p-3.5 text-left text-xs transition-all ${
                        selectedMarkerId === s.sightingId
                          ? "border-[#168B8D] bg-[#D4EEEA]/80 shadow-xs"
                          : "border-white bg-white/80 hover:border-[#168B8D]/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#087578]">
                          {new Date(s.observedAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                        {s.syntheticDemo && <Badge variant="amber">Synthetic</Badge>}
                      </div>
                      <p className="mt-1.5 font-semibold text-[#213D37]">{s.cameraName}</p>
                      <p className="mt-1 text-[#546D67]">{s.similarityEvidence[0]}</p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-xs text-[#546D67]">
                No processed sightings recorded for this case yet.
              </p>
            )}

            {inv?.trails.rejectedTransitions && inv.trails.rejectedTransitions.length > 0 && (
              <Alert tone="warning" title="Disconnected Sightings">
                {inv.trails.rejectedTransitions.map((t, idx) => (
                  <p key={idx}>• {t.reason}</p>
                ))}
              </Alert>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
