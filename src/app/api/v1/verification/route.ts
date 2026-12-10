import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const all = await retraceRepo.listVerifications();
    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const sessions = isStaff ? all : all.filter((v) => v.claimantId === auth.actor.uid);
    return NextResponse.json({ verifications: sessions });
  } catch (err) {
    return handleApiError(err, "verification:GET", "Failed to load verification sessions.");
  }
}
