import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { createSignedMediaUrl } from "@/lib/server/storage";

const processSchema = z.object({
  recordingId: z.string().trim().min(3).max(80),
  caseId: z.string().trim().min(3).max(80),
});

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`footage-process:${auth.actor.uid}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded for video processing." },
      { status: 429 }
    );
  }

  try {
    const parsed = await parseValidatedJson(req, processSchema);
    if ("response" in parsed) return parsed.response;

    const recording = await retraceRepo.getRecording(parsed.data.recordingId);
    if (!recording || recording.institutionId !== auth.actor.institutionId) {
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
    if (!caseRecord || caseRecord.institutionId !== auth.actor.institutionId) {
      return NextResponse.json({ error: "Case not found." }, { status: 404 });
    }
    const lostReport = await retraceRepo.getLostReport(caseRecord.lostReportId);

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
        signal: AbortSignal.timeout(15_000),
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

      const result = (await res.json()) as {
        jobId?: string;
        status?: string;
        sightings?: unknown[];
      };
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
    } catch (workerErr) {
      await retraceRepo.saveRecording({ ...recording, processingStatus: "FAILED" });
      return NextResponse.json(
        {
          error:
            workerErr instanceof Error
              ? `Video worker connection failed: ${workerErr.message}`
              : "Video worker unavailable.",
        },
        { status: 503 }
      );
    }
  } catch (err) {
    return handleApiError(err, "footage:process:POST", "Failed to process footage.");
  }
}
