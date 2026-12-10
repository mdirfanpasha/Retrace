import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const match = await retraceRepo.getMatch(id);
  if (!match) return NextResponse.json({ error: "Match not found." }, { status: 404 });

  const caseRecord = await retraceRepo.getCase(match.caseId);
  const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
  if (caseRecord && caseRecord.ownerId !== auth.actor.uid && !isStaff) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const [lost, found] = await Promise.all([
    retraceRepo.getLostReport(match.lostReportId),
    retraceRepo.getFoundReport(match.foundReportId),
  ]);

  return NextResponse.json({
    match,
    lostReport: lost,
    foundReport: found
      ? {
          ...found,
          storageLocationPrivate: isStaff
            ? found.storageLocationPrivate
            : "Protected — available to authorised staff only",
        }
      : null,
  });
}
