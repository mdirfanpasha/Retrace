import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { retraceRepo, SupabasePersistenceError } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const all = await retraceRepo.listRecoveries();
    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const recoveries = isStaff ? all : all.filter((r) => r.verifiedClaimantId === auth.actor.uid);
    return NextResponse.json({ recoveries });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load recovery records." },
      { status: err instanceof SupabasePersistenceError ? 503 : 500 }
    );
  }
}
