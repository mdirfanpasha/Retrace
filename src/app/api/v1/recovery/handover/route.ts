import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { confirmRecoveryHandover } from "@/lib/agents/recovery-service";
import { handoverRecoverySchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const body = await req.json();
  const parsed = handoverRecoverySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid handover request." }, { status: 400 });
  }

  try {
    const recovery = await confirmRecoveryHandover({
      recoveryId: parsed.data.recoveryId,
      staffId: auth.actor.uid,
      staffRole: auth.actor.role,
      handoverNotes: parsed.data.handoverNotes,
    });
    return NextResponse.json({ recovery });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Handover failed." },
      { status: 400 }
    );
  }
}
