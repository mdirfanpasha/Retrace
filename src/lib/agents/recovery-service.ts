import {
  dispatchSafeNotification,
  recordAuditEvent,
  transitionCaseWorkflow,
} from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";
import { generateCaseId } from "@/lib/utils";
import type { RecoveryRecord, UserRole } from "@/types/domain";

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
  const startedAt = Date.now();
  if (params.staffRole !== "STAFF" && params.staffRole !== "ADMIN") {
    await recordAuditEvent({
      actorId: params.staffId,
      actorRole: params.staffRole,
      action: "RECOVERY_APPROVAL_ATTEMPT",
      entityType: "case",
      entityId: params.caseId,
      result: "DENIED",
      details: "Non-staff user attempted recovery approval.",
    });
    throw new Error("Forbidden: only STAFF or ADMIN can approve recovery.");
  }

  const caseRecord = await retraceRepo.getCase(params.caseId);
  if (!caseRecord) throw new Error("Case not found.");

  const now = new Date().toISOString();
  const existingRecoveries = await retraceRepo.listRecoveries();
  const existing = existingRecoveries.find((r) => r.caseId === params.caseId);

  if (!params.approved) {
    await retraceRepo.saveCase({
      ...caseRecord,
      status: "REJECTED",
      recoveryStatus: "NOT_STARTED",
      assignedStaffId: params.staffId,
      updatedAt: now,
    });
    await dispatchSafeNotification({
      userId: caseRecord.ownerId,
      caseId: params.caseId,
      type: "VERIFICATION_REJECTED",
      message: `Staff review rejected the recovery claim for case ${params.caseId}.`,
    });
    await recordAuditEvent({
      actorId: params.staffId,
      actorRole: params.staffRole,
      action: "RECOVERY_REJECTED",
      entityType: "case",
      entityId: params.caseId,
      result: "SUCCESS",
      details: params.notes,
    });
    const rejectedRec: RecoveryRecord = existing ?? {
      recoveryId: generateCaseId("REC"),
      caseId: params.caseId,
      matchId: params.matchId,
      verifiedClaimantId: caseRecord.ownerId,
      staffApproverId: params.staffId,
      collectionLocation: params.collectionLocation,
      handoverConfirmed: false,
      handoverNotes: params.notes,
      createdAt: now,
      updatedAt: now,
    };
    await retraceRepo.saveRecovery(rejectedRec);
    return rejectedRec;
  }

  const recovery: RecoveryRecord = existing ?? {
    recoveryId: generateCaseId("REC"),
    caseId: params.caseId,
    matchId: params.matchId,
    verifiedClaimantId: caseRecord.ownerId,
    staffApproverId: params.staffId,
    collectionLocation: params.collectionLocation,
    scheduledCollectionTime: params.scheduledCollectionTime || now,
    handoverConfirmed: false,
    handoverNotes: params.notes,
    createdAt: now,
    updatedAt: now,
  };
  recovery.staffApproverId = params.staffId;
  recovery.collectionLocation = params.collectionLocation;
  recovery.scheduledCollectionTime =
    params.scheduledCollectionTime || recovery.scheduledCollectionTime;
  recovery.updatedAt = now;

  await retraceRepo.saveRecovery(recovery);

  if (caseRecord.workflowStage === "VERIFICATION_APPROVED") {
    await transitionCaseWorkflow(caseRecord, "RECOVERY_AUTHORIZED", `rec-auth-${params.caseId}`);
  }

  await retraceRepo.saveCase({
    ...caseRecord,
    status: "VERIFIED",
    workflowStage: "RECOVERY_AUTHORIZED",
    assignedStaffId: params.staffId,
    recoveryStatus: "APPROVED",
    updatedAt: now,
  });

  await dispatchSafeNotification({
    userId: caseRecord.ownerId,
    caseId: params.caseId,
    type: params.scheduledCollectionTime ? "RECOVERY_SCHEDULED" : "RECOVERY_READY",
    message: `Recovery approved (${recovery.recoveryId}). Collection desk: ${params.collectionLocation}.`,
  });

  await retraceRepo.saveAgentRun({
    runId: generateCaseId("RUN"),
    executionId: crypto.randomUUID(),
    caseId: params.caseId,
    agentId: "AGENT_6_RECOVERY",
    operation: "authorize_recovery",
    inputReference: recovery.recoveryId,
    structuredOutput: {
      recoveryId: recovery.recoveryId,
      collectionLocation: params.collectionLocation,
      staffApproverId: params.staffId,
      durationMs: Date.now() - startedAt,
      nextWorkflowAction: "HANDOVER_COMPLETED",
    },
    executionStatus: "SUCCESS",
    createdAt: now,
  });

  await recordAuditEvent({
    actorId: params.staffId,
    actorRole: params.staffRole,
    action: "RECOVERY_APPROVED",
    entityType: "recovery",
    entityId: recovery.recoveryId,
    result: "SUCCESS",
    details: `Assigned collection location: ${params.collectionLocation}`,
  });

  return recovery;
}

