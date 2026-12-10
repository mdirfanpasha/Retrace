import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { approveOrRejectRecovery } from "@/lib/agents/recovery-service";
import { approveRecoverySchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const body = await req.json();
  const parsed = approveRecoverySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid recovery approval payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const recovery = await approveOrRejectRecovery({
      ...parsed.data,
      staffId: auth.actor.uid,
      staffRole: auth.actor.role,
    });
    return NextResponse.json({ recovery });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Recovery approval failed." },
      { status: 400 }
    );
  }
}
