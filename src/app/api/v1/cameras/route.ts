import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { recordAuditEvent } from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";
import { generateCaseId } from "@/lib/utils";
import { registerCameraSchema } from "@/lib/validation/schemas";
import type { CameraRecord } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  await ensureNovaCampusSeeded();
  const cameras = await retraceRepo.listCameras();
  return NextResponse.json({ cameras });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const body = await req.json();
  const parsed = registerCameraSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid camera registration data", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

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
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAuth(req, ["ADMIN"]);
  if ("response" in auth) return auth.response;

  const body = (await req.json()) as { cameraId?: string; authorized?: boolean };
  if (!body.cameraId || typeof body.authorized !== "boolean") {
    return NextResponse.json(
      { error: "cameraId and authorized boolean required." },
      { status: 400 }
    );
  }

  const cameras = await retraceRepo.listCameras();
  const existing = cameras.find((c) => c.cameraId === body.cameraId);
  if (!existing) {
    return NextResponse.json({ error: "Camera not found." }, { status: 404 });
  }

  const updated = { ...existing, authorized: body.authorized };
  await retraceRepo.saveCamera(updated);
  await recordAuditEvent({
    actorId: auth.actor.uid,
    actorRole: auth.actor.role,
    action: body.authorized ? "AUTHORIZE_CAMERA" : "SUSPEND_CAMERA",
    entityType: "camera",
    entityId: updated.cameraId,
    result: "SUCCESS",
  });

  return NextResponse.json({ camera: updated });
}
