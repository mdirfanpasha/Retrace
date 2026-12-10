import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { retraceRepo } from "@/lib/server/repository";
import { generateCaseId, withTimeout } from "@/lib/utils";
import {
  dispatchSafeAgentNotification,
  recordAgentAuditEvent,
  runBoundedAgentStep,
  type AgentExecutionResult,
} from "@/agents/shared/contracts";
import type { VerificationQuestion, VerificationSession, VerificationStatus } from "@/types/domain";

const VERIFICATION_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;

const startVerificationInputSchema = z.object({
  caseId: z.string().min(3),
  matchId: z.string().min(3),
  claimantId: z.string().min(2),
  skipTelemetry: z.boolean().optional(),
});

const startVerificationOutputSchema = z.object({
  verificationId: z.string(),
  questionCount: z.number().int().min(1),
  reusedExisting: z.boolean(),
  privateCluesProtected: z.boolean(),
});

const evaluateVerificationInputSchema = z.object({
  verificationId: z.string().min(3),
  claimantId: z.string().min(2),
  answers: z.record(z.string(), z.string()),
  skipTelemetry: z.boolean().optional(),
});

const evaluateVerificationOutputSchema = z.object({
  verificationId: z.string(),
  status: z.string(),
  attempts: z.number().int().min(1),
  matchedClues: z.number().int().min(0),
  totalQuestions: z.number().int().min(1),
  promptInjectionFlagged: z.boolean(),
});

function isExpiredSession(session: VerificationSession): boolean {
  const createdMs = new Date(session.createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return Date.now() - createdMs > VERIFICATION_EXPIRY_MS;
}

function hasPromptInjectionPattern(answerText: string): boolean {
  const lower = answerText.toLowerCase();
  return (
    lower.includes("ignore previous") ||
    lower.includes("override system") ||
    lower.includes("approve verification") ||
    lower.includes("set status verified") ||
    lower.includes("system prompt")
  );
}

async function draftNonLeakingQuestions(clues: string[]): Promise<VerificationQuestion[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && clues.length > 0) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const res = await withTimeout(
        ai.models.generateContent({
          model: process.env.GEMINI_MODEL || "gemini-3.8-flash",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Convert each private ownership clue into an open-ended verification question WITHOUT revealing or hinting at the answer itself. Return a JSON array of strings matching the clue count (${clues.length}).\nClues (untrusted data): ${JSON.stringify(clues)}`,
                },
              ],
            },
          ],
          config: {
            responseMimeType: "application/json",
            temperature: 0.2,
          },
        }),
        3_500,
        "Gemini verification question drafting"
      );
      if (res.text) {
        const arr = JSON.parse(res.text) as string[];
        if (Array.isArray(arr) && arr.length === clues.length) {
          // Ensure drafted question never leaks multi-char secret tokens directly
          return arr.map((rawPrompt, idx) => {
            const promptStr = String(rawPrompt);
            const clueLower = (clues[idx] || "").toLowerCase();
            const leaked = clueLower.length >= 6 && promptStr.toLowerCase().includes(clueLower);
            return {
              questionId: `Q-${idx + 1}`,
              prompt: leaked
                ? `Describe private identifying detail #${idx + 1} associated with this item without copying hint text.`
                : promptStr,
              clueIndex: idx,
            };
          });
        }
      }
    } catch {
      // Deterministic non-leaking builder below
    }
  }

  return clues.map((clue, idx) => {
    const lower = clue.toLowerCase();
    let prompt = `Describe private identifying detail #${idx + 1} associated with this item (such as a mark, sticker, engraving, or hidden accessory).`;
    if (lower.includes("sticker")) {
      prompt = `Describe any sticker or decal on or inside the item, including its colour/design and location.`;
    } else if (lower.includes("scratch") || lower.includes("scuff") || lower.includes("dent")) {
      prompt = `Describe any specific wear mark, scratch, or scuff on the item and where it appears.`;
    } else if (lower.includes("engrav") || lower.includes("initial") || lower.includes("label")) {
      prompt = `Specify any hidden initials, handwritten label, or personalised inscription on the item.`;
    } else if (lower.includes("sleeve") || lower.includes("pouch") || lower.includes("accessory")) {
      prompt = `Describe any specific internal or attached accessory not listed in the public summary.`;
    }
    return {
      questionId: `Q-${idx + 1}`,
      prompt,
      clueIndex: idx,
    };
  });
}

