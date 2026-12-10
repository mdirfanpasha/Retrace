import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { buildConsistentObjectTrails } from "@/lib/agents/trail-builder";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    await ensureNovaCampusSeeded();
    const { id } = await context.params;
    let caseRecord = await retraceRepo.getCase(id);
    let fallbackLostReport = null;

    if (!caseRecord && !retraceRepo.hasAdminPrivileges()) {
      const myLost = await retraceRepo.listLostReports(50);
      fallbackLostReport = myLost.find((r) => r.caseId === id) ?? null;
      if (fallbackLostReport) {
        caseRecord = {
          caseId: fallbackLostReport.caseId,
          institutionId: fallbackLostReport.institutionId,
          ownerId: fallbackLostReport.ownerId,
          lostReportId: fallbackLostReport.reportId,
          candidateFoundReportIds: [],
          status: fallbackLostReport.status,
          workflowStage: fallbackLostReport.visualFingerprint
            ? "VISUAL_FINGERPRINT_CREATED"
            : "LOST_REPORT_CREATED",
          recoveryStatus: "NOT_STARTED",
          createdAt: fallbackLostReport.createdAt,
          updatedAt: fallbackLostReport.updatedAt,
        };
      }
    }

    if (!caseRecord) return NextResponse.json({ error: "Case not found." }, { status: 404 });

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    if (caseRecord.ownerId !== auth.actor.uid && !isStaff) {
      return NextResponse.json({ error: "Forbidden: unauthorized case access." }, { status: 403 });
    }

    const [
      lostReport,
      allFound,
      allMatches,
      sightings,
      cameras,
      recordings,
      agentRuns,
      verifications,
      recoveries,
    ] = await Promise.all([
      fallbackLostReport
        ? Promise.resolve(fallbackLostReport)
        : retraceRepo.getLostReport(caseRecord.lostReportId),
      retraceRepo.listFoundReports(100),
      retraceRepo.listMatches(200),
      retraceRepo.listSightingsForCase(id),
      retraceRepo.listCameras(),
      retraceRepo.listRecordings(),
      retraceRepo.listAgentRuns(id, 50),
      retraceRepo.listVerifications(),
      retraceRepo.listRecoveries(),
    ]);

    const caseMatches = allMatches.filter((m) => m.caseId === id);
    const candidateFoundIds = new Set(
      caseMatches.filter((m) => m.status !== "REJECTED").map((m) => m.foundReportId)
    );
    const candidateFoundReports = allFound
      .filter((f) => candidateFoundIds.has(f.reportId))
      .map((f) =>
        isStaff || f.finderId === auth.actor.uid
          ? f
          : { ...f, storageLocationPrivate: "Protected — available to authorised staff only" }
      );

    const cameraRecordingCounts: Record<string, number> = {};
    for (const r of recordings) {
      cameraRecordingCounts[r.cameraId] = (cameraRecordingCounts[r.cameraId] ?? 0) + 1;
    }

    const trails = buildConsistentObjectTrails(sightings);
    const caseVerification =
      verifications.find((v) => v.caseId === id && v.status === "VERIFIED") ??
      verifications.find((v) => v.caseId === id) ??
      null;
    const caseRecovery = recoveries.find((r) => r.caseId === id) ?? null;

    return NextResponse.json({
      caseRecord,
      lostReport,
      foundReports: candidateFoundReports,
      matches: caseMatches,
      sightings,
      trails,
      cameras,
      cameraRecordingCounts,
      agentRuns,
      verification: caseVerification,
      recovery: caseRecovery,
      adminPrivilegesActive: retraceRepo.hasAdminPrivileges(),
    });
  } catch (err) {
    return handleApiError(err, "investigations:GET", "Failed to load investigation details.");
  }
}
