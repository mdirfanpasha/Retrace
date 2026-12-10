import { runFoundIntakeAgent, runLostIntakeAgent } from "@/agents/intake";
import { runVisualIntelligenceAgent } from "@/agents/visual-intelligence";
import { runMatchingAgentForFound, runMatchingAgentForLost } from "@/agents/matching";
import { runInvestigationAgent } from "@/agents/investigation";
import {
  runEvaluateVerificationAgent,
  runStartVerificationAgent,
} from "@/agents/ownership-verification";
import { runApproveRecoveryAgent, runHandoverRecoveryAgent } from "@/agents/recovery";
import { dispatchSafeAgentNotification, recordAgentAuditEvent } from "@/agents/shared/contracts";
import type { MatchingWeights } from "@/lib/matching/matching-engine";
import { retraceRepo } from "@/lib/server/repository";
import type {
  CandidateMatch,
  CaseRecord,
  FoundReport,
  LostReport,
  RecoveryRecord,
  SightingRecord,
  UserRole,
  VerificationSession,
  WorkflowEventType,
} from "@/types/domain";

const processedIdempotencyKeys = new Set<string>();
const activeCaseOrchestrations = new Set<string>();

export function clearIdempotencyForTests(): void {
  processedIdempotencyKeys.clear();
  activeCaseOrchestrations.clear();
}

const VALID_WORKFLOW_TRANSITIONS: Record<WorkflowEventType, WorkflowEventType[]> = {
  LOST_REPORT_CREATED: ["INTAKE_COMPLETE"],
  FOUND_REPORT_CREATED: ["INTAKE_COMPLETE"],
  INTAKE_COMPLETE: ["VISUAL_FINGERPRINT_CREATED"],
  VISUAL_FINGERPRINT_CREATED: ["MATCH_SEARCH_STARTED"],
  MATCH_SEARCH_STARTED: [
    "POTENTIAL_MATCH_IDENTIFIED",
    "INVESTIGATION_STARTED",
    "MATCH_SEARCH_STARTED",
  ],
  POTENTIAL_MATCH_IDENTIFIED: [
    "INVESTIGATION_STARTED",
    "VERIFICATION_REQUIRED",
    "MATCH_SEARCH_STARTED",
  ],
  INVESTIGATION_STARTED: ["VERIFICATION_REQUIRED", "POTENTIAL_MATCH_IDENTIFIED"],
  VERIFICATION_REQUIRED: ["VERIFICATION_APPROVED", "VERIFICATION_REQUIRED"],
  VERIFICATION_APPROVED: ["RECOVERY_AUTHORIZED"],
  RECOVERY_AUTHORIZED: ["HANDOVER_COMPLETED"],
  HANDOVER_COMPLETED: [],
};

export async function transitionCaseWorkflow(
  caseRecord: CaseRecord,
  nextStage: WorkflowEventType,
  idempotencyKey?: string
): Promise<CaseRecord> {
  if (idempotencyKey) {
    if (processedIdempotencyKeys.has(idempotencyKey)) {
      return caseRecord;
    }
    processedIdempotencyKeys.add(idempotencyKey);
  }

  const allowed = VALID_WORKFLOW_TRANSITIONS[caseRecord.workflowStage] ?? [];
  if (caseRecord.workflowStage !== nextStage && !allowed.includes(nextStage)) {
    throw new Error(
      `Invalid workflow state transition from ${caseRecord.workflowStage} to ${nextStage}.`
    );
  }

  const updated: CaseRecord = {
    ...caseRecord,
    workflowStage: nextStage,
    updatedAt: new Date().toISOString(),
  };
  await retraceRepo.saveCase(updated);
  return updated;
}

export const recordAuditEvent = recordAgentAuditEvent;
export const dispatchSafeNotification = dispatchSafeAgentNotification;

/**
 * Coordinates Agent 1 (Intake) -> Agent 2 (Visual Intelligence) -> Agent 3 (Matching)
 * for a newly submitted Lost Report, preserving failure boundaries & telemetry.
 */
