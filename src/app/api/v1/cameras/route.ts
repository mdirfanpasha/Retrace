import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { generateCaseId } from "@/lib/utils";
import { registerCameraSchema } from "@/lib/validation/schemas";
import type { CameraRecord } from "@/types/domain";

const updateCameraSchema = z.object({
  cameraId: z.string().trim().min(3).max(80),
  authorized: z.boolean(),
});

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    await ensureNovaCampusSeeded();
    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const cameras = (await retraceRepo.listCameras()).filter(
      (c) => c.institutionId === auth.actor.institutionId && (isStaff || c.authorized)
    );
    return NextResponse.json({ cameras });
  } catch (err) {
    return handleApiError(err, "cameras:GET", "Failed to load cameras.");
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`cameras-write:${auth.actor.uid}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  try {
    const parsed = await parseValidatedJson(req, registerCameraSchema);
    if ("response" in parsed) return parsed.response;

    const d = parsed.data;
    const cam: CameraRecord = {
      cameraId: generateCaseId("CAM"),
      institutionId: auth.actor.institutionId,
      cameraName: d.cameraName,
      locationLabel: d.locationLabel,
      latitude: d.latitude,
      longitude: d.longitude,
      coverageDescription: d.coverageDescription,
      coverageRadiusMeters: d.coverageRadiusMeters,
      authorized: d.authorized,
      retentionPolicyDays: d.retentionPolicyDays,
      createdAt: new Date().toISOString(),
    };

    await retraceRepo.saveCamera(cam);
    await recordAuditEvent({
      actorId: auth.actor.uid,
      actorRole: auth.actor.role,
      action: "REGISTER_CAMERA",
      entityType: "camera",
      entityId: cam.cameraId,
      result: "SUCCESS",
    });

    return NextResponse.json({ camera: cam }, { status: 201 });
  } catch (err) {
    return handleApiError(err, "cameras:POST", "Failed to register camera.");
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, ["ADMIN"]);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`cameras-admin:${auth.actor.uid}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded." }, { status: 429 });
  }

  try {
    const parsed = await parseValidatedJson(req, updateCameraSchema);
    if ("response" in parsed) return parsed.response;

    const cameras = await retraceRepo.listCameras();
    const existing = cameras.find(
      (c) => c.cameraId === parsed.data.cameraId && c.institutionId === auth.actor.institutionId
    );
    if (!existing) {
      return NextResponse.json({ error: "Camera not found." }, { status: 404 });
    }

    const updated = { ...existing, authorized: parsed.data.authorized };
    await retraceRepo.saveCamera(updated);
    await recordAuditEvent({
      actorId: auth.actor.uid,
      actorRole: auth.actor.role,
      action: parsed.data.authorized ? "AUTHORIZE_CAMERA" : "SUSPEND_CAMERA",
      entityType: "camera",
      entityId: updated.cameraId,
      result: "SUCCESS",
    });

    return NextResponse.json({ camera: updated });
  } catch (err) {
    return handleApiError(err, "cameras:PATCH", "Failed to update camera authorization.");
  }
}
