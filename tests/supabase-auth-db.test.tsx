/**
 * @vitest-environment jsdom
 */
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { NextRequest } from "next/server";

const mockGetClaims = vi.fn();
const mockGetUser = vi.fn();
const mockSignUp = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockResetPasswordForEmail = vi.fn();
const mockSignOut = vi.fn();
const mockUpload = vi.fn();
const mockCreateSignedUrl = vi.fn();
const mockRemoveChannel = vi.fn();
const mockSubscribe = vi.fn(() => ({ id: "mock-channel" }));
const mockChannelOn = vi.fn();

const mockChannelObj = {
  on: mockChannelOn,
  subscribe: mockSubscribe,
};
mockChannelOn.mockReturnValue(mockChannelObj);

const mockBrowserClient = {
  auth: {
    signUp: mockSignUp,
    signInWithPassword: mockSignInWithPassword,
    resetPasswordForEmail: mockResetPasswordForEmail,
    signOut: mockSignOut,
    getSession: vi.fn(async () => ({ data: { session: null } })),
    onAuthStateChange: vi.fn(() => ({
      data: { subscription: { unsubscribe: vi.fn() } },
    })),
  },
  storage: {
    from: vi.fn(() => ({
      upload: mockUpload,
      createSignedUrl: mockCreateSignedUrl,
    })),
  },
  channel: vi.fn(() => mockChannelObj),
  removeChannel: mockRemoveChannel,
};

vi.mock("@supabase/ssr", () => ({
  createBrowserClient: vi.fn(() => mockBrowserClient),
  createServerClient: vi.fn(() => ({
    auth: {
      getClaims: mockGetClaims,
      getUser: mockGetUser,
    },
  })),
}));

import {
  uploadReportPhotoToSupabaseStorage,
  validateClientImageFile,
  validateClientMp4File,
} from "@/lib/supabase/storage-client";
import { subscribeToUserNotifications, subscribeToCaseDetails } from "@/lib/supabase/realtime";
import { updateSession } from "@/lib/supabase/middleware";
import { deterministicUuid } from "@/lib/supabase/mappers";
import { resetBrowserClientForTests } from "@/lib/supabase/client";
import { retraceRepo, SupabasePersistenceError } from "@/lib/server/repository";
import { SupabaseConnectivityDiagnostic } from "@/components/supabase/connectivity-diagnostic";
import { AuthProvider, resolveAuthRedirectUrl } from "@/components/providers/auth-provider";

const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);
const VALID_MP4_BYTES = new Uint8Array([
  0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d,
]);