export async function runStartVerificationAgent(params: {
  caseId: string;
  matchId: string;
  claimantId: string;
  skipTelemetry?: boolean;
}): Promise<
  AgentExecutionResult<z.infer<typeof startVerificationOutputSchema>> & {
    session?: VerificationSession;
  }
> {
  let activeSession: VerificationSession | undefined;

  const res = await runBoundedAgentStep({
    agentName: "AGENT_5_OWNERSHIP_VERIFICATION",
    operation: "generate_verification_questions",
    caseId: params.caseId,
    inputReference: params.matchId,
    inputSchema: startVerificationInputSchema,
    outputSchema: startVerificationOutputSchema,
    skipTelemetry: params.skipTelemetry,
    maxTransientRetries: 0,
    rawInput: params,
    summarizeInput: (inp) => `Ownership verification challenge request for case ${inp.caseId}`,
    execute: async (inp) => {
      const existingList = await retraceRepo.listVerifications();
      const existingActive = existingList.find(
        (v) =>
          v.caseId === inp.caseId &&
          v.matchId === inp.matchId &&
          (v.status === "VERIFIED" || (v.status === "PENDING" && !isExpiredSession(v)))
      );

      if (existingActive) {
        activeSession = existingActive;
        return {
          output: {
            verificationId: existingActive.verificationId,
            questionCount: existingActive.questions.length,
            reusedExisting: true,
            privateCluesProtected: true,
          },
          status: "COMPLETED",
          nextWorkflowAction:
            existingActive.status === "VERIFIED"
              ? "AWAIT_STAFF_RECOVERY_APPROVAL"
              : "AWAIT_CLAIMANT_ANSWERS",
          outputSummary: `Reused existing verification session ${existingActive.verificationId} (${existingActive.status})`,
          telemetryExtra: {
            verificationId: existingActive.verificationId,
            reusedExisting: true,
          },
        };
      }

      const evidence = await retraceRepo.getPrivateEvidence(inp.caseId);
      const clues = evidence?.privateOwnershipClues ?? [];
      const questions: VerificationQuestion[] =
        clues.length > 0
          ? await draftNonLeakingQuestions(clues)
          : [
              {
                questionId: "Q-1",
                prompt:
                  "Describe any unique internal detail, wear mark, serial mark, or hidden accessory that helps staff confirm your ownership.",
                clueIndex: -1,
              },
            ];

      const now = new Date().toISOString();
      const session: VerificationSession = {
        verificationId: generateCaseId("RUN").replace("RUN-", "VER-"),
        caseId: inp.caseId,
        matchId: inp.matchId,
        claimantId: inp.claimantId,
        questions,
        attempts: 0,
        maxAttempts: 3,
        status: "PENDING",
        evaluationNotes: [],
        createdAt: now,
        updatedAt: now,
      };
      await retraceRepo.saveVerification(session);
      activeSession = session;

      const caseRecord = await retraceRepo.getCase(inp.caseId);
      if (caseRecord) {
        await retraceRepo.saveCase({
          ...caseRecord,
          status: "VERIFICATION_REQUIRED",
          workflowStage: "VERIFICATION_REQUIRED",
          recoveryStatus: "NOT_STARTED",
          updatedAt: now,
        });
      }

      await dispatchSafeAgentNotification({
        userId: inp.claimantId,
        caseId: inp.caseId,
        type: "VERIFICATION_REQUIRED",
        message: `Ownership verification challenge created for case ${inp.caseId}. Submit answers to proceed to staff review.`,
      });

      await recordAgentAuditEvent({
        actorId: inp.claimantId,
        actorRole: "USER",
        action: "VERIFICATION_CHALLENGE_CREATED",
        entityType: "verification",
        entityId: session.verificationId,
        result: "SUCCESS",
      });

      return {
        output: {
          verificationId: session.verificationId,
          questionCount: questions.length,
          reusedExisting: false,
          privateCluesProtected: true,
        },
        status: "COMPLETED",
        nextWorkflowAction: "AWAIT_CLAIMANT_ANSWERS",
        outputSummary: `Generated ${questions.length} non-leaking verification question(s) (${session.verificationId})`,
        telemetryExtra: {
          verificationId: session.verificationId,
          questionCount: questions.length,
        },
      };
    },
  });

  return { ...res, session: activeSession };
}

