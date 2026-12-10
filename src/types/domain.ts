export type UserRole = "USER" | "STAFF" | "ADMIN";

export type ItemCategory =
  | "Bags"
  | "Backpacks"
  | "Smartphones"
  | "Laptops"
  | "Wallets"
  | "Jewellery"
  | "Watches"
  | "Identity cards"
  | "Books"
  | "Keys"
  | "Headphones"
  | "Other accessories";

export type CaseStatus =
  | "PENDING"
  | "POTENTIAL_MATCH"
  | "VERIFICATION_REQUIRED"
  | "VERIFIED"
  | "REJECTED"
  | "RECOVERED"
  | "CLOSED";

export type VerificationStatus =
  | "PENDING"
  | "VERIFIED"
  | "VERIFICATION_FAILED"
  | "MORE_INFORMATION_REQUIRED"
  | "MANUAL_REVIEW_REQUIRED";

export type AgentId =
  | "AGENT_1_INTAKE"
  | "AGENT_2_VISUAL_INTELLIGENCE"
  | "AGENT_3_MATCHING"
  | "AGENT_4_INVESTIGATION"
  | "AGENT_5_OWNERSHIP_VERIFICATION"
  | "AGENT_6_RECOVERY";

export type WorkflowEventType =
  | "LOST_REPORT_CREATED"
  | "FOUND_REPORT_CREATED"
  | "INTAKE_COMPLETE"
  | "VISUAL_FINGERPRINT_CREATED"
  | "MATCH_SEARCH_STARTED"
  | "POTENTIAL_MATCH_IDENTIFIED"
  | "INVESTIGATION_STARTED"
  | "VERIFICATION_REQUIRED"
  | "VERIFICATION_APPROVED"
  | "RECOVERY_AUTHORIZED"
  | "HANDOVER_COMPLETED";

export type LocationSource = "gps" | "map_pin" | "campus_landmark";

export interface GeoPoint {
  label: string;
  locationLabel?: string;
  latitude: number;
  longitude: number;
  approximate: boolean;
  accuracyMeters?: number | null;
  locationSource?: LocationSource;
  isApproximate?: boolean;
  confirmedByUser?: boolean;
}

export interface CampusLocation {
  id: string;
  institutionId: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  category: string;
  createdAt?: string;
}

export interface ExtractedAttributeConfidence {
  value: string;
  confidence: "high" | "medium" | "low" | "user_corrected";
}

