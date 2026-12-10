import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { retraceRepo, SupabasePersistenceError } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    await ensureNovaCampusSeeded();

    const [allCases, allLost, allFound, allMatches, notifications, cameras] = await Promise.all([
      retraceRepo.listCases(100),
      retraceRepo.listLostReports(100),
      retraceRepo.listFoundReports(100),
      retraceRepo.listMatches(200),
      retraceRepo.listNotifications(auth.actor.uid),
      retraceRepo.listCameras(),
    ]);

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const cases = isStaff ? allCases : allCases.filter((c) => c.ownerId === auth.actor.uid);
    const ownedCaseIds = new Set(cases.map((c) => c.caseId));
    const matches = isStaff ? allMatches : allMatches.filter((m) => ownedCaseIds.has(m.caseId));

    const myLost = isStaff ? allLost : allLost.filter((l) => l.ownerId === auth.actor.uid);
    const myFound = isStaff ? allFound : allFound.filter((f) => f.finderId === auth.actor.uid);

    const sourceForCounts = cases.length > 0 ? cases : myLost;
    const recoveredCount = sourceForCounts.filter(
      (c) => c.status === "RECOVERED" || c.status === "CLOSED"
    ).length;
    const activeReportsCount = sourceForCounts.filter(
      (c) => c.status !== "RECOVERED" && c.status !== "CLOSED" && c.status !== "REJECTED"
    ).length;

    const recentActivity = [
      ...myLost.map((l) => ({
        id: l.reportId,
        caseId: l.caseId,
        itemName: l.publicAttributes.itemName,
        type: "Lost" as const,
        date: l.createdAt,
        status: l.status,
        thumbnailUrl: l.thumbnailUrl,
        href: `/investigations/${l.caseId}`,
      })),
      ...myFound.map((f) => ({
        id: f.reportId,
        caseId: undefined,
        itemName: f.publicAttributes.itemName,
        type: "Found" as const,
        date: f.createdAt,
        status: f.status,
        thumbnailUrl: f.thumbnailUrl,
        href: `/my-found-reports`,
      })),
    ]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 6);

    const foundMap = new Map(allFound.map((f) => [f.reportId, f]));
    const potentialMatchCards = matches
      .filter((m) => m.status !== "REJECTED")
      .slice(0, 4)
      .map((m) => {
        const found = foundMap.get(m.foundReportId);
        return {
          matchId: m.matchId,
          caseId: m.caseId,
          itemName: found?.publicAttributes.itemName || `Candidate ${m.foundReportId}`,
          thumbnailUrl: found?.thumbnailUrl,
          evidenceSummary: m.supportingEvidence[0] || "Visual and location attributes align.",
          status: m.status,
        };
      });

    return NextResponse.json({
      cases,
      matches,
      notifications,
      lostCount: myLost.length,
      foundCount: myFound.length,
      activeReportsCount,
      recoveredCount,
      cameraCount: cameras.filter((c) => c.authorized).length,
      recentActivity,
      potentialMatchCards,
      adminPrivilegesActive: retraceRepo.hasAdminPrivileges(),
    });
  } catch (err) {
    if (err instanceof SupabasePersistenceError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load dashboard data." },
      { status: 500 }
    );
  }
}