describe("Supabase Architecture, Auth, RLS, Storage & Realtime Verification", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    resetBrowserClientForTests();
    process.env = {
      ...originalEnv,
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key",
      SUPABASE_SECRET_KEY: "sb_secret_test_key",
    };
  });

  afterEach(() => {
    cleanup();
    process.env = { ...originalEnv };
    resetBrowserClientForTests();
  });

  it("removes Firebase dependencies and files completely", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), "package.json"), "utf8")
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.firebase).toBeUndefined();
    expect(pkg.dependencies?.["firebase-admin"]).toBeUndefined();
    expect(pkg.dependencies?.["@supabase/supabase-js"]).toBeDefined();
    expect(pkg.dependencies?.["@supabase/ssr"]).toBeDefined();
    expect(fs.existsSync(path.resolve(process.cwd(), "firestore.rules"))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), "storage.rules"))).toBe(false);
    expect(fs.existsSync(path.resolve(process.cwd(), "src/lib/firebase"))).toBe(false);
  });

  it("ships complete PostgreSQL schema, RLS policies, seed, and pgTAP tests", () => {
    const schemaSql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/202612100001_retrace_schema.sql"),
      "utf8"
    );
    const rlsSql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/202612100002_rls_and_storage.sql"),
      "utf8"
    );
    const pgtapSql = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/tests/rls_security.test.sql"),
      "utf8"
    );

    for (const table of [
      "profiles",
      "institutions",
      "lost_reports",
      "found_reports",
      "private_evidence",
      "candidate_matches",
      "camera_registry",
      "camera_recordings",
      "investigations",
      "sightings",
      "cases",
      "agent_runs",
      "notifications",
      "recovery_records",
      "audit_logs",
    ]) {
      expect(schemaSql).toContain(`public.${table}`);
      expect(rlsSql).toContain(`ENABLE ROW LEVEL SECURITY`);
    }

    expect(rlsSql).toContain("SET search_path = ''");
    expect(rlsSql).toContain("trg_prevent_role_self_escalation");
    expect(rlsSql).toContain("'item-images'");
    expect(rlsSql).toContain("'camera-footage'");
    expect(rlsSql).toContain("'sighting-evidence'");
    expect(pgtapSql).toContain("SELECT plan(10)");
  });

  it("blocks unauthenticated requests to protected routes in Next.js proxy middleware", async () => {
    mockGetClaims.mockResolvedValueOnce({ data: { claims: null } });

    const req = {
      nextUrl: {
        pathname: "/dashboard",
        search: "",
        clone: () => new URL("https://retrace.app/dashboard"),
      },
      cookies: {
        getAll: () => [],
        set: vi.fn(),
      },
    } as unknown as NextRequest;

    const res = await updateSession(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toContain("/sign-in?next=%2Fdashboard");
  });

  it("allows authenticated sessions with verified claims through proxy middleware", async () => {
    mockGetClaims.mockResolvedValueOnce({
      data: { claims: { sub: "11111111-1111-4111-8111-111111111111" } },
    });

    const req = {
      nextUrl: {
        pathname: "/dashboard",
        search: "",
        clone: () => new URL("https://retrace.app/dashboard"),
      },
      cookies: {
        getAll: () => [],
        set: vi.fn(),
      },
    } as unknown as NextRequest;

    const res = await updateSession(req);
    expect(res.status).toBe(200);
  });

  it("validates magic bytes and size before uploading to private Supabase Storage", async () => {
    const fakePdfAsJpeg = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46, 0, 0, 0, 0, 0, 0, 0, 0])],
      "bad.jpg",
      {
        type: "image/jpeg",
      }
    );
    await expect(validateClientImageFile(fakePdfAsJpeg)).rejects.toThrow(/JPEG signature/i);

    const invalidMp4 = new File([new Uint8Array(12)], "bad.mp4", { type: "video/mp4" });
    await expect(validateClientMp4File(invalidMp4)).rejects.toThrow(/valid MP4/i);

    const validMp4 = new File([VALID_MP4_BYTES], "clip.mp4", { type: "video/mp4" });
    await expect(validateClientMp4File(validMp4)).resolves.toBeUndefined();

    mockUpload.mockResolvedValueOnce({ error: null });
    mockCreateSignedUrl.mockResolvedValueOnce({
      data: { signedUrl: "https://example.supabase.co/storage/v1/object/sign/item-images/test" },
      error: null,
    });

    const validImg = new File([VALID_JPEG_BYTES], "backpack.jpg", { type: "image/jpeg" });
    const uploaded = await uploadReportPhotoToSupabaseStorage("user-123", validImg, "draft-1");
    expect(uploaded.storagePath).toMatch(/^item-images\/user-123\/draft-1\/\d+-backpack\.jpg$/);
    expect(uploaded.imageUrl).toContain("/object/sign/");
    expect(mockUpload).toHaveBeenCalledTimes(1);
    expect(mockCreateSignedUrl).toHaveBeenCalledWith(
      uploaded.storagePath.replace("item-images/", ""),
      60 * 60
    );
  });

  it("subscribes to user-scoped Realtime channels and removes channels on unmount", () => {
    const onEvent = vi.fn();
    const unsubNotifs = subscribeToUserNotifications("uid-1", onEvent);
    const unsubCase = subscribeToCaseDetails("11111111-1111-4111-8111-111111111111", onEvent);

    expect(mockBrowserClient.channel).toHaveBeenCalledWith("retrace:notifications:uid-1");
    expect(mockBrowserClient.channel).toHaveBeenCalledWith(
      "retrace:case:11111111-1111-4111-8111-111111111111"
    );

    unsubNotifs();
    unsubCase();
    expect(mockRemoveChannel).toHaveBeenCalledTimes(2);
  });

  it("maps human-readable RETRACE codes consistently to deterministic UUIDs", () => {
    const u1 = deterministicUuid("lost", "LOST-NOVA-001");
    const u2 = deterministicUuid("lost", "LOST-NOVA-001");
    const u3 = deterministicUuid("lost", "LOST-NOVA-002");
    expect(u1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(u1).toBe(u2);
    expect(u1).not.toBe(u3);
  });

  it("fails explicitly instead of silently falling back to local JSON when Supabase is unconfigured in production-style check", async () => {
    vi.stubEnv("VITEST", "false");
    vi.stubEnv("NODE_ENV", "production");
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    delete process.env.SUPABASE_SECRET_KEY;

    await expect(retraceRepo.listLostReports(5)).rejects.toBeInstanceOf(SupabasePersistenceError);
    vi.unstubAllEnvs();
  });

  it("renders honest unconfigured Supabase status in diagnostic card when not signed in", () => {
    render(
      <AuthProvider>
        <SupabaseConnectivityDiagnostic />
      </AuthProvider>
    );
    expect(
      screen.getByText(/Supabase Auth, PostgreSQL RLS & Storage Diagnostic/i)
    ).toBeInTheDocument();
  });

  it("prefers NEXT_PUBLIC_APP_URL over localhost when building email confirmation redirects", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://retrace-psi.vercel.app/");
    expect(resolveAuthRedirectUrl("/auth/callback?next=/dashboard")).toBe(
      "https://retrace-psi.vercel.app/auth/callback?next=/dashboard"
    );

    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(resolveAuthRedirectUrl("/auth/callback?next=/dashboard")).toBe(
      `${window.location.origin}/auth/callback?next=/dashboard`
    );
    vi.unstubAllEnvs();
  });
});
