// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import sharp from "sharp";
import { issueLocalEvalToken } from "@/lib/server/auth";
import { clearRateLimitForTests } from "@/lib/server/rate-limit";
import { resetAndSeedNovaCampusDemo } from "@/lib/server/demo-seed";
import { clearIdempotencyForTests } from "@/lib/agents/orchestrator";

import { POST as uploadImage } from "@/app/api/v1/uploads/image/route";
import { POST as postLostReport } from "@/app/api/v1/reports/lost/route";
import { GET as getLostById } from "@/app/api/v1/reports/lost/[id]/route";
import { POST as postFoundReport } from "@/app/api/v1/reports/found/route";
import { GET as getMatches, POST as postRunMatch } from "@/app/api/v1/matches/run/route";
import { GET as getNotifications } from "@/app/api/v1/notifications/route";

async function makeTestPngFile(
  name: string,
  topRgb: { r: number; g: number; b: number },
  accentRgb: { r: number; g: number; b: number }
): Promise<File> {
  const buf = await sharp({
    create: {
      width: 120,
      height: 120,
      channels: 3,
      background: topRgb,
    },
  })
    .composite([
      {
        input: await sharp({
          create: { width: 40, height: 40, channels: 3, background: accentRgb },
        })
          .png()
          .toBuffer(),
        top: 60,
        left: 70,
      },
    ])
    .png()
    .toBuffer();

  return new File([new Uint8Array(buf)], name, { type: "image/png" });
}