export async function confirmRecoveryHandover(params: {
  recoveryId: string;
  staffId: string;
  staffRole: UserRole;
  handoverNotes?: string;
}): Promise<RecoveryRecord> {
  const startedAt = Date.now();
  if (params.staffRole !== "STAFF" && params.staffRole !== "ADMIN") {
    await recordAuditEvent({
      actorId: params.staffId,
      actorRole: params.staffRole,
      action: "HANDOVER_ATTEMPT",
      entityType: "recovery",
      entityId: params.recoveryId,
      result: "DENIED",
      details: "Non-staff user attempted handover confirmation.",
    });
    throw new Error("Forbidden: only STAFF or ADMIN can confirm item handover.");
  }

  const recovery = await retraceRepo.getRecovery(params.recoveryId);
  if (!recovery) throw new Error("Recovery record not found.");

  // Idempotency guard against duplicate handover events
  if (recovery.handoverConfirmed) {
    return recovery;
  }

  const now = new Date().toISOString();
  const updatedRecovery: RecoveryRecord = {
    ...recovery,
    handoverConfirmed: true,
    handoverNotes: params.handoverNotes || recovery.handoverNotes,
    completionTimestamp: now,
    updatedAt: now,
  };
  await retraceRepo.saveRecovery(updatedRecovery);

  const caseRecord = await retraceRepo.getCase(recovery.caseId);
  if (caseRecord) {
    if (caseRecord.workflowStage === "RECOVERY_AUTHORIZED") {
      await transitionCaseWorkflow(
        caseRecord,
        "HANDOVER_COMPLETED",
        `handover-${recovery.recoveryId}`
      );
    }
    await retraceRepo.saveCase({
      ...caseRecord,
      status: "RECOVERED",
      workflowStage: "HANDOVER_COMPLETED",
      recoveryStatus: "COMPLETED",
      updatedAt: now,
    });

    const lostReport = await retraceRepo.getLostReport(caseRecord.lostReportId);
    if (lostReport) {
      await retraceRepo.saveLostReport({
        ...lostReport,
        status: "RECOVERED",
        updatedAt: now,
      });
    }

    const match = await retraceRepo.getMatch(recovery.matchId);
    if (match) {
      await retraceRepo.saveMatch({ ...match, status: "RECOVERED", updatedAt: now });
      const found = await retraceRepo.getFoundReport(match.foundReportId);
      if (found) {
        await retraceRepo.saveFoundReport({ ...found, status: "RECOVERED", updatedAt: now });
      }
    }

    await dispatchSafeNotification({
      userId: caseRecord.ownerId,
      caseId: caseRecord.caseId,
      type: "ITEM_RECOVERED",
      message: `Handover completed and case ${caseRecord.caseId} is now closed (${recovery.recoveryId}).`,
    });
  }

  await retraceRepo.saveAgentRun({
    runId: generateCaseId("RUN"),
    executionId: crypto.randomUUID(),
    caseId: recovery.caseId,
    agentId: "AGENT_6_RECOVERY",
    operation: "complete_handover_and_close_case",
    inputReference: recovery.recoveryId,
    structuredOutput: {
      recoveryId: recovery.recoveryId,
      completionTimestamp: now,
      caseClosed: true,
      durationMs: Date.now() - startedAt,
      nextWorkflowAction: "NONE_CLOSED",
    },
    executionStatus: "SUCCESS",
    createdAt: now,
  });

  await recordAuditEvent({
    actorId: params.staffId,
    actorRole: params.staffRole,
    action: "HANDOVER_COMPLETED",
    entityType: "recovery",
    entityId: recovery.recoveryId,
    result: "SUCCESS",
    details: `Case ${recovery.caseId} officially closed.`,
  });

  return updatedRecovery;
}
