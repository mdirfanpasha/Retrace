import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { orchestrateLostReportIntake, recordAuditEvent } from "@/lib/agents/orchestrator";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo, SupabasePersistenceError } from "@/lib/server/repository";
import { loadStoredReportImageBuffer, processAndStoreReportImage } from "@/lib/server/storage";
import { generateCaseId } from "@/lib/utils";
import { createLostReportSchema } from "@/lib/validation/schemas";
import type { ItemCategory, LostReport } from "@/types/domain";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    await ensureNovaCampusSeeded();
    const limitParam = Number(req.nextUrl.searchParams.get("limit") || "50");
    const limit = Math.min(100, Math.max(1, Number.isFinite(limitParam) ? limitParam : 50));

    const reports = await retraceRepo.listLostReports(limit);
    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const filtered = isStaff ? reports : reports.filter((r) => r.ownerId === auth.actor.uid);

    return NextResponse.json({ reports: filtered });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load lost reports." },
      { status: err instanceof SupabasePersistenceError ? 503 : 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`lost-create:${auth.actor.uid}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded for report submission." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = createLostReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const reportId = generateCaseId("LOST");
    const caseId = generateCaseId("CASE");

    let imageBuffer: Buffer | undefined;
    let imageMimeType = d.imageMimeType;
    let imageStoragePath = d.imageStoragePath;
    let imageUrl = d.imageUrl;
    let thumbnailUrl = d.thumbnailUrl;
    let imageSha256 = d.imageSha256;

    if (d.imageBase64 && d.imageMimeType) {
      const rawBuf = Buffer.from(d.imageBase64, "base64");
      const stored = await processAndStoreReportImage(
        auth.actor.uid,
        `${reportId}.img`,
        d.imageMimeType,
        rawBuf
      );
      imageBuffer = rawBuf;
      imageStoragePath = stored.storagePath;
      imageUrl = stored.imageUrl;
      thumbnailUrl = stored.thumbnailUrl;
      imageSha256 = stored.sha256;
    } else if (imageStoragePath && !imageStoragePath.includes("..")) {
      const loaded = await loadStoredReportImageBuffer(imageStoragePath);
      if (loaded) {
        imageBuffer = loaded;
        imageMimeType = "image/webp";
      }
    }

    const report: LostReport = {
      reportId,
      caseId,
      ownerId: auth.actor.uid, // Never trust client-supplied ownerId
      institutionId: auth.actor.institutionId,
      category: d.category as ItemCategory,
      description: d.description,
      publicAttributes: {
        itemName: d.itemName,
        brand: d.brand,
        model: d.model,
        primaryColor: d.primaryColor,
        secondaryColor: d.secondaryColor,
        distinctiveFeatures: d.distinctiveFeatures,
        accessories: d.accessories,
        contactPreference: d.contactPreference,
      },
      imageStoragePath,
      imageUrl,
      thumbnailUrl,
      lastSeenLocation: d.lastSeenLocation,
      lastSeenTimestamp: d.lastSeenTimestamp,
      status: "PENDING",
      createdAt: now,
      updatedAt: now,
    };

    const result = await orchestrateLostReportIntake({
      report,
      privateOwnershipClues: d.privateOwnershipClues,
      imageBuffer,
      imageMimeType,
      imageSha256,
    });

    if (retraceRepo.hasAdminPrivileges()) {
      await recordAuditEvent({
        actorId: auth.actor.uid,
        actorRole: auth.actor.role,
        action: "CREATE_LOST_REPORT",
        entityType: "lostReport",
        entityId: reportId,
        result: "SUCCESS",
      });
    }

    return NextResponse.json(
      {
        report: result.report,
        caseRecord: result.caseRecord,
        matches: result.matches,
        adminPrivilegesActive: retraceRepo.hasAdminPrivileges(),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create lost report." },
      { status: err instanceof SupabasePersistenceError ? 503 : 500 }
    );
  }
}
