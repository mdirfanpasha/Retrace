import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { storeAuthorisedFootage } from "@/lib/server/storage";
import { generateCaseId } from "@/lib/utils";
import type { CameraRecording } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  try {
    const recordings = (await retraceRepo.listRecordings()).filter(
      (r) => r.institutionId === auth.actor.institutionId
    );
    return NextResponse.json({ recordings });
  } catch (err) {
    return handleApiError(err, "footage:upload:GET", "Failed to load recordings.");
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`footage-upload:${auth.actor.uid}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded for footage upload." }, { status: 429 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    const cameraId = String(formData.get("cameraId") || "").trim();
    const recordingStart = String(formData.get("recordingStart") || new Date().toISOString());
    const durationSeconds = Number(formData.get("durationSeconds") || "60");
    const label = String(formData.get("label") || "Authorised institutional MP4 clip").slice(
      0,
      140
    );

    if (!cameraId) {
      return NextResponse.json({ error: "cameraId is required." }, { status: 400 });
    }
    const cameras = await retraceRepo.listCameras();
    const cam = cameras.find(
      (c) => c.cameraId === cameraId && c.institutionId === auth.actor.institutionId
    );
    if (!cam || !cam.authorized) {
      return NextResponse.json({ error: "Camera not found or not authorised." }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Missing MP4 file field 'file'." }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const recordingId = generateCaseId("VID");
    const stored = await storeAuthorisedFootage(
      auth.actor.institutionId,
      cameraId,
      recordingId,
      file.name,
      file.type || "video/mp4",
      buf
    );

    const now = new Date().toISOString();
    const recording: CameraRecording = {
      recordingId,
      cameraId,
      institutionId: auth.actor.institutionId,
      storagePath: stored.storagePath,
      recordingStart,
      durationSeconds:
        Number.isFinite(durationSeconds) && durationSeconds > 0
          ? Math.min(86_400, Math.round(durationSeconds))
          : 60,
      uploadedBy: auth.actor.uid,
      uploadTime: now,
      processingStatus: "UPLOADED",
      label,
      syntheticDemo: false,
      createdAt: now,
    };

    await retraceRepo.saveRecording(recording);
    await recordAuditEvent({
      actorId: auth.actor.uid,
      actorRole: auth.actor.role,
      action: "UPLOAD_AUTHORISED_FOOTAGE",
      entityType: "recording",
      entityId: recording.recordingId,
      result: "SUCCESS",
      details: `Camera ${cameraId} (${stored.byteSize} bytes)`,
    });

    return NextResponse.json({ recording }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Footage upload failed." },
      { status: 400 }
    );
  }
}
