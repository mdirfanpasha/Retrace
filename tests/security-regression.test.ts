import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  clearIdempotencyForTests,
  orchestrateFoundReportIntake,
  orchestrateLostReportIntake,
  runMatchingForLostReport,
} from "@/lib/agents/orchestrator";
import { calculateCandidateMatch } from "@/lib/matching/matching-engine";
import { issueLocalEvalToken } from "@/lib/server/auth";
import { clearRateLimitForTests, checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { withTimeout } from "@/lib/utils";
import { GET as getMatchById } from "@/app/api/v1/matches/[id]/route";
import { GET as getFoundById } from "@/app/api/v1/reports/found/[id]/route";
import { GET as getCameras, PATCH as patchCameras } from "@/app/api/v1/cameras/route";
import { POST as assignUserRole } from "@/app/api/v1/admin/users/route";
import { GET as getMedia } from "@/app/api/v1/media/[...path]/route";
import type { FoundReport, LostReport } from "@/types/domain";

function makeBaseLost(): LostReport {
  const now = "2026-12-10T10:00:00.000Z";
  return {
    reportId: "LOST-SEC-1",
    caseId: "CASE-SEC-1",
    ownerId: "user-student-1",
    institutionId: "nova-campus",
    category: "Backpacks",
    description: "Matte black backpack with detachable brown leather strap and metal buckle.",
    publicAttributes: {
      itemName: "Black Travel Backpack",
      brand: "ApexGear",
      model: "Daypack",
      primaryColor: "black",
      secondaryColor: "brown",
      distinctiveFeatures: ["leather strap", "metal buckle"],
      accessories: ["rain cover"],
      contactPreference: "in_app",
    },
    lastSeenLocation: {
      label: "Main Library",
      latitude: 12.9718,
      longitude: 77.5948,
      approximate: false,
    },
    lastSeenTimestamp: now,
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
  };
}

function makeBaseFound(): FoundReport {
  const now = "2026-12-10T11:30:00.000Z";
  return {
    reportId: "FOUND-SEC-1",
    finderId: "user-finder-1",
    institutionId: "nova-campus",
    category: "Backpacks",
    description: "Found matte black backpack with metal buckle but without strap attachment.",
    publicAttributes: {
      itemName: "Black Backpack",
      brand: "ApexGear",
      model: "Daypack",
      primaryColor: "black",
      secondaryColor: "brown",
      distinctiveFeatures: ["metal buckle"],
      accessories: [],
      contactPreference: "institutional_desk",
    },
    foundLocation: {
      label: "Student Union",
      latitude: 12.972,
      longitude: 77.5951,
      approximate: false,
    },
    foundTimestamp: now,
    storageLocationPrivate: "Security Locker C-9 (Staff Only)",
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
  };
}

describe("Security, Authorization, Timeout & Matching Regression Suite", () => {
  beforeEach(async () => {
    clearRateLimitForTests();
    clearIdempotencyForTests();
    await retraceRepo.clearAllForDemoReset();
    await retraceRepo.saveUser({
      uid: "user-student-1",
      displayName: "Maya Lin",
      email: "maya.lin@novacampus.edu",
      role: "USER",
      institutionId: "nova-campus",
      createdAt: "2026-12-01T08:00:00.000Z",
      updatedAt: "2026-12-01T08:00:00.000Z",
    });
    await retraceRepo.saveUser({
      uid: "user-finder-1",
      displayName: "Jordan Patel",
      email: "jordan.patel@novacampus.edu",
      role: "USER",
      institutionId: "nova-campus",
      createdAt: "2026-12-01T08:00:00.000Z",
      updatedAt: "2026-12-01T08:00:00.000Z",
    });
    await retraceRepo.saveUser({
      uid: "admin-nova-1",
      displayName: "Dr. Aris Thorne",
      email: "aris.thorne@novacampus.edu",
      role: "ADMIN",
      institutionId: "nova-campus",
      createdAt: "2026-12-01T08:00:00.000Z",
      updatedAt: "2026-12-01T08:00:00.000Z",
    });
  });

  afterEach(() => {
    clearRateLimitForTests();
  });

  it("blocks unauthorized users from reading matches even when case lookup is missing", async () => {
    const finderToken = issueLocalEvalToken("user-finder-1")!.token;
    await retraceRepo.saveMatch({
      matchId: "MATCH-ORPHAN-1",
      caseId: "CASE-NONEXISTENT",
      lostReportId: "LOST-1",
      foundReportId: "FOUND-1",
      rankingScore: 80,
      rankingLabel: "Strong Candidate",
      signals: {
        imageSimilarity: 0,
        attributeAgreement: 1,
        descriptionSimilarity: 0.7,
        locationCompatibility: 1,
        timeCompatibility: 1,
        distinctiveFeatureAgreement: 0.8,
      },
      supportingEvidence: ["Matches color"],
      contradictions: [],
      recommendedAction: "REQUEST_VERIFICATION",
      status: "POTENTIAL_MATCH",
      degradedVisualMode: true,
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
    });

    const req = new NextRequest("https://example.test/api/v1/matches/MATCH-ORPHAN-1", {
      headers: { Authorization: `Bearer ${finderToken}` },
    });
    const res = await getMatchById(req, { params: Promise.resolve({ id: "MATCH-ORPHAN-1" }) });
    expect(res.status).toBe(403);
  });

  it("masks storageLocationPrivate on found/[id] for non-staff/non-finder and isolates institutions", async () => {
    const studentToken = issueLocalEvalToken("user-student-1")!.token;
    await retraceRepo.saveFoundReport(makeBaseFound());

    const sameInstReq = new NextRequest("https://example.test/api/v1/reports/found/FOUND-SEC-1", {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const sameInstRes = await getFoundById(sameInstReq, {
      params: Promise.resolve({ id: "FOUND-SEC-1" }),
    });
    expect(sameInstRes.status).toBe(200);
    const body = (await sameInstRes.json()) as { report: FoundReport };
    expect(body.report.storageLocationPrivate).not.toContain("Locker C-9");

    await retraceRepo.saveFoundReport({
      ...makeBaseFound(),
      reportId: "FOUND-OTHER-INST",
      institutionId: "other-university",
    });
    const crossInstReq = new NextRequest(
      "https://example.test/api/v1/reports/found/FOUND-OTHER-INST",
      { headers: { Authorization: `Bearer ${studentToken}` } }
    );
    const crossInstRes = await getFoundById(crossInstReq, {
      params: Promise.resolve({ id: "FOUND-OTHER-INST" }),
    });
    expect(crossInstRes.status).toBe(403);
  });

  it("hides unauthorized cameras from USER accounts and validates camera PATCH payloads", async () => {
    const studentToken = issueLocalEvalToken("user-student-1")!.token;
    const adminToken = issueLocalEvalToken("admin-nova-1")!.token;

    await retraceRepo.saveCamera({
      cameraId: "CAM-PRIV-99",
      institutionId: "nova-campus",
      cameraName: "Restricted Vault Camera",
      locationLabel: "Vault Corridor",
      latitude: 12.9718,
      longitude: 77.5948,
      coverageDescription: "Internal hallway",
      coverageRadiusMeters: 25,
      authorized: false,
      retentionPolicyDays: 14,
      createdAt: "2026-12-10T08:00:00.000Z",
    });

    const userRes = await getCameras(
      new NextRequest("https://example.test/api/v1/cameras", {
        headers: { Authorization: `Bearer ${studentToken}` },
      })
    );
    expect(userRes.status).toBe(200);
    const userJson = (await userRes.json()) as { cameras: { cameraId: string }[] };
    expect(userJson.cameras.some((c) => c.cameraId === "CAM-PRIV-99")).toBe(false);

    const badPatch = await patchCameras(
      new NextRequest("https://example.test/api/v1/cameras", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: "{bad json",
      })
    );
    expect(badPatch.status).toBe(400);
  });

  it("prevents admin self-demotion and rejects unauthenticated or traversal media requests", async () => {
    const adminToken = issueLocalEvalToken("admin-nova-1")!.token;
    const studentToken = issueLocalEvalToken("user-student-1")!.token;

    const demoteSelf = await assignUserRole(
      new NextRequest("https://example.test/api/v1/admin/users", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${adminToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ uid: "admin-nova-1", role: "USER" }),
      })
    );
    expect(demoteSelf.status).toBe(409);

    const unauthMedia = await getMedia(new NextRequest("https://example.test/api/v1/media/x.png"), {
      params: Promise.resolve({ path: ["x.png"] }),
    });
    expect(unauthMedia.status).toBe(401);

    const userFootage = await getMedia(
      new NextRequest("https://example.test/api/v1/media/footage/cam1/clip.mp4", {
        headers: { Authorization: `Bearer ${studentToken}` },
      }),
      { params: Promise.resolve({ path: ["footage", "cam1", "clip.mp4"] }) }
    );
    expect(userFootage.status).toBe(403);

    const traversal = await getMedia(
      new NextRequest("https://example.test/api/v1/media/..%2Fsecrets.json", {
        headers: { Authorization: `Bearer ${studentToken}` },
      }),
      { params: Promise.resolve({ path: ["..", "secrets.json"] }) }
    );
    expect(traversal.status).toBe(400);
  });

  it("detects multi-word missing features, excludes RECOVERED items from matching, and enforces timeouts", async () => {
    const lost = makeBaseLost();
    const foundWithoutStrap = makeBaseFound();
    const match = calculateCandidateMatch(lost, foundWithoutStrap);
    expect(match.contradictions.some((c) => c.toLowerCase().includes("explicitly absent"))).toBe(
      true
    );

    await orchestrateLostReportIntake({
      report: lost,
      privateOwnershipClues: ["Red tag inside laptop pocket"],
    });
    await orchestrateFoundReportIntake({
      report: { ...foundWithoutStrap, reportId: "FOUND-CLOSED-1", status: "RECOVERED" },
    });
    const matches = await runMatchingForLostReport(lost);
    expect(matches.some((m) => m.foundReportId === "FOUND-CLOSED-1")).toBe(false);

    const runs = await retraceRepo.listAgentRuns(lost.caseId);
    const matchingRun = runs.find((r) => r.agentId === "AGENT_3_MATCHING");
    expect(matchingRun).toBeDefined();
    expect(typeof matchingRun?.structuredOutput.durationMs).toBe("number");
    expect(typeof matchingRun?.structuredOutput.nextWorkflowAction).toBe("string");

    await expect(withTimeout(new Promise(() => undefined), 20, "Test hang guard")).rejects.toThrow(
      /timed out/i
    );

    expect(checkRateLimit("k1", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("k1", 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit("k1", 2, 60_000).allowed).toBe(false);
  });
});
