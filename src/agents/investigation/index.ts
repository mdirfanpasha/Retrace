import { z } from "zod";
import { buildConsistentObjectTrails } from "@/lib/agents/trail-builder";
import { retraceRepo } from "@/lib/server/repository";
import { haversineDistanceMeters, withTimeout } from "@/lib/utils";
import {
  recordAgentAuditEvent,
  runBoundedAgentStep,
  type AgentExecutionResult,
} from "@/agents/shared/contracts";
import type { SightingRecord, UserRole } from "@/types/domain";

const investigationInputSchema = z.object({
  caseId: z.string().min(3),
  actorId: z.string().min(2),
  actorRole: z.enum(["USER", "STAFF", "ADMIN"]),
  requestedCameraIds: z.array(z.string()).optional(),
  skipTelemetry: z.boolean().optional(),
});

const investigationOutputSchema = z.object({
  camerasInspected: z.array(z.string()),
  recordingsEvaluated: z.number().int().min(0),
  sightingsCount: z.number().int().min(0),
  trailCount: z.number().int().min(0),
  rejectedTransitionCount: z.number().int().min(0),
  workerStatus: z.enum(["worker_active", "synthetic_demo_fixtures", "worker_unavailable"]),
  uncertaintyNote: z.string(),
  escalatedForHumanReview: z.boolean(),
});

export type InvestigationAgentOutput = z.infer<typeof investigationOutputSchema>;

export async function runInvestigationAgent(params: {
  caseId: string;
  actorId: string;
  actorRole: UserRole;
  requestedCameraIds?: string[];
  skipTelemetry?: boolean;
}): Promise<
  AgentExecutionResult<InvestigationAgentOutput> & {
    camerasInspected: string[];
    sightings: SightingRecord[];
    trails: ReturnType<typeof buildConsistentObjectTrails>;
    workerStatus: "worker_active" | "synthetic_demo_fixtures" | "worker_unavailable";
    message: string;
  }
