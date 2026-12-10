import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isLocalTestFallbackAllowed, isSupabaseClientConfigured } from "@/lib/env";
import {
  createSupabaseServerClient,
  createSupabaseUserClientForToken,
} from "@/lib/supabase/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { dbRoleToDomain } from "@/lib/supabase/mappers";
import { setRequestAuthContext } from "@/lib/server/request-context";
import type { UserProfile, UserRole } from "@/types/domain";

export interface AuthenticatedActor {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  institutionId: string;
  authMode: "supabase" | "local_test";
}

export const LOCAL_EVAL_PERSONAS: Record<string, UserProfile> = {
  "user-student-1": {
    uid: "user-student-1",
    displayName: "Maya Lin",
    email: "maya.lin@novacampus.edu",
    role: "USER",
    institutionId: "nova-campus",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
  },
  "user-finder-1": {
    uid: "user-finder-1",
    displayName: "Jordan Patel",
    email: "jordan.patel@novacampus.edu",
    role: "USER",
    institutionId: "nova-campus",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
  },
  "staff-nova-1": {
    uid: "staff-nova-1",
    displayName: "Officer Elena Vance",
    email: "elena.vance@novacampus.edu",
    role: "STAFF",
    institutionId: "nova-campus",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
  },
  "admin-nova-1": {
    uid: "admin-nova-1",
    displayName: "Dr. Aris Thorne",
    email: "aris.thorne@novacampus.edu",
    role: "ADMIN",
    institutionId: "nova-campus",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
  },
};

function getLocalSigningSecret(): string {
  return process.env.VIDEO_WORKER_SERVICE_TOKEN || "retrace-local-test-hmac-secret-dev-only";
}

export function issueLocalEvalToken(
  personaId: string
): { token: string; user: UserProfile } | null {
  if (!isLocalTestFallbackAllowed()) return null;
  const user = LOCAL_EVAL_PERSONAS[personaId];
  if (!user) return null;

  const payload = Buffer.from(
    JSON.stringify({
      uid: user.uid,
      iat: Date.now(),
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString("base64url");

  const sig = crypto
    .createHmac("sha256", getLocalSigningSecret())
    .update(payload)
    .digest("base64url");

  return { token: `local.${payload}.${sig}`, user };
}

function verifyLocalEvalToken(token: string): AuthenticatedActor | null {
  if (!isLocalTestFallbackAllowed()) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "local") return null;
  const [, payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getLocalSigningSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid: string;
      exp: number;
    };
    if (!parsed.uid || parsed.exp < Date.now()) return null;
    const persona = LOCAL_EVAL_PERSONAS[parsed.uid];
    if (!persona) return null;
    return {
      uid: persona.uid,
      email: persona.email,
      displayName: persona.displayName,
      role: persona.role,
      institutionId: persona.institutionId,
      authMode: "local_test",
    };
  } catch {
    return null;
  }
}

export async function authenticateRequest(req: NextRequest): Promise<AuthenticatedActor | null> {
  const authHeader = req.headers.get("authorization");
  const bearerToken = authHeader?.startsWith("Bearer ")
    ? authHeader.slice("Bearer ".length).trim()
    : undefined;

  if (bearerToken?.startsWith("local.")) {
    const actor = verifyLocalEvalToken(bearerToken);
    if (actor) {
      setRequestAuthContext({ uid: actor.uid, authMode: "local_test" });
    }
    return actor;
  }

  if (isSupabaseClientConfigured()) {
    const supabase = bearerToken
      ? createSupabaseUserClientForToken(bearerToken)
      : await createSupabaseServerClient();

    if (!supabase) return null;

    const { data: userRes, error: authErr } = bearerToken
      ? await supabase.auth.getUser(bearerToken)
      : await supabase.auth.getUser();

    if (authErr || !userRes?.user) {
      return null;
    }

    const sbUser = userRes.user;

    // Fetch authoritative role & institution from protected `profiles` table (never user_metadata)
    const admin = getSupabaseAdminClient();
    const reader = admin ?? supabase;

    const { data: profileRow } = await reader
      .from("profiles")
      .select("full_name, email, role, institution_id")
      .eq("id", sbUser.id)
      .maybeSingle();

    let institutionSlug = "nova-campus";
    if (profileRow?.institution_id) {
      const { data: instRow } = await reader
        .from("institutions")
        .select("slug")
        .eq("id", profileRow.institution_id)
        .maybeSingle();
      if (instRow?.slug) institutionSlug = instRow.slug;
    }

    const appMetaRole =
      typeof sbUser.app_metadata?.role === "string" ? sbUser.app_metadata.role : undefined;
    const authoritativeRole = dbRoleToDomain(profileRow?.role ?? appMetaRole ?? "user");

    const actor: AuthenticatedActor = {
      uid: sbUser.id,
      email: profileRow?.email || sbUser.email || "",
      displayName:
        profileRow?.full_name ||
        (typeof sbUser.user_metadata?.full_name === "string"
          ? sbUser.user_metadata.full_name
          : undefined) ||
        sbUser.email ||
        "RETRACE User",
      role: authoritativeRole,
      institutionId: institutionSlug,
      authMode: "supabase",
    };

    setRequestAuthContext({
      uid: actor.uid,
      bearerToken,
      authMode: "supabase",
      supabaseClient: supabase,
    });

    return actor;
  }

  return null;
}

export async function requireAuth(
  req: NextRequest,
  allowedRoles?: UserRole[]
): Promise<{ actor: AuthenticatedActor } | { response: NextResponse }> {
  const actor = await authenticateRequest(req);
  if (!actor) {
    return {
      response: NextResponse.json(
        { error: "Unauthorized: valid authentication session required." },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(actor.role)) {
    return {
      response: NextResponse.json(
        {
          error: `Forbidden: requires role ${allowedRoles.join(" or ")}. Current role: ${actor.role}.`,
        },
        { status: 403 }
      ),
    };
  }

  return { actor };
}
