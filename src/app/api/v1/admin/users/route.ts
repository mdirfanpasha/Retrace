import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { domainRoleToDb } from "@/lib/supabase/mappers";
import { requireAuth } from "@/lib/server/auth";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";
import { assignRoleSchema } from "@/lib/validation/schemas";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["ADMIN"]);
  if ("response" in auth) return auth.response;

  const users = await retraceRepo.listUsers();
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["ADMIN"]);
  if ("response" in auth) return auth.response;

  const body = await req.json();
  const parsed = assignRoleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid role assignment request." }, { status: 400 });
  }

  const existing = await retraceRepo.getUser(parsed.data.uid);
  if (!existing) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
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
}