> {
  let finalCameras: string[] = [];
  let finalSightings: SightingRecord[] = [];
  let finalTrails: ReturnType<typeof buildConsistentObjectTrails> = {
    trails: [],
    rejectedTransitions: [],
  };
  let finalWorkerStatus: "worker_active" | "synthetic_demo_fixtures" | "worker_unavailable" =
    "worker_unavailable";
  let finalMessage = "";

  const res = await runBoundedAgentStep({
    agentName: "AGENT_4_INVESTIGATION",
    operation: "reconstruct_camera_trail",
    caseId: params.caseId,
    inputReference: params.caseId,
    inputSchema: investigationInputSchema,
    outputSchema: investigationOutputSchema,
    skipTelemetry: params.skipTelemetry,
    maxTransientRetries: 0,
    rawInput: params,
    summarizeInput: (inp) =>
      `Authorised camera & trail investigation for ${inp.caseId} triggered by ${inp.actorRole}`,
    execute: async (inp) => {
      const caseRecord = await retraceRepo.getCase(inp.caseId);
      if (!caseRecord) throw new Error("Case not found");

      const isStaff = inp.actorRole === "STAFF" || inp.actorRole === "ADMIN";
      if (!isStaff && caseRecord.ownerId !== inp.actorId) {
        await recordAgentAuditEvent({
          actorId: inp.actorId,
          actorRole: inp.actorRole,
          action: "RUN_CAMERA_INVESTIGATION",
          entityType: "case",
          entityId: inp.caseId,
          result: "DENIED",
          details: "Unauthorized user attempted camera investigation",
        });
        throw new Error("Forbidden: unauthorized investigation access.");
      }

      if (caseRecord.status === "REJECTED" || caseRecord.status === "CLOSED") {
        throw new Error(`Case ${inp.caseId} is ${caseRecord.status} and cannot run investigation.`);
      }

      const lostReport = await retraceRepo.getLostReport(caseRecord.lostReportId);
      if (!lostReport) throw new Error("Lost report not found");

      const allCameras = await retraceRepo.listCameras();
      if (inp.requestedCameraIds && inp.requestedCameraIds.length > 0) {
        const forbiddenCam = allCameras.find(
          (c) =>
            inp.requestedCameraIds!.includes(c.cameraId) &&
            (!c.authorized || c.institutionId !== caseRecord.institutionId)
        );
        if (forbiddenCam) {
          await recordAgentAuditEvent({
            actorId: inp.actorId,
            actorRole: inp.actorRole,
            action: "UNAUTHORIZED_CAMERA_ACCESS_ATTEMPT",
            entityType: "camera",
            entityId: forbiddenCam.cameraId,
            result: "DENIED",
            details: "Attempted investigation on unauthorized or cross-institution camera",
          });
          throw new Error(`Forbidden: camera ${forbiddenCam.cameraId} is not authorised.`);
        }
      }

      const authorisedCameras = allCameras.filter(
        (c) =>
          c.authorized &&
          c.institutionId === caseRecord.institutionId &&
          (!inp.requestedCameraIds || inp.requestedCameraIds.includes(c.cameraId))
      );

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

      finalCameras = relevantCameras.map((c) => c.cameraId);

      const recordings = await retraceRepo.listRecordings();
      const matchingRecordings = recordings.filter(
        (r) =>
          r.institutionId === caseRecord.institutionId &&
          relevantCameras.some((c) => c.cameraId === r.cameraId)
      );

      let workerStatus: "worker_active" | "synthetic_demo_fixtures" | "worker_unavailable" =
        "worker_unavailable";
      let message = "";

      const workerUrl = process.env.VIDEO_WORKER_URL;
      const existingBefore = await retraceRepo.listSightingsForCase(inp.caseId);
      const seenSightingIds = new Set(existingBefore.map((s) => s.sightingId));

      if (workerUrl && matchingRecordings.length > 0 && isStaff) {
        try {
          const resWorker = await withTimeout(
            fetch(`${workerUrl.replace(/\/$/, "")}/api/v1/process-case`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Service-Token": process.env.VIDEO_WORKER_SERVICE_TOKEN || "",
              },
              body: JSON.stringify({
                caseId: inp.caseId,
                targetAttributes: lostReport.visualFingerprint ?? lostReport.publicAttributes,
                recordings: matchingRecordings.map((r) => ({
                  recordingId: r.recordingId,
                  cameraId: r.cameraId,
                  storagePath: r.storagePath,
                  recordingStart: r.recordingStart,
                  syntheticDemo: r.syntheticDemo ?? false,
                })),
              }),
            }),
            6_000,
            "Video worker process-case"
          );

          if (resWorker.ok) {
            const data = (await resWorker.json()) as { sightings?: SightingRecord[] };
            workerStatus = "worker_active";
            let addedCount = 0;
            for (const s of data.sightings ?? []) {
              if (!seenSightingIds.has(s.sightingId)) {
                seenSightingIds.add(s.sightingId);
                await retraceRepo.saveSighting(s);
                addedCount++;
              }
            }
            message = `Video worker inspected ${matchingRecordings.length} authorised recording(s) (${addedCount} new sighting candidate(s)).`;
          } else {
            message = `Video worker returned HTTP ${resWorker.status}; no fabricated detections added.`;
          }
        } catch (err) {
          message = `Video worker unreachable (${err instanceof Error ? err.message : "network error"}). Preserving stored evidence without fabricating detections.`;
        }
      } else if (!workerUrl) {
        message =
          "Video worker not configured (VIDEO_WORKER_URL unset); no live CCTV frame scan performed.";
      } else if (matchingRecordings.length === 0) {
        message = "No authorised prerecorded recordings linked to nearby cameras.";
      } else {
        message = "Staff authorisation required to invoke automated video processing worker.";
      }

      const existingSightings = await retraceRepo.listSightingsForCase(inp.caseId);
      if (workerStatus === "worker_unavailable" && existingSightings.some((s) => s.syntheticDemo)) {
        workerStatus = "synthetic_demo_fixtures";
        message =
          "Loaded clearly labelled synthetic demonstration sightings from Nova Campus test fixtures. Deploy FastAPI video worker for live MP4 frame analysis.";
      }

      finalWorkerStatus = workerStatus;
      finalMessage = message;
      finalSightings = existingSightings;
      finalTrails = buildConsistentObjectTrails(existingSightings);

      if (
        caseRecord.workflowStage === "MATCH_SEARCH_STARTED" ||
        caseRecord.workflowStage === "POTENTIAL_MATCH_IDENTIFIED"
      ) {
        await retraceRepo.saveCase({
          ...caseRecord,
          workflowStage: "INVESTIGATION_STARTED",
          updatedAt: new Date().toISOString(),
        });
      }

      await recordAgentAuditEvent({
        actorId: inp.actorId,
        actorRole: inp.actorRole,
        action: "RUN_CAMERA_INVESTIGATION",
        entityType: "case",
        entityId: inp.caseId,
        result: "SUCCESS",
        details: message,
      });

      const escalatedForHumanReview = existingSightings.some(
        (s) => s.reviewStatus === "PENDING_REVIEW"
      );
      const output: InvestigationAgentOutput = {
        camerasInspected: finalCameras,
        recordingsEvaluated: matchingRecordings.length,
        sightingsCount: existingSightings.length,
        trailCount: finalTrails.trails.length,
        rejectedTransitionCount: finalTrails.rejectedTransitions.length,
        workerStatus,
        uncertaintyNote:
          workerStatus === "worker_unavailable"
            ? "Video analysis blocked/unavailable; sightings reflect only verified stored detections."
            : "Frame-level detections are candidate appearances only (no facial recognition or continuous person tracking).",
        escalatedForHumanReview,
      };

      return {
        output,
        status:
          workerStatus === "worker_unavailable" && existingSightings.length === 0
            ? "BLOCKED"
            : escalatedForHumanReview
              ? "NEEDS_HUMAN_REVIEW"
              : "COMPLETED",
        nextWorkflowAction: escalatedForHumanReview
          ? "STAFF_REVIEW_CANDIDATE_SIGHTINGS"
          : "PROCEED_TO_OWNERSHIP_VERIFICATION",
        outputSummary: `${message} (${existingSightings.length} sightings, ${finalTrails.trails.length} consistent trail(s))`,
        telemetryExtra: {
          camerasInspected: finalCameras,
          recordingsEvaluated: matchingRecordings.length,
          sightingsCount: existingSightings.length,
          trailCount: finalTrails.trails.length,
          rejectedTransitionCount: finalTrails.rejectedTransitions.length,
          workerStatus,
        },
      };
    },
  });

  return {
    ...res,
    camerasInspected: finalCameras,
    sightings: finalSightings,
    trails: finalTrails,
    workerStatus: finalWorkerStatus,
    message: finalMessage,
  };
}
