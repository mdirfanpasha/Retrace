import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { runMatchingForLostReport } from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";
import { updateFingerprintSchema } from "@/lib/validation/schemas";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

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
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const { id } = await context.params;
  const report = await retraceRepo.getLostReport(id);
  if (!report) {
    return NextResponse.json({ error: "Lost report not found." }, { status: 404 });
  }

  const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
  if (report.ownerId !== auth.actor.uid && !isStaff) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const body = await req.json();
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
}
