import { z } from "zod";
import { calculateCandidateMatch, type MatchingWeights } from "@/lib/matching/matching-engine";
import { retraceRepo } from "@/lib/server/repository";
import {
  dispatchSafeAgentNotification,
  runBoundedAgentStep,
  type AgentExecutionResult,
} from "@/agents/shared/contracts";
import type { CandidateMatch, CaseRecord, FoundReport, LostReport } from "@/types/domain";

const INELIGIBLE_REPORT_STATUSES = new Set(["RECOVERED", "CLOSED", "REJECTED"]);

const matchingInputSchema = z.object({
  caseId: z.string().min(3),
  lostReportId: z.string().min(3),
  institutionId: z.string().min(2),
  skipTelemetry: z.boolean().optional(),
});

const matchingCandidateSummarySchema = z.object({
  matchId: z.string(),
  foundReportId: z.string(),
  rankingScore: z.number(),
  rankingLabel: z.string(),
  status: z.string(),
  missingInformation: z.array(z.string()),
  contradictions: z.array(z.string()),
});

export const matchingOutputSchema = z.object({
  evaluatedCount: z.number().int().min(0),
  viableCandidateCount: z.number().int().min(0),
  rejectedCount: z.number().int().min(0),
  topScore: z.number().min(0).max(100),
  topMatchId: z.string().nullable(),
  rankedSummaries: z.array(matchingCandidateSummarySchema),
});

export type MatchingAgentOutput = z.infer<typeof matchingOutputSchema>;

function collectMissingInformation(lost: LostReport, found: FoundReport): string[] {
  const missing: string[] = [];
  if (!lost.visualFingerprint?.embeddingVector?.length) {
    missing.push("Lost report photograph embedding unavailable");
  }
  if (!found.visualFingerprint?.embeddingVector?.length) {
    missing.push("Found report photograph embedding unavailable");
  }
  if (!lost.publicAttributes.brand || lost.publicAttributes.brand.toLowerCase() === "unknown") {
    missing.push("Lost report brand unspecified");
  }
  if (!found.publicAttributes.brand || found.publicAttributes.brand.toLowerCase() === "unknown") {
    missing.push("Found report brand unspecified");
  }
  if (lost.publicAttributes.distinctiveFeatures.length === 0) {
    missing.push("No distinctive features listed on lost report");
  }
  return missing;
}

