import { z } from "zod";
import { retraceRepo } from "@/lib/server/repository";
import { generateCaseId } from "@/lib/utils";
import {
  dispatchSafeAgentNotification,
  recordAgentAuditEvent,
  runBoundedAgentStep,
  type AgentExecutionResult,
} from "@/agents/shared/contracts";
import type { RecoveryRecord, UserRole } from "@/types/domain";

const activeRecoveryLocks = new Set<string>();

const approveInputSchema = z.object({
  caseId: z.string().min(3),
  matchId: z.string().min(3),
  approved: z.boolean(),
  collectionLocation: z.string().min(2),
  scheduledCollectionTime: z.string().optional(),
  notes: z.string().optional(),
  staffId: z.string().min(2),
  staffRole: z.enum(["USER", "STAFF", "ADMIN"]),
});

const recoveryOutputSchema = z.object({
  recoveryId: z.string(),
  caseId: z.string(),
  approved: z.boolean(),
  handoverConfirmed: z.boolean(),
  notificationDelivered: z.boolean(),
  notificationWarning: z.string().optional(),
});

const handoverInputSchema = z.object({
  recoveryId: z.string().min(3),
  staffId: z.string().min(2),
  staffRole: z.enum(["USER", "STAFF", "ADMIN"]),
  handoverNotes: z.string().optional(),
});

const APPROVABLE_CASE_STATUSES = new Set(["VERIFIED", "VERIFICATION_REQUIRED"]);

export async function runApproveRecoveryAgent(params: {
  caseId: string;
  matchId: string;
  approved: boolean;
  collectionLocation: string;
  scheduledCollectionTime?: string;
  notes?: string;
  staffId: string;
  staffRole: UserRole;
}): Promise<
  AgentExecutionResult<z.infer<typeof recoveryOutputSchema>> & { recovery?: RecoveryRecord }
