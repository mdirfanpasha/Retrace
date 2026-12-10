import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { orchestrateFoundReportIntake, recordAuditEvent } from "@/lib/agents/orchestrator";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { loadStoredReportImageBuffer, processAndStoreReportImage } from "@/lib/server/storage";
import { generateCaseId } from "@/lib/utils";
import { createFoundReportSchema } from "@/lib/validation/schemas";
import type { FoundReport, ItemCategory } from "@/types/domain";

function projectFoundReport(report: FoundReport, actorUid: string, isStaff: boolean): FoundReport {
  if (isStaff || report.finderId === actorUid) {
    return report;
  }
  return {
    ...report,
    storageLocationPrivate: "Protected — available to authorised staff only",
  };
}

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  await ensureNovaCampusSeeded();
  const limitParam = Number(req.nextUrl.searchParams.get("limit") || "50");
  const limit = Math.min(100, Math.max(1, Number.isFinite(limitParam) ? limitParam : 50));

  const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
  const mineOnly = req.nextUrl.searchParams.get("mine") === "true";
  const reports = await retraceRepo.listFoundReports(
    limit,
    mineOnly && !isStaff ? auth.actor.uid : undefined
  );

  const filtered =
    mineOnly && !isStaff ? reports.filter((r) => r.finderId === auth.actor.uid) : reports;

  return NextResponse.json({
    reports: filtered.map((r) => projectFoundReport(r, auth.actor.uid, isStaff)),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`found-create:${auth.actor.uid}`, 15, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded for found item submission." }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = createFoundReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const reportId = generateCaseId("FOUND");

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

    const report: FoundReport = {
      reportId,
      finderId: auth.actor.uid,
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
      foundLocation: d.foundLocation,
      foundTimestamp: d.foundTimestamp,
      storageLocationPrivate: d.storageLocationPrivate,
      staffReference: d.staffReference,
      status: "PENDING",
      createdAt: now,
      updatedAt: now,
    };

    const result = await orchestrateFoundReportIntake({
      report,
      imageBuffer,
      imageMimeType,
      imageSha256,
    });

    if (retraceRepo.hasAdminPrivileges()) {
      await recordAuditEvent({
        actorId: auth.actor.uid,
        actorRole: auth.actor.role,
        action: "CREATE_FOUND_REPORT",
        entityType: "foundReport",
        entityId: reportId,
        result: "SUCCESS",
      });
    }

    return NextResponse.json(
      {
        report: result.report,
        matchesTriggered: result.matches.length,
        matches: result.matches,
        adminPrivilegesActive: retraceRepo.hasAdminPrivileges(),
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create found report." },
      { status: 500 }
    );
  }
}