export async function runMatchingAgentForLost(params: {
  lost: LostReport;
  existingCase?: CaseRecord;
  weights?: MatchingWeights;
  skipTelemetry?: boolean;
}): Promise<AgentExecutionResult<MatchingAgentOutput> & { matches: CandidateMatch[] }> {
  const { lost, existingCase, weights, skipTelemetry } = params;
  let rankedMatches: CandidateMatch[] = [];

  const res = await runBoundedAgentStep({
    agentName: "AGENT_3_MATCHING",
    operation: "rank_candidate_matches",
    caseId: lost.caseId,
    inputReference: lost.reportId,
    inputSchema: matchingInputSchema,
    outputSchema: matchingOutputSchema,
    skipTelemetry,
    rawInput: {
      caseId: lost.caseId,
      lostReportId: lost.reportId,
      institutionId: lost.institutionId,
      skipTelemetry,
    },
    summarizeInput: (inp) =>
      `Deterministic matching evaluation for lost report ${inp.lostReportId} in ${inp.institutionId}`,
    execute: async () => {
      if (INELIGIBLE_REPORT_STATUSES.has(lost.status)) {
        return {
          output: {
            evaluatedCount: 0,
            viableCandidateCount: 0,
            rejectedCount: 0,
            topScore: 0,
            topMatchId: null,
            rankedSummaries: [],
          },
          status: "BLOCKED",
          nextWorkflowAction: "NONE_REPORT_INELIGIBLE",
          outputSummary: `Skipped matching because lost report ${lost.reportId} has status ${lost.status}`,
        };
      }

      const caseRecord = existingCase ?? (await retraceRepo.getCase(lost.caseId));
      const [foundReports, existingMatches] = await Promise.all([
        retraceRepo.listFoundReports(100),
        retraceRepo.listMatches(200),
      ]);

      const results: CandidateMatch[] = [];
      const missingByMatchId = new Map<string, string[]>();

      for (const found of foundReports) {
        if (found.reportId === lost.reportId) continue;
        if (found.institutionId !== lost.institutionId) continue;
        if (INELIGIBLE_REPORT_STATUSES.has(found.status)) continue;

        const prior = existingMatches.find(
          (m) => m.lostReportId === lost.reportId && m.foundReportId === found.reportId
        );
        const computed = calculateCandidateMatch(lost, found, weights);
        if (prior) {
          computed.matchId = prior.matchId;
          computed.createdAt = prior.createdAt;
        }
        await retraceRepo.saveMatch(computed);
        missingByMatchId.set(computed.matchId, collectMissingInformation(lost, found));
        results.push(computed);
      }

      results.sort(
        (a, b) => b.rankingScore - a.rankingScore || a.foundReportId.localeCompare(b.foundReportId)
      );
      rankedMatches = results;

      const viable = results.filter((m) => m.status === "POTENTIAL_MATCH");
      const rejected = results.filter((m) => m.status === "REJECTED");

      if (caseRecord) {
        await retraceRepo.saveCase({
          ...caseRecord,
          candidateFoundReportIds: viable.map((m) => m.foundReportId),
          status: viable.length > 0 ? "POTENTIAL_MATCH" : caseRecord.status,
          workflowStage:
            viable.length > 0 &&
            (caseRecord.workflowStage === "VISUAL_FINGERPRINT_CREATED" ||
              caseRecord.workflowStage === "MATCH_SEARCH_STARTED" ||
              caseRecord.workflowStage === "POTENTIAL_MATCH_IDENTIFIED")
              ? "POTENTIAL_MATCH_IDENTIFIED"
              : "MATCH_SEARCH_STARTED",
          updatedAt: new Date().toISOString(),
        });
      }

      if (viable.length > 0) {
        await retraceRepo.saveLostReport({
          ...lost,
          status: "POTENTIAL_MATCH",
          updatedAt: new Date().toISOString(),
        });
        await dispatchSafeAgentNotification({
          userId: lost.ownerId,
          caseId: lost.caseId,
          type: "POTENTIAL_MATCH_FOUND",
          message: `${viable.length} candidate match(es) identified for case ${lost.caseId}. Review evidence and start ownership verification.`,
        });
      }

      const output: MatchingAgentOutput = {
        evaluatedCount: results.length,
        viableCandidateCount: viable.length,
        rejectedCount: rejected.length,
        topScore: results[0]?.rankingScore ?? 0,
        topMatchId: results[0]?.matchId ?? null,
        rankedSummaries: results.slice(0, 10).map((m) => ({
          matchId: m.matchId,
          foundReportId: m.foundReportId,
          rankingScore: m.rankingScore,
          rankingLabel: m.rankingLabel,
          status: m.status,
          missingInformation: missingByMatchId.get(m.matchId) ?? [],
          contradictions: m.contradictions,
        })),
      };

      return {
        output,
        status: "COMPLETED",
        nextWorkflowAction:
          viable.length > 0 ? "VERIFICATION_REQUIRED" : "AWAIT_ADDITIONAL_FOUND_REPORTS",
        outputSummary: `Evaluated ${results.length} found item(s): ${viable.length} viable, ${rejected.length} rejected (top score ${output.topScore}/100)`,
        telemetryExtra: {
          evaluatedCount: results.length,
          viableCandidateCount: viable.length,
          rejectedCount: rejected.length,
          topScore: output.topScore,
          contradictionsDetected: results.filter((r) => r.contradictions.length > 0).length,
        },
      };
    },
  });

  return { ...res, matches: rankedMatches };
}

export async function runMatchingAgentForFound(params: {
  found: FoundReport;
  weights?: MatchingWeights;
  skipTelemetry?: boolean;
}): Promise<CandidateMatch[]> {
  if (INELIGIBLE_REPORT_STATUSES.has(params.found.status)) {
    return [];
  }

  const lostReports = await retraceRepo.listLostReports(100);
  const createdMatches: CandidateMatch[] = [];
  for (const lost of lostReports) {
    if (lost.reportId === params.found.reportId) continue;
    if (lost.institutionId !== params.found.institutionId) continue;
    if (INELIGIBLE_REPORT_STATUSES.has(lost.status)) continue;

    const matchRes = await runMatchingAgentForLost({
      lost,
      weights: params.weights,
      skipTelemetry: params.skipTelemetry,
    });
    const matchingThisFound = matchRes.matches.find(
      (m) => m.foundReportId === params.found.reportId
    );
    if (matchingThisFound) createdMatches.push(matchingThisFound);
  }
  return createdMatches;
}
