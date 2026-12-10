import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { confirmRecoveryHandover } from "@/lib/agents/recovery-service";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { SupabasePersistenceError } from "@/lib/server/errors";
import { handoverRecoverySchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  try {
    const parsed = await parseValidatedJson(req, handoverRecoverySchema);
    if ("response" in parsed) return parsed.response;

    const recovery = await confirmRecoveryHandover({
      recoveryId: parsed.data.recoveryId,
      staffId: auth.actor.uid,
      staffRole: auth.actor.role,
      handoverNotes: parsed.data.handoverNotes,
    });
    return NextResponse.json({ recovery });
  } catch (err) {
    if (err instanceof SupabasePersistenceError) {
      return handleApiError(err, "recovery:handover:POST", "Handover failed.");
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Handover failed." },
      { status: 400 }
    );
  }
}
