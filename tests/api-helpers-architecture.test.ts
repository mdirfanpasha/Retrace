import { execSync } from "node:child_process";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  handleApiError,
  parsePaginationLimit,
  parseValidatedJson,
} from "@/lib/server/api-helpers";
import { SupabasePersistenceError } from "@/lib/server/errors";

describe("API Helpers & Architecture Hygiene", () => {
  it("preserves domain status and code for SupabasePersistenceError", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new SupabasePersistenceError("Database offline", 503, "SUPABASE_UNCONFIGURED");
    const res = handleApiError(err, "unit:test", "Fallback error");
    expect(res.status).toBe(503);
    const body = (await res.json()) as { error: string; code: string };
    expect(body).toEqual({ error: "Database offline", code: "SUPABASE_UNCONFIGURED" });
    consoleSpy.mockRestore();
  });

  it("masks internal unexpected error messages behind the safe fallback message", async () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const err = new Error("ENOENT: /private/secrets/db-password.txt");
    const res = handleApiError(err, "unit:test", "Internal storage operation failed.");
    expect(res.status).toBe(500);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Internal storage operation failed.");
    expect(body.error).not.toContain("secrets");
    consoleSpy.mockRestore();
  });

  it("clamps pagination limits safely across missing, invalid, and out-of-range parameters", () => {
    expect(parsePaginationLimit(new NextRequest("https://example.test/api/reports"))).toBe(50);
    expect(parsePaginationLimit(new NextRequest("https://example.test/api/reports?limit=abc"))).toBe(
      50
    );
    expect(parsePaginationLimit(new NextRequest("https://example.test/api/reports?limit=-10"))).toBe(
      1
    );
    expect(parsePaginationLimit(new NextRequest("https://example.test/api/reports?limit=999"))).toBe(
      100
    );
    expect(
      parsePaginationLimit(new NextRequest("https://example.test/api/reports?limit=24.8"), 25, 50)
    ).toBe(24);
  });

  it("rejects malformed JSON and invalid Zod payloads cleanly with 400 status", async () => {
    const schema = z.object({ title: z.string().min(3) });

    const malformedReq = new NextRequest("https://example.test/api/reports", {
      method: "POST",
      body: "{bad json",
    });
    const malformedResult = await parseValidatedJson(malformedReq, schema);
    expect("response" in malformedResult).toBe(true);
    if ("response" in malformedResult) {
      expect(malformedResult.response.status).toBe(400);
    }

    const invalidReq = new NextRequest("https://example.test/api/reports", {
      method: "POST",
      body: JSON.stringify({ title: "x" }),
    });
    const invalidResult = await parseValidatedJson(invalidReq, schema);
    expect("response" in invalidResult).toBe(true);
    if ("response" in invalidResult) {
      expect(invalidResult.response.status).toBe(400);
    }

    const validReq = new NextRequest("https://example.test/api/reports", {
      method: "POST",
      body: JSON.stringify({ title: "Black Backpack" }),
    });
    const validResult = await parseValidatedJson(validReq, schema);
    expect("data" in validResult).toBe(true);
    if ("data" in validResult) {
      expect(validResult.data.title).toBe("Black Backpack");
    }
  });

  it("verifies zero circular runtime imports across src/", () => {
    const out = execSync("npx tsx scripts/check-cycles.ts", { encoding: "utf8" });
    expect(out).toContain("0 circular runtime imports");
  });

  it("returns structured JSON 404/400 instead of empty 500 on verification/start errors", async () => {
    const { POST } = await import("@/app/api/v1/verification/start/route");
    const req = new NextRequest("https://retrace-psi.vercel.app/api/v1/verification/start", {
      method: "POST",
      body: "{malformed",
    });
    const res = await POST(req);
    expect([400, 401]).toContain(res.status);
    const json = (await res.json()) as { error?: string };
    expect(typeof json.error).toBe("string");
  });
});