export async function orchestrateLostReportIntake(params: {
  report: LostReport;
  privateOwnershipClues: string[];
  imageBuffer?: Buffer;
  imageMimeType?: string;
  imageSha256?: string;
}): Promise<{
  caseRecord: CaseRecord;
  report: LostReport;
  matches: CandidateMatch[];
}> {
  const lockKey = `lost:${params.report.caseId}`;
  if (activeCaseOrchestrations.has(lockKey)) {
    throw new Error(`Orchestration already active for case ${params.report.caseId}`);
  }
  activeCaseOrchestrations.add(lockKey);

  try {
    const canPersistPrivileged = retraceRepo.hasAdminPrivileges();

    // Agent 1: Intake (if admin unavailable, still validate without privileged telemetry write)
    const intakeRes = await runLostIntakeAgent({
      report: params.report,
      privateOwnershipClues: params.privateOwnershipClues,
      imageBuffer: params.imageBuffer,
      imageMimeType: params.imageMimeType,
      skipTelemetry: !canPersistPrivileged,
    });
    if (!intakeRes.success || !intakeRes.normalizedReport || !intakeRes.caseRecord) {
      throw new Error(intakeRes.error || "Lost report intake validation failed.");
    }

    let caseRecord = intakeRes.caseRecord;
    const normalizedReport = intakeRes.normalizedReport;

    // Agent 2: Visual Intelligence
    const visualRes = await runVisualIntelligenceAgent({
      caseId: normalizedReport.caseId,
      reportId: normalizedReport.reportId,
      category: normalizedReport.category,
      description: normalizedReport.description,
      publicAttributes: normalizedReport.publicAttributes,
      imageBuffer: params.imageBuffer,
      imageMimeType: params.imageMimeType,
      imageSha256: params.imageSha256,
      skipTelemetry: !canPersistPrivileged,
    });
    if (!visualRes.success || !visualRes.fingerprint) {
      throw new Error(visualRes.error || "Visual intelligence extraction failed.");
    }

    const updatedReport: LostReport = {
      ...normalizedReport,
      visualFingerprint: visualRes.fingerprint,
      updatedAt: new Date().toISOString(),
    };
    await retraceRepo.saveLostReport(updatedReport);

    if (!canPersistPrivileged) {
      return { caseRecord, report: updatedReport, matches: [] };
    }

    caseRecord = await transitionCaseWorkflow(caseRecord, "VISUAL_FINGERPRINT_CREATED");

    // Agent 3: Matching
    const matchRes = await runMatchingAgentForLost({
      lost: updatedReport,
      existingCase: caseRecord,
    });
    if (!matchRes.success) {
      throw new Error(matchRes.error || "Candidate matching execution failed.");
    }

    return {
      caseRecord: (await retraceRepo.getCase(updatedReport.caseId)) ?? caseRecord,
      report: updatedReport,
      matches: matchRes.matches,
    };
  } finally {
    activeCaseOrchestrations.delete(lockKey);
  }
}

/**
 * Coordinates Agent 1 (Intake) -> Agent 2 (Visual Intelligence) -> Agent 3 (Matching)
 * for a newly submitted Found Report.
 */
