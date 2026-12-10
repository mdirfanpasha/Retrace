/**
 * Migration utility: Imports non-auth domain records from
 * `migration-backup/retrace-local-store.backup.json` into Supabase PostgreSQL.
 *
 * Usage:
 *   npx tsx scripts/import-local-to-supabase.ts
 *   npx tsx scripts/import-local-to-supabase.ts --create-users
 *
 * Note on user accounts:
 *   Legacy Firebase / local-demo passwords cannot be transferred to Supabase Auth.
 *   By default, records are linked to existing `profiles` matching email (if signed up),
 *   or if `--create-users` is passed, placeholder Auth users are provisioned via
 *   `auth.admin.createUser` with temporary random passwords so users can run Password Reset.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { deterministicUuid, domainRoleToDb } from "@/lib/supabase/mappers";
import type { Database, Json } from "@/types/database";

interface BackupStore {
  users?: Array<{
    uid: string;
    displayName: string;
    email: string;
    role: "USER" | "STAFF" | "ADMIN";
    institutionId?: string;
    createdAt?: string;
  }>;
  institutions?: Array<{
    institutionId: string;
    name: string;
    description: string;
    campusBoundary?: Record<string, unknown>;
    settings?: Record<string, unknown>;
  }>;
  lostReports?: Array<{
    reportId: string;
    caseId: string;
    ownerId: string;
    institutionId: string;
    category: string;
    description: string;
    publicAttributes: {
      itemName: string;
      brand: string;
      model?: string;
      primaryColor: string;
      secondaryColor?: string;
      distinctiveFeatures: string[];
      accessories: string[];
      contactPreference: "in_app" | "institutional_desk" | "email";
    };
    visualFingerprint?: Record<string, unknown>;
    imageStoragePath?: string;
    lastSeenLocation: { label: string; latitude: number; longitude: number; approximate: boolean };
    lastSeenTimestamp: string;
    status: string;
    createdAt: string;
    updatedAt: string;
  }>;
  foundReports?: Array<{
    reportId: string;
    finderId: string;
    institutionId: string;
    category: string;
    description: string;
    publicAttributes: {
      itemName: string;
      brand: string;
      model?: string;
      primaryColor: string;
      secondaryColor?: string;
      distinctiveFeatures: string[];
      accessories: string[];
      contactPreference: "in_app" | "institutional_desk" | "email";
    };
    visualFingerprint?: Record<string, unknown>;
    imageStoragePath?: string;
    foundLocation: { label: string; latitude: number; longitude: number };
    foundTimestamp: string;
    storageLocationPrivate: string;
    staffReference?: string;
    status: string;
    createdAt: string;
    updatedAt: string;
  }>;
  privateEvidence?: Array<{
    reportId: string;
    ownerId: string;
    privateOwnershipClues: string[];
    verificationReference?: string;
    createdAt: string;
  }>;
  cases?: Array<{
    caseId: string;
    institutionId: string;
    ownerId: string;
    lostReportId: string;
    candidateFoundReportIds?: string[];
    assignedStaffId?: string;
    status: string;
    workflowStage: string;
    recoveryStatus: string;
    createdAt: string;
    updatedAt: string;
  }>;
  candidateMatches?: Array<{
    matchId: string;
    caseId: string;
    lostReportId: string;
    foundReportId: string;
    signals: {
      imageSimilarity: number;
      visualAttributeMatch: number;
      descriptionSimilarity: number;
      locationCompatibility: number;
      timestampCompatibility: number;
      distinctiveFeatureAgreement: number;
    };
    rankingScore: number;
    rankingLabel: string;
    recommendedAction: string;
    degradedVisualMode: boolean;
    supportingEvidence: string[];
    contradictions: unknown[];
    missingInformation: string[];
    status: string;
    createdAt: string;
    updatedAt: string;
  }>;
  cameraRegistry?: Array<{
    cameraId: string;
    institutionId: string;
    name: string;
    locationLabel: string;
    latitude: number;
    longitude: number;
    coverageNotes: string;
    authorized: boolean;
    retentionPolicy: string;
  }>;
  embeddingCache?: Array<{
    sha256: string;
    vector: number[];
    modelIdentifier: string;
    embeddingVersion: string;
    createdAt: string;
  }>;
}

async function main() {
  const createUsersFlag = process.argv.includes("--create-users");
  const admin = getSupabaseAdminClient();
  if (!admin) {
    console.error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY. Configure .env before running import."
    );
    process.exit(1);
  }

  const backupPath = path.resolve(process.cwd(), "migration-backup", "retrace-local-store.backup.json");
  if (!fs.existsSync(backupPath)) {
    console.error(`Backup file not found at ${backupPath}`);
    process.exit(1);
  }

  const backup = JSON.parse(fs.readFileSync(backupPath, "utf8")) as BackupStore;
  const userIdMap = new Map<string, string>();
  const skippedRecords: string[] = [];

  // 1. Institutions
  for (const inst of backup.institutions ?? []) {
    await admin.from("institutions").upsert(
      {
        id: deterministicUuid("inst", inst.institutionId),
        slug: inst.institutionId,
        name: inst.name,
        description: inst.description,
        location: (inst.campusBoundary ?? {}) as Json,
        settings: (inst.settings ?? {}) as Json,
      },
      { onConflict: "slug" }
    );
  }

  const { data: instData } = await admin.from("institutions").select("id, slug");
  const instRows = (instData ?? []) as Array<{ id: string; slug: string }>;
  const instMap = new Map<string, string>(instRows.map((r) => [r.slug, r.id]));
  const defaultInstId = instMap.get("nova-campus") ?? deterministicUuid("inst", "nova-campus");

  // 2. Map/provision user accounts cleanly (Firebase passwords cannot be migrated)
  const { data: existingAuth } = await admin.auth.admin.listUsers({ perPage: 200 });
  const authUsers = (existingAuth?.users ?? []) as Array<{ id: string; email?: string | null }>;
  const emailToUuid = new Map<string, string>(
    authUsers
      .filter((u): u is { id: string; email: string } => Boolean(u.email))
      .map((u) => [u.email.toLowerCase(), u.id])
  );

  for (const legacyUser of backup.users ?? []) {
    const emailLower = legacyUser.email.toLowerCase();
    let mappedUuid = emailToUuid.get(emailLower);

    if (!mappedUuid && createUsersFlag) {
      const { data: created, error } = await admin.auth.admin.createUser({
        email: emailLower,
        password: `${crypto.randomBytes(16).toString("hex")}A1!`,
        email_confirm: true,
        user_metadata: { full_name: legacyUser.displayName },
        app_metadata: { role: domainRoleToDb(legacyUser.role) },
      });
      if (error || !created.user) {
        skippedRecords.push(`user:${legacyUser.email} (${error?.message ?? "createUser failed"})`);
        continue;
      }
      mappedUuid = created.user.id;
      await admin.from("profiles").upsert({
        id: mappedUuid,
        full_name: legacyUser.displayName,
        email: emailLower,
        role: domainRoleToDb(legacyUser.role),
        institution_id: instMap.get(legacyUser.institutionId ?? "nova-campus") ?? defaultInstId,
      });
    }

    if (mappedUuid) {
      userIdMap.set(legacyUser.uid, mappedUuid);
    } else {
      skippedRecords.push(
        `user:${legacyUser.email} (no Supabase Auth account yet; register or re-run with --create-users)`
      );
    }
  }

  // 3. Cameras
  for (const cam of backup.cameraRegistry ?? []) {
    const payload: Database["public"]["Tables"]["camera_registry"]["Insert"] = {
      id: deterministicUuid("camera", cam.cameraId),
      camera_code: cam.cameraId,
      institution_id: instMap.get(cam.institutionId) ?? defaultInstId,
      camera_name: cam.name,
      location_label: cam.locationLabel,
      latitude: cam.latitude,
      longitude: cam.longitude,
      coverage_description: cam.coverageNotes,
      authorized: cam.authorized,
      retention_policy: cam.retentionPolicy,
    };
    await admin.from("camera_registry").upsert(payload, { onConflict: "camera_code" });
  }

  // 4. Lost Reports & Private Evidence
  for (const lost of backup.lostReports ?? []) {
    const mappedOwner = userIdMap.get(lost.ownerId);
    if (!mappedOwner) {
      skippedRecords.push(`lostReport:${lost.reportId} (owner ${lost.ownerId} not mapped in Supabase Auth)`);
      continue;
    }
    await admin.from("lost_reports").upsert(
      {
        id: deterministicUuid("lost", lost.reportId),
        report_code: lost.reportId,
        user_id: mappedOwner,
        institution_id: instMap.get(lost.institutionId) ?? defaultInstId,
        item_name: lost.publicAttributes.itemName,
        category: lost.category,
        brand: lost.publicAttributes.brand,
        model: lost.publicAttributes.model ?? "Unknown",
        primary_color: lost.publicAttributes.primaryColor,
        secondary_color: lost.publicAttributes.secondaryColor ?? "None",
        description: lost.description,
        visual_attributes: {
          distinctiveFeatures: lost.publicAttributes.distinctiveFeatures,
          accessories: lost.publicAttributes.accessories,
          visualFingerprint: lost.visualFingerprint ?? null,
        } as Json,
        image_path: lost.imageStoragePath ?? null,
        last_seen_location: lost.lastSeenLocation.label,
        latitude: lost.lastSeenLocation.latitude,
        longitude: lost.lastSeenLocation.longitude,
        approximate_location: lost.lastSeenLocation.approximate,
        last_seen_at: lost.lastSeenTimestamp,
        contact_preference: lost.publicAttributes.contactPreference,
        status: lost.status,
      },
      { onConflict: "report_code" }
    );
  }

  for (const ev of backup.privateEvidence ?? []) {
    const mappedOwner = userIdMap.get(ev.ownerId);
    if (!mappedOwner) continue;
    await admin.from("private_evidence").upsert(
      {
        report_id: deterministicUuid("lost", ev.reportId),
        owner_id: mappedOwner,
        ownership_clues: ev.privateOwnershipClues as Json,
        verification_reference: ev.verificationReference ?? null,
      },
      { onConflict: "report_id" }
    );
  }

  // 5. Found Reports
  for (const found of backup.foundReports ?? []) {
    const mappedFinder = userIdMap.get(found.finderId);
    if (!mappedFinder) {
      skippedRecords.push(`foundReport:${found.reportId} (finder ${found.finderId} not mapped in Supabase Auth)`);
      continue;
    }
    await admin.from("found_reports").upsert(
      {
        id: deterministicUuid("found", found.reportId),
        report_code: found.reportId,
        finder_id: mappedFinder,
        institution_id: instMap.get(found.institutionId) ?? defaultInstId,
        item_name: found.publicAttributes.itemName,
        category: found.category,
        brand: found.publicAttributes.brand,
        model: found.publicAttributes.model ?? "Unknown",
        primary_color: found.publicAttributes.primaryColor,
        secondary_color: found.publicAttributes.secondaryColor ?? "None",
        description: found.description,
        visual_attributes: {
          distinctiveFeatures: found.publicAttributes.distinctiveFeatures,
          accessories: found.publicAttributes.accessories,
          visualFingerprint: found.visualFingerprint ?? null,
        } as Json,
        image_path: found.imageStoragePath ?? null,
        found_location: found.foundLocation.label,
        latitude: found.foundLocation.latitude,
        longitude: found.foundLocation.longitude,
        found_at: found.foundTimestamp,
        private_storage_location: found.storageLocationPrivate,
        staff_reference: found.staffReference ?? null,
        contact_preference: found.publicAttributes.contactPreference,
        status: found.status,
      },
      { onConflict: "report_code" }
    );
  }

  // 6. Cases & Matches
  for (const c of backup.cases ?? []) {
    const mappedOwner = userIdMap.get(c.ownerId);
    if (!mappedOwner) continue;
    await admin.from("cases").upsert(
      {
        id: deterministicUuid("case", c.caseId),
        case_code: c.caseId,
        institution_id: instMap.get(c.institutionId) ?? defaultInstId,
        owner_id: mappedOwner,
        lost_report_id: deterministicUuid("lost", c.lostReportId),
        found_report_id: c.candidateFoundReportIds?.[0]
          ? deterministicUuid("found", c.candidateFoundReportIds[0])
          : null,
        assigned_staff_id: c.assignedStaffId ? userIdMap.get(c.assignedStaffId) ?? null : null,
        status: c.status,
        workflow_stage: c.workflowStage,
        recovery_status: c.recoveryStatus,
      },
      { onConflict: "case_code" }
    );
  }

  for (const m of backup.candidateMatches ?? []) {
    const lostUuid = deterministicUuid("lost", m.lostReportId);
    const foundUuid = deterministicUuid("found", m.foundReportId);
    const { data: hasLost } = await admin.from("lost_reports").select("id").eq("id", lostUuid).maybeSingle();
    const { data: hasFound } = await admin.from("found_reports").select("id").eq("id", foundUuid).maybeSingle();
    if (!hasLost || !hasFound) continue;

    await admin.from("candidate_matches").upsert(
      {
        id: deterministicUuid("match", m.matchId),
        match_code: m.matchId,
        case_id: deterministicUuid("case", m.caseId),
        lost_report_id: lostUuid,
        found_report_id: foundUuid,
        image_similarity: m.signals.imageSimilarity,
        attribute_similarity: m.signals.visualAttributeMatch,
        description_similarity: m.signals.descriptionSimilarity,
        location_compatibility: m.signals.locationCompatibility,
        time_compatibility: m.signals.timestampCompatibility,
        distinctive_feature_agreement: m.signals.distinctiveFeatureAgreement,
        ranking_score: m.rankingScore,
        ranking_label: m.rankingLabel,
        recommended_action: m.recommendedAction,
        degraded_visual_mode: m.degradedVisualMode,
        supporting_evidence: m.supportingEvidence as Json,
        contradictions: m.contradictions as Json,
        missing_information: m.missingInformation as Json,
        status: m.status,
      },
      { onConflict: "match_code" }
    );
  }

  // 7. Embedding Cache
  for (const emb of backup.embeddingCache ?? []) {
    await admin.from("embedding_cache").upsert(
      {
        sha256: emb.sha256,
        vector: emb.vector,
        model_identifier: emb.modelIdentifier,
        embedding_version: emb.embeddingVersion,
      },
      { onConflict: "sha256" }
    );
  }

  console.log("Supabase import complete.");
  console.log(`Mapped users: ${userIdMap.size}`);
  if (skippedRecords.length > 0) {
    console.log("Skipped / requires manual registration or password reset:");
    for (const s of skippedRecords) console.log(`  - ${s}`);
  }
}

void main();