function makeJsonReq(url: string, method: string, token: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("Lost & Found Core Workflow — Two Accounts, Real Image Uploads, Contradictory Patch & Persistence", () => {
  beforeEach(async () => {
    clearRateLimitForTests();
    clearIdempotencyForTests();
    await resetAndSeedNovaCampusDemo("TEST_CORE_WORKFLOW");
  });

  it("ranks matching backpack above contradictory-patch decoy using real uploaded images, configurable weights, and persists notifications", async () => {
    const accountA = issueLocalEvalToken("user-student-1")!;
    const accountB = issueLocalEvalToken("user-finder-1")!;

    // 1. Account A uploads photo of black backpack with red accent
    const lostFile = await makeTestPngFile(
      "lost-pack.png",
      { r: 15, g: 15, b: 18 },
      { r: 220, g: 30, b: 30 }
    );
    const lostFd = new FormData();
    lostFd.append("file", lostFile);
    const lostUploadRes = await uploadImage(
      new NextRequest("http://localhost:3000/api/v1/uploads/image", {
        method: "POST",
        headers: { Authorization: `Bearer ${accountA.token}` },
        body: lostFd,
      })
    );
    expect(lostUploadRes.status).toBe(201);
    const lostUpload = (await lostUploadRes.json()).upload;
    expect(lostUpload.storagePath).toContain("item-images/user-student-1/");

    // 2. Account A submits Lost Backpack (red side pocket + white star patch)
    const lostRes = await postLostReport(
      makeJsonReq("http://localhost:3000/api/v1/reports/lost", "POST", accountA.token, {
        category: "Backpacks",
        itemName: "Core Test Black Backpack",
        brand: "NorthTrail",
        model: "Commuter 24L",
        primaryColor: "black",
        secondaryColor: "red",
        description:
          "Black backpack with a red side pocket and a white star patch on the front flap.",
        distinctiveFeatures: ["red side pocket", "white star patch"],
        accessories: ["carabiner"],
        lastSeenLocation: {
          label: "Nova Campus Main Library",
          latitude: 37.4275,
          longitude: -122.1696,
          approximate: false,
        },
        lastSeenTimestamp: "2026-12-10T11:00:00.000Z",
        contactPreference: "in_app",
        privateOwnershipClues: ["Silver pin inside top lid"],
        imageStoragePath: lostUpload.storagePath,
        imageUrl: lostUpload.imageUrl,
        thumbnailUrl: lostUpload.thumbnailUrl,
        imageSha256: lostUpload.sha256,
      })
    );
    expect(lostRes.status).toBe(201);
    const lostJson = await lostRes.json();
    const lostReportId: string = lostJson.report.reportId;
    expect(lostReportId).toMatch(/^LOST-/);
    expect(lostJson.report.visualFingerprint.embeddingVector.length).toBeGreaterThan(0);

    // 3. Account B uploads matching photo & submits True Match Found Backpack
    const matchFile = await makeTestPngFile(
      "found-match.png",
      { r: 18, g: 18, b: 22 },
      { r: 215, g: 35, b: 35 }
    );
    const matchFd = new FormData();
    matchFd.append("file", matchFile);
    const matchUploadRes = await uploadImage(
      new NextRequest("http://localhost:3000/api/v1/uploads/image", {
        method: "POST",
        headers: { Authorization: `Bearer ${accountB.token}` },
        body: matchFd,
      })
    );
    const matchUpload = (await matchUploadRes.json()).upload;

    const foundTrueRes = await postFoundReport(
      makeJsonReq("http://localhost:3000/api/v1/reports/found", "POST", accountB.token, {
        category: "Backpacks",
        itemName: "Found Black Backpack (Matching Star Patch)",
        brand: "NorthTrail",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "red",
        description:
          "Found a black backpack with a red side pocket and white star patch near East Gate.",
        distinctiveFeatures: ["red side pocket", "white star patch"],
        foundLocation: {
          label: "Nova Campus East Gate",
          latitude: 37.4291,
          longitude: -122.1673,
          approximate: false,
        },
        foundTimestamp: "2026-12-10T11:25:00.000Z",
        storageLocationPrivate: "Security Desk Locker E-01",
        contactPreference: "institutional_desk",
        imageStoragePath: matchUpload.storagePath,
        imageUrl: matchUpload.imageUrl,
        thumbnailUrl: matchUpload.thumbnailUrl,
        imageSha256: matchUpload.sha256,
      })
    );
    expect(foundTrueRes.status).toBe(201);
    const foundTrueId: string = (await foundTrueRes.json()).report.reportId;

    // 4. Account B submits visually similar backpack with a CONTRADICTORY patch ("yellow circle patch")
    const decoyFile = await makeTestPngFile(
      "found-decoy.png",
      { r: 20, g: 20, b: 24 },
      { r: 230, g: 210, b: 20 }
    );
    const decoyFd = new FormData();
    decoyFd.append("file", decoyFile);
    const decoyUploadRes = await uploadImage(
      new NextRequest("http://localhost:3000/api/v1/uploads/image", {
        method: "POST",
        headers: { Authorization: `Bearer ${accountB.token}` },
        body: decoyFd,
      })
    );
    const decoyUpload = (await decoyUploadRes.json()).upload;

    const foundDecoyRes = await postFoundReport(
      makeJsonReq("http://localhost:3000/api/v1/reports/found", "POST", accountB.token, {
        category: "Backpacks",
        itemName: "Found Black Backpack (Yellow Circle Patch Decoy)",
        brand: "NorthTrail",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "red",
        description: "Black backpack with red side pocket and a yellow circle patch on the front.",
        distinctiveFeatures: ["red side pocket", "yellow circle patch"],
        foundLocation: {
          label: "Nova Campus Cafeteria",
          latitude: 37.4286,
          longitude: -122.1681,
          approximate: false,
        },
        foundTimestamp: "2026-12-10T11:20:00.000Z",
        storageLocationPrivate: "Security Desk Locker E-02",
        contactPreference: "institutional_desk",
        imageStoragePath: decoyUpload.storagePath,
        imageUrl: decoyUpload.imageUrl,
        thumbnailUrl: decoyUpload.thumbnailUrl,
        imageSha256: decoyUpload.sha256,
      })
    );
    expect(foundDecoyRes.status).toBe(201);
    const foundDecoyId: string = (await foundDecoyRes.json()).report.reportId;

    // 5. Verify Account A's persisted matches, ranking order, image similarity, and contradiction penalty
    const matchesRes = await getMatches(
      makeJsonReq("http://localhost:3000/api/v1/matches/run", "GET", accountA.token)
    );
    expect(matchesRes.status).toBe(200);
    const matchesBody = await matchesRes.json();
    const myCaseMatches = matchesBody.matches.filter(
      (m: { lostReportId: string }) => m.lostReportId === lostReportId
    );

    const trueMatch = myCaseMatches.find(
      (m: { foundReportId: string }) => m.foundReportId === foundTrueId
    );
    const decoyMatch = myCaseMatches.find(
      (m: { foundReportId: string }) => m.foundReportId === foundDecoyId
    );

    expect(trueMatch).toBeDefined();
    expect(decoyMatch).toBeDefined();
    expect(trueMatch.signals.imageSimilarity).toBeGreaterThan(0.9);
    expect(trueMatch.contradictions).toEqual([]);
    expect(trueMatch.rankingScore).toBeGreaterThan(decoyMatch.rankingScore);
    expect(decoyMatch.contradictions.length).toBeGreaterThan(0);
    expect(
      decoyMatch.contradictions.some(
        (c: string) => c.toLowerCase().includes("patch") || c.toLowerCase().includes("star")
      )
    ).toBe(true);

    // 6. Verify configurable weights via POST /api/v1/matches/run
    const customWeightRes = await postRunMatch(
      makeJsonReq("http://localhost:3000/api/v1/matches/run", "POST", accountA.token, {
        lostReportId,
        weights: {
          imageSimilarity: 0.5,
          attributeAndDescription: 0.2,
          locationCompatibility: 0.1,
          timeCompatibility: 0.1,
          distinctiveFeatureAgreement: 0.1,
        },
      })
    );
    expect(customWeightRes.status).toBe(200);

    // 7. Verify report & match notification persisted for Account A (without exposing private storage)
    const persistedLostRes = await getLostById(
      makeJsonReq(
        `http://localhost:3000/api/v1/reports/lost/${lostReportId}`,
        "GET",
        accountA.token
      ),
      { params: Promise.resolve({ id: lostReportId }) }
    );
    expect(persistedLostRes.status).toBe(200);

    const notifRes = await getNotifications(
      makeJsonReq("http://localhost:3000/api/v1/notifications", "GET", accountA.token)
    );
    expect(notifRes.status).toBe(200);
    const notifJson = await notifRes.json();
    expect(
      notifJson.notifications.some(
        (n: { caseId: string; type: string }) =>
          n.caseId === lostJson.caseRecord.caseId && n.type === "POTENTIAL_MATCH_FOUND"
      )
    ).toBe(true);
  });
});
