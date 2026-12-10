import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const report = await retraceRepo.getFoundReport(id);
    if (!report) {
      return NextResponse.json({ error: "Found report not found." }, { status: 404 });
    }

    if (report.institutionId !== auth.actor.institutionId) {
      return NextResponse.json({ error: "Forbidden: cross-institution access." }, { status: 403 });
    }

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const safeReport =
      isStaff || report.finderId === auth.actor.uid
        ? report
        : {
            ...report,
            storageLocationPrivate: "Protected — available to authorised staff only",
          };

    return NextResponse.json({ report: safeReport });
  } catch (err) {
    return handleApiError(err, "reports:found:id:GET", "Failed to load found report.");
  }
}
