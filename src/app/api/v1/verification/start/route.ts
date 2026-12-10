import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { startOwnershipVerification } from "@/lib/agents/orchestrator";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { startVerificationSchema } from "@/lib/validation/schemas";

export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`ver-start:${auth.actor.uid}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Verification rate limit exceeded." }, { status: 429 });
  }

  try {
    const parsed = await parseValidatedJson(req, startVerificationSchema);
    if ("response" in parsed) return parsed.response;

    const caseRecord = await retraceRepo.getCase(parsed.data.caseId);
    if (!caseRecord) return NextResponse.json({ error: "Case not found." }, { status: 404 });

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    if (caseRecord.ownerId !== auth.actor.uid && !isStaff) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const session = await startOwnershipVerification({
      caseId: parsed.data.caseId,
      matchId: parsed.data.matchId,
      claimantId: caseRecord.ownerId,
    });

    return NextResponse.json({ verification: session }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message.includes("No private ownership evidence")) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(
      err,
      "verification:start:POST",
      "Failed to start ownership verification."
    );
  }
}
