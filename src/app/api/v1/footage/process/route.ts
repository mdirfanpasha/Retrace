import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/server/auth";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";
import { createSignedMediaUrl } from "@/lib/server/storage";

const processSchema = z.object({
  recordingId: z.string().trim().min(3),
  caseId: z.string().trim().min(3),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const body = await req.json();
  const parsed = processSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "recordingId and caseId are required." }, { status: 400 });
  }

  const recording = await retraceRepo.getRecording(parsed.data.recordingId);
  if (!recording) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  const workerUrl = process.env.VIDEO_WORKER_URL;
  if (!workerUrl) {
    return NextResponse.json(
      {
        error:
          "Video worker service (VIDEO_WORKER_URL) is not configured. No fabricated detections were generated.",
        recording,
      },
      { status: 503 }
    );
  }

  const caseRecord = await retraceRepo.getCase(parsed.data.caseId);
  const lostReport = caseRecord ? await retraceRepo.getLostReport(caseRecord.lostReportId) : null;

  await retraceRepo.saveRecording({ ...recording, processingStatus: "PROCESSING" });

  try {
    const signedUrl = recording.storagePath.startsWith("synthetic-demo://")
      ? null
      : await createSignedMediaUrl("camera-footage", recording.storagePath, 300);

    const res = await fetch(`${workerUrl.replace(/\/$/, "")}/api/v1/process-recording`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Service-Token": process.env.VIDEO_WORKER_SERVICE_TOKEN || "",
      },
      body: JSON.stringify({
        recordingId: recording.recordingId,
        cameraId: recording.cameraId,
        caseId: parsed.data.caseId,
        storagePath: recording.storagePath,
        signedUrl,
        recordingStart: recording.recordingStart,
        targetAttributes: lostReport?.visualFingerprint ?? lostReport?.publicAttributes ?? {},
      }),
    });

    if (!res.ok) {
      await retraceRepo.saveRecording({ ...recording, processingStatus: "FAILED" });
      return NextResponse.json(
        { error: `Video worker failed with status ${res.status}.` },
        { status: 502 }
      );
    }

    const result = (await res.json()) as { jobId?: string; status?: string; sightings?: unknown[] };
    await retraceRepo.saveRecording({ ...recording, processingStatus: "COMPLETED" });

    await recordAuditEvent({
      actorId: auth.actor.uid,
      actorRole: auth.actor.role,
      action: "PROCESS_FOOTAGE",
      entityType: "recording",
      entityId: recording.recordingId,
      result: "SUCCESS",
    });

    return NextResponse.json({ recordingId: recording.recordingId, ...result });
  } catch (err) {
    await retraceRepo.saveRecording({ ...recording, processingStatus: "FAILED" });
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `Video worker connection failed: ${err.message}`
            : "Video worker unavailable.",
      },
      { status: 503 }
    );
  }
}
