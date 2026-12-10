"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Film, Loader2, MapPin, Play, UploadCloud } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { CameraRecord, CameraRecording, CaseRecord } from "@/types/domain";

const WORKFLOW_STEPS = [
  "Checking available recordings",
  "Extracting video frames",
  "Searching for similar objects",
  "Reviewing candidate sightings",
  "Updating the investigation timeline",
];

export default function StaffFootagePage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [cameraId, setCameraId] = React.useState("CAM-NOVA-A");
  const [caseId, setCaseId] = React.useState("CASE-NOVA-001");
  const [label, setLabel] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [processingId, setProcessingId] = React.useState<string | null>(null);

  const { data: camData } = useQuery<{ cameras: CameraRecord[] }>({
    queryKey: ["footage-cams", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/cameras", { headers });
      return res.json();
    },
    enabled: Boolean(user),
  });

  const { data: recData } = useQuery<{ recordings: CameraRecording[] }>({
    queryKey: ["footage-recs", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/footage/upload", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  const { data: dash } = useQuery<{ cases: CaseRecord[] }>({
    queryKey: ["footage-cases", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/dashboard", { headers });
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setErr("Select an authorised MP4 file.");
      return;
    }
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const headers = await getAuthHeaders();
      const fd = new FormData();
      fd.append("file", file);
      fd.append("cameraId", cameraId);
      fd.append("label", label || file.name);
      fd.append("recordingStart", new Date().toISOString());

      const res = await fetch("/api/v1/footage/upload", {
        method: "POST",
        headers,
        body: fd,
      });
      const json = (await res.json()) as { recording?: CameraRecording; error?: string };
      if (!res.ok) throw new Error(json.error || "Upload failed");
      setMsg(`Uploaded recording ${json.recording?.recordingId} securely.`);
      setFile(null);
      setLabel("");
      await qc.invalidateQueries({ queryKey: ["footage-recs"] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function triggerWorker(recordingId: string) {
    setBusy(true);
    setProcessingId(recordingId);
    setMsg(null);
    setErr(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/footage/process", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ recordingId, caseId }),
      });
      const json = (await res.json()) as { error?: string; status?: string };
      if (!res.ok) throw new Error(json.error || "Worker unavailable");
      setMsg(`Processed ${recordingId} via video analysis worker.`);
      await qc.invalidateQueries({ queryKey: ["footage-recs"] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Processing failed");
    } finally {
      setBusy(false);
      setProcessingId(null);
    }
  }

  const recordings = recData?.recordings ?? [];
  const hasCompleted = recordings.some((r) => r.processingStatus === "COMPLETED");

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Camera Search"
      subtitle="Upload authorised MP4 clips and track genuine camera footage processing for a case."
    >
      <div className="space-y-6">
        <Alert tone="info" title="Privacy & Access Boundary">
          Original footage is restricted to STAFF/ADMIN and processed strictly for object search —
          no facial recognition or person tracking.
        </Alert>

        {msg && <Alert tone="success">{msg}</Alert>}
        {err && <Alert tone="danger">{err}</Alert>}

        {/* Clear 5-Step Genuine Workflow Status */}
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Camera Processing Workflow</CardTitle>
              <CardDescription>
                {processingId
                  ? `Running video analysis for ${processingId}…`
                  : hasCompleted
                    ? "Previous recordings are available and ready for timeline review."
                    : "No processing job is currently active. Select a recording below to run."}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Link href={`/investigations/${caseId}`}>
                <Button variant="outline" size="sm">
                  View Case Evidence
                </Button>
              </Link>
              <Link href="/trail-map">
                <Button variant="secondary" size="sm">
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Object Trail Map
                </Button>
              </Link>
            </div>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-2.5 sm:grid-cols-5">
              {WORKFLOW_STEPS.map((step, idx) => {
                const isRunning = Boolean(processingId) && idx === 1;
                const isDone =
                  (!processingId && idx === 0 && recordings.length > 0) ||
                  (!processingId && hasCompleted && idx <= 4);
                return (
                  <li
                    key={step}
                    className={`rounded-2xl border p-3.5 text-xs ${
                      isRunning
                        ? "border-[#168B8D] bg-[#D4EEEA]"
                        : isDone
                          ? "border-emerald-200 bg-emerald-50/75"
                          : "border-white bg-white/75"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#087578]">0{idx + 1}</span>
                      {isRunning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[#087578]" />
                      ) : isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-[#657C76]" />
                      )}
                    </div>
                    <p className="mt-2 font-medium text-[#213D37]">{step}</p>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upload Authorised MP4 Clip</CardTitle>
            <CardDescription>MP4 only · max 100MB · magic-byte verified</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleUpload} className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="camSel">Registered Camera</Label>
                <Select id="camSel" value={cameraId} onChange={(e) => setCameraId(e.target.value)}>
                  {(camData?.cameras ?? []).map((c) => (
                    <option key={c.cameraId} value={c.cameraId}>
                      {c.cameraName}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor="clipLabel">Recording Label</Label>
                <Input
                  id="clipLabel"
                  placeholder="e.g., Library North Lobby 11:00-11:15"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="mp4File">MP4 File</Label>
                <label
                  htmlFor="mp4File"
                  className="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-[#168B8D]/35 bg-[#EAF7F4]/60 p-4 hover:bg-[#D4EEEA]/60"
                >
                  <UploadCloud className="h-5 w-5 text-[#087578]" aria-hidden="true" />
                  <span className="text-xs font-medium text-[#334B46]">
                    {file ? file.name : "Choose authorised .mp4 clip…"}
                  </span>
                  <input
                    id="mp4File"
                    type="file"
                    accept="video/mp4"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" disabled={busy}>
                  Upload Authorised Footage
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle>Stored Recordings</CardTitle>
              <CardDescription>
                Select a target case to extract frames and search for similar objects.
              </CardDescription>
            </div>
            <div className="w-full sm:w-56">
              <Label htmlFor="targetCase">Target Case</Label>
              <Select id="targetCase" value={caseId} onChange={(e) => setCaseId(e.target.value)}>
                {(dash?.cases ?? []).map((c) => (
                  <option key={c.caseId} value={c.caseId}>
                    {c.caseId}
                  </option>
                ))}
              </Select>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {recordings.map((rec) => (
              <div
                key={rec.recordingId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white bg-[#EAF7F4]/75 p-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Film className="h-4 w-4 text-[#087578]" aria-hidden="true" />
                    <span className="font-mono font-semibold text-[#087578]">
                      {rec.recordingId}
                    </span>
                    {rec.syntheticDemo && <Badge variant="amber">Synthetic Demo</Badge>}
                    <Badge variant={rec.processingStatus === "COMPLETED" ? "emerald" : "neutral"}>
                      {rec.processingStatus}
                    </Badge>
                  </div>
                  <p className="text-sm font-semibold text-[#213D37]">
                    {rec.label || rec.storagePath}
                  </p>
                  <p className="text-[#546D67]">
                    Camera: {rec.cameraId} · Duration: {rec.durationSeconds}s
                  </p>
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void triggerWorker(rec.recordingId)}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {processingId === rec.recordingId ? "Processing…" : "Process via Video Worker"}
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
