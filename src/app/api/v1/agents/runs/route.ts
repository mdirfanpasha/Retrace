import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const caseId = req.nextUrl.searchParams.get("caseId") || undefined;
  const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";

  if (caseId && !isStaff) {
    const c = await retraceRepo.getCase(caseId);
    if (!c || c.ownerId !== auth.actor.uid) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  } else if (!caseId && !isStaff) {
    return NextResponse.json(
      { error: "Forbidden: staff role required for global runs." },
      { status: 403 }
    );
  }

  const runs = await retraceRepo.listAgentRuns(caseId, 100);
  return NextResponse.json({ runs });
}