export interface VisualFingerprint {
  category: string;
  objectType?: string;
  primaryColor: string;
  secondaryColor: string;
  brand: string;
  model: string;
  shape: string;
  material?: string;
  visibleFeatures: string[];
  accessories: string[];
  visibleDamage?: string[];
  condition: string;
  imageQuality?: "high" | "medium" | "low" | "missing";
  uncertainAttributes: string[];
  sourceNotes: string[];
  attributeConfidence?: Record<string, "high" | "medium" | "low" | "user_corrected">;
  modelIdentifier: string;
  embeddingVersion: string;
  embeddingStatus: "active" | "local_fallback" | "degraded";
  embeddingVector?: number[];
  imageSha256?: string;
  extractionTimestamp: string;
  processingStatus: "COMPLETED" | "DEGRADED" | "FAILED" | "PENDING";
  userCorrected?: boolean;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  role: UserRole;
  institutionId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Institution {
  institutionId: string;
  name: string;
  description: string;
  campusBoundary: {
    centerLat: number;
    centerLng: number;
    radiusMeters: number;
  };
  settings: {
    retentionDays: number;
    maxVerificationAttempts: number;
    requireStaffHandoverApproval: boolean;
  };
  createdAt: string;
}

export interface PublicItemAttributes {
  itemName: string;
  brand: string;
  model: string;
  primaryColor: string;
  secondaryColor: string;
  distinctiveFeatures: string[];
  accessories: string[];
  contactPreference: "in_app" | "institutional_desk" | "email";
}

export interface LostReport {
  reportId: string;
  caseId: string;
  ownerId: string;
  institutionId: string;
  category: ItemCategory;
  description: string;
  publicAttributes: PublicItemAttributes;
  visualFingerprint?: VisualFingerprint;
  imageStoragePath?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  lastSeenLocation: GeoPoint;
  lastSeenTimestamp: string;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FoundReport {
  reportId: string;
  finderId: string;
  institutionId: string;
  category: ItemCategory;
  description: string;
  publicAttributes: PublicItemAttributes;
  visualFingerprint?: VisualFingerprint;
  imageStoragePath?: string;
  thumbnailUrl?: string;
  imageUrl?: string;
  foundLocation: GeoPoint;
  foundTimestamp: string;
  storageLocationPrivate: string;
  staffReference?: string;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
}

export interface PrivateEvidence {
  caseId: string;
  ownerId: string;
  privateOwnershipClues: string[];
  verificationReference: string;
  createdAt: string;
}

export interface MatchSignals {
  imageSimilarity: number;
  attributeAgreement: number;
  descriptionSimilarity: number;
  locationCompatibility: number;
  timeCompatibility: number;
  distinctiveFeatureAgreement: number;
}

export interface CandidateMatch {
  matchId: string;
  caseId: string;
  lostReportId: string;
  foundReportId: string;
  rankingScore: number;
  rankingLabel: "Strong Candidate" | "Plausible Candidate" | "Weak Candidate" | "Rejected";
  signals: MatchSignals;
  supportingEvidence: string[];
  contradictions: string[];
  recommendedAction: "REQUEST_VERIFICATION" | "STAFF_REVIEW" | "REJECT" | "MONITOR";
  status: CaseStatus;
  degradedVisualMode?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CameraRecord {
  cameraId: string;
  institutionId: string;
  cameraName: string;
  locationLabel: string;
  latitude: number;
  longitude: number;
  coverageDescription: string;
  coverageRadiusMeters: number;
  authorized: boolean;
  retentionPolicyDays: number;
  createdAt: string;
}

export interface CameraRecording {
  recordingId: string;
  cameraId: string;
  institutionId: string;
  storagePath: string;
  recordingStart: string;
  durationSeconds: number;
  uploadedBy: string;
  uploadTime: string;
  processingStatus: "UPLOADED" | "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED";
  syntheticDemo?: boolean;
  label?: string;
  createdAt: string;
}

export interface SightingRecord {
  sightingId: string;
  recordingId: string;
  cameraId: string;
  cameraName: string;
  caseId: string;
  timestampOffsetSeconds: number;
  observedAt: string;
  latitude: number;
  longitude: number;
  boundingBox: { x: number; y: number; width: number; height: number };
  candidateObjectPath: string;
  similarityScore: number;
  similarityEvidence: string[];
  reviewStatus: "PENDING_REVIEW" | "CONFIRMED_CANDIDATE" | "DISMISSED";
  trailGroupId?: string;
  syntheticDemo?: boolean;
}

export interface CaseRecord {
  caseId: string;
  institutionId: string;
  ownerId: string;
  lostReportId: string;
  candidateFoundReportIds: string[];
  status: CaseStatus;
  workflowStage: WorkflowEventType;
  assignedStaffId?: string;
  recoveryStatus:
    | "NOT_STARTED"
    | "AWAITING_VERIFICATION"
    | "STAFF_REVIEW"
    | "APPROVED"
    | "SCHEDULED"
    | "HANDED_OVER"
    | "COMPLETED"
    | "CLOSED";
  createdAt: string;
  updatedAt: string;
}

export interface VerificationQuestion {
  questionId: string;
  prompt: string;
  clueIndex: number;
}

export interface VerificationSession {
  verificationId: string;
  caseId: string;
  matchId: string;
  claimantId: string;
  questions: VerificationQuestion[];
  submittedAnswers?: Record<string, string>;
  attempts: number;
  maxAttempts: number;
  status: VerificationStatus;
  evaluationNotes: string[];
  createdAt: string;
  updatedAt: string;
}

export interface RecoveryRecord {
  recoveryId: string;
  caseId: string;
  matchId: string;
  verifiedClaimantId: string;
  staffApproverId?: string;
  collectionLocation: string;
  scheduledCollectionTime?: string;
  handoverConfirmed: boolean;
  handoverNotes?: string;
  completionTimestamp?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRunRecord {
  runId: string;
  executionId: string;
  caseId: string;
  agentId: AgentId;
  operation: string;
  inputReference: string;
  structuredOutput: Record<string, unknown>;
  executionStatus: "SUCCESS" | "DEGRADED" | "FAILED";
  errors?: string[];
  createdAt: string;
}

export type NotificationType =
  | "POTENTIAL_MATCH_FOUND"
  | "VERIFICATION_REQUIRED"
  | "VERIFICATION_APPROVED"
  | "VERIFICATION_REJECTED"
  | "STAFF_REVIEW_REQUIRED"
  | "RECOVERY_READY"
  | "RECOVERY_SCHEDULED"
  | "ITEM_RECOVERED";

export interface NotificationItem {
  notificationId: string;
  userId: string;
  caseId: string;
  type: NotificationType;
  message: string;
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  auditId: string;
  actorId: string;
  actorRole: UserRole | "SYSTEM";
  action: string;
  entityType: string;
  entityId: string;
  timestamp: string;
  result: "SUCCESS" | "DENIED" | "FAILURE";
  details?: string;
}
