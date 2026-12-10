import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { issueLocalEvalToken } from "@/lib/server/auth";
import { clearRateLimitForTests } from "@/lib/server/rate-limit";
import { verifyImageMagicBytes, verifyMp4MagicBytes } from "@/lib/server/storage";
import { resetAndSeedNovaCampusDemo } from "@/lib/server/demo-seed";
import { clearIdempotencyForTests } from "@/lib/agents/orchestrator";

import { GET as getLostReports, POST as postLostReport } from "@/app/api/v1/reports/lost/route";
import { GET as getLostById } from "@/app/api/v1/reports/lost/[id]/route";
import { POST as postFoundReport } from "@/app/api/v1/reports/found/route";
import { POST as startVerification } from "@/app/api/v1/verification/start/route";
import { POST as submitVerification } from "@/app/api/v1/verification/submit/route";
import { POST as approveRecovery } from "@/app/api/v1/recovery/approve/route";
import { POST as handoverRecovery } from "@/app/api/v1/recovery/handover/route";
import { POST as assignRole } from "@/app/api/v1/admin/users/route";

function makeReq(url: string, method: string, token?: string, body?: unknown): NextRequest {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  return new NextRequest(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("Security, Authorization, File Validation & Full 12-Step Recovery Journey", () => {
  beforeEach(async () => {
    clearRateLimitForTests();
    clearIdempotencyForTests();
    await resetAndSeedNovaCampusDemo("TEST_RUNNER");
  });

  it("blocks unauthenticated requests and enforces cross-user private case isolation", async () => {
    const unauthRes = await getLostReports(
      makeReq("http://localhost:3000/api/v1/reports/lost", "GET")
    );
    expect(unauthRes.status).toBe(401);

    const finderSession = issueLocalEvalToken("user-finder-1")!;
    // Finder must NOT be able to read student's lost report LOST-NOVA-001
    const crossUserRes = await getLostById(
      makeReq(
        "http://localhost:3000/api/v1/reports/lost/LOST-NOVA-001",
        "GET",
        finderSession.token
      ),
      { params: Promise.resolve({ id: "LOST-NOVA-001" }) }
    );
    expect(crossUserRes.status).toBe(403);
  });

  it("prevents ordinary users from elevating roles or approving/handing over recoveries", async () => {
    const studentSession = issueLocalEvalToken("user-student-1")!;

    const roleAttempt = await assignRole(
      makeReq("http://localhost:3000/api/v1/admin/users", "POST", studentSession.token, {
        uid: "user-student-1",
        role: "ADMIN",
      })
    );
    expect(roleAttempt.status).toBe(403);

    const approveAttempt = await approveRecovery(
      makeReq("http://localhost:3000/api/v1/recovery/approve", "POST", studentSession.token, {
        caseId: "CASE-NOVA-001",
        matchId: "MATCH-1",
        approved: true,
        collectionLocation: "Self Desk",
      })
    );
    expect(approveAttempt.status).toBe(403);

    const handoverAttempt = await handoverRecovery(
      makeReq("http://localhost:3000/api/v1/recovery/handover", "POST", studentSession.token, {
        recoveryId: "REC-FAKE",
      })
    );
    expect(handoverAttempt.status).toBe(403);
  });

  it("rejects spoofed/malicious file signatures and malformed JSON bodies", async () => {
    const fakeExe = Buffer.from("MZ\x90\x00This is an executable disguised as JPEG");
    expect(verifyImageMagicBytes(fakeExe, "image/jpeg")).toBe(false);
    expect(verifyMp4MagicBytes(fakeExe)).toBe(false);

    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    expect(verifyImageMagicBytes(validPng, "image/png")).toBe(true);

    const studentSession = issueLocalEvalToken("user-student-1")!;
    const badLost = await postLostReport(
      makeReq("http://localhost:3000/api/v1/reports/lost", "POST", studentSession.token, {
        category: "Backpacks",
        itemName: "X", // too short
      })
    );
    expect(badLost.status).toBe(400);
  });

  it("executes the complete 12-step lost -> found -> match -> verify -> staff approve -> handover -> close journey", async () => {
    const owner = issueLocalEvalToken("user-student-1")!;
    const finder = issueLocalEvalToken("user-finder-1")!;
    const staff = issueLocalEvalToken("staff-nova-1")!;

    // Step 2: Owner submits lost backpack report
    const lostRes = await postLostReport(
      makeReq("http://localhost:3000/api/v1/reports/lost", "POST", owner.token, {
        category: "Backpacks",
        itemName: "E2E Black Trail Backpack",
        brand: "TrailCo",
        model: "Pro",
        primaryColor: "black",
        secondaryColor: "orange",
        description: "Black hiking backpack with orange rain cover pocket and brass compass pin",
        distinctiveFeatures: ["orange rain cover pocket", "brass compass pin"],
        accessories: ["whistle buckle"],
        lastSeenLocation: {
          label: "Nova Campus Library North",
          latitude: 37.4275,
          longitude: -122.1696,
          approximate: false,
        },
        lastSeenTimestamp: "2026-12-10T10:00:00.000Z",
        contactPreference: "in_app",
        privateOwnershipClues: ["Purple keychain clipped inside hidden mesh pocket"],
      })
    );
    expect(lostRes.status).toBe(201);
    const lostData = await lostRes.json();
    const caseId: string = lostData.caseRecord.caseId;

    // Step 3-6: Finder submits matching found backpack -> matching engine ranks candidate
    const foundRes = await postFoundReport(
      makeReq("http://localhost:3000/api/v1/reports/found", "POST", finder.token, {
        category: "Backpacks",
        itemName: "Black Trail Backpack",
        brand: "TrailCo",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "orange",
        description: "Black backpack with orange rain cover pocket and brass compass pin",
        distinctiveFeatures: ["orange rain cover pocket", "brass compass pin"],
        foundLocation: {
          label: "Nova Campus East Gate",
          latitude: 37.4288,
          longitude: -122.1678,
          approximate: false,
        },
        foundTimestamp: "2026-12-10T10:25:00.000Z",
        storageLocationPrivate: "Security Desk Locker A-09",
        contactPreference: "institutional_desk",
      })
    );
    expect(foundRes.status).toBe(201);
    const foundData = await foundRes.json();
    const match = foundData.matches.find((m: { caseId: string }) => m.caseId === caseId);
    expect(match).toBeDefined();
    expect(match.rankingScore).toBeGreaterThanOrEqual(75);
    expect(match.contradictions).toEqual([]);

    // Step 7: Start private ownership verification
    const verStartRes = await startVerification(
      makeReq("http://localhost:3000/api/v1/verification/start", "POST", owner.token, {
        caseId,
        matchId: match.matchId,
      })
    );
    expect(verStartRes.status).toBe(201);
    const verStartData = await verStartRes.json();
    const verificationId: string = verStartData.verification.verificationId;
    const questionId: string = verStartData.verification.questions[0].questionId;

    // Step 8: Submit correct answer matching private clue
    const verSubmitRes = await submitVerification(
      makeReq("http://localhost:3000/api/v1/verification/submit", "POST", owner.token, {
        verificationId,
        answers: {
          [questionId]: "There is a purple keychain clipped inside the hidden mesh pocket",
        },
      })
    );
    expect(verSubmitRes.status).toBe(200);
    const verSubmitData = await verSubmitRes.json();
    expect(verSubmitData.verification.status).toBe("VERIFIED");

    // Step 9-10: Staff approves recovery & generates recovery reference
    const approveRes = await approveRecovery(
      makeReq("http://localhost:3000/api/v1/recovery/approve", "POST", staff.token, {
        caseId,
        matchId: match.matchId,
        approved: true,
        collectionLocation: "Nova Campus Security Desk — Window 2",
      })
    );
    expect(approveRes.status).toBe(200);
    const approveData = await approveRes.json();
    const recoveryId: string = approveData.recovery.recoveryId;
    expect(recoveryId).toMatch(/^REC-/);

    // Step 11-12: Staff confirms handover and closes case (idempotent)
    const handoverRes = await handoverRecovery(
      makeReq("http://localhost:3000/api/v1/recovery/handover", "POST", staff.token, {
        recoveryId,
        handoverNotes: "Owner ID verified at desk.",
      })
    );
    expect(handoverRes.status).toBe(200);
    const handoverData = await handoverRes.json();
    expect(handoverData.recovery.handoverConfirmed).toBe(true);
    expect(handoverData.recovery.completionTimestamp).toBeTruthy();

    // Idempotent duplicate call must not error or duplicate state
    const dupHandoverRes = await handoverRecovery(
      makeReq("http://localhost:3000/api/v1/recovery/handover", "POST", staff.token, {
        recoveryId,
      })
    );
    expect(dupHandoverRes.status).toBe(200);
  });
});
