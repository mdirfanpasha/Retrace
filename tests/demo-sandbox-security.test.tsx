/**
 * @vitest-environment jsdom
 */
import * as React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { NextRequest } from "next/server";

import { GET as getDemoSandbox, POST as postDemoSandbox } from "@/app/api/v1/demo/sandbox/route";
import { GET as getProtectedLostReports } from "@/app/api/v1/reports/lost/route";
import { GET as getProtectedUsers, POST as postAdminUsers } from "@/app/api/v1/admin/users/route";
import { POST as postRecoveryApprove } from "@/app/api/v1/recovery/approve/route";
import { POST as postFootageUpload } from "@/app/api/v1/footage/upload/route";
import { retraceRepo } from "@/lib/server/repository";
import { issueLocalEvalToken } from "@/lib/server/auth";
import LandingPage from "@/app/page";
import { AuthProvider } from "@/components/providers/auth-provider";

describe("Public AI Evaluator Mode (/demo) — Isolation & Security Acceptance", () => {
  beforeEach(async () => {
    cleanup();
    await postDemoSandbox(
      new NextRequest("http://localhost:3000/api/v1/demo/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset" }),
      })
    );
  });

  it("renders Explore RETRACE Demo entry button on the public landing page", () => {
    render(
      <AuthProvider>
        <LandingPage />
      </AuthProvider>
    );
    const demoLinks = screen.getAllByRole("link", { name: /Explore.*Demo/i });
    expect(demoLinks.length).toBeGreaterThanOrEqual(1);
    expect(demoLinks[0]).toHaveAttribute("href", "/demo");
  });

  it("returns isolated synthetic Nova Campus dataset without exposing private clues, real users, or real CCTV", async () => {
    const res = await getDemoSandbox();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.isDemoData).toBe(true);
    expect(data.lostReports.length).toBeGreaterThanOrEqual(2);
    expect(data.foundReports.length).toBeGreaterThanOrEqual(4);
    expect(data.matches.length).toBeGreaterThanOrEqual(2);
    expect(data.sightings.every((s: { syntheticDemo?: boolean }) => s.syntheticDemo === true)).toBe(true);
    expect(data.agentRuns.length).toBe(6);

    // Top backpack match must beat decoys deterministically
    const backpackMatches = data.matches.filter(
      (m: { lostReportId: string }) => m.lostReportId === "LOST-DEMO-001"
    );
    expect(backpackMatches[0].foundReportId).toBe("FOUND-DEMO-001");
    expect(backpackMatches[0].rankingScore).toBeGreaterThan(backpackMatches[1].rankingScore);

    // Must never contain real private evidence or real email addresses
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain("privateOwnershipClues");
    expect(serialized).not.toContain("@gmail.com");
    expect(serialized).not.toContain("SUPABASE_SECRET_KEY");
  });

  it("allows synthetic sandbox report creation & reset without leaking into production repository", async () => {
    const beforeProdCount = (await retraceRepo.listLostReports(50)).length;

    const createRes = await postDemoSandbox(
      new NextRequest("http://localhost:3000/api/v1/demo/sandbox", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.42",
        },
        body: JSON.stringify({
          action: "create_lost",
          itemName: "Sandbox Teal Umbrella",
          category: "Other accessories",
          primaryColor: "teal",
          secondaryColor: "silver",
          description: "Teal folding umbrella left near Student Union Plaza.",
          distinctiveFeatures: ["curved wooden handle"],
          locationLabel: "Student Union Plaza (DEMO)",
          latitude: 37.427,
          longitude: -122.1685,
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdSnapshot = await createRes.json();
    expect(
      createdSnapshot.lostReports.some(
        (r: { publicAttributes: { itemName: string } }) =>
          r.publicAttributes.itemName === "Sandbox Teal Umbrella"
      )
    ).toBe(true);

    // Production repository must remain untouched
    const afterProdCount = (await retraceRepo.listLostReports(50)).length;
    expect(afterProdCount).toBe(beforeProdCount);

    // Reset restores initial demo state
    const resetRes = await postDemoSandbox(
      new NextRequest("http://localhost:3000/api/v1/demo/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-forwarded-for": "198.51.100.42" },
        body: JSON.stringify({ action: "reset" }),
      })
    );
    const resetData = await resetRes.json();
    expect(
      resetData.lostReports.some(
        (r: { publicAttributes: { itemName: string } }) =>
          r.publicAttributes.itemName === "Sandbox Teal Umbrella"
      )
    ).toBe(false);
  });

  it("blocks unauthenticated demo visitors from real user reports, admin settings, footage, and staff recovery", async () => {
    const lostRes = await getProtectedLostReports(
      new NextRequest("http://localhost:3000/api/v1/reports/lost")
    );
    expect(lostRes.status).toBe(401);

    const adminGetRes = await getProtectedUsers(
      new NextRequest("http://localhost:3000/api/v1/admin/users")
    );
    expect(adminGetRes.status).toBe(401);

    const adminPostRes = await postAdminUsers(
      new NextRequest("http://localhost:3000/api/v1/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uid: "any", role: "ADMIN" }),
      })
    );
    expect(adminPostRes.status).toBe(401);

    const recoveryRes = await postRecoveryApprove(
      new NextRequest("http://localhost:3000/api/v1/recovery/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: "CASE-DEMO-001", approved: true }),
      })
    );
    expect(recoveryRes.status).toBe(401);

    const footageRes = await postFootageUpload(
      new NextRequest("http://localhost:3000/api/v1/footage/upload", { method: "POST" })
    );
    expect(footageRes.status).toBe(401);

    // Even an authenticated USER cannot escalate role or approve recovery
    const userSession = issueLocalEvalToken("user-student-1")!;
    const escalateRes = await postAdminUsers(
      new NextRequest("http://localhost:3000/api/v1/admin/users", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${userSession.token}`,
        },
        body: JSON.stringify({ uid: userSession.user.uid, role: "ADMIN" }),
      })
    );
    expect(escalateRes.status).toBe(403);
  });
});
