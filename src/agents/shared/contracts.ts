import { z } from "zod";
import { retraceRepo } from "@/lib/server/repository";
import { generateCaseId } from "@/lib/utils";
import type {
  AgentId,
  AgentRunRecord,
  AuditLogEntry,
  NotificationType,
  UserRole,
} from "@/types/domain";

export type AgentLifecycleStatus =
  | "IDLE"
  | "QUEUED"
  | "RUNNING"
  | "COMPLETED"
  | "FAILED"
  | "RETRYING"
  | "BLOCKED"
  | "NEEDS_HUMAN_REVIEW";

export interface AgentExecutionResult<TOutput> {
  success: boolean;
  agentName: AgentId;
  executionId: string;
  caseId: string;
  status: AgentLifecycleStatus;
  output: TOutput | null;
  durationMs: number;
  retries: number;
  error: string | null;
  nextWorkflowAction: string;
  inputSummary: string;
  outputSummary: string;
}

const REDACTED_KEYS = new Set([
  "privateOwnershipClues",
  "submittedAnswers",
  "imageBase64",
  "apiKey",
  "token",
  "secret",
  "storageLocationPrivate",
]);

/**
 * Strips any private clues, answers, base64 payloads, or secret fields before
 * storing or displaying agent run summaries.
 */
export function sanitizeAgentPayload(value: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value)) {
    if (REDACTED_KEYS.has(k)) {
      out[k] = "[REDACTED]";
      continue;
    }
    if (typeof v === "string" && v.length > 500) {
      out[k] = `${v.slice(0, 497)}...`;
      continue;
    }
    out[k] = v;
  }
  return out;
}

export function isTransientAgentError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err ?? "")).toLowerCase();
  if (
    msg.includes("forbidden") ||
    msg.includes("unauthorized") ||
    msg.includes("validation") ||
    msg.includes("invalid") ||
    msg.includes("violates check constraint") ||
    msg.includes("cannot") ||
    msg.includes("not found")
  ) {
    return false;
  }
  return (
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("unavailable") ||
    msg.includes("econnreset") ||
    msg.includes("network") ||
    msg.includes("fetch failed")
  );
}

export function toDbExecutionStatus(
  status: AgentLifecycleStatus
): AgentRunRecord["executionStatus"] {
  if (status === "COMPLETED") return "SUCCESS";
  if (status === "FAILED") return "FAILED";
  return "DEGRADED";
}

export async function persistAgentRunTelemetry(params: {
  caseId: string;
  agentId: AgentId;
  operation: string;
  executionId: string;
  inputReference: string;
  inputSummary: string;
  outputSummary: string;
  status: AgentLifecycleStatus;
  durationMs: number;
  retries: number;
  nextWorkflowAction: string;
  structuredOutput: Record<string, unknown>;
  errors?: string[];
}): Promise<AgentRunRecord> {
  const run: AgentRunRecord = {
    runId: generateCaseId("RUN"),
    executionId: params.executionId,
    caseId: params.caseId,
    agentId: params.agentId,
    operation: params.operation,
    inputReference: params.inputReference,
    structuredOutput: sanitizeAgentPayload({
      ...params.structuredOutput,
      lifecycleStatus: params.status,
      durationMs: params.durationMs,
      retries: params.retries,
      nextWorkflowAction: params.nextWorkflowAction,
      inputSummary: params.inputSummary,
      outputSummary: params.outputSummary,
    }),
    executionStatus: toDbExecutionStatus(params.status),
    errors: params.errors,
    createdAt: new Date().toISOString(),
  };

  try {
    await retraceRepo.saveAgentRun(run);
  } catch {
    // Telemetry persistence failure must never crash recovery/audit paths if DB temporarily unavailable
  }
  return run;
}

export async function recordAgentAuditEvent(params: {
  actorId: string;
  actorRole: UserRole | "SYSTEM";
  action: string;
  entityType: string;
  entityId: string;
  result: "SUCCESS" | "DENIED" | "FAILURE";
  details?: string;
}): Promise<AuditLogEntry> {
  const entry: AuditLogEntry = {
    auditId: generateCaseId("AUD"),
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    timestamp: new Date().toISOString(),
    result: params.result,
    details: params.details,
  };
  await retraceRepo.appendAuditLog(entry);
  return entry;
}

export async function dispatchSafeAgentNotification(params: {
  userId: string;
  caseId: string;
  type: NotificationType;
  message: string;
}): Promise<{ delivered: boolean; warning?: string }> {
  try {
    await retraceRepo.addNotification({
      notificationId: generateCaseId("NOTIF"),
      userId: params.userId,
      caseId: params.caseId,
      type: params.type,
      message: params.message,
      read: false,
      createdAt: new Date().toISOString(),
    });
    return { delivered: true };
  } catch (err) {
    return {
      delivered: false,
      warning: err instanceof Error ? err.message : "Notification delivery failed",
    };
  }
}