export async function orchestrateFoundReportIntake(params: {
  report: FoundReport;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  imageSha256?: string;
}): Promise<{ report: FoundReport; matches: CandidateMatch[] }> {
  const lockKey = `found:${params.report.reportId}`;
  if (activeCaseOrchestrations.has(lockKey)) {
    throw new Error(`Orchestration already active for found report ${params.report.reportId}`);
  }
  activeCaseOrchestrations.add(lockKey);

  try {
    const canPersistPrivileged = retraceRepo.hasAdminPrivileges();

    const intakeRes = await runFoundIntakeAgent({
      report: params.report,
      imageBuffer: params.imageBuffer,
      imageMimeType: params.imageMimeType,
      skipTelemetry: !canPersistPrivileged,
    });
    if (!intakeRes.success || !intakeRes.normalizedReport) {
      throw new Error(intakeRes.error || "Found report intake validation failed.");
    }

    const normalizedReport = intakeRes.normalizedReport;

    const visualRes = await runVisualIntelligenceAgent({
      caseId: normalizedReport.reportId,
      reportId: normalizedReport.reportId,
      category: normalizedReport.category,
      description: normalizedReport.description,
      publicAttributes: normalizedReport.publicAttributes,
      imageBuffer: params.imageBuffer,
      imageMimeType: params.imageMimeType,
      imageSha256: params.imageSha256,
      skipTelemetry: !canPersistPrivileged,
    });
    if (!visualRes.success || !visualRes.fingerprint) {
      throw new Error(visualRes.error || "Visual intelligence extraction failed.");
    }

    const updatedReport: FoundReport = {
      ...normalizedReport,
      visualFingerprint: visualRes.fingerprint,
      updatedAt: new Date().toISOString(),
    };
    await retraceRepo.saveFoundReport(updatedReport);

    if (!canPersistPrivileged) {
      return { report: updatedReport, matches: [] };
    }

    const matches = await runMatchingAgentForFound({ found: updatedReport });
    return { report: updatedReport, matches };
  } finally {
    activeCaseOrchestrations.delete(lockKey);
  }
}

export async function runMatchingForLostReport(
  lost: LostReport,
  existingCase?: CaseRecord,
  weights?: MatchingWeights
): Promise<CandidateMatch[]> {
  const res = await runMatchingAgentForLost({ lost, existingCase, weights });
  return res.matches;
}

export async function runMatchingForFoundReport(
  found: FoundReport,
  weights?: MatchingWeights
): Promise<CandidateMatch[]> {
  return runMatchingAgentForFound({ found, weights });
}

export async function runCameraInvestigationAgent(params: {
  caseId: string;
  actorId: string;
  actorRole: UserRole;
  requestedCameraIds?: string[];
}): Promise<{
  camerasInspected: string[];
  sightings: SightingRecord[];
  trails: ReturnType<typeof import("@/lib/agents/trail-builder").buildConsistentObjectTrails>;
  workerStatus: "worker_active" | "synthetic_demo_fixtures" | "worker_unavailable";
  message: string;
}> {
  const res = await runInvestigationAgent(params);
  if (!res.success && res.status === "FAILED") {
    throw new Error(res.error || "Camera investigation failed.");
  }
  return {
    camerasInspected: res.camerasInspected,
    sightings: res.sightings,
    trails: res.trails,
    workerStatus: res.workerStatus,
    message: res.message,
  };
}

export async function startOwnershipVerification(params: {
  caseId: string;
  matchId: string;
  claimantId: string;
}): Promise<VerificationSession> {
  const res = await runStartVerificationAgent(params);
  if (!res.success || !res.session) {
    throw new Error(res.error || "Failed to create verification challenge.");
  }
  return res.session;
}

export async function evaluateOwnershipAnswers(params: {
  verificationId: string;
  claimantId: string;
  answers: Record<string, string>;
}): Promise<VerificationSession> {
  const res = await runEvaluateVerificationAgent(params);
  if (!res.success || !res.session) {
    throw new Error(res.error || "Verification evaluation failed.");
  }
  return res.session;
}

export async function approveOrRejectRecovery(params: {
  caseId: string;
  matchId: string;
  approved: boolean;
  collectionLocation: string;
  scheduledCollectionTime?: string;
  notes?: string;
  staffId: string;
  staffRole: UserRole;
}): Promise<RecoveryRecord> {
  const res = await runApproveRecoveryAgent(params);
  if (!res.success || !res.recovery) {
    throw new Error(res.error || "Recovery authorization failed.");
  }
  return res.recovery;
}

export async function confirmRecoveryHandover(params: {
  recoveryId: string;
  staffId: string;
  staffRole: UserRole;
  handoverNotes?: string;
}): Promise<RecoveryRecord> {
  const res = await runHandoverRecoveryAgent(params);
  if (!res.success || !res.recovery) {
    throw new Error(res.error || "Handover confirmation failed.");
  }
  return res.recovery;
}
