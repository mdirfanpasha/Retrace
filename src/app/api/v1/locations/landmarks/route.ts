import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const landmarks = await retraceRepo.listCampusLocations(auth.actor.institutionId);
    return NextResponse.json({ landmarks });
  } catch (err) {
    return handleApiError(err, "locations:landmarks:GET", "Failed to load campus landmarks.");
  }
}
