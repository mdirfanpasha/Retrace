import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  try {
    const { id } = await context.params;
    const recording = await retraceRepo.getRecording(id);
    if (!recording || recording.institutionId !== auth.actor.institutionId) {
      return NextResponse.json({ error: "Recording job not found." }, { status: 404 });
    }

    return NextResponse.json({
      jobId: recording.recordingId,
      processingStatus: recording.processingStatus,
      recording,
    });
  } catch (err) {
    return handleApiError(err, "footage:jobs:GET", "Failed to load recording job status.");
  }
}
