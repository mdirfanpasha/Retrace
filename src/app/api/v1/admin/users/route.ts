import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { domainRoleToDb } from "@/lib/supabase/mappers";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { assignRoleSchema } from "@/lib/validation/schemas";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["ADMIN"]);
  if ("response" in auth) return auth.response;

  try {
    const users = await retraceRepo.listUsers();
    const scoped = users.filter((u) => u.institutionId === auth.actor.institutionId);
    return NextResponse.json({ users: scoped });
  } catch (err) {
    return handleApiError(err, "admin:users:GET", "Failed to load institution users.");
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["ADMIN"]);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`admin-users:${auth.actor.uid}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  try {
    const parsed = await parseValidatedJson(req, assignRoleSchema);
    if ("response" in parsed) return parsed.response;

    if (parsed.data.uid === auth.actor.uid && parsed.data.role !== "ADMIN") {
      return NextResponse.json(
        { error: "Administrators cannot demote their own active ADMIN account." },
        { status: 409 }
      );
    }

    const existing = await retraceRepo.getUser(parsed.data.uid);
    if (!existing) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    if (existing.institutionId !== auth.actor.institutionId) {
      return NextResponse.json(
        { error: "Forbidden: cannot modify users outside your institution." },
        { status: 403 }
      );
    }

    const admin = getSupabaseAdminClient();
    if (admin) {
      try {
        await admin.auth.admin.updateUserById(parsed.data.uid, {
          app_metadata: {
            role: domainRoleToDb(parsed.data.role),
            institution_id: existing.institutionId,
          },
        });
      } catch {
        // Ignore if uid is an offline local test account without an auth.users record
      }
    }

    const updated = {
      ...existing,
      role: parsed.data.role,
      updatedAt: new Date().toISOString(),
    };
    await retraceRepo.saveUser(updated);

    await recordAuditEvent({
      actorId: auth.actor.uid,
      actorRole: auth.actor.role,
      action: "ASSIGN_USER_ROLE",
      entityType: "user",
      entityId: parsed.data.uid,
      result: "SUCCESS",
      details: `Role updated to ${parsed.data.role}`,
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleApiError(err, "admin:users:POST", "Failed to update user role.");
  }
}
