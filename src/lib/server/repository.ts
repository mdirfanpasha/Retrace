import fs from "fs/promises";
import path from "path";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import {
  isLocalTestFallbackAllowed,
  isSupabaseAdminConfigured,
  isSupabaseClientConfigured,
} from "@/lib/env";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSignedMediaUrl } from "@/lib/server/storage";
import { NOVA_CAMPUS_COORDINATE_PRESETS } from "@/lib/maps/config";
import { getRequestAuthContext } from "@/lib/server/request-context";
import {
  deterministicUuid,
  domainRoleToDb,
  mapAgentRunRow,
  mapAuditRow,
  mapCameraRow,
  mapCaseRow,
  mapFoundReportRow,
  mapInstitutionRow,
  mapLostReportRow,
  mapMatchRow,
  mapNotificationRow,
  mapProfileRow,
  mapRecordingRow,
  mapRecoveryRow,
  mapSightingRow,
  mapVerificationRow,
  toJson,
} from "@/lib/supabase/mappers";
import type {
  AgentRunRecord,
  AuditLogEntry,
  CameraRecord,
  CameraRecording,
  CampusLocation,
  CandidateMatch,
  CaseRecord,
  FoundReport,
  Institution,
  LostReport,
  NotificationItem,
  PrivateEvidence,
  RecoveryRecord,
  SightingRecord,
  UserProfile,
  VerificationSession,
} from "@/types/domain";

export class SupabasePersistenceError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 503, code = "SUPABASE_ERROR") {
    super(message);
    this.name = "SupabasePersistenceError";
    this.status = status;
    this.code = code;
  }
}

export interface LocalStoreState {
  users: Record<string, UserProfile>;
  institutions: Record<string, Institution>;
  lostReports: Record<string, LostReport>;
  foundReports: Record<string, FoundReport>;
  privateEvidence: Record<string, PrivateEvidence>;
  candidateMatches: Record<string, CandidateMatch>;
  cameraRegistry: Record<string, CameraRecord>;
  cameraRecordings: Record<string, CameraRecording>;
  sightings: Record<string, SightingRecord>;
  cases: Record<string, CaseRecord>;
  agentRuns: Record<string, AgentRunRecord>;
  notifications: Record<string, NotificationItem[]>;
  verifications: Record<string, VerificationSession>;
  recoveryRecords: Record<string, RecoveryRecord>;
  auditLogs: AuditLogEntry[];
  embeddingCache: Record<
    string,
    { vector: number[]; modelIdentifier: string; embeddingVersion: string; createdAt: string }
  >;
}

const EMPTY_STATE: LocalStoreState = {
  users: {},
  institutions: {},
  lostReports: {},
  foundReports: {},
  privateEvidence: {},
  candidateMatches: {},
  cameraRegistry: {},
  cameraRecordings: {},
  sightings: {},
  cases: {},
  agentRuns: {},
  notifications: {},
  verifications: {},
  recoveryRecords: {},
  auditLogs: [],
  embeddingCache: {},
};

const STORE_PATH = path.join(process.cwd(), ".retrace-local", "store.json");
let writeQueue: Promise<unknown> = Promise.resolve();

function assertLocalTestFallbackAllowed(operation: string): void {
  if (!isLocalTestFallbackAllowed()) {
    throw new SupabasePersistenceError(
      `Supabase configuration required for operation '${operation}'. Silent local JSON fallback is disabled.`,
      503,
      "SUPABASE_UNCONFIGURED"
    );
  }
}

