import crypto from "node:crypto";
import type { Database, Json } from "@/types/database";
import type {
  AgentRunRecord,
  AuditLogEntry,
  CameraRecord,
  CameraRecording,
  CandidateMatch,
  CaseRecord,
  CaseStatus,
  FoundReport,
  Institution,
  ItemCategory,
  LostReport,
  NotificationItem,
  NotificationType,
  RecoveryRecord,
  SightingRecord,
  UserProfile,
  UserRole,
  VerificationQuestion,
  VerificationSession,
  VerificationStatus,
  VisualFingerprint,
  WorkflowEventType,
} from "@/types/domain";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

/**
 * Generates a deterministic valid RFC-4122-shaped UUID from a namespace and external code
 * (so readable codes like LOST-NOVA-001 or CASE-NOVA-001 map consistently to Postgres UUIDs).
 */
export function deterministicUuid(namespace: string, code: string): string {
  if (isUuid(code)) return code.toLowerCase();
  const hex = crypto.createHash("sha256").update(`${namespace}:${code}`).digest("hex").slice(0, 32);
  const chars = hex.split("");
  // Set version 4 and variant bits
  chars[12] = "4";
  chars[16] = "8";
  const s = chars.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20, 32)}`;
}

export function dbRoleToDomain(role: string): UserRole {
  const upper = role.toUpperCase();
  if (upper === "ADMIN") return "ADMIN";
  if (upper === "STAFF") return "STAFF";
  return "USER";
}

export function domainRoleToDb(role: UserRole): "user" | "staff" | "admin" {
  if (role === "ADMIN") return "admin";
  if (role === "STAFF") return "staff";
  return "user";
}

export function mapInstitutionRow(
  row: Database["public"]["Tables"]["institutions"]["Row"]
): Institution {
  const loc = (row.location ?? {}) as Record<string, number>;
  const settings = (row.settings ?? {}) as Record<string, unknown>;
  return {
    institutionId: row.slug,
    name: row.name,
    description: row.description,
    campusBoundary: {
      centerLat: Number(loc.centerLat ?? 37.4281),
      centerLng: Number(loc.centerLng ?? -122.1684),
      radiusMeters: Number(loc.radiusMeters ?? 900),
    },
    settings: {
      retentionDays: Number(settings.retentionDays ?? 30),
      maxVerificationAttempts: Number(settings.maxVerificationAttempts ?? 3),
      requireStaffHandoverApproval: settings.requireStaffHandoverApproval !== false,
    },
    createdAt: row.created_at,
  };
}

export function mapProfileRow(
  row: Database["public"]["Tables"]["profiles"]["Row"],
  institutionSlug = "nova-campus"
): UserProfile {
  return {
    uid: row.id,
    displayName: row.full_name,
    email: row.email,
    photoURL: row.avatar_url ?? undefined,
    role: dbRoleToDomain(row.role),
    institutionId: institutionSlug,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapLostReportRow(
  row: Database["public"]["Tables"]["lost_reports"]["Row"],
  caseCode: string,
  institutionSlug = "nova-campus",
  signedUrl?: string
): LostReport {
  const vis = (row.visual_attributes ?? {}) as Record<string, unknown>;
  const vf = (vis.visualFingerprint as VisualFingerprint | undefined) ?? undefined;
  const features = Array.isArray(vis.distinctiveFeatures)
    ? (vis.distinctiveFeatures as string[])
    : (vf?.visibleFeatures ?? []);
  const accessories = Array.isArray(vis.accessories)
    ? (vis.accessories as string[])
    : (vf?.accessories ?? []);

  return {
    reportId: row.report_code,
    caseId: caseCode,
    ownerId: row.user_id,
    institutionId: institutionSlug,
    category: row.category as ItemCategory,
    description: row.description,
    publicAttributes: {
      itemName: row.item_name,
      brand: row.brand,
      model: row.model,
      primaryColor: row.primary_color,
      secondaryColor: row.secondary_color,
      distinctiveFeatures: features,
      accessories,
      contactPreference: row.contact_preference,
    },
    visualFingerprint: vf
      ? {
          ...vf,
          embeddingVector: row.embedding_vector ?? vf.embeddingVector,
        }
      : undefined,
    imageStoragePath: row.image_path ?? undefined,
    thumbnailUrl: signedUrl ?? undefined,
    imageUrl: signedUrl ?? undefined,
    lastSeenLocation: {
      label: row.location_label || row.last_seen_location,
      locationLabel: row.location_label || row.last_seen_location,
      latitude: row.latitude,
      longitude: row.longitude,
      approximate: row.approximate_location,
      accuracyMeters: row.accuracy_meters,
      locationSource: row.location_source,
      isApproximate: row.is_approximate,
      confirmedByUser: row.confirmed_by_user,
    },
    lastSeenTimestamp: row.last_seen_at,
    status: row.status as CaseStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapFoundReportRow(
  row: Database["public"]["Tables"]["found_reports"]["Row"],
  institutionSlug = "nova-campus",
  signedUrl?: string
): FoundReport {
  const vis = (row.visual_attributes ?? {}) as Record<string, unknown>;
  const vf = (vis.visualFingerprint as VisualFingerprint | undefined) ?? undefined;
  const features = Array.isArray(vis.distinctiveFeatures)
    ? (vis.distinctiveFeatures as string[])
    : (vf?.visibleFeatures ?? []);
  const accessories = Array.isArray(vis.accessories)
    ? (vis.accessories as string[])
    : (vf?.accessories ?? []);

  return {
    reportId: row.report_code,
    finderId: row.finder_id,
    institutionId: institutionSlug,
    category: row.category as ItemCategory,
    description: row.description,
    publicAttributes: {
      itemName: row.item_name,
      brand: row.brand,
      model: row.model,
      primaryColor: row.primary_color,
      secondaryColor: row.secondary_color,
      distinctiveFeatures: features,
      accessories,
      contactPreference: row.contact_preference,
    },
    visualFingerprint: vf,
    imageStoragePath: row.image_path ?? undefined,
    thumbnailUrl: signedUrl ?? undefined,
    imageUrl: signedUrl ?? undefined,
    foundLocation: {
      label: row.location_label || row.found_location,
      locationLabel: row.location_label || row.found_location,
      latitude: row.latitude,
      longitude: row.longitude,
      approximate: row.is_approximate,
      accuracyMeters: row.accuracy_meters,
      locationSource: row.location_source,
      isApproximate: row.is_approximate,
      confirmedByUser: row.confirmed_by_user,
    },
    foundTimestamp: row.found_at,
    storageLocationPrivate: row.private_storage_location,
    staffReference: row.staff_reference ?? undefined,
    status: row.status as CaseStatus,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCaseRow(
  row: Database["public"]["Tables"]["cases"]["Row"],
  lostCode: string,
  institutionSlug = "nova-campus",
  candidateFoundCodes: string[] = []
): CaseRecord {
  return {
    caseId: row.case_code,
    institutionId: institutionSlug,
    ownerId: row.owner_id,
    lostReportId: lostCode,
    candidateFoundReportIds: candidateFoundCodes,
    assignedStaffId: row.assigned_staff_id ?? undefined,
    status: row.status as CaseStatus,
    workflowStage: row.workflow_stage as WorkflowEventType,
    recoveryStatus: row.recovery_status as CaseRecord["recoveryStatus"],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapMatchRow(
  row: Database["public"]["Tables"]["candidate_matches"]["Row"],
  caseCode: string,
  lostCode: string,
  foundCode: string
): CandidateMatch {
  return {
    matchId: row.match_code,
    caseId: caseCode,
    lostReportId: lostCode,
    foundReportId: foundCode,
    signals: {
      imageSimilarity: row.image_similarity,
      attributeAgreement: row.attribute_similarity,
      descriptionSimilarity: row.description_similarity,
      locationCompatibility: row.location_compatibility,
      timeCompatibility: row.time_compatibility,
      distinctiveFeatureAgreement: row.distinctive_feature_agreement,
    },
    rankingScore: row.ranking_score,
    rankingLabel: row.ranking_label as CandidateMatch["rankingLabel"],
    supportingEvidence: (row.supporting_evidence as string[]) ?? [],
    contradictions: (row.contradictions as string[]) ?? [],
    recommendedAction: row.recommended_action as CandidateMatch["recommendedAction"],
    status: row.status as CaseStatus,
    degradedVisualMode: row.degraded_visual_mode,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapCameraRow(
  row: Database["public"]["Tables"]["camera_registry"]["Row"],
  institutionSlug = "nova-campus"
): CameraRecord {
  const daysMatch = /(\d+)/.exec(row.retention_policy);
  return {
    cameraId: row.camera_code,
    institutionId: institutionSlug,
    cameraName: row.camera_name,
    locationLabel: row.location_label,
    latitude: row.latitude,
    longitude: row.longitude,
    coverageDescription: row.coverage_description,
    coverageRadiusMeters: 65,
    authorized: row.authorized,
    retentionPolicyDays: daysMatch ? Number(daysMatch[1]) : 30,
    createdAt: row.created_at,
  };
}

export function mapRecordingRow(
  row: Database["public"]["Tables"]["camera_recordings"]["Row"],
  cameraCode: string,
  institutionSlug = "nova-campus"
): CameraRecording {
  return {
    recordingId: row.recording_code,
    cameraId: cameraCode,
    institutionId: institutionSlug,
    storagePath: row.storage_path,
    recordingStart: row.recording_start,
    durationSeconds: row.duration_seconds,
    uploadedBy: row.uploaded_by,
    uploadTime: row.created_at,
    processingStatus: row.processing_status as CameraRecording["processingStatus"],
    label: row.label ?? undefined,
    syntheticDemo: row.synthetic_demo,
    createdAt: row.created_at,
  };
}

export function mapSightingRow(
  row: Database["public"]["Tables"]["sightings"]["Row"],
  caseCode: string,
  recordingCode: string,
  cameraCode: string,
  cameraName?: string
): SightingRecord {
  const box = (row.bounding_box ?? {}) as Record<string, number>;
  return {
    sightingId: row.sighting_code,
    recordingId: recordingCode,
    cameraId: cameraCode,
    cameraName: cameraName || cameraCode,
    caseId: caseCode,
    timestampOffsetSeconds: row.timestamp_offset,
    observedAt: row.observed_at,
    latitude: row.latitude,
    longitude: row.longitude,
    boundingBox: {
      x: Number(box.x ?? 0.25),
      y: Number(box.y ?? 0.25),
      width: Number(box.width ?? 0.5),
      height: Number(box.height ?? 0.5),
    },
    candidateObjectPath: row.candidate_object_path ?? "",
    similarityScore: row.similarity_score,
    similarityEvidence: (row.similarity_evidence as string[]) ?? [],
    reviewStatus: (row.review_status === "REJECTED"
      ? "DISMISSED"
      : row.review_status) as SightingRecord["reviewStatus"],
    syntheticDemo: row.synthetic_demo,
  };
}

export function mapAgentRunRow(
  row: Database["public"]["Tables"]["agent_runs"]["Row"],
  caseCode: string
): AgentRunRecord {
  return {
    runId: row.run_code,
    executionId: row.id,
    caseId: row.case_ref || caseCode,
    agentId: row.agent_name as AgentRunRecord["agentId"],
    operation: row.operation,
    inputReference: row.input_reference,
    structuredOutput: (row.structured_output as Record<string, unknown>) ?? {},
    executionStatus: row.execution_status as AgentRunRecord["executionStatus"],
    errors: row.error_message ? [row.error_message] : undefined,
    createdAt: row.created_at,
  };
}

export function mapNotificationRow(
  row: Database["public"]["Tables"]["notifications"]["Row"],
  caseCode: string
): NotificationItem {
  return {
    notificationId: row.notification_code,
    userId: row.user_id,
    caseId: caseCode,
    type: row.type as NotificationType,
    message: row.message,
    read: row.is_read,
    createdAt: row.created_at,
  };
}

export function mapVerificationRow(
  row: Database["public"]["Tables"]["verifications"]["Row"],
  caseCode: string,
  matchCode: string
): VerificationSession {
  return {
    verificationId: row.verification_code,
    caseId: caseCode,
    matchId: matchCode,
    claimantId: row.claimant_id,
    questions: (row.questions as unknown as VerificationQuestion[]) ?? [],
    submittedAnswers: (row.submitted_answers as Record<string, string>) ?? undefined,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    status: row.status as VerificationStatus,
    evaluationNotes: (row.evaluation_notes as string[]) ?? [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function mapRecoveryRow(
  row: Database["public"]["Tables"]["recovery_records"]["Row"],
  caseCode: string,
  matchCode: string
): RecoveryRecord {
  return {
    recoveryId: row.recovery_code,
    caseId: caseCode,
    matchId: matchCode,
    verifiedClaimantId: row.claimant_id,
    staffApproverId: row.approved_by,
    collectionLocation: row.collection_location,
    scheduledCollectionTime: row.collection_time ?? undefined,
    handoverConfirmed: row.handover_status === "completed",
    handoverNotes: row.handover_notes ?? undefined,
    completionTimestamp: row.handover_completed_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

export function mapAuditRow(row: Database["public"]["Tables"]["audit_logs"]["Row"]): AuditLogEntry {
  return {
    auditId: row.audit_code,
    actorId: row.actor_id,
    actorRole: row.actor_role as AuditLogEntry["actorRole"],
    action: row.action,
    entityType: row.entity_type,
    entityId: row.entity_id,
    timestamp: row.created_at,
    result: row.result as AuditLogEntry["result"],
    details: row.details ?? undefined,
  };
}

export function toJson(value: unknown): Json {
  return value as Json;
}
