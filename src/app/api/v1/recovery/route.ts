import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const all = await retraceRepo.listRecoveries();
    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const recoveries = isStaff ? all : all.filter((r) => r.verifiedClaimantId === auth.actor.uid);
    return NextResponse.json({ recoveries });
  } catch (err) {
    return handleApiError(err, "recovery:GET", "Failed to load recovery records.");
  }
}