async function readLocalStore(operation: string): Promise<LocalStoreState> {
  assertLocalTestFallbackAllowed(operation);
  try {
    const raw = await fs.readFile(STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalStoreState> & {
      recoveries?: Record<string, RecoveryRecord>;
    };
    return {
      ...EMPTY_STATE,
      ...parsed,
      recoveryRecords: parsed.recoveryRecords ?? parsed.recoveries ?? {},
    };
  } catch {
    return structuredClone(EMPTY_STATE);
  }
}

async function mutateLocalStore<T>(
  operation: string,
  fn: (state: LocalStoreState) => T | Promise<T>
): Promise<T> {
  assertLocalTestFallbackAllowed(operation);
  const run = writeQueue.then(async () => {
    const state = await readLocalStore(operation);
    const result = await fn(state);
    await fs.mkdir(path.dirname(STORE_PATH), { recursive: true });
    await fs.writeFile(STORE_PATH, JSON.stringify(state, null, 2), "utf8");
    return result;
  });
  writeQueue = run.catch(() => undefined);
  return run;
}

const institutionIdCache = new Map<string, string>();
const institutionSlugCache = new Map<string, string>();

export class RetraceRepository {
  private get isSupabaseMode(): boolean {
    return isSupabaseClientConfigured() || isSupabaseAdminConfigured();
  }

  private get userClient(): SupabaseClient<Database> | null {
    return getRequestAuthContext()?.supabaseClient ?? null;
  }

  private get adminClient(): SupabaseClient<Database> | null {
    return getSupabaseAdminClient();
  }

  /**
   * Returns user-scoped RLS client by default, falling back to admin client only when
   * called inside trusted system initialization without an interactive browser cookie.
   */
  private requireRlsOrAdminClient(operation: string): SupabaseClient<Database> {
    const client = this.userClient ?? this.adminClient;
    if (!client) {
      throw new SupabasePersistenceError(
        `Supabase client unavailable for '${operation}'. Ensure NEXT_PUBLIC_SUPABASE_URL and keys are configured.`,
        503,
        "SUPABASE_CLIENT_UNCONFIGURED"
      );
    }
    return client;
  }

  private requireAdminClient(operation: string): SupabaseClient<Database> {
    const admin = this.adminClient;
    if (!admin) {
      throw new SupabasePersistenceError(
        `Privileged server operation '${operation}' requires SUPABASE_SECRET_KEY to execute across RLS boundaries.`,
        503,
        "SUPABASE_SECRET_KEY_MISSING"
      );
    }
    return admin;
  }

  canSeedDemoData(): boolean {
    // Only auto-seed legacy local demo personas when running in explicit offline test/demo mode.
    // In live Supabase mode, Nova Campus + cameras are seeded via supabase/seed.sql and users register via Supabase Auth.
    return !this.isSupabaseMode && isLocalTestFallbackAllowed();
  }

  hasAdminPrivileges(): boolean {
    if (this.isSupabaseMode) return Boolean(this.adminClient);
    return isLocalTestFallbackAllowed();
  }

  private async resolveInstitutionUuid(
    client: SupabaseClient<Database>,
    slug = "nova-campus"
  ): Promise<string> {
    const cached = institutionIdCache.get(slug);
    if (cached) return cached;

    const { data, error } = await client
      .from("institutions")
      .select("id, slug")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      throw new SupabasePersistenceError(`Failed to resolve institution '${slug}': ${error.message}`);
    }
    if (data?.id) {
      institutionIdCache.set(slug, data.id);
      institutionSlugCache.set(data.id, data.slug);
      return data.id;
    }

    const { data: firstInst } = await client
      .from("institutions")
      .select("id, slug")
      .limit(1)
      .maybeSingle();

    if (firstInst?.id) {
      institutionIdCache.set(firstInst.slug, firstInst.id);
      institutionSlugCache.set(firstInst.id, firstInst.slug);
      return firstInst.id;
    }

    throw new SupabasePersistenceError(
      "No institution record exists in PostgreSQL. Apply supabase/migrations/ and supabase/seed.sql first.",
      503,
      "MISSING_INSTITUTION_SEED"
    );
  }

  private async resolveInstitutionSlug(
    client: SupabaseClient<Database>,
    uuid: string | null
  ): Promise<string> {
    if (!uuid) return "nova-campus";
    const cached = institutionSlugCache.get(uuid);
    if (cached) return cached;

    const { data } = await client
      .from("institutions")
      .select("id, slug")
      .eq("id", uuid)
      .maybeSingle();

    if (data?.slug) {
      institutionSlugCache.set(data.id, data.slug);
      institutionIdCache.set(data.slug, data.id);
      return data.slug;
    }
    return "nova-campus";
  }

  private async signPathIfNeeded(imagePath: string | null): Promise<string | undefined> {
    if (!imagePath) return undefined;
    const url = await createSignedMediaUrl("item-images", imagePath, 3600);
    return url ?? undefined;
  }

  async saveUser(user: UserProfile): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveUser", (s) => {
        s.users[user.uid] = user;
      });
      return;
    }

    const sb = this.requireRlsOrAdminClient("saveUser");
    const instUuid = await this.resolveInstitutionUuid(sb, user.institutionId);

    const payload: Database["public"]["Tables"]["profiles"]["Insert"] = {
      id: user.uid,
      full_name: user.displayName,
      email: user.email,
      avatar_url: user.photoURL ?? null,
      institution_id: instUuid,
    };
    if (this.adminClient) {
      payload.role = domainRoleToDb(user.role);
    }

    const { error } = await sb.from("profiles").upsert(payload, { onConflict: "id" });
    if (error) {
      throw new SupabasePersistenceError(`Failed saving profile: ${error.message}`, 500);
    }
  }

  async getUser(uid: string): Promise<UserProfile | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getUser");
      return s.users[uid] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getUser");
    const { data, error } = await sb.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;
    const slug = await this.resolveInstitutionSlug(sb, data.institution_id);
    return mapProfileRow(data, slug);
  }

  async listUsers(): Promise<UserProfile[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listUsers");
      return Object.values(s.users);
    }

    const admin = this.requireAdminClient("listUsers");
    const { data, error } = await admin.from("profiles").select("*").limit(200);
    if (error) throw new SupabasePersistenceError(error.message, 500);
    const out: UserProfile[] = [];
    for (const row of data ?? []) {
      const slug = await this.resolveInstitutionSlug(admin, row.institution_id);
      out.push(mapProfileRow(row, slug));
    }
    return out;
  }

  async saveInstitution(inst: Institution): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveInstitution", (s) => {
        s.institutions[inst.institutionId] = inst;
      });
      return;
    }

    const admin = this.requireAdminClient("saveInstitution");
    const { error } = await admin.from("institutions").upsert(
      {
        slug: inst.institutionId,
        name: inst.name,
        description: inst.description,
        location: toJson(inst.campusBoundary),
        settings: toJson(inst.settings),
      },
      { onConflict: "slug" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async getInstitution(institutionId: string): Promise<Institution | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getInstitution");
      return s.institutions[institutionId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getInstitution");
    const { data, error } = await sb
      .from("institutions")
      .select("*")
      .eq("slug", institutionId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    return data ? mapInstitutionRow(data) : null;
  }

  async listCampusLocations(institutionSlug = "nova-campus"): Promise<CampusLocation[]> {
    const fallbackLandmarks: CampusLocation[] = NOVA_CAMPUS_COORDINATE_PRESETS.map((p, idx) => ({
      id: `preset-${idx + 1}`,
      institutionId: institutionSlug,
      name: p.label,
      description: "Registered Nova Campus landmark",
      latitude: p.latitude,
      longitude: p.longitude,
      radiusMeters: 90,
      category: "campus_landmark",
    }));

    if (!this.isSupabaseMode) {
      return fallbackLandmarks;
    }

    const sb = this.requireRlsOrAdminClient("listCampusLocations");
    try {
      const instUuid = await this.resolveInstitutionUuid(sb, institutionSlug);
      const { data, error } = await sb
        .from("campus_locations")
        .select("*")
        .eq("institution_id", instUuid)
        .order("name", { ascending: true });
      if (error || !data || data.length === 0) {
        return fallbackLandmarks;
      }
      return data.map((row) => ({
        id: row.id,
        institutionId: institutionSlug,
        name: row.name,
        description: row.description,
        latitude: row.latitude,
        longitude: row.longitude,
        radiusMeters: row.radius_meters,
        category: row.category,
        createdAt: row.created_at,
      }));
    } catch {
      return fallbackLandmarks;
    }
  }

  async saveLostReport(report: LostReport): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveLostReport", (s) => {
        s.lostReports[report.reportId] = report;
      });
      return;
    }

    const sb = this.requireRlsOrAdminClient("saveLostReport");
    const instUuid = await this.resolveInstitutionUuid(sb, report.institutionId);
    const reportUuid = deterministicUuid("lost_reports", report.reportId);

    const { error } = await sb.from("lost_reports").upsert(
      {
        id: reportUuid,
        report_code: report.reportId,
        user_id: report.ownerId,
        institution_id: instUuid,
        item_name: report.publicAttributes.itemName,
        category: report.category,
        brand: report.publicAttributes.brand,
        model: report.publicAttributes.model,
        primary_color: report.publicAttributes.primaryColor,
        secondary_color: report.publicAttributes.secondaryColor,
        description: report.description,
        visual_attributes: toJson({
          distinctiveFeatures: report.publicAttributes.distinctiveFeatures,
          accessories: report.publicAttributes.accessories,
          visualFingerprint: report.visualFingerprint,
        }),
        embedding_vector: report.visualFingerprint?.embeddingVector ?? null,
        embedding_status: report.visualFingerprint?.embeddingStatus ?? "degraded",
        image_path: report.imageStoragePath ?? null,
        thumbnail_path: report.imageStoragePath ?? null,
        last_seen_location: report.lastSeenLocation.label,
        location_label: report.lastSeenLocation.locationLabel ?? report.lastSeenLocation.label,
        latitude: report.lastSeenLocation.latitude,
        longitude: report.lastSeenLocation.longitude,
        approximate_location: report.lastSeenLocation.approximate,
        accuracy_meters: report.lastSeenLocation.accuracyMeters ?? null,
        location_source: report.lastSeenLocation.locationSource ?? "campus_landmark",
        is_approximate:
          report.lastSeenLocation.isApproximate ?? report.lastSeenLocation.approximate,
        confirmed_by_user: report.lastSeenLocation.confirmedByUser ?? true,
        last_seen_at: report.lastSeenTimestamp,
        contact_preference: report.publicAttributes.contactPreference,
        status: report.status,
      },
      { onConflict: "report_code" }
    );
    if (error) throw new SupabasePersistenceError(`Failed saving lost report: ${error.message}`, 500);
  }

  async getLostReport(reportId: string): Promise<LostReport | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getLostReport");
      return s.lostReports[reportId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getLostReport");
    const { data, error } = await sb
      .from("lost_reports")
      .select("*")
      .eq("report_code", reportId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;

    const { data: caseRow } = await sb
      .from("cases")
      .select("case_code")
      .eq("lost_report_id", data.id)
      .maybeSingle();

    const slug = await this.resolveInstitutionSlug(sb, data.institution_id);
    const signedUrl = await this.signPathIfNeeded(data.image_path);
    return mapLostReportRow(data, caseRow?.case_code ?? `CASE-${reportId}`, slug, signedUrl);
  }

  async listLostReports(limit = 50): Promise<LostReport[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listLostReports");
      return Object.values(s.lostReports)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    }

    const sb = this.requireRlsOrAdminClient("listLostReports");
    const { data, error } = await sb
      .from("lost_reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const rows = data ?? [];
    const ids = rows.map((r) => r.id);
    const caseCodeByLostId = new Map<string, string>();
    if (ids.length > 0) {
      const { data: caseRows } = await sb
        .from("cases")
        .select("lost_report_id, case_code")
        .in("lost_report_id", ids);
      for (const c of caseRows ?? []) {
        caseCodeByLostId.set(c.lost_report_id, c.case_code);
      }
    }

    return Promise.all(
      rows.map(async (r) => {
        const slug = await this.resolveInstitutionSlug(sb, r.institution_id);
        const signedUrl = await this.signPathIfNeeded(r.image_path);
        return mapLostReportRow(
          r,
          caseCodeByLostId.get(r.id) ?? `CASE-${r.report_code}`,
          slug,
          signedUrl
        );
      })
    );
  }

  async saveFoundReport(report: FoundReport): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveFoundReport", (s) => {
        s.foundReports[report.reportId] = report;
      });
      return;
    }

    const sb = this.requireRlsOrAdminClient("saveFoundReport");
    const instUuid = await this.resolveInstitutionUuid(sb, report.institutionId);
    const reportUuid = deterministicUuid("found_reports", report.reportId);

    const { error } = await sb.from("found_reports").upsert(
      {
        id: reportUuid,
        report_code: report.reportId,
        finder_id: report.finderId,
        institution_id: instUuid,
        item_name: report.publicAttributes.itemName,
        category: report.category,
        brand: report.publicAttributes.brand,
        model: report.publicAttributes.model,
        primary_color: report.publicAttributes.primaryColor,
        secondary_color: report.publicAttributes.secondaryColor,
        description: report.description,
        visual_attributes: toJson({
          distinctiveFeatures: report.publicAttributes.distinctiveFeatures,
          accessories: report.publicAttributes.accessories,
          visualFingerprint: report.visualFingerprint,
        }),
        image_path: report.imageStoragePath ?? null,
        thumbnail_path: report.imageStoragePath ?? null,
        found_location: report.foundLocation.label,
        location_label: report.foundLocation.locationLabel ?? report.foundLocation.label,
        latitude: report.foundLocation.latitude,
        longitude: report.foundLocation.longitude,
        accuracy_meters: report.foundLocation.accuracyMeters ?? null,
        location_source: report.foundLocation.locationSource ?? "campus_landmark",
        is_approximate:
          report.foundLocation.isApproximate ?? report.foundLocation.approximate,
        confirmed_by_user: report.foundLocation.confirmedByUser ?? true,
        found_at: report.foundTimestamp,
        private_storage_location: report.storageLocationPrivate,
        staff_reference: report.staffReference ?? null,
        contact_preference: report.publicAttributes.contactPreference,
        status: report.status,
      },
      { onConflict: "report_code" }
    );
    if (error) throw new SupabasePersistenceError(`Failed saving found report: ${error.message}`, 500);
  }

  async getFoundReport(reportId: string): Promise<FoundReport | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getFoundReport");
      return s.foundReports[reportId] ?? null;
    }

    const sb = this.adminClient ?? this.requireRlsOrAdminClient("getFoundReport");
    const { data, error } = await sb
      .from("found_reports")
      .select("*")
      .eq("report_code", reportId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;
    const slug = await this.resolveInstitutionSlug(sb, data.institution_id);
    const signedUrl = await this.signPathIfNeeded(data.image_path);
    return mapFoundReportRow(data, slug, signedUrl);
  }

  async listFoundReports(limit = 50, onlyMineForUid?: string): Promise<FoundReport[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listFoundReports");
      return Object.values(s.foundReports)
        .filter((r) => (!onlyMineForUid ? true : r.finderId === onlyMineForUid))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    }

    const sb = onlyMineForUid
      ? this.requireRlsOrAdminClient("listFoundReports")
      : (this.adminClient ?? this.requireRlsOrAdminClient("listFoundReports"));

    let query = sb
      .from("found_reports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (onlyMineForUid) {
      query = query.eq("finder_id", onlyMineForUid);
    }

    const { data, error } = await query;
    if (error) throw new SupabasePersistenceError(error.message, 500);
    return Promise.all(
      (data ?? []).map(async (r) => {
        const slug = await this.resolveInstitutionSlug(sb, r.institution_id);
        const signedUrl = await this.signPathIfNeeded(r.image_path);
        return mapFoundReportRow(r, slug, signedUrl);
      })
    );
  }

  async savePrivateEvidence(ev: PrivateEvidence): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("savePrivateEvidence", (s) => {
        s.privateEvidence[ev.caseId] = ev;
      });
      return;
    }

    const sb = this.requireRlsOrAdminClient("savePrivateEvidence");
    const { data: caseRow } = await sb
      .from("cases")
      .select("lost_report_id")
      .eq("case_code", ev.caseId)
      .maybeSingle();

    let reportUuid = caseRow?.lost_report_id;
    if (!reportUuid) {
      const { data: lostRow } = await sb
        .from("lost_reports")
        .select("id")
        .eq("user_id", ev.ownerId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      reportUuid = lostRow?.id;
    }
    if (!reportUuid) {
      throw new SupabasePersistenceError("Parent lost report not found for private evidence.", 404);
    }

    const { error } = await sb.from("private_evidence").upsert(
      {
        report_id: reportUuid,
        owner_id: ev.ownerId,
        ownership_clues: toJson(ev.privateOwnershipClues),
        verification_reference: ev.verificationReference,
      },
      { onConflict: "report_id" }
    );
    if (error) {
      throw new SupabasePersistenceError(`Failed saving private evidence: ${error.message}`, 500);
    }
  }

  async getPrivateEvidence(caseId: string): Promise<PrivateEvidence | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getPrivateEvidence");
      return s.privateEvidence[caseId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getPrivateEvidence");
    const { data: caseRow } = await sb
      .from("cases")
      .select("lost_report_id, owner_id")
      .eq("case_code", caseId)
      .maybeSingle();

    if (!caseRow) return null;

    const { data, error } = await sb
      .from("private_evidence")
      .select("*")
      .eq("report_id", caseRow.lost_report_id)
      .maybeSingle();

    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;

    return {
      caseId,
      ownerId: data.owner_id,
      privateOwnershipClues: (data.ownership_clues as string[]) ?? [],
      verificationReference: data.verification_reference ?? "",
      createdAt: data.created_at,
    };
  }

  async saveCase(c: CaseRecord): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveCase", (s) => {
        s.cases[c.caseId] = c;
      });
      return;
    }

    const admin = this.requireAdminClient("saveCase");
    const instUuid = await this.resolveInstitutionUuid(admin, c.institutionId);
    const caseUuid = deterministicUuid("cases", c.caseId);
    const lostUuid = deterministicUuid("lost_reports", c.lostReportId);

    const { error } = await admin.from("cases").upsert(
      {
        id: caseUuid,
        case_code: c.caseId,
        institution_id: instUuid,
        owner_id: c.ownerId,
        lost_report_id: lostUuid,
        assigned_staff_id: c.assignedStaffId ?? null,
        status: c.status,
        workflow_stage: c.workflowStage,
        recovery_status: c.recoveryStatus,
      },
      { onConflict: "case_code" }
    );
    if (error) throw new SupabasePersistenceError(`Failed saving case: ${error.message}`, 500);
  }

  async getCase(caseId: string): Promise<CaseRecord | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getCase");
      return s.cases[caseId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getCase");
    const { data, error } = await sb
      .from("cases")
      .select("*")
      .eq("case_code", caseId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;

    const [{ data: lostRow }, { data: matchRows }] = await Promise.all([
      sb.from("lost_reports").select("report_code").eq("id", data.lost_report_id).maybeSingle(),
      sb.from("candidate_matches").select("found_report_id").eq("case_id", data.id),
    ]);

    const foundIds = (matchRows ?? []).map((m) => m.found_report_id);
    let foundCodes: string[] = [];
    if (foundIds.length > 0 && this.adminClient) {
      const { data: fRows } = await this.adminClient
        .from("found_reports")
        .select("report_code")
        .in("id", foundIds);
      foundCodes = (fRows ?? []).map((f) => f.report_code);
    }

    const slug = await this.resolveInstitutionSlug(sb, data.institution_id);
    return mapCaseRow(data, lostRow?.report_code ?? "", slug, foundCodes);
  }

  async listCases(limit = 100): Promise<CaseRecord[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listCases");
      return Object.values(s.cases)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, limit);
    }

    const sb = this.requireRlsOrAdminClient("listCases");
    const { data, error } = await sb
      .from("cases")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(limit);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const rows = data ?? [];
    const lostIds = rows.map((r) => r.lost_report_id);
    const lostMap = new Map<string, string>();
    if (lostIds.length > 0) {
      const { data: lRows } = await sb
        .from("lost_reports")
        .select("id, report_code")
        .in("id", lostIds);
      for (const l of lRows ?? []) lostMap.set(l.id, l.report_code);
    }

    return Promise.all(
      rows.map(async (r) => {
        const slug = await this.resolveInstitutionSlug(sb, r.institution_id);
        return mapCaseRow(r, lostMap.get(r.lost_report_id) ?? "", slug, []);
      })
    );
  }

  async saveMatch(match: CandidateMatch): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveMatch", (s) => {
        s.candidateMatches[match.matchId] = match;
      });
      return;
    }

    const admin = this.requireAdminClient("saveMatch");
    const { error } = await admin.from("candidate_matches").upsert(
      {
        id: deterministicUuid("candidate_matches", match.matchId),
        match_code: match.matchId,
        case_id: deterministicUuid("cases", match.caseId),
        lost_report_id: deterministicUuid("lost_reports", match.lostReportId),
        found_report_id: deterministicUuid("found_reports", match.foundReportId),
        image_similarity: match.signals.imageSimilarity,
        attribute_similarity: match.signals.attributeAgreement,
        description_similarity: match.signals.descriptionSimilarity,
        location_compatibility: match.signals.locationCompatibility,
        time_compatibility: match.signals.timeCompatibility,
        distinctive_feature_agreement: match.signals.distinctiveFeatureAgreement,
        ranking_score: match.rankingScore,
        ranking_label: match.rankingLabel,
        recommended_action: match.recommendedAction,
        degraded_visual_mode: Boolean(match.degradedVisualMode),
        supporting_evidence: toJson(match.supportingEvidence),
        contradictions: toJson(match.contradictions),
        missing_information: toJson([]),
        status: match.status,
      },
      { onConflict: "lost_report_id,found_report_id" }
    );
    if (error) throw new SupabasePersistenceError(`Failed saving candidate match: ${error.message}`, 500);
  }

  async getMatch(matchId: string): Promise<CandidateMatch | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getMatch");
      return s.candidateMatches[matchId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getMatch");
    const { data, error } = await sb
      .from("candidate_matches")
      .select("*")
      .eq("match_code", matchId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;

    const reader = this.adminClient ?? sb;
    const [{ data: c }, { data: l }, { data: f }] = await Promise.all([
      reader.from("cases").select("case_code").eq("id", data.case_id).maybeSingle(),
      reader.from("lost_reports").select("report_code").eq("id", data.lost_report_id).maybeSingle(),
      reader.from("found_reports").select("report_code").eq("id", data.found_report_id).maybeSingle(),
    ]);

    return mapMatchRow(
      data,
      c?.case_code ?? data.case_id,
      l?.report_code ?? data.lost_report_id,
      f?.report_code ?? data.found_report_id
    );
  }

  async listMatches(limit = 200): Promise<CandidateMatch[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listMatches");
      return Object.values(s.candidateMatches)
        .sort((a, b) => b.rankingScore - a.rankingScore)
        .slice(0, limit);
    }

    const sb = this.requireRlsOrAdminClient("listMatches");
    const { data, error } = await sb
      .from("candidate_matches")
      .select("*")
      .order("ranking_score", { ascending: false })
      .limit(limit);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const rows = data ?? [];
    if (rows.length === 0) return [];

    const reader = this.adminClient ?? sb;
    const [{ data: cases }, { data: losts }, { data: founds }] = await Promise.all([
      reader.from("cases").select("id, case_code"),
      reader.from("lost_reports").select("id, report_code"),
      reader.from("found_reports").select("id, report_code"),
    ]);

    const cMap = new Map((cases ?? []).map((x) => [x.id, x.case_code]));
    const lMap = new Map((losts ?? []).map((x) => [x.id, x.report_code]));
    const fMap = new Map((founds ?? []).map((x) => [x.id, x.report_code]));

    return rows.map((r) =>
      mapMatchRow(
        r,
        cMap.get(r.case_id) ?? r.case_id,
        lMap.get(r.lost_report_id) ?? r.lost_report_id,
        fMap.get(r.found_report_id) ?? r.found_report_id
      )
    );
  }

  async saveCamera(cam: CameraRecord): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveCamera", (s) => {
        s.cameraRegistry[cam.cameraId] = cam;
      });
      return;
    }

    const sb = this.requireRlsOrAdminClient("saveCamera");
    const instUuid = await this.resolveInstitutionUuid(sb, cam.institutionId);
    const { error } = await sb.from("camera_registry").upsert(
      {
        id: deterministicUuid("camera_registry", cam.cameraId),
        camera_code: cam.cameraId,
        institution_id: instUuid,
        camera_name: cam.cameraName,
        location_label: cam.locationLabel,
        latitude: cam.latitude,
        longitude: cam.longitude,
        coverage_description: cam.coverageDescription,
        authorized: cam.authorized,
        retention_policy: `${cam.retentionPolicyDays} days`,
      },
      { onConflict: "camera_code" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async listCameras(): Promise<CameraRecord[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listCameras");
      return Object.values(s.cameraRegistry);
    }

    const sb = this.requireRlsOrAdminClient("listCameras");
    const { data, error } = await sb.from("camera_registry").select("*").limit(100);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    return Promise.all(
      (data ?? []).map(async (r) => {
        const slug = await this.resolveInstitutionSlug(sb, r.institution_id);
        return mapCameraRow(r, slug);
      })
    );
  }

  async saveRecording(rec: CameraRecording): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveRecording", (s) => {
        s.cameraRecordings[rec.recordingId] = rec;
      });
      return;
    }

    const sb = this.requireRlsOrAdminClient("saveRecording");
    const instUuid = await this.resolveInstitutionUuid(sb, rec.institutionId);
    const { error } = await sb.from("camera_recordings").upsert(
      {
        id: deterministicUuid("camera_recordings", rec.recordingId),
        recording_code: rec.recordingId,
        camera_id: deterministicUuid("camera_registry", rec.cameraId),
        institution_id: instUuid,
        uploaded_by: rec.uploadedBy,
        storage_path: rec.storagePath,
        label: rec.label ?? null,
        recording_start: rec.recordingStart,
        duration_seconds: rec.durationSeconds,
        processing_status: rec.processingStatus,
        synthetic_demo: Boolean(rec.syntheticDemo),
      },
      { onConflict: "recording_code" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async getRecording(recordingId: string): Promise<CameraRecording | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getRecording");
      return s.cameraRecordings[recordingId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getRecording");
    const { data, error } = await sb
      .from("camera_recordings")
      .select("*")
      .eq("recording_code", recordingId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;

    const [{ data: cam }, slug] = await Promise.all([
      sb.from("camera_registry").select("camera_code").eq("id", data.camera_id).maybeSingle(),
      this.resolveInstitutionSlug(sb, data.institution_id),
    ]);

    return mapRecordingRow(data, cam?.camera_code ?? data.camera_id, slug);
  }

  async listRecordings(): Promise<CameraRecording[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listRecordings");
      return Object.values(s.cameraRecordings).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
    }

    const sb = this.requireRlsOrAdminClient("listRecordings");
    const { data, error } = await sb
      .from("camera_recordings")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const { data: cams } = await sb.from("camera_registry").select("id, camera_code");
    const camMap = new Map((cams ?? []).map((c) => [c.id, c.camera_code]));

    return Promise.all(
      (data ?? []).map(async (r) => {
        const slug = await this.resolveInstitutionSlug(sb, r.institution_id);
        return mapRecordingRow(r, camMap.get(r.camera_id) ?? r.camera_id, slug);
      })
    );
  }

  async saveSighting(sighting: SightingRecord): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveSighting", (s) => {
        s.sightings[sighting.sightingId] = sighting;
      });
      return;
    }

    const admin = this.requireAdminClient("saveSighting");
    const caseUuid = deterministicUuid("cases", sighting.caseId);
    const invUuid = deterministicUuid("investigations", `INV-${sighting.caseId}`);

    const { data: existingInv } = await admin
      .from("investigations")
      .select("id")
      .eq("id", invUuid)
      .maybeSingle();

    if (!existingInv) {
      const { data: caseRow } = await admin
        .from("cases")
        .select("lost_report_id")
        .eq("id", caseUuid)
        .maybeSingle();
      if (caseRow?.lost_report_id) {
        await admin.from("investigations").insert({
          id: invUuid,
          case_id: caseUuid,
          target_report_id: caseRow.lost_report_id,
          status: "COMPLETED",
        });
      }
    }

    const { error } = await admin.from("sightings").upsert(
      {
        id: deterministicUuid("sightings", sighting.sightingId),
        sighting_code: sighting.sightingId,
        investigation_id: invUuid,
        case_id: caseUuid,
        recording_id: sighting.recordingId
          ? deterministicUuid("camera_recordings", sighting.recordingId)
          : null,
        camera_id: sighting.cameraId
          ? deterministicUuid("camera_registry", sighting.cameraId)
          : null,
        latitude: sighting.latitude,
        longitude: sighting.longitude,
        observed_at: sighting.observedAt,
        timestamp_offset: sighting.timestampOffsetSeconds,
        bounding_box: toJson(sighting.boundingBox),
        candidate_object_path: sighting.candidateObjectPath,
        similarity_score: sighting.similarityScore,
        similarity_evidence: toJson(sighting.similarityEvidence),
        review_status: sighting.reviewStatus,
        synthetic_demo: Boolean(sighting.syntheticDemo),
      },
      { onConflict: "sighting_code" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async listSightingsForCase(caseId: string): Promise<SightingRecord[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listSightingsForCase");
      return Object.values(s.sightings)
        .filter((x) => x.caseId === caseId)
        .sort((a, b) => a.observedAt.localeCompare(b.observedAt));
    }

    const sb = this.requireRlsOrAdminClient("listSightingsForCase");
    const caseUuid = deterministicUuid("cases", caseId);
    const { data, error } = await sb
      .from("sightings")
      .select("*")
      .eq("case_id", caseUuid)
      .order("observed_at", { ascending: true })
      .limit(100);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const [{ data: cams }, { data: recs }] = await Promise.all([
      sb.from("camera_registry").select("id, camera_code, camera_name"),
      sb.from("camera_recordings").select("id, recording_code"),
    ]);
    const camCodeMap = new Map((cams ?? []).map((c) => [c.id, c.camera_code]));
    const camNameMap = new Map((cams ?? []).map((c) => [c.id, c.camera_name]));
    const recMap = new Map((recs ?? []).map((r) => [r.id, r.recording_code]));

    return (data ?? []).map((r) =>
      mapSightingRow(
        r,
        caseId,
        r.recording_id ? recMap.get(r.recording_id) ?? r.recording_id : "",
        r.camera_id ? camCodeMap.get(r.camera_id) ?? r.camera_id : "",
        r.camera_id ? camNameMap.get(r.camera_id) : undefined
      )
    );
  }

  async saveAgentRun(run: AgentRunRecord): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveAgentRun", (s) => {
        s.agentRuns[run.runId] = run;
      });
      return;
    }

    const admin = this.requireAdminClient("saveAgentRun");
    const isCaseCode = run.caseId.startsWith("CASE-");
    const { error } = await admin.from("agent_runs").upsert(
      {
        id: deterministicUuid("agent_runs", run.runId),
        run_code: run.runId,
        case_id: isCaseCode ? deterministicUuid("cases", run.caseId) : null,
        case_ref: run.caseId,
        agent_name: run.agentId,
        operation: run.operation,
        input_reference: run.inputReference,
        structured_output: toJson(run.structuredOutput),
        execution_status: run.executionStatus,
        error_message: run.errors?.[0] ?? null,
      },
      { onConflict: "run_code" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async listAgentRuns(caseId?: string, limit = 100): Promise<AgentRunRecord[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listAgentRuns");
      return Object.values(s.agentRuns)
        .filter((r) => (!caseId ? true : r.caseId === caseId))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    }

    const sb = this.requireRlsOrAdminClient("listAgentRuns");
    let query = sb
      .from("agent_runs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (caseId) {
      query = query.eq("case_ref", caseId);
    }
    const { data, error } = await query;
    if (error) throw new SupabasePersistenceError(error.message, 500);
    return (data ?? []).map((r) => mapAgentRunRow(r, r.case_ref || caseId || ""));
  }

  async addNotification(item: NotificationItem): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("addNotification", (s) => {
        const list = s.notifications[item.userId] ?? [];
        list.unshift(item);
        s.notifications[item.userId] = list.slice(0, 100);
      });
      return;
    }

    const admin = this.requireAdminClient("addNotification");
    const { error } = await admin.from("notifications").upsert(
      {
        id: deterministicUuid("notifications", item.notificationId),
        notification_code: item.notificationId,
        user_id: item.userId,
        case_id: item.caseId ? deterministicUuid("cases", item.caseId) : null,
        type: item.type,
        message: item.message,
        is_read: item.read,
      },
      { onConflict: "notification_code" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async listNotifications(userId: string): Promise<NotificationItem[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listNotifications");
      return s.notifications[userId] ?? [];
    }

    const sb = this.requireRlsOrAdminClient("listNotifications");
    const { data, error } = await sb
      .from("notifications")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const rows = data ?? [];
    const { data: cases } = await sb.from("cases").select("id, case_code");
    const cMap = new Map((cases ?? []).map((c) => [c.id, c.case_code]));
    return rows.map((r) => mapNotificationRow(r, r.case_id ? cMap.get(r.case_id) ?? "" : ""));
  }

  async markNotificationRead(userId: string, notificationId: string): Promise<boolean> {
    if (!this.isSupabaseMode) {
      return mutateLocalStore("markNotificationRead", (s) => {
        const list = s.notifications[userId] ?? [];
        const item = list.find((n) => n.notificationId === notificationId);
        if (!item) return false;
        item.read = true;
        return true;
      });
    }

    const sb = this.requireRlsOrAdminClient("markNotificationRead");
    const { data, error } = await sb
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", userId)
      .eq("notification_code", notificationId)
      .select("id")
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    return Boolean(data);
  }

  async saveVerification(v: VerificationSession): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveVerification", (s) => {
        s.verifications[v.verificationId] = v;
      });
      return;
    }

    const admin = this.requireAdminClient("saveVerification");
    const { error } = await admin.from("verifications").upsert(
      {
        id: deterministicUuid("verifications", v.verificationId),
        verification_code: v.verificationId,
        case_id: deterministicUuid("cases", v.caseId),
        match_id: deterministicUuid("candidate_matches", v.matchId),
        claimant_id: v.claimantId,
        questions: toJson(v.questions),
        submitted_answers: toJson(v.submittedAnswers ?? {}),
        attempts: v.attempts,
        max_attempts: v.maxAttempts,
        status: v.status,
        evaluation_notes: toJson(v.evaluationNotes),
      },
      { onConflict: "verification_code" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async getVerification(verificationId: string): Promise<VerificationSession | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getVerification");
      return s.verifications[verificationId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getVerification");
    const { data, error } = await sb
      .from("verifications")
      .select("*")
      .eq("verification_code", verificationId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;

    const [{ data: c }, { data: m }] = await Promise.all([
      sb.from("cases").select("case_code").eq("id", data.case_id).maybeSingle(),
      sb.from("candidate_matches").select("match_code").eq("id", data.match_id).maybeSingle(),
    ]);
    return mapVerificationRow(
      data,
      c?.case_code ?? data.case_id,
      m?.match_code ?? data.match_id
    );
  }

  async listVerifications(): Promise<VerificationSession[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listVerifications");
      return Object.values(s.verifications).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
    }

    const sb = this.requireRlsOrAdminClient("listVerifications");
    const { data, error } = await sb
      .from("verifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const [{ data: cases }, { data: matches }] = await Promise.all([
      sb.from("cases").select("id, case_code"),
      sb.from("candidate_matches").select("id, match_code"),
    ]);
    const cMap = new Map((cases ?? []).map((x) => [x.id, x.case_code]));
    const mMap = new Map((matches ?? []).map((x) => [x.id, x.match_code]));

    return (data ?? []).map((r) =>
      mapVerificationRow(r, cMap.get(r.case_id) ?? r.case_id, mMap.get(r.match_id) ?? r.match_id)
    );
  }

  async saveRecovery(r: RecoveryRecord): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("saveRecovery", (s) => {
        s.recoveryRecords[r.recoveryId] = r;
      });
      return;
    }

    const admin = this.requireAdminClient("saveRecovery");
    const { error } = await admin.from("recovery_records").upsert(
      {
        id: deterministicUuid("recovery_records", r.recoveryId),
        recovery_code: r.recoveryId,
        case_id: deterministicUuid("cases", r.caseId),
        claimant_id: r.verifiedClaimantId,
        approved_by: r.staffApproverId || r.verifiedClaimantId,
        collection_location: r.collectionLocation,
        collection_time: r.scheduledCollectionTime ?? null,
        handover_status: r.handoverConfirmed ? "completed" : "approved",
        handover_notes: r.handoverNotes ?? null,
        handover_completed_at: r.completionTimestamp ?? null,
      },
      { onConflict: "recovery_code" }
    );
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async getRecovery(recoveryId: string): Promise<RecoveryRecord | null> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getRecovery");
      return s.recoveryRecords[recoveryId] ?? null;
    }

    const sb = this.requireRlsOrAdminClient("getRecovery");
    const { data, error } = await sb
      .from("recovery_records")
      .select("*")
      .eq("recovery_code", recoveryId)
      .maybeSingle();
    if (error) throw new SupabasePersistenceError(error.message, 500);
    if (!data) return null;

    const { data: c } = await sb.from("cases").select("case_code").eq("id", data.case_id).maybeSingle();
    return mapRecoveryRow(data, c?.case_code ?? data.case_id, "");
  }

  async listRecoveries(): Promise<RecoveryRecord[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listRecoveries");
      return Object.values(s.recoveryRecords).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
    }

    const sb = this.requireRlsOrAdminClient("listRecoveries");
    const { data, error } = await sb
      .from("recovery_records")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new SupabasePersistenceError(error.message, 500);

    const { data: cases } = await sb.from("cases").select("id, case_code");
    const cMap = new Map((cases ?? []).map((x) => [x.id, x.case_code]));

    return (data ?? []).map((r) => mapRecoveryRow(r, cMap.get(r.case_id) ?? r.case_id, ""));
  }

  async appendAuditLog(entry: AuditLogEntry): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("appendAuditLog", (s) => {
        s.auditLogs.unshift(entry);
        s.auditLogs = s.auditLogs.slice(0, 500);
      });
      return;
    }

    const admin = this.requireAdminClient("appendAuditLog");
    const { error } = await admin.from("audit_logs").insert({
      id: deterministicUuid("audit_logs", entry.auditId),
      audit_code: entry.auditId,
      actor_id: entry.actorId,
      actor_role: entry.actorRole,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId,
      result: entry.result,
      details: entry.details ?? null,
    });
    if (error) throw new SupabasePersistenceError(error.message, 500);
  }

  async listAuditLogs(limit = 100): Promise<AuditLogEntry[]> {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("listAuditLogs");
      return s.auditLogs.slice(0, limit);
    }

    const sb = this.requireRlsOrAdminClient("listAuditLogs");
    const { data, error } = await sb
      .from("audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error) throw new SupabasePersistenceError(error.message, 500);
    return (data ?? []).map(mapAuditRow);
  }

  async getCachedEmbedding(sha256: string) {
    if (!this.isSupabaseMode) {
      const s = await readLocalStore("getCachedEmbedding");
      return s.embeddingCache[sha256] ?? null;
    }
    const admin = this.adminClient;
    if (!admin) return null;
    const { data } = await admin
      .from("embedding_cache")
      .select("*")
      .eq("sha256", sha256)
      .maybeSingle();
    if (!data) return null;
    return {
      vector: data.vector,
      modelIdentifier: data.model_identifier,
      embeddingVersion: data.embedding_version,
      createdAt: data.created_at,
    };
  }

  async setCachedEmbedding(
    sha256: string,
    payload: {
      vector: number[];
      modelIdentifier: string;
      embeddingVersion: string;
      createdAt: string;
    }
  ): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("setCachedEmbedding", (s) => {
        s.embeddingCache[sha256] = payload;
      });
      return;
    }
    const admin = this.adminClient;
    if (!admin) return;
    await admin.from("embedding_cache").upsert(
      {
        sha256,
        vector: payload.vector,
        model_identifier: payload.modelIdentifier,
        embedding_version: payload.embeddingVersion,
      },
      { onConflict: "sha256" }
    );
  }

  async clearAllForDemoReset(): Promise<void> {
    if (!this.isSupabaseMode) {
      await mutateLocalStore("clearAllForDemoReset", (s) => {
        s.lostReports = {};
        s.foundReports = {};
        s.privateEvidence = {};
        s.candidateMatches = {};
        s.cameraRegistry = {};
        s.cameraRecordings = {};
        s.sightings = {};
        s.cases = {};
        s.agentRuns = {};
        s.notifications = {};
        s.verifications = {};
        s.recoveryRecords = {};
      });
      return;
    }

    const admin = this.requireAdminClient("clearAllForDemoReset");
    const tables = [
      "recovery_records",
      "notifications",
      "agent_runs",
      "verifications",
      "sightings",
      "investigations",
      "candidate_matches",
      "cases",
      "private_evidence",
      "found_reports",
      "lost_reports",
      "camera_recordings",
      "camera_registry",
    ] as const;
    for (const tbl of tables) {
      await admin.from(tbl).delete().neq("id", "00000000-0000-0000-0000-000000000000");
    }
  }
}

export const retraceRepo = new RetraceRepository();