> {
  if (activeRecoveryLocks.has(`approve:${params.caseId}`)) {
    throw new Error("Recovery approval already in progress for this case.");
  }
  activeRecoveryLocks.add(`approve:${params.caseId}`);

  let resultRecovery: RecoveryRecord | undefined;

  try {
    const res = await runBoundedAgentStep({
      agentName: "AGENT_6_RECOVERY",
      operation: params.approved ? "authorize_recovery" : "reject_recovery_claim",
      caseId: params.caseId,
      inputReference: params.caseId,
      inputSchema: approveInputSchema,
      outputSchema: recoveryOutputSchema,
      maxTransientRetries: 0,
      rawInput: params,
      summarizeInput: (inp) =>
        `Staff recovery ${inp.approved ? "approval" : "rejection"} for case ${inp.caseId}`,
      execute: async (inp) => {
        if (inp.staffRole !== "STAFF" && inp.staffRole !== "ADMIN") {
          await recordAgentAuditEvent({
            actorId: inp.staffId,
            actorRole: inp.staffRole,
            action: "RECOVERY_APPROVAL_ATTEMPT",
            entityType: "case",
            entityId: inp.caseId,
            result: "DENIED",
            details: "Non-staff user attempted recovery approval.",
          });
          throw new Error("Forbidden: only STAFF or ADMIN can approve recovery.");
        }

        const caseRecord = await retraceRepo.getCase(inp.caseId);
        if (!caseRecord) throw new Error("Case not found.");

        if (caseRecord.ownerId === inp.staffId) {
          await recordAgentAuditEvent({
            actorId: inp.staffId,
            actorRole: inp.staffRole,
            action: "SELF_APPROVAL_DENIED",
            entityType: "case",
            entityId: inp.caseId,
            result: "DENIED",
            details: "Staff user cannot approve recovery on their own lost case.",
          });
          throw new Error("Forbidden: a staff member cannot approve their own ownership claim.");
        }

        if (caseRecord.status === "RECOVERED" || caseRecord.status === "CLOSED") {
          throw new Error(`Case ${inp.caseId} is already ${caseRecord.status}.`);
        }

        const now = new Date().toISOString();
        const existingRecoveries = await retraceRepo.listRecoveries();
        const existing = existingRecoveries.find((r) => r.caseId === inp.caseId);

        if (!inp.approved) {
          await retraceRepo.saveCase({
            ...caseRecord,
            status: "REJECTED",
            recoveryStatus: "NOT_STARTED",
            assignedStaffId: inp.staffId,
            updatedAt: now,
          });
          const notif = await dispatchSafeAgentNotification({
            userId: caseRecord.ownerId,
            caseId: inp.caseId,
            type: "VERIFICATION_REJECTED",
            message: `Staff review rejected the recovery claim for case ${inp.caseId}.`,
          });
          await recordAgentAuditEvent({
            actorId: inp.staffId,
            actorRole: inp.staffRole,
            action: "RECOVERY_REJECTED",
            entityType: "case",
            entityId: inp.caseId,
            result: "SUCCESS",
            details: inp.notes,
          });
          const rejectedRec: RecoveryRecord = existing ?? {
            recoveryId: generateCaseId("REC"),
            caseId: inp.caseId,
            matchId: inp.matchId,
            verifiedClaimantId: caseRecord.ownerId,
            staffApproverId: inp.staffId,
            collectionLocation: inp.collectionLocation,
            handoverConfirmed: false,
            handoverNotes: inp.notes,
            createdAt: now,
            updatedAt: now,
          };
          await retraceRepo.saveRecovery(rejectedRec);
          resultRecovery = rejectedRec;

          return {
            output: {
              recoveryId: rejectedRec.recoveryId,
              caseId: inp.caseId,
              approved: false,
              handoverConfirmed: false,
              notificationDelivered: notif.delivered,
              notificationWarning: notif.warning,
            },
            status: "COMPLETED",
            nextWorkflowAction: "NONE_CLAIM_REJECTED",
            outputSummary: `Rejected claim on case ${inp.caseId} (${rejectedRec.recoveryId})`,
          };
        }

        if (!APPROVABLE_CASE_STATUSES.has(caseRecord.status)) {
          throw new Error(
            `Cannot approve recovery while case status is ${caseRecord.status}. Ownership verification must run before recovery approval.`
          );
        }

        const recovery: RecoveryRecord = existing ?? {
          recoveryId: generateCaseId("REC"),
          caseId: inp.caseId,
          matchId: inp.matchId,
          verifiedClaimantId: caseRecord.ownerId,
          staffApproverId: inp.staffId,
          collectionLocation: inp.collectionLocation,
          scheduledCollectionTime: inp.scheduledCollectionTime || now,
          handoverConfirmed: false,
          handoverNotes: inp.notes,
          createdAt: now,
          updatedAt: now,
        };
        recovery.staffApproverId = inp.staffId;
        recovery.collectionLocation = inp.collectionLocation;
        recovery.scheduledCollectionTime =
          inp.scheduledCollectionTime || recovery.scheduledCollectionTime;
        recovery.updatedAt = now;

        await retraceRepo.saveRecovery(recovery);
        resultRecovery = recovery;

        await retraceRepo.saveCase({
          ...caseRecord,
          status: "VERIFIED",
          workflowStage: "RECOVERY_AUTHORIZED",
          assignedStaffId: inp.staffId,
          recoveryStatus: "APPROVED",
          updatedAt: now,
        });

        const notif = await dispatchSafeAgentNotification({
          userId: caseRecord.ownerId,
          caseId: inp.caseId,
          type: inp.scheduledCollectionTime ? "RECOVERY_SCHEDULED" : "RECOVERY_READY",
          message: `Recovery approved (${recovery.recoveryId}). Collection desk: ${inp.collectionLocation}.`,
        });

        await recordAgentAuditEvent({
          actorId: inp.staffId,
          actorRole: inp.staffRole,
          action: "RECOVERY_APPROVED",
          entityType: "recovery",
          entityId: recovery.recoveryId,
          result: "SUCCESS",
          details: `Assigned collection location: ${inp.collectionLocation}`,
        });

        return {
          resolvedCaseId: inp.caseId,
          output: {
            recoveryId: recovery.recoveryId,
            caseId: inp.caseId,
            approved: true,
            handoverConfirmed: false,
            notificationDelivered: notif.delivered,
            notificationWarning: notif.warning,
          },
          status: "COMPLETED",
          nextWorkflowAction: "HANDOVER_COMPLETED",
          outputSummary: `Authorized recovery ${recovery.recoveryId} at ${inp.collectionLocation}`,
          telemetryExtra: {
            recoveryId: recovery.recoveryId,
            collectionLocation: inp.collectionLocation,
            staffApproverId: inp.staffId,
            notificationDelivered: notif.delivered,
          },
        };
      },
    });

    return { ...res, recovery: resultRecovery };
  } finally {
    activeRecoveryLocks.delete(`approve:${params.caseId}`);
  }
}

export async function runHandoverRecoveryAgent(params: {
  recoveryId: string;
  staffId: string;
  staffRole: UserRole;
  handoverNotes?: string;
}): Promise<
  AgentExecutionResult<z.infer<typeof recoveryOutputSchema>> & { recovery?: RecoveryRecord }
