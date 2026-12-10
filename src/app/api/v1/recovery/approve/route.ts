import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { approveOrRejectRecovery } from "@/lib/agents/recovery-service";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { SupabasePersistenceError } from "@/lib/server/errors";
import { approveRecoverySchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  try {
    const parsed = await parseValidatedJson(req, approveRecoverySchema);
    if ("response" in parsed) return parsed.response;

    const recovery = await approveOrRejectRecovery({
      ...parsed.data,
      staffId: auth.actor.uid,
      staffRole: auth.actor.role,
    });
    return NextResponse.json({ recovery });
  } catch (err) {
    if (err instanceof SupabasePersistenceError) {
      return handleApiError(err, "recovery:approve:POST", "Recovery approval failed.");
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Recovery approval failed." },
      { status: 400 }
    );
  }
}
