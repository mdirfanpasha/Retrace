import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { retraceRepo, SupabasePersistenceError } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const notifications = await retraceRepo.listNotifications(auth.actor.uid);
    return NextResponse.json({ notifications });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load notifications." },
      { status: err instanceof SupabasePersistenceError ? 503 : 500 }
    );
  }
}
