import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/server/auth";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";

const instUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(4).max(500),
  retentionDays: z.number().int().min(1).max(365),
  maxVerificationAttempts: z.number().int().min(1).max(10),
  requireStaffHandoverApproval: z.boolean(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  await ensureNovaCampusSeeded();
  const institution = await retraceRepo.getInstitution(auth.actor.institutionId);
  return NextResponse.json({ institution });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, ["ADMIN"]);
  if ("response" in auth) return auth.response;

  const body = await req.json();
  const parsed = instUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid institution settings." }, { status: 400 });
  }

  const current = await retraceRepo.getInstitution(auth.actor.institutionId);
  if (!current) {
    return NextResponse.json({ error: "Institution not found." }, { status: 404 });
  }

  const updated = {
    ...current,
    name: parsed.data.name,
    description: parsed.data.description,
    settings: {
      retentionDays: parsed.data.retentionDays,
      maxVerificationAttempts: parsed.data.maxVerificationAttempts,
      requireStaffHandoverApproval: parsed.data.requireStaffHandoverApproval,
    },
  };
  await retraceRepo.saveInstitution(updated);

  await recordAuditEvent({
    actorId: auth.actor.uid,
    actorRole: auth.actor.role,
    action: "UPDATE_INSTITUTION_CONFIG",
    entityType: "institution",
    entityId: current.institutionId,
    result: "SUCCESS",
  });

  return NextResponse.json({ institution: updated });
}
