import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { runMatchingForLostReport, recordAuditEvent } from "@/lib/agents/orchestrator";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";
import { updateFingerprintSchema } from "@/lib/validation/schemas";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const report = await retraceRepo.getLostReport(id);
    if (!report) {
      return NextResponse.json({ error: "Lost report not found." }, { status: 404 });
    }

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    if (report.ownerId !== auth.actor.uid && !isStaff) {
      return NextResponse.json({ error: "Forbidden: unauthorized case access." }, { status: 403 });
    }

    return NextResponse.json({ report });
  } catch (err) {
    return handleApiError(err, "reports:lost:id:GET", "Failed to load lost report.");
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const report = await retraceRepo.getLostReport(id);
    if (!report) {
      return NextResponse.json({ error: "Lost report not found." }, { status: 404 });
    }

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    if (report.ownerId !== auth.actor.uid && !isStaff) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Malformed or missing JSON request body." },
        { status: 400 }
      );
    }

    const parsed = updateFingerprintSchema.safeParse({
      ...body,
      reportType: "lost",
      reportId: id,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid attribute update payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const updatedAttributes = {
      ...report.publicAttributes,
      primaryColor: d.primaryColor ?? report.publicAttributes.primaryColor,
      secondaryColor: d.secondaryColor ?? report.publicAttributes.secondaryColor,
      brand: d.brand ?? report.publicAttributes.brand,
      model: d.model ?? report.publicAttributes.model,
      distinctiveFeatures: d.visibleFeatures ?? report.publicAttributes.distinctiveFeatures,
      accessories: d.accessories ?? report.publicAttributes.accessories,
    };

    const updatedFingerprint = report.visualFingerprint
      ? {
          ...report.visualFingerprint,
          primaryColor: d.primaryColor ?? report.visualFingerprint.primaryColor,
          secondaryColor: d.secondaryColor ?? report.visualFingerprint.secondaryColor,
          brand: d.brand ?? report.visualFingerprint.brand,
          model: d.model ?? report.visualFingerprint.model,
          visibleFeatures: d.visibleFeatures ?? report.visualFingerprint.visibleFeatures,
          accessories: d.accessories ?? report.visualFingerprint.accessories,
          userCorrected: true,
          attributeConfidence: {
            ...(report.visualFingerprint.attributeConfidence ?? {}),
            primaryColor: "user_corrected" as const,
            brand: "user_corrected" as const,
          },
        }
      : undefined;

    const updatedReport = {
      ...report,
      publicAttributes: updatedAttributes,
      visualFingerprint: updatedFingerprint,
      updatedAt: new Date().toISOString(),
    };

    await retraceRepo.saveLostReport(updatedReport);
    const matches = await runMatchingForLostReport(updatedReport);

    return NextResponse.json({ report: updatedReport, matches });
  } catch (err) {
    return handleApiError(err, "reports:lost:id:PATCH", "Failed to update lost report.");
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const report = await retraceRepo.getLostReport(id);
    if (!report) {
      return NextResponse.json({ error: "Lost report not found." }, { status: 404 });
    }

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    if (report.ownerId !== auth.actor.uid && !isStaff) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    if (report.status === "RECOVERED" || report.status === "CLOSED") {
      return NextResponse.json(
        { error: "Recovered or already closed reports cannot be withdrawn." },
        { status: 409 }
      );
    }

    const now = new Date().toISOString();
    const closedReport = {
      ...report,
      status: "CLOSED" as const,
      updatedAt: now,
    };
    await retraceRepo.saveLostReport(closedReport);

    const caseRecord = await retraceRepo.getCase(report.caseId);
    if (caseRecord) {
      await retraceRepo.saveCase({
        ...caseRecord,
        status: "CLOSED",
        updatedAt: now,
      });
    }

    if (retraceRepo.hasAdminPrivileges()) {
      await recordAuditEvent({
        actorId: auth.actor.uid,
        actorRole: auth.actor.role,
        action: "WITHDRAW_LOST_REPORT",
        entityType: "lostReport",
        entityId: report.reportId,
        result: "SUCCESS",
      });
    }

    return NextResponse.json({ report: closedReport, withdrawn: true });
  } catch (err) {
    return handleApiError(err, "reports:lost:id:DELETE", "Failed to withdraw lost report.");
  }
}