> {
  if (activeRecoveryLocks.has(`handover:${params.recoveryId}`)) {
    throw new Error("Handover confirmation already in progress.");
  }
  activeRecoveryLocks.add(`handover:${params.recoveryId}`);

  let updatedRec: RecoveryRecord | undefined;

  try {
    const res = await runBoundedAgentStep({
      agentName: "AGENT_6_RECOVERY",
      operation: "complete_handover_and_close_case",
      caseId: params.recoveryId,
      inputReference: params.recoveryId,
      inputSchema: handoverInputSchema,
      outputSchema: recoveryOutputSchema,
      maxTransientRetries: 0,
      rawInput: params,
      summarizeInput: (inp) => `Staff handover confirmation for recovery ${inp.recoveryId}`,
      execute: async (inp) => {
        if (inp.staffRole !== "STAFF" && inp.staffRole !== "ADMIN") {
          await recordAgentAuditEvent({
            actorId: inp.staffId,
            actorRole: inp.staffRole,
            action: "HANDOVER_ATTEMPT",
            entityType: "recovery",
            entityId: inp.recoveryId,
            result: "DENIED",
            details: "Non-staff user attempted handover confirmation.",
          });
          throw new Error("Forbidden: only STAFF or ADMIN can confirm item handover.");
        }

        const recovery = await retraceRepo.getRecovery(inp.recoveryId);
        if (!recovery) throw new Error("Recovery record not found.");

        const caseRecord = await retraceRepo.getCase(recovery.caseId);
        if (caseRecord && caseRecord.ownerId === inp.staffId) {
          throw new Error("Forbidden: a staff member cannot confirm handover on their own claim.");
        }

        if (recovery.handoverConfirmed) {
          updatedRec = recovery;
          return {
            resolvedCaseId: recovery.caseId,
            output: {
              recoveryId: recovery.recoveryId,
              caseId: recovery.caseId,
              approved: true,
              handoverConfirmed: true,
              notificationDelivered: true,
            },
            status: "COMPLETED",
            nextWorkflowAction: "NONE_CLOSED",
            outputSummary: `Handover ${recovery.recoveryId} already confirmed (idempotent)`,
          };
        }

        if (caseRecord && (caseRecord.status === "REJECTED" || caseRecord.status === "PENDING")) {
          throw new Error(`Cannot confirm handover when case status is ${caseRecord.status}.`);
        }

        const now = new Date().toISOString();
        const updatedRecovery: RecoveryRecord = {
          ...recovery,
          handoverConfirmed: true,
          handoverNotes: inp.handoverNotes || recovery.handoverNotes,
          completionTimestamp: now,
          updatedAt: now,
        };
        await retraceRepo.saveRecovery(updatedRecovery);
        updatedRec = updatedRecovery;

        let notificationDelivered = false;
        let notificationWarning: string | undefined;

        if (caseRecord) {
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

          const notif = await dispatchSafeAgentNotification({
            userId: caseRecord.ownerId,
            caseId: caseRecord.caseId,
            type: "ITEM_RECOVERED",
            message: `Handover completed and case ${caseRecord.caseId} is now closed (${recovery.recoveryId}).`,
          });
          notificationDelivered = notif.delivered;
          notificationWarning = notif.warning;
        }

        await recordAgentAuditEvent({
          actorId: inp.staffId,
          actorRole: inp.staffRole,
          action: "HANDOVER_COMPLETED",
          entityType: "recovery",
          entityId: recovery.recoveryId,
          result: "SUCCESS",
          details: `Case ${recovery.caseId} officially closed.`,
        });

        return {
          resolvedCaseId: updatedRecovery.caseId,
          output: {
            recoveryId: updatedRecovery.recoveryId,
            caseId: updatedRecovery.caseId,
            approved: true,
            handoverConfirmed: true,
            notificationDelivered,
            notificationWarning,
          },
          status: "COMPLETED",
          nextWorkflowAction: "NONE_CLOSED",
          outputSummary: `Handover confirmed for case ${updatedRecovery.caseId}; records marked RECOVERED`,
          telemetryExtra: {
            recoveryId: updatedRecovery.recoveryId,
            completionTimestamp: now,
            caseClosed: true,
            notificationDelivered,
            notificationWarning,
          },
        };
      },
    });

    return { ...res, recovery: updatedRec };
  } finally {
    activeRecoveryLocks.delete(`handover:${params.recoveryId}`);
  }
}
