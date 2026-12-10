import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { runCameraInvestigationAgent } from "@/lib/agents/orchestrator";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { startInvestigationSchema } from "@/lib/validation/schemas";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`inv-start:${auth.actor.uid}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded for camera investigation." },
      { status: 429 }
    );
  }

  try {
    const parsed = await parseValidatedJson(req, startInvestigationSchema);
    if ("response" in parsed) return parsed.response;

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
  } catch (err) {
    return handleApiError(err, "investigations:start:POST", "Failed to start investigation.");
  }
}
