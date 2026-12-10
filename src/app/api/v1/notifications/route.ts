import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const notifications = await retraceRepo.listNotifications(auth.actor.uid);
    return NextResponse.json({ notifications });
  } catch (err) {
    return handleApiError(err, "notifications:GET", "Failed to load notifications.");
  }
}
