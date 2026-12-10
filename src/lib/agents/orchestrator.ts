import { GoogleGenAI } from "@google/genai";
import { extractVisualFingerprint } from "@/lib/ai/visual-fingerprint";
import { calculateCandidateMatch, type MatchingWeights } from "@/lib/matching/matching-engine";
import { buildConsistentObjectTrails } from "@/lib/agents/trail-builder";
import { retraceRepo } from "@/lib/server/repository";
import { generateCaseId, haversineDistanceMeters, withTimeout } from "@/lib/utils";
import type {
  AgentId,
  AgentRunRecord,
  AuditLogEntry,
  CandidateMatch,
  CaseRecord,
  FoundReport,
  LostReport,
  NotificationType,
  SightingRecord,
  UserRole,
  VerificationQuestion,
  VerificationSession,
  VerificationStatus,
  WorkflowEventType,
} from "@/types/domain";

const processedIdempotencyKeys = new Set<string>();

export function clearIdempotencyForTests(): void {
  processedIdempotencyKeys.clear();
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

async function recordAgentRun(params: {
  caseId: string;
  agentId: AgentId;
  operation: string;
  inputReference: string;
  structuredOutput: Record<string, unknown>;
  executionStatus: "SUCCESS" | "DEGRADED" | "FAILED";
  durationMs?: number;
  nextWorkflowAction?: string;
  errors?: string[];
}): Promise<AgentRunRecord> {
  const enrichedOutput: Record<string, unknown> = {
    ...params.structuredOutput,
    durationMs: params.durationMs ?? 0,
    ...(params.nextWorkflowAction ? { nextWorkflowAction: params.nextWorkflowAction } : {}),
  };
  const run: AgentRunRecord = {
    runId: generateCaseId("RUN"),
    executionId: crypto.randomUUID(),
    caseId: params.caseId,
    agentId: params.agentId,
    operation: params.operation,
    inputReference: params.inputReference,
    structuredOutput: enrichedOutput,
    executionStatus: params.executionStatus,
    errors: params.errors,
    createdAt: new Date().toISOString(),
  };
  await retraceRepo.saveAgentRun(run);
  return run;
}

export async function recordAuditEvent(params: {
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

/**
 * AGENT 6 helper: Privacy-safe notifications
 */
export async function dispatchSafeNotification(params: {
  userId: string;
  caseId: string;
  type: NotificationType;
  message: string;
}): Promise<void> {
  await retraceRepo.addNotification({
    notificationId: generateCaseId("NOTIF"),
    userId: params.userId,
    caseId: params.caseId,
    type: params.type,
    message: params.message,
    read: false,
    createdAt: new Date().toISOString(),
  });
}

/**
 * AGENT 1 + 2 + 3 Orchestrated Pipeline for a newly created Lost Report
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
  const { report, privateOwnershipClues, imageBuffer, imageMimeType, imageSha256 } = params;
  const now = new Date().toISOString();

  // AGENT 1: INTAKE
  const missingHelpfulFields: string[] = [];
  if (!report.publicAttributes.brand || report.publicAttributes.brand === "Unknown") {
    missingHelpfulFields.push("brand");
  }
  if (!report.imageStoragePath && !imageBuffer) {
    missingHelpfulFields.push("photograph");
  }

  let caseRecord: CaseRecord = {
    caseId: report.caseId,
    institutionId: report.institutionId,
    ownerId: report.ownerId,
    lostReportId: report.reportId,
    candidateFoundReportIds: [],
    status: "PENDING",
    workflowStage: "LOST_REPORT_CREATED",
    recoveryStatus: "NOT_STARTED",
    createdAt: now,
    updatedAt: now,
  };
  await retraceRepo.saveLostReport(report);
  await retraceRepo.savePrivateEvidence({
    caseId: report.caseId,
    ownerId: report.ownerId,
    privateOwnershipClues,
    verificationReference: `VER-REF-${report.caseId}`,
    createdAt: now,
  });

  // AGENT 2: VISUAL INTELLIGENCE (persists visual fingerprint to Supabase lost_reports)
  const fingerprint = await extractVisualFingerprint({
    category: report.category,
    description: report.description,
    publicAttributes: report.publicAttributes,
    imageBuffer,
    imageMimeType,
    imageSha256,
  });

  const updatedReport: LostReport = {
    ...report,
    visualFingerprint: fingerprint,
    updatedAt: new Date().toISOString(),
  };
  await retraceRepo.saveLostReport(updatedReport);

  if (!retraceRepo.hasAdminPrivileges()) {
    return { caseRecord, report: updatedReport, matches: [] };
  }

  await retraceRepo.saveCase(caseRecord);
  caseRecord = await transitionCaseWorkflow(caseRecord, "INTAKE_COMPLETE");
  await recordAgentRun({
    caseId: report.caseId,
    agentId: "AGENT_1_INTAKE",
    operation: "validate_and_create_lost_case",
    inputReference: report.reportId,
    structuredOutput: {
      category: report.category,
      missingHelpfulFields,
      privateClueCount: privateOwnershipClues.length,
    },
    executionStatus: "SUCCESS",
  });

  caseRecord = await transitionCaseWorkflow(caseRecord, "VISUAL_FINGERPRINT_CREATED");
  await recordAgentRun({
    caseId: report.caseId,
    agentId: "AGENT_2_VISUAL_INTELLIGENCE",
    operation: "extract_visual_fingerprint",
    inputReference: report.reportId,
    structuredOutput: {
      modelIdentifier: fingerprint.modelIdentifier,
      embeddingStatus: fingerprint.embeddingStatus,
      uncertainAttributes: fingerprint.uncertainAttributes,
      processingStatus: fingerprint.processingStatus,
    },
    executionStatus: fingerprint.processingStatus === "DEGRADED" ? "DEGRADED" : "SUCCESS",
  });

  // AGENT 3: MATCHING
  const matches = await runMatchingForLostReport(updatedReport, caseRecord);
  return {
    caseRecord: (await retraceRepo.getCase(report.caseId)) ?? caseRecord,
    report: updatedReport,
    matches,
  };
}

/**
 * AGENT 1 + 2 + 3 Orchestrated Pipeline for a newly created Found Report
 */
export async function orchestrateFoundReportIntake(params: {
  report: FoundReport;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  imageSha256?: string;
}): Promise<{ report: FoundReport; matches: CandidateMatch[] }> {
  const { report, imageBuffer, imageMimeType, imageSha256 } = params;
  await retraceRepo.saveFoundReport(report);

  const fingerprint = await extractVisualFingerprint({
    category: report.category,
    description: report.description,
    publicAttributes: report.publicAttributes,
    imageBuffer,
    imageMimeType,
    imageSha256,
  });

  const updatedReport: FoundReport = {
    ...report,
    visualFingerprint: fingerprint,
    updatedAt: new Date().toISOString(),
  };
  await retraceRepo.saveFoundReport(updatedReport);

  if (!retraceRepo.hasAdminPrivileges()) {
    return { report: updatedReport, matches: [] };
  }

  await recordAgentRun({
    caseId: report.reportId,
    agentId: "AGENT_1_INTAKE",
    operation: "validate_and_create_found_report",
    inputReference: report.reportId,
    structuredOutput: {
      category: report.category,
      institutionId: report.institutionId,
      privacyIsolatedStorageLocation: true,
    },
    executionStatus: "SUCCESS",
  });

  await recordAgentRun({
    caseId: report.reportId,
    agentId: "AGENT_2_VISUAL_INTELLIGENCE",
    operation: "extract_visual_fingerprint_found",
    inputReference: report.reportId,
    structuredOutput: {
      modelIdentifier: fingerprint.modelIdentifier,
      embeddingStatus: fingerprint.embeddingStatus,
      processingStatus: fingerprint.processingStatus,
    },
    executionStatus: fingerprint.processingStatus === "DEGRADED" ? "DEGRADED" : "SUCCESS",
  });

  const matches = await runMatchingForFoundReport(updatedReport);
  return { report: updatedReport, matches };
}

export async function runMatchingForLostReport(
  lost: LostReport,
  existingCase?: CaseRecord,
  weights?: MatchingWeights
): Promise<CandidateMatch[]> {
  const matchStartedAt = Date.now();
  let caseRecord = existingCase ?? (await retraceRepo.getCase(lost.caseId));
  if (caseRecord && caseRecord.workflowStage === "VISUAL_FINGERPRINT_CREATED") {
    caseRecord = await transitionCaseWorkflow(caseRecord, "MATCH_SEARCH_STARTED");
  }

  const foundReports = await retraceRepo.listFoundReports(100);
  const existingMatches = await retraceRepo.listMatches(200);
  const results: CandidateMatch[] = [];

  for (const found of foundReports) {
    if (found.institutionId !== lost.institutionId) continue;
    if (found.status === "RECOVERED" || found.status === "CLOSED") continue;

    // Duplicate suppression: reuse matchId if lost+found pair already evaluated
    const prior = existingMatches.find(
      (m) => m.lostReportId === lost.reportId && m.foundReportId === found.reportId
    );
    const computed = calculateCandidateMatch(lost, found, weights);
    if (prior) {
      computed.matchId = prior.matchId;
      computed.createdAt = prior.createdAt;
    }
    await retraceRepo.saveMatch(computed);
    results.push(computed);
  }

  results.sort(
    (a, b) => b.rankingScore - a.rankingScore || a.foundReportId.localeCompare(b.foundReportId)
  );
  const viable = results.filter((m) => m.status === "POTENTIAL_MATCH");

  if (caseRecord) {
    const updatedCase: CaseRecord = {
      ...caseRecord,
      candidateFoundReportIds: viable.map((m) => m.foundReportId),
      status: viable.length > 0 ? "POTENTIAL_MATCH" : caseRecord.status,
      workflowStage:
        viable.length > 0 &&
        (caseRecord.workflowStage === "MATCH_SEARCH_STARTED" ||
          caseRecord.workflowStage === "POTENTIAL_MATCH_IDENTIFIED")
          ? "POTENTIAL_MATCH_IDENTIFIED"
          : caseRecord.workflowStage,
      updatedAt: new Date().toISOString(),
    };
    await retraceRepo.saveCase(updatedCase);
  }

  if (viable.length > 0) {
    await retraceRepo.saveLostReport({
      ...lost,
      status: "POTENTIAL_MATCH",
      updatedAt: new Date().toISOString(),
    });
    await dispatchSafeNotification({
      userId: lost.ownerId,
      caseId: lost.caseId,
      type: "POTENTIAL_MATCH_FOUND",
      message: `${viable.length} candidate match(es) identified for case ${lost.caseId}. Review evidence and start ownership verification.`,
    });
  }

  await recordAgentRun({
    caseId: lost.caseId,
    agentId: "AGENT_3_MATCHING",
    operation: "rank_candidate_matches",
    inputReference: lost.reportId,
    durationMs: Date.now() - matchStartedAt,
    nextWorkflowAction: viable.length > 0 ? "VERIFICATION_REQUIRED" : "MONITOR_FOR_FOUND_ITEMS",
    structuredOutput: {
      evaluatedCount: results.length,
      viableCandidateCount: viable.length,
      topScore: results[0]?.rankingScore ?? 0,
      contradictionsDetected: results.filter((r) => r.contradictions.length > 0).length,
    },
    executionStatus: "SUCCESS",
  });

  return results;
}

export async function runMatchingForFoundReport(
  found: FoundReport,
  weights?: MatchingWeights
): Promise<CandidateMatch[]> {
  const lostReports = await retraceRepo.listLostReports(100);
  const createdMatches: CandidateMatch[] = [];
  for (const lost of lostReports) {
    if (lost.institutionId !== found.institutionId) continue;
    if (lost.status === "RECOVERED" || lost.status === "CLOSED") continue;
    const matches = await runMatchingForLostReport(lost, undefined, weights);
    const matchingThisFound = matches.find((m) => m.foundReportId === found.reportId);
    if (matchingThisFound) createdMatches.push(matchingThisFound);
  }
  return createdMatches;
}

/**
 * AGENT 4: INVESTIGATION AGENT — Authorised camera selection, video worker invocation, and trail reconstruction
 */
export async function runCameraInvestigationAgent(params: {
  caseId: string;
  actorId: string;
  actorRole: UserRole;
  requestedCameraIds?: string[];
}): Promise<{
  camerasInspected: string[];
  sightings: SightingRecord[];
  trails: ReturnType<typeof buildConsistentObjectTrails>;
  workerStatus: "worker_active" | "synthetic_demo_fixtures" | "worker_unavailable";
  message: string;
}> {
  const caseRecord = await retraceRepo.getCase(params.caseId);
  if (!caseRecord) throw new Error("Case not found");
  const lostReport = await retraceRepo.getLostReport(caseRecord.lostReportId);
  if (!lostReport) throw new Error("Lost report not found");

  const allCameras = await retraceRepo.listCameras();
  const authorisedCameras = allCameras.filter(
    (c) =>
      c.authorized &&
      c.institutionId === caseRecord.institutionId &&
      (!params.requestedCameraIds || params.requestedCameraIds.includes(c.cameraId))
  );

  // Rank cameras by proximity to last-known location
  const relevantCameras = authorisedCameras
    .map((c) => ({
      cam: c,
      dist: haversineDistanceMeters(
        lostReport.lastSeenLocation.latitude,
        lostReport.lastSeenLocation.longitude,
        c.latitude,
        c.longitude
      ),
    }))
    .sort((a, b) => a.dist - b.dist)
    .map((x) => x.cam);

  const recordings = await retraceRepo.listRecordings();
  const matchingRecordings = recordings.filter((r) =>
    relevantCameras.some((c) => c.cameraId === r.cameraId)
  );

  let workerStatus: "worker_active" | "synthetic_demo_fixtures" | "worker_unavailable" =
    "worker_unavailable";
  let message = "";

  const workerUrl = process.env.VIDEO_WORKER_URL;
  if (workerUrl && matchingRecordings.length > 0) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const res = await fetch(`${workerUrl.replace(/\/$/, "")}/api/v1/process-case`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Service-Token": process.env.VIDEO_WORKER_SERVICE_TOKEN || "",
        },
        body: JSON.stringify({
          caseId: params.caseId,
          targetAttributes: lostReport.visualFingerprint ?? lostReport.publicAttributes,
          recordings: matchingRecordings.map((r) => ({
            recordingId: r.recordingId,
            cameraId: r.cameraId,
            storagePath: r.storagePath,
            recordingStart: r.recordingStart,
            syntheticDemo: r.syntheticDemo ?? false,
          })),
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const data = (await res.json()) as { sightings?: SightingRecord[] };
        workerStatus = "worker_active";
        message = `Video worker inspected ${matchingRecordings.length} authorised recording(s).`;
        for (const s of data.sightings ?? []) {
          await retraceRepo.saveSighting(s);
        }
      } else {
        message = `Video worker returned HTTP ${res.status}; no fabricated detections added.`;
      }
    } catch (err) {
      message = `Video worker unreachable (${err instanceof Error ? err.message : "network error"}). Preserving existing stored evidence without fabricating detections.`;
    }
  }

  const existingSightings = await retraceRepo.listSightingsForCase(params.caseId);
  if (workerStatus === "worker_unavailable" && existingSightings.some((s) => s.syntheticDemo)) {
    workerStatus = "synthetic_demo_fixtures";
    message =
      "Loaded clearly labelled synthetic demonstration sightings from Nova Campus test fixtures. Start the FastAPI video worker for live MP4 frame analysis.";
  } else if (!message) {
    message =
      existingSightings.length > 0
        ? "Loaded verified stored sightings for this case."
        : "Video worker not running and no processed sightings stored yet.";
  }

  const trails = buildConsistentObjectTrails(existingSightings);

  if (
    caseRecord.workflowStage === "MATCH_SEARCH_STARTED" ||
    caseRecord.workflowStage === "POTENTIAL_MATCH_IDENTIFIED"
  ) {
    await transitionCaseWorkflow(caseRecord, "INVESTIGATION_STARTED");
  }

  await recordAgentRun({
    caseId: params.caseId,
    agentId: "AGENT_4_INVESTIGATION",
    operation: "reconstruct_camera_trail",
    inputReference: params.caseId,
    structuredOutput: {
      camerasInspected: relevantCameras.map((c) => c.cameraId),
      recordingsEvaluated: matchingRecordings.length,
      sightingsCount: existingSightings.length,
      trailCount: trails.trails.length,
      rejectedTransitionCount: trails.rejectedTransitions.length,
      workerStatus,
    },
    executionStatus: workerStatus === "worker_unavailable" ? "DEGRADED" : "SUCCESS",
  });

  await recordAuditEvent({
    actorId: params.actorId,
    actorRole: params.actorRole,
    action: "RUN_CAMERA_INVESTIGATION",
    entityType: "case",
    entityId: params.caseId,
    result: "SUCCESS",
    details: message,
  });

  return {
    camerasInspected: relevantCameras.map((c) => c.cameraId),
    sightings: existingSightings,
    trails,
    workerStatus,
    message,
  };
}

/**
 * AGENT 5: OWNERSHIP VERIFICATION AGENT — Never reveals private clues
 */
export async function startOwnershipVerification(params: {
  caseId: string;
  matchId: string;
  claimantId: string;
}): Promise<VerificationSession> {
  const evidence = await retraceRepo.getPrivateEvidence(params.caseId);
  const clues = evidence?.privateOwnershipClues ?? [];
  const questions: VerificationQuestion[] =
    clues.length > 0
      ? await generateQuestionsFromClues(clues)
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
    caseId: params.caseId,
    matchId: params.matchId,
    claimantId: params.claimantId,
    questions,
    attempts: 0,
    maxAttempts: 3,
    status: "PENDING",
    evaluationNotes: [],
    createdAt: now,
    updatedAt: now,
  };
  await retraceRepo.saveVerification(session);

  const caseRecord = await retraceRepo.getCase(params.caseId);
  if (caseRecord) {
    await retraceRepo.saveCase({
      ...caseRecord,
      status: "VERIFICATION_REQUIRED",
      workflowStage: "VERIFICATION_REQUIRED",
      recoveryStatus: "NOT_STARTED",
      updatedAt: now,
    });
  }

  await dispatchSafeNotification({
    userId: params.claimantId,
    caseId: params.caseId,
    type: "VERIFICATION_REQUIRED",
    message: `Ownership verification challenge created for case ${params.caseId}. Submit answers to proceed to staff review.`,
  });

  await recordAgentRun({
    caseId: params.caseId,
    agentId: "AGENT_5_OWNERSHIP_VERIFICATION",
    operation: "generate_verification_questions",
    inputReference: params.matchId,
    structuredOutput: {
      verificationId: session.verificationId,
      questionCount: questions.length,
    },
    executionStatus: "SUCCESS",
  });

  return session;
}

async function generateQuestionsFromClues(clues: string[]): Promise<VerificationQuestion[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey) {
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
          return arr.map((prompt, idx) => ({
            questionId: `Q-${idx + 1}`,
            prompt: String(prompt),
            clueIndex: idx,
          }));
        }
      }
    } catch {
      // Fall back to deterministic safe question builder
    }
  }

  return clues.map((clue, idx) => {
    const lower = clue.toLowerCase();
    let prompt = `Describe private identifying detail #${idx + 1} associated with this item (such as a mark, sticker, engraving, or hidden accessory).`;
    if (lower.includes("sticker")) {
      prompt = `Describe any sticker or decal on or inside the item, including its colour/design and location.`;
    } else if (lower.includes("scratch") || lower.includes("scuff") || lower.includes("dent")) {
      prompt = `Describe any specific wear mark, scratch, or scuff on the item and where it appears.`;
    } else if (lower.includes("engrav") || lower.includes("initial")) {
      prompt = `Specify any hidden initials, engraving, or personalised inscription on the item.`;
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

export async function evaluateOwnershipAnswers(params: {
  verificationId: string;
  claimantId: string;
  answers: Record<string, string>;
}): Promise<VerificationSession> {
  const session = await retraceRepo.getVerification(params.verificationId);
  if (!session) throw new Error("Verification session not found.");
  if (session.claimantId !== params.claimantId) {
    throw new Error("Forbidden: claimant does not own this verification session.");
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

  for (const q of session.questions) {
    const clue = q.clueIndex >= 0 ? (storedClues[q.clueIndex] ?? "") : "";
    const answer = params.answers[q.questionId] ?? "";
    const clueTokens = clue
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3);

    if (clueTokens.length === 0) {
      manualOnlyQuestionCount++;
      notes.push(
        answer.trim().length >= 5
          ? `${q.questionId}: Owner detail recorded for manual staff verification review.`
          : `${q.questionId}: Please provide a more specific ownership detail.`
      );
      continue;
    }

    const ansLower = answer.toLowerCase();
    const hits = clueTokens.filter((t) => ansLower.includes(t));
    const ratio = hits.length / clueTokens.length;

    if (ratio >= 0.35) {
      matchedClues++;
      notes.push(`${q.questionId}: Consistent with protected owner evidence.`);
    } else if (ratio >= 0.15) {
      notes.push(`${q.questionId}: Partial match; requires additional clarity or staff review.`);
    } else {
      notes.push(`${q.questionId}: Inconsistent with protected owner evidence.`);
    }
  }

  const scorableCount = session.questions.length - manualOnlyQuestionCount;
  const passRatio = scorableCount > 0 ? matchedClues / scorableCount : 0;
  let status: VerificationStatus = "VERIFICATION_FAILED";
  if (scorableCount === 0 && Object.values(params.answers).some((a) => a.trim().length >= 5)) {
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
    submittedAnswers: params.answers,
    attempts,
    status,
    evaluationNotes: notes,
    updatedAt: new Date().toISOString(),
  };
  await retraceRepo.saveVerification(updated);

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

  await dispatchSafeNotification({
    userId: session.claimantId,
    caseId: session.caseId,
    type: status === "VERIFIED" ? "VERIFICATION_APPROVED" : "STAFF_REVIEW_REQUIRED",
    message:
      status === "VERIFIED"
        ? `Ownership verification passed for case ${session.caseId}. Awaiting authorised staff approval for collection.`
        : `Verification status for case ${session.caseId}: ${status}.`,
  });

  await recordAgentRun({
    caseId: session.caseId,
    agentId: "AGENT_5_OWNERSHIP_VERIFICATION",
    operation: "evaluate_claimant_answers",
    inputReference: session.verificationId,
    structuredOutput: {
      attempts,
      status,
      matchedClues,
      totalQuestions: session.questions.length,
    },
    executionStatus: "SUCCESS",
  });

  return updated;
}