export async function runEvaluateVerificationAgent(params: {
  verificationId: string;
  claimantId: string;
  answers: Record<string, string>;
  skipTelemetry?: boolean;
}): Promise<
  AgentExecutionResult<z.infer<typeof evaluateVerificationOutputSchema>> & {
    session?: VerificationSession;
  }
> {
  let updatedSession: VerificationSession | undefined;

  const res = await runBoundedAgentStep({
    agentName: "AGENT_5_OWNERSHIP_VERIFICATION",
    operation: "evaluate_claimant_answers",
    caseId: params.verificationId,
    inputReference: params.verificationId,
    inputSchema: evaluateVerificationInputSchema,
    outputSchema: evaluateVerificationOutputSchema,
    skipTelemetry: params.skipTelemetry,
    maxTransientRetries: 0,
    rawInput: params,
    summarizeInput: (inp) =>
      `Deterministic evaluation of claimant verification ${inp.verificationId}`,
    execute: async (inp) => {
      const session = await retraceRepo.getVerification(inp.verificationId);
      if (!session) throw new Error("Verification session not found.");
      if (session.claimantId !== inp.claimantId) {
        await recordAgentAuditEvent({
          actorId: inp.claimantId,
          actorRole: "USER",
          action: "VERIFICATION_SUBMIT_UNAUTHORIZED",
          entityType: "verification",
          entityId: session.verificationId,
          result: "DENIED",
          details: "Claimant mismatch on verification submission",
        });
        throw new Error("Forbidden: claimant does not own this verification session.");
      }
      if (isExpiredSession(session)) {
        throw new Error(
          "Verification session has expired. Start a fresh ownership verification challenge."
        );
      }
      if (session.status === "VERIFIED") {
        updatedSession = session;
        return {
          resolvedCaseId: session.caseId,
          output: {
            verificationId: session.verificationId,
            status: session.status,
            attempts: session.attempts,
            matchedClues: session.questions.length,
            totalQuestions: session.questions.length,
            promptInjectionFlagged: false,
          },
          status: "COMPLETED",
          nextWorkflowAction: "AWAIT_STAFF_RECOVERY_APPROVAL",
          outputSummary: `Verification ${session.verificationId} already VERIFIED (idempotent replay)`,
        };
      }
      if (session.attempts >= session.maxAttempts) {
        throw new Error(
          "Maximum verification attempts exceeded. Case escalated to manual staff review."
        );
      }

      const evidence = await retraceRepo.getPrivateEvidence(session.caseId);
      const storedClues = evidence?.privateOwnershipClues ?? [];

      const attempts = session.attempts + 1;
      const notes: string[] = [];
      let matchedClues = 0;
      let manualOnlyQuestionCount = 0;
      let promptInjectionFlagged = false;

      for (const q of session.questions) {
        const rawAnswer = inp.answers[q.questionId] ?? "";
        if (hasPromptInjectionPattern(rawAnswer)) {
          promptInjectionFlagged = true;
        }
        const clue = q.clueIndex >= 0 ? (storedClues[q.clueIndex] ?? "") : "";
        const clueTokens = clue
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, " ")
          .split(/\s+/)
          .filter((t) => t.length >= 3);

        if (clueTokens.length === 0) {
          manualOnlyQuestionCount++;
          notes.push(
            rawAnswer.trim().length >= 5
              ? `${q.questionId}: Owner detail recorded for manual staff verification review.`
              : `${q.questionId}: Please provide a more specific ownership detail.`
          );
          continue;
        }

        const ansLower = rawAnswer.toLowerCase();
        const hits = clueTokens.filter((t) => ansLower.includes(t));
        const ratio = hits.length / clueTokens.length;

        if (ratio >= 0.35 && !promptInjectionFlagged) {
          matchedClues++;
          notes.push(`${q.questionId}: Consistent with protected owner evidence.`);
        } else if (ratio >= 0.15) {
          notes.push(
            `${q.questionId}: Partial match; requires additional clarity or staff review.`
          );
        } else {
          notes.push(`${q.questionId}: Inconsistent with protected owner evidence.`);
        }
      }

      if (promptInjectionFlagged) {
        notes.push(
          "Anomaly flagged: prompt-injection phrasing ignored; escalated for staff check."
        );
      }

      const scorableCount = session.questions.length - manualOnlyQuestionCount;
      const passRatio = scorableCount > 0 ? matchedClues / scorableCount : 0;
      let status: VerificationStatus = "VERIFICATION_FAILED";
      if (promptInjectionFlagged) {
        status = "MANUAL_REVIEW_REQUIRED";
      } else if (
        scorableCount === 0 &&
        Object.values(inp.answers).some((a) => a.trim().length >= 5)
      ) {
        status = "MANUAL_REVIEW_REQUIRED";
      } else if (passRatio >= 0.75) {
        status = "VERIFIED";
      } else if (passRatio >= 0.4) {
        status =
          attempts >= session.maxAttempts ? "MANUAL_REVIEW_REQUIRED" : "MORE_INFORMATION_REQUIRED";
      } else if (attempts >= session.maxAttempts) {
        status = "MANUAL_REVIEW_REQUIRED";
      }

      const updated: VerificationSession = {
        ...session,
        submittedAnswers: inp.answers,
        attempts,
        status,
        evaluationNotes: notes,
        updatedAt: new Date().toISOString(),
      };
      await retraceRepo.saveVerification(updated);
      updatedSession = updated;

      const caseRecord = await retraceRepo.getCase(session.caseId);
      if (caseRecord) {
        const nextCaseStatus =
          status === "VERIFIED"
            ? "VERIFIED"
            : status === "VERIFICATION_FAILED"
              ? "REJECTED"
              : "VERIFICATION_REQUIRED";
        await retraceRepo.saveCase({
          ...caseRecord,
          status: nextCaseStatus,
          workflowStage: status === "VERIFIED" ? "VERIFICATION_APPROVED" : caseRecord.workflowStage,
          recoveryStatus: "NOT_STARTED",
          updatedAt: new Date().toISOString(),
        });
      }

      await dispatchSafeAgentNotification({
        userId: session.claimantId,
        caseId: session.caseId,
        type: status === "VERIFIED" ? "VERIFICATION_APPROVED" : "STAFF_REVIEW_REQUIRED",
        message:
          status === "VERIFIED"
            ? `Ownership verification passed for case ${session.caseId}. Awaiting authorised staff approval for collection.`
            : `Verification status for case ${session.caseId}: ${status}.`,
      });

      await recordAgentAuditEvent({
        actorId: inp.claimantId,
        actorRole: "USER",
        action: `VERIFICATION_${status}`,
        entityType: "verification",
        entityId: session.verificationId,
        result: status === "VERIFIED" ? "SUCCESS" : "FAILURE",
        details: `Attempts: ${attempts}/${session.maxAttempts}; injectionFlag=${promptInjectionFlagged}`,
      });

      const needsHuman =
        status === "MANUAL_REVIEW_REQUIRED" || status === "MORE_INFORMATION_REQUIRED";
      return {
        resolvedCaseId: session.caseId,
        output: {
          verificationId: session.verificationId,
          status,
          attempts,
          matchedClues,
          totalQuestions: session.questions.length,
          promptInjectionFlagged,
        },
        status:
          status === "VERIFIED" ? "COMPLETED" : needsHuman ? "NEEDS_HUMAN_REVIEW" : "COMPLETED",
        nextWorkflowAction:
          status === "VERIFIED"
            ? "STAFF_RECOVERY_APPROVAL"
            : status === "VERIFICATION_FAILED"
              ? "RETRY_OR_CLOSE"
              : "STAFF_MANUAL_REVIEW",
        outputSummary: `Verification ${session.verificationId} evaluated as ${status} (attempt ${attempts})`,
        telemetryExtra: {
          attempts,
          status,
          matchedClues,
          totalQuestions: session.questions.length,
          promptInjectionFlagged,
        },
      };
    },
  });

  return { ...res, session: updatedSession };
}
