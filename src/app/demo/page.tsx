"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  Camera,
  CheckCircle2,
  Compass,
  FileSearch,
  Lock,
  MapPin,
  PackageCheck,
  PlusCircle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Navbar } from "@/components/layout/navbar";
import { Footer } from "@/components/layout/footer";
import { CampusMap } from "@/components/maps/campus-map";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";
import { NOVA_CAMPUS_COORDINATE_PRESETS } from "@/lib/maps/config";
import { buildInvestigationMapData } from "@/lib/maps/trail-markers";
import { formatTimestamp } from "@/lib/utils";
import type { DemoSandboxSnapshot } from "@/lib/demo/sandbox";

type DemoTab = "overview" | "matching" | "trail" | "agents" | "guide";

export default function PublicDemoPage() {
  const [tab, setTab] = React.useState<DemoTab>("overview");
  const [snapshot, setSnapshot] = React.useState<DemoSandboxSnapshot | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  // Interactive sandbox form state
  const [sandboxType, setSandboxType] = React.useState<"create_lost" | "create_found">(
    "create_lost"
  );
  const [itemName, setItemName] = React.useState("Blue Water Bottle");
  const [category, setCategory] = React.useState<string>("Other accessories");
  const [primaryColor, setPrimaryColor] = React.useState("blue");
  const [secondaryColor, setSecondaryColor] = React.useState("silver");
  const [featuresText, setFeaturesText] = React.useState("matte finish, carabiner cap");
  const [description, setDescription] = React.useState(
    "Insulated blue stainless-steel bottle with a silver carabiner clip."
  );
  const [landmarkIdx, setLandmarkIdx] = React.useState(0);
  const [demoAnswer, setDemoAnswer] = React.useState("");
  const [demoRecoveryStep, setDemoRecoveryStep] = React.useState<
    "unverified" | "verified" | "staff_approved" | "handed_over"
  >("unverified");

  React.useEffect(() => {
    let active = true;
    fetch("/api/v1/demo/sandbox", { cache: "no-store" })
      .then((res) => {
        if (!res.ok) throw new Error("Unable to load Nova Campus demo sandbox.");
        return res.json() as Promise<DemoSandboxSnapshot>;
      })
      .then((data) => {
        if (active) setSnapshot(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load demo sandbox.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSandboxSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const lm = NOVA_CAMPUS_COORDINATE_PRESETS[landmarkIdx] ?? NOVA_CAMPUS_COORDINATE_PRESETS[0]!;
    try {
      const res = await fetch("/api/v1/demo/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: sandboxType,
          itemName,
          category,
          primaryColor,
          secondaryColor,
          description,
          distinctiveFeatures: featuresText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          locationLabel: `${lm.label} (DEMO)`,
          latitude: lm.latitude,
          longitude: lm.longitude,
        }),
      });
      const json = (await res.json()) as DemoSandboxSnapshot & { error?: string };
      if (!res.ok) throw new Error(json.error || "Demo sandbox update failed.");
      setSnapshot(json);
      setNotice(
        `Added synthetic ${sandboxType === "create_lost" ? "lost" : "found"} item "${itemName}" and re-ran deterministic matching across the demo sandbox.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/v1/demo/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      });
      const json = (await res.json()) as DemoSandboxSnapshot;
      setSnapshot(json);
      setNotice("Nova Campus synthetic demo sandbox restored to initial state.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset demo.");
    } finally {
      setBusy(false);
    }
  }

  const mapData = React.useMemo(() => {
    if (!snapshot) return { markers: [], trailSegments: [] };
    return buildInvestigationMapData({
      lostReport: snapshot.lostReports[0],
      foundReports: snapshot.foundReports,
      cameras: snapshot.cameras,
      sightings: snapshot.sightings,
      trails: snapshot.trails.trails,
    });
  }, [snapshot]);

  return (
    <div className="flex min-h-screen flex-col text-[#334B46]">
      <Navbar />

      <main id="main-content" className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <div className="retrace-glass-shell mx-auto max-w-7xl rounded-[28px] p-6 sm:p-8 space-y-6">
          {/* Header & Clear Synthetic Disclosure */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#168B8D]/15 pb-5">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="amber">SYNTHETIC DEMO DATA · NOVA CAMPUS</Badge>
                <Badge variant="emerald">
                  <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                  Isolated From Production DB
                </Badge>
              </div>
              <h1 className="text-3xl font-bold tracking-tight text-[#213D37]">
                RETRACE Public AI Evaluator Sandbox
              </h1>
              <p className="text-sm text-[#546D67]">
                Explore deterministic multimodal matching, false-positive decoy rejection, Leaflet
                object trails, and 6-agent execution logs using synthetic demonstration fixtures —
                without exposing real user data, private ownership clues, or production CCTV.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleReset()}
                disabled={busy}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Demo Sandbox
              </Button>
              <Link href="/sign-in">
                <Button size="sm">Sign In / Create Account</Button>
              </Link>
            </div>
          </div>

          {error && (
            <Alert tone="danger" title="Sandbox Notice">
              {error}
            </Alert>
          )}
          {notice && (
            <Alert tone="success" title="Sandbox Updated">
              {notice}
            </Alert>
          )}

          {/* Navigation Tabs */}
          <div
            className="flex flex-wrap gap-2 rounded-2xl bg-[#EAF7F4]/90 p-1.5 border border-white"
            role="tablist"
            aria-label="Demo sandbox sections"
          >
            {[
              { id: "overview", label: "Dashboard & Sandbox" },
              { id: "matching", label: "Matching & Decoys" },
              { id: "trail", label: "Camera Trail Map" },
              { id: "agents", label: "6 Agents & Recovery" },
              { id: "guide", label: "Evaluator Guide" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id as DemoTab)}
                className={`rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                  tab === t.id
                    ? "bg-[#168B8D] text-white shadow-xs"
                    : "text-[#546D67] hover:text-[#213D37]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {loading || !snapshot ? (
            <Card>
              <CardContent className="p-8 text-center text-sm text-[#546D67]">
                Loading Nova Campus synthetic demonstration environment…
              </CardContent>
            </Card>
          ) : (
            <>
              {/* TAB 1: OVERVIEW & SANDBOX */}
              {tab === "overview" && (
                <div className="space-y-6">
                  <div className="grid gap-4 sm:grid-cols-4">
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-xs font-medium text-[#546D67]">Demo Lost Reports</p>
                        <p className="mt-1 text-2xl font-bold text-[#213D37]">
                          {snapshot.lostReports.length}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-xs font-medium text-[#546D67]">Demo Found Reports</p>
                        <p className="mt-1 text-2xl font-bold text-[#213D37]">
                          {snapshot.foundReports.length}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-xs font-medium text-[#546D67]">Ranked Matches</p>
                        <p className="mt-1 text-2xl font-bold text-[#087578]">
                          {snapshot.matches.length}
                        </p>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardContent className="p-4">
                        <p className="text-xs font-medium text-[#546D67]">Synthetic Cameras</p>
                        <p className="mt-1 text-2xl font-bold text-[#213D37]">
                          {snapshot.cameras.length}
                        </p>
                      </CardContent>
                    </Card>
                  </div>

                  <div className="grid gap-6 lg:grid-cols-12">
                    {/* Interactive Sandbox Form */}
                    <Card className="lg:col-span-5">
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-base">
                          <PlusCircle className="h-4 w-4 text-[#168B8D]" aria-hidden="true" />
                          Test Live Deterministic Matching
                        </CardTitle>
                        <CardDescription>
                          Add a synthetic lost or found item below. It stays isolated in this
                          sandbox and runs real `calculateCandidateMatch()` scoring.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <form onSubmit={handleSandboxSubmit} className="space-y-3">
                          <div className="grid grid-cols-2 gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant={sandboxType === "create_lost" ? "default" : "secondary"}
                              onClick={() => setSandboxType("create_lost")}
                            >
                              Synthetic Lost
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={sandboxType === "create_found" ? "default" : "secondary"}
                              onClick={() => setSandboxType("create_found")}
                            >
                              Synthetic Found
                            </Button>
                          </div>

                          <div>
                            <Label htmlFor="demoItemName">Item Name</Label>
                            <Input
                              id="demoItemName"
                              value={itemName}
                              onChange={(e) => setItemName(e.target.value)}
                              required
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label htmlFor="demoCat">Category</Label>
                              <Select
                                id="demoCat"
                                value={category}
                                onChange={(e) => setCategory(e.target.value)}
                              >
                                {ITEM_CATEGORIES.map((c) => (
                                  <option key={c} value={c}>
                                    {c}
                                  </option>
                                ))}
                              </Select>
                            </div>
                            <div>
                              <Label htmlFor="demoColor">Primary Colour</Label>
                              <Input
                                id="demoColor"
                                value={primaryColor}
                                onChange={(e) => setPrimaryColor(e.target.value)}
                                required
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <Label htmlFor="demoSecColor">Secondary Colour</Label>
                              <Input
                                id="demoSecColor"
                                value={secondaryColor}
                                onChange={(e) => setSecondaryColor(e.target.value)}
                              />
                            </div>
                            <div>
                              <Label htmlFor="demoLandmark">Campus Landmark</Label>
                              <Select
                                id="demoLandmark"
                                value={String(landmarkIdx)}
                                onChange={(e) => setLandmarkIdx(Number(e.target.value))}
                              >
                                {NOVA_CAMPUS_COORDINATE_PRESETS.map((p, idx) => (
                                  <option key={p.label} value={idx}>
                                    {p.label}
                                  </option>
                                ))}
                              </Select>
                            </div>
                          </div>

                          <div>
                            <Label htmlFor="demoFeatures">Distinctive Features</Label>
                            <Input
                              id="demoFeatures"
                              value={featuresText}
                              onChange={(e) => setFeaturesText(e.target.value)}
                            />
                          </div>

                          <div>
                            <Label htmlFor="demoDesc">Description</Label>
                            <Textarea
                              id="demoDesc"
                              value={description}
                              onChange={(e) => setDescription(e.target.value)}
                              required
                            />
                          </div>

                          <Button type="submit" disabled={busy} className="w-full">
                            {busy ? "Running Matching Engine…" : "Add to Demo Sandbox & Rank"}
                          </Button>
                        </form>
                      </CardContent>
                    </Card>

                    {/* Sample Lost & Found Reports */}
                    <div className="space-y-4 lg:col-span-7">
                      <Card>
                        <CardHeader>
                          <CardTitle className="text-base">
                            Sample Lost Reports (DEMO DATA)
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          {snapshot.lostReports.map((r) => (
                            <div
                              key={r.reportId}
                              className="rounded-2xl border border-white bg-[#EAF7F4]/70 p-3.5 text-xs space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-[#087578]">
                                  {r.reportId} · DEMO DATA
                                </span>
                                <StatusBadge status={r.status} />
                              </div>
                              <p className="text-sm font-semibold text-[#213D37]">
                                {r.publicAttributes.itemName}
                              </p>
                              <p className="text-[#546D67]">{r.description}</p>
                              <p className="flex items-center gap-1 text-[#087578]">
                                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                {r.lastSeenLocation.label}
                              </p>
                            </div>
                          ))}
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader>
                          <CardTitle className="text-base">
                            Sample Found Reports &amp; Decoys (DEMO DATA)
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          {snapshot.foundReports.map((f) => (
                            <div
                              key={f.reportId}
                              className="rounded-2xl border border-white bg-white/80 p-3.5 text-xs space-y-1"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono font-semibold text-[#213D37]">
                                  {f.reportId}
                                </span>
                                <Badge variant={f.reportId.includes("DECOY") ? "amber" : "emerald"}>
                                  {f.reportId.includes("DECOY") ? "DECOY FIXTURE" : "DEMO MATCH"}
                                </Badge>
                              </div>
                              <p className="text-sm font-semibold text-[#213D37]">
                                {f.publicAttributes.itemName}
                              </p>
                              <p className="text-[#546D67]">{f.description}</p>
                              <p className="text-[#657C76]">
                                Found at: {f.foundLocation.label} ·{" "}
                                <span className="italic">{f.storageLocationPrivate}</span>
                              </p>
                            </div>
                          ))}
                        </CardContent>
                      </Card>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: MATCHING & DECOYS */}
              {tab === "matching" && (
                <div className="space-y-4">
                  <Alert
                    tone="info"
                    title="Deterministic Candidate Ranking (Weights Are Not Probabilities)"
                  >
                    Weights: Image similarity 35%, Visual &amp; description 25%, Location 20%,
                    Timestamp 10%, Distinctive features 10% — minus contradiction penalties.
                  </Alert>

                  <div className="space-y-3">
                    {snapshot.matches.map((m) => (
                      <Card key={`${m.lostReportId}-${m.foundReportId}`}>
                        <CardContent className="p-5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-0.5">
                              <p className="font-mono text-xs font-semibold text-[#087578]">
                                {m.lostReportId} ↔ {m.foundReportId}
                              </p>
                              <p className="text-base font-bold text-[#213D37]">
                                {m.rankingLabel} · Score {Math.round(m.rankingScore * 100)} / 100
                              </p>
                            </div>
                            <Badge
                              variant={
                                m.contradictions.length > 0
                                  ? "amber"
                                  : m.rankingScore >= 0.65
                                    ? "emerald"
                                    : "neutral"
                              }
                            >
                              {m.recommendedAction}
                            </Badge>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-5 text-xs">
                            <div className="rounded-xl bg-[#EAF7F4] p-2.5">
                              <span className="text-[#546D67]">Visual/Attr</span>
                              <p className="font-bold text-[#213D37]">
                                {Math.round(m.signals.attributeAgreement * 100)}%
                              </p>
                            </div>
                            <div className="rounded-xl bg-[#EAF7F4] p-2.5">
                              <span className="text-[#546D67]">Description</span>
                              <p className="font-bold text-[#213D37]">
                                {Math.round(m.signals.descriptionSimilarity * 100)}%
                              </p>
                            </div>
                            <div className="rounded-xl bg-[#EAF7F4] p-2.5">
                              <span className="text-[#546D67]">Location</span>
                              <p className="font-bold text-[#213D37]">
                                {Math.round(m.signals.locationCompatibility * 100)}%
                              </p>
                            </div>
                            <div className="rounded-xl bg-[#EAF7F4] p-2.5">
                              <span className="text-[#546D67]">Timestamp</span>
                              <p className="font-bold text-[#213D37]">
                                {Math.round(m.signals.timeCompatibility * 100)}%
                              </p>
                            </div>
                            <div className="rounded-xl bg-[#EAF7F4] p-2.5">
                              <span className="text-[#546D67]">Features</span>
                              <p className="font-bold text-[#213D37]">
                                {Math.round(m.signals.distinctiveFeatureAgreement * 100)}%
                              </p>
                            </div>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-2 text-xs">
                            <div className="rounded-xl bg-emerald-50/80 p-3 space-y-1">
                              <p className="font-semibold text-emerald-900 flex items-center gap-1">
                                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Supporting Evidence
                              </p>
                              <ul className="list-disc pl-4 text-emerald-800 space-y-0.5">
                                {m.supportingEvidence.map((ev) => (
                                  <li key={ev}>{ev}</li>
                                ))}
                              </ul>
                            </div>

                            <div className="rounded-xl bg-amber-50/80 p-3 space-y-1">
                              <p className="font-semibold text-amber-900 flex items-center gap-1">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                Contradictions &amp; Penalties
                              </p>
                              {m.contradictions.length === 0 ? (
                                <p className="text-amber-800">
                                  No contradictory attributes detected.
                                </p>
                              ) : (
                                <ul className="list-disc pl-4 text-amber-900 space-y-0.5">
                                  {m.contradictions.map((c) => (
                                    <li key={c}>{c}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: CAMERA TRAIL MAP */}
              {tab === "trail" && (
                <div className="space-y-4">
                  <Alert tone="info" title="Synthetic Nova Campus Trail (No Live CCTV)">
                    Displaying 5 synthetic Nova Campus cameras (`CAM-NOVA-A`..`E`) and 4 timestamped
                    candidate sightings (`syntheticDemo: true`) on OpenStreetMap.
                  </Alert>

                  <CampusMap markers={mapData.markers} trailSegments={mapData.trailSegments} />

                  <div className="grid gap-3 sm:grid-cols-2">
                    {snapshot.sightings.map((s) => (
                      <Card key={s.sightingId}>
                        <CardContent className="p-4 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-semibold text-[#087578]">
                              {s.cameraId} · {s.sightingId}
                            </span>
                            <Badge variant="violet">SYNTHETIC DEMO</Badge>
                          </div>
                          <p className="font-semibold text-[#213D37]">{s.cameraName}</p>
                          <p className="text-[#546D67]">
                            {s.similarityEvidence[0] ?? "Synthetic sighting"}
                          </p>
                          <p className="text-[#657C76]">
                            Timestamp: {formatTimestamp(s.observedAt)} · Review: {s.reviewStatus}
                          </p>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 4: 6 AGENTS & RECOVERY */}
              {tab === "agents" && (
                <div className="space-y-5">
                  <div className="grid gap-3 md:grid-cols-2">
                    {snapshot.agentRuns.map((run) => (
                      <Card key={run.runId}>
                        <CardContent className="p-4 text-xs space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="flex items-center gap-1.5 font-semibold text-[#213D37]">
                              <Bot className="h-4 w-4 text-[#168B8D]" aria-hidden="true" />
                              {run.agentId}
                            </span>
                            <Badge variant="emerald">{run.executionStatus} (DEMO)</Badge>
                          </div>
                          <p className="text-[#334B46]">{run.operation}</p>
                          <pre className="overflow-x-auto rounded-xl bg-[#EAF7F4] p-2.5 text-[11px] text-[#213D37]">
                            {JSON.stringify(run.structuredOutput, null, 2)}
                          </pre>
                        </CardContent>
                      </Card>
                    ))}
                  </div>

                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2 text-base">
                        <PackageCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        Interactive Ownership Verification &amp; Recovery Simulation (DEMO)
                      </CardTitle>
                      <CardDescription>
                        Test Agent 5 (Ownership Verification) &amp; Agent 6 (Staff Handover) in this
                        isolated sandbox. Zero production records are read or modified.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs text-[#546D67]">
                      <div className="rounded-2xl border border-white bg-[#EAF7F4]/80 p-3.5 space-y-2">
                        <p className="font-semibold text-[#213D37]">
                          Simulated Challenge for `CASE-DEMO-001` (Demo Backpack):
                        </p>
                        <p>
                          Question: &ldquo;Describe one small item or sticker kept inside the front
                          zippered pouch.&rdquo; (Demo hint: try <code>yellow smiley sticker</code>)
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Input
                            value={demoAnswer}
                            onChange={(e) => setDemoAnswer(e.target.value)}
                            placeholder="Enter simulated ownership clue…"
                            aria-label="Simulated ownership clue answer"
                            className="max-w-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              const ok =
                                demoAnswer.toLowerCase().includes("smiley") ||
                                demoAnswer.toLowerCase().includes("sticker") ||
                                demoAnswer.trim().length >= 8;
                              setDemoRecoveryStep(ok ? "verified" : "unverified");
                            }}
                          >
                            Verify Demo Ownership
                          </Button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white bg-white/85 p-3.5">
                        <div className="space-y-0.5">
                          <p>
                            <strong>Case:</strong> {snapshot.recoveryPreview.caseId} ·{" "}
                            <strong>State:</strong>{" "}
                            <span className="font-semibold text-[#087578]">
                              {demoRecoveryStep.toUpperCase()}
                            </span>
                          </p>
                          <p>
                            <strong>Collection Desk:</strong>{" "}
                            {snapshot.recoveryPreview.collectionLocation}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={demoRecoveryStep !== "verified"}
                            onClick={() => setDemoRecoveryStep("staff_approved")}
                          >
                            Simulate Staff Approval
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            disabled={demoRecoveryStep !== "staff_approved"}
                            onClick={() => setDemoRecoveryStep("handed_over")}
                          >
                            Simulate Handover Complete
                          </Button>
                        </div>
                      </div>
                      <p className="text-[#087578] font-medium">{snapshot.recoveryPreview.note}</p>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* TAB 5: EVALUATOR GUIDE */}
              {tab === "guide" && (
                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    {
                      title: "1. How RETRACE Works & Lost Intake",
                      icon: Compass,
                      text: "Authenticated users submit lost reports with photographs, descriptions, GPS/map-confirmed last-known locations, and private ownership clues stored separately in `private_evidence` under strict PostgreSQL RLS.",
                    },
                    {
                      title: "2. Found-Item Matching & Decoy Rejection",
                      icon: Sparkles,
                      text: "Deterministic matching combines visual embeddings (35%), attribute & description agreement (25%), Haversine distance (20%), timestamp delta (10%), and distinctive features (10%) while penalizing conflicting attributes.",
                    },
                    {
                      title: "3. Authorised Camera Investigation",
                      icon: Camera,
                      text: "Staff-only workflows process prerecorded MP4 clips via private `camera-footage` buckets and OpenCV/FastAPI (`services/video-worker`) to build chronological candidate trails without facial recognition.",
                    },
                    {
                      title: "4. Ownership Verification & Recovery",
                      icon: ShieldCheck,
                      text: "Claimants answer private verification prompts checked against protected clues. Authorised staff approve handovers and log immutable audit records before closing a case.",
                    },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <Card key={item.title}>
                        <CardHeader>
                          <CardTitle className="flex items-center gap-2 text-base">
                            <Icon className="h-4 w-4 text-[#168B8D]" aria-hidden="true" />
                            {item.title}
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="text-xs leading-relaxed text-[#546D67]">
                          {item.text}
                        </CardContent>
                      </Card>
                    );
                  })}

                  <Card className="md:col-span-2">
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5 text-xs">
                      <div className="space-y-1">
                        <p className="font-semibold text-[#213D37] flex items-center gap-1.5">
                          <FileSearch className="h-4 w-4 text-[#168B8D]" aria-hidden="true" />
                          Architecture &amp; Verification Documentation
                        </p>
                        <p className="text-[#546D67]">
                          All records in `/demo` are clearly labelled `DEMO DATA` / `SYNTHETIC
                          DEMO`. Live Supabase persistence requires signing in via `/sign-in`.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <a
                          href="https://github.com/mdirfanpasha/Retrace/blob/main/ARCHITECTURE.md"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Button variant="secondary" size="sm">
                            Architecture Docs
                          </Button>
                        </a>
                        <Link href="/how-it-works">
                          <Button variant="secondary" size="sm">
                            How It Works
                          </Button>
                        </Link>
                        <Link href="/privacy">
                          <Button variant="secondary" size="sm">
                            Privacy &amp; Safety
                          </Button>
                        </Link>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
