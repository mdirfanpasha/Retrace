import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { runCameraInvestigationAgent } from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";
import { startInvestigationSchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const body = await req.json();
  const parsed = startInvestigationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid investigation request." }, { status: 400 });
  }

  const caseRecord = await retraceRepo.getCase(parsed.data.caseId);
  if (!caseRecord) return NextResponse.json({ error: "Case not found." }, { status: 404 });

  const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
  if (caseRecord.ownerId !== auth.actor.uid && !isStaff) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const result = await runCameraInvestigationAgent({
    caseId: parsed.data.caseId,
    actorId: auth.actor.uid,
    actorRole: auth.actor.role,
    requestedCameraIds: parsed.data.cameraIds,
  });

  return NextResponse.json(result);
}