export interface AgentStepConfig<TInput, TOutput> {
  agentName: AgentId;
  operation: string;
  caseId: string;
  inputReference: string;
  inputSchema: z.ZodType<TInput>;
  outputSchema: z.ZodType<TOutput>;
  rawInput: unknown;
  maxTransientRetries?: number;
  skipTelemetry?: boolean;
  summarizeInput: (input: TInput) => string;
  execute: (
    input: TInput,
    ctx: { executionId: string; attempt: number }
  ) => Promise<{
    output: TOutput;
    resolvedCaseId?: string;
    status?: AgentLifecycleStatus;
    nextWorkflowAction: string;
    outputSummary: string;
    telemetryExtra?: Record<string, unknown>;
    errors?: string[];
  }>;
}

/**
 * Unified bounded executor for all six RETRACE agents.
 * Validates inputs/outputs via Zod, enforces transient-only retries, measures latency,
 * records sanitized execution telemetry, and never swallows domain/auth errors silently.
 */
export async function runBoundedAgentStep<TInput, TOutput>(
  cfg: AgentStepConfig<TInput, TOutput>
): Promise<AgentExecutionResult<TOutput>> {
  const executionId = crypto.randomUUID();
  const startedAt = Date.now();

  const parsedInput = cfg.inputSchema.safeParse(cfg.rawInput);
  if (!parsedInput.success) {
    const durationMs = Date.now() - startedAt;
    const errMsg = `Validation failed for ${cfg.agentName}: ${parsedInput.error.issues
      .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
      .join("; ")}`;

    if (!cfg.skipTelemetry) {
      await persistAgentRunTelemetry({
        caseId: cfg.caseId,
        agentId: cfg.agentName,
        operation: cfg.operation,
        executionId,
        inputReference: cfg.inputReference,
        inputSummary: "Invalid agent input rejected before execution",
        outputSummary: errMsg,
        status: "FAILED",
        durationMs,
        retries: 0,
        nextWorkflowAction: "FIX_VALIDATION_INPUT",
        structuredOutput: { validationErrors: parsedInput.error.flatten() },
        errors: [errMsg],
      });
    }

    return {
      success: false,
      agentName: cfg.agentName,
      executionId,
      caseId: cfg.caseId,
      status: "FAILED",
      output: null,
      durationMs,
      retries: 0,
      error: errMsg,
      nextWorkflowAction: "FIX_VALIDATION_INPUT",
      inputSummary: "Invalid input",
      outputSummary: errMsg,
    };
  }

  const inputSummary = cfg.summarizeInput(parsedInput.data);
  const maxRetries = Math.max(0, cfg.maxTransientRetries ?? 1);
  let retries = 0;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const stepRes = await cfg.execute(parsedInput.data, { executionId, attempt });
      const validatedOutput = cfg.outputSchema.parse(stepRes.output);
      const status: AgentLifecycleStatus = stepRes.status ?? "COMPLETED";
      const durationMs = Date.now() - startedAt;

      const resolvedCaseId = stepRes.resolvedCaseId ?? cfg.caseId;

      if (!cfg.skipTelemetry) {
        await persistAgentRunTelemetry({
          caseId: resolvedCaseId,
          agentId: cfg.agentName,
          operation: cfg.operation,
          executionId,
          inputReference: cfg.inputReference,
          inputSummary,
          outputSummary: stepRes.outputSummary,
          status,
          durationMs,
          retries,
          nextWorkflowAction: stepRes.nextWorkflowAction,
          structuredOutput: stepRes.telemetryExtra ?? {},
          errors: stepRes.errors,
        });
      }

      return {
        success: status !== "FAILED" && status !== "BLOCKED",
        agentName: cfg.agentName,
        executionId,
        caseId: resolvedCaseId,
        status,
        output: validatedOutput,
        durationMs,
        retries,
        error: stepRes.errors?.[0] ?? null,
        nextWorkflowAction: stepRes.nextWorkflowAction,
        inputSummary,
        outputSummary: stepRes.outputSummary,
      };
    } catch (err) {
      if (attempt < maxRetries && isTransientAgentError(err)) {
        retries++;
        await new Promise((r) => setTimeout(r, 200 * (attempt + 1)));
        continue;
      }

      const durationMs = Date.now() - startedAt;
      const errMsg = err instanceof Error ? err.message : `${cfg.agentName} execution failed`;

      if (!cfg.skipTelemetry) {
        await persistAgentRunTelemetry({
          caseId: cfg.caseId,
          agentId: cfg.agentName,
          operation: cfg.operation,
          executionId,
          inputReference: cfg.inputReference,
          inputSummary,
          outputSummary: `Failed: ${errMsg}`,
          status: "FAILED",
          durationMs,
          retries,
          nextWorkflowAction: "INSPECT_ERROR_OR_RETRY",
          structuredOutput: { failedAttempt: attempt + 1 },
          errors: [errMsg],
        });
      }

      return {
        success: false,
        agentName: cfg.agentName,
        executionId,
        caseId: cfg.caseId,
        status: "FAILED",
        output: null,
        durationMs,
        retries,
        error: errMsg,
        nextWorkflowAction: "INSPECT_ERROR_OR_RETRY",
        inputSummary,
        outputSummary: `Failed: ${errMsg}`,
      };
    }
  }

  throw new Error("Unreachable agent execution state");
}
