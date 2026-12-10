import { z } from "zod";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";
import { retraceRepo } from "@/lib/server/repository";
import { verifyImageMagicBytes } from "@/lib/server/storage";
import { runBoundedAgentStep, type AgentExecutionResult } from "@/agents/shared/contracts";
import type { CaseRecord, FoundReport, LostReport } from "@/types/domain";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
const AMBIGUOUS_TERMS = new Set([
  "stuff",
  "thing",
  "something",
  "unknown",
  "item",
  "misc",
  "other",
]);

const baseReportMetaSchema = z.object({
  kind: z.enum(["lost", "found"]),
  skipTelemetry: z.boolean().optional(),
  imageMimeType: z.string().optional(),
  hasImageBuffer: z.boolean().optional(),
});

const lostIntakeSchema = baseReportMetaSchema.extend({
  kind: z.literal("lost"),
  report: z.object({
    reportId: z.string().min(3),
    caseId: z.string().min(3),
    ownerId: z.string().min(2),
    institutionId: z.string().min(2),
    category: z.enum(ITEM_CATEGORIES),
    description: z.string().trim().min(5, "Description is too short to evaluate"),
  }),
  privateOwnershipClues: z.array(z.string().trim().min(2)).default([]),
});

const foundIntakeSchema = baseReportMetaSchema.extend({
  kind: z.literal("found"),
  report: z.object({
    reportId: z.string().min(3),
    finderId: z.string().min(2),
    institutionId: z.string().min(2),
    category: z.enum(ITEM_CATEGORIES),
    description: z.string().trim().min(5, "Description is too short to evaluate"),
    storageLocationPrivate: z.string().trim().min(2),
  }),
});

export const intakeInputSchema = z.discriminatedUnion("kind", [
  lostIntakeSchema,
  foundIntakeSchema,
]);

export const intakeOutputSchema = z.object({
  kind: z.enum(["lost", "found"]),
  reportId: z.string(),
  caseId: z.string().optional(),
  normalizedDescription: z.string(),
  extractedObjectType: z.string(),
  missingHelpfulFields: z.array(z.string()),
  ambiguousDetails: z.array(z.string()),
  clarificationPrompts: z.array(z.string()),
  privateDataIsolated: z.boolean(),
  privateClueLeakageBlocked: z.boolean(),
});

export type IntakeAgentOutput = z.infer<typeof intakeOutputSchema>;

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function analyzeAmbiguityAndMissing(params: {
  itemName: string;
  brand: string;
  primaryColor: string;
  description: string;
  hasPhoto: boolean;
  distinctiveFeatures: string[];
}): {
  missingHelpfulFields: string[];
  ambiguousDetails: string[];
  clarificationPrompts: string[];
} {
  const missingHelpfulFields: string[] = [];
  const ambiguousDetails: string[] = [];
  const clarificationPrompts: string[] = [];

  if (!params.brand || params.brand.toLowerCase() === "unknown") {
    missingHelpfulFields.push("brand");
    clarificationPrompts.push("Add brand or manufacturer name if visible on a label or tag.");
  }
  if (!params.hasPhoto) {
    missingHelpfulFields.push("photograph");
    clarificationPrompts.push(
      "Upload a clear photograph if available to enable visual similarity."
    );
  }
  if (params.distinctiveFeatures.length === 0) {
    missingHelpfulFields.push("distinctiveFeatures");
    clarificationPrompts.push(
      "Note any visible stickers, scratches, patches, or accessories to distinguish similar items."
    );
  }

  const nameTokens = params.itemName
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (nameTokens.every((t) => AMBIGUOUS_TERMS.has(t))) {
    ambiguousDetails.push(`Generic item title "${params.itemName}"`);
  }
  if (params.description.trim().length < 20) {
    ambiguousDetails.push("Short description under 20 characters");
  }
  if (!params.primaryColor || params.primaryColor.toLowerCase() === "unknown") {
    ambiguousDetails.push("Unverified primary colour");
  }

  return { missingHelpfulFields, ambiguousDetails, clarificationPrompts };
}

function containsPrivateLeakage(publicText: string, secrets: string[]): boolean {
  const normalizedPublic = publicText.toLowerCase();
  return secrets.some((s) => {
    const clean = s.trim().toLowerCase();
    return clean.length >= 6 && normalizedPublic.includes(clean);
  });
}

export async function runLostIntakeAgent(params: {
  report: LostReport;
  privateOwnershipClues: string[];
  imageBuffer?: Buffer;
  imageMimeType?: string;
  skipTelemetry?: boolean;
}): Promise<
  AgentExecutionResult<IntakeAgentOutput> & {
    normalizedReport?: LostReport;
    caseRecord?: CaseRecord;
  }
> {
  let savedReport: LostReport | undefined;
  let savedCase: CaseRecord | undefined;

  const res = await runBoundedAgentStep({
    agentName: "AGENT_1_INTAKE",
    operation: "validate_and_create_lost_case",
    caseId: params.report.caseId,
    inputReference: params.report.reportId,
    inputSchema: lostIntakeSchema,
    outputSchema: intakeOutputSchema,
    skipTelemetry: params.skipTelemetry,
    rawInput: {
      kind: "lost",
      report: params.report,
      privateOwnershipClues: params.privateOwnershipClues,
      imageMimeType: params.imageMimeType,
      hasImageBuffer: Boolean(params.imageBuffer?.byteLength),
    },
    summarizeInput: (inp) =>
      `Lost ${inp.report.category} intake (${inp.report.reportId}) with ${inp.privateOwnershipClues.length} protected private clue(s)`,
    execute: async () => {
      if (params.imageBuffer && params.imageBuffer.byteLength > 0) {
        if (!params.imageMimeType || !ALLOWED_IMAGE_MIMES.has(params.imageMimeType)) {
          throw new Error("Unsupported image format. Only JPEG, PNG, and WebP are permitted.");
        }
        if (params.imageBuffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
          throw new Error("Image exceeds maximum 10 MB size limit.");
        }
        if (!verifyImageMagicBytes(params.imageBuffer, params.imageMimeType)) {
          throw new Error("Invalid image signature detected during intake validation.");
        }
      }
      const normalizedDescription = normalizeWhitespace(params.report.description);
      const leaked = containsPrivateLeakage(
        `${params.report.publicAttributes.itemName} ${normalizedDescription}`,
        params.privateOwnershipClues
      );
      if (leaked) {
        throw new Error(
          "Private ownership clues must remain separate from the public item description."
        );
      }

      const now = new Date().toISOString();
      savedReport = {
        ...params.report,
        description: normalizedDescription,
      };
      savedCase = {
        caseId: savedReport.caseId,
        institutionId: savedReport.institutionId,
        ownerId: savedReport.ownerId,
        lostReportId: savedReport.reportId,
        candidateFoundReportIds: [],
        status: "PENDING",
        workflowStage: "INTAKE_COMPLETE",
        recoveryStatus: "NOT_STARTED",
        createdAt: savedReport.createdAt || now,
        updatedAt: now,
      };

      await retraceRepo.saveLostReport(savedReport);
      await retraceRepo.savePrivateEvidence({
        caseId: savedReport.caseId,
        ownerId: savedReport.ownerId,
        privateOwnershipClues: params.privateOwnershipClues,
        verificationReference: `VER-REF-${savedReport.caseId}`,
        createdAt: now,
      });
      await retraceRepo.saveCase(savedCase);

      const analysis = analyzeAmbiguityAndMissing({
        itemName: savedReport.publicAttributes.itemName,
        brand: savedReport.publicAttributes.brand,
        primaryColor: savedReport.publicAttributes.primaryColor,
        description: normalizedDescription,
        hasPhoto: Boolean(savedReport.imageStoragePath || params.imageBuffer?.byteLength),
        distinctiveFeatures: savedReport.publicAttributes.distinctiveFeatures,
      });

      const output: IntakeAgentOutput = {
        kind: "lost",
        reportId: savedReport.reportId,
        caseId: savedReport.caseId,
        normalizedDescription,
        extractedObjectType: savedReport.publicAttributes.itemName,
        missingHelpfulFields: analysis.missingHelpfulFields,
        ambiguousDetails: analysis.ambiguousDetails,
        clarificationPrompts: analysis.clarificationPrompts,
        privateDataIsolated: true,
        privateClueLeakageBlocked: true,
      };

      return {
        output,
        status: "COMPLETED",
        nextWorkflowAction: "RUN_VISUAL_INTELLIGENCE",
        outputSummary: `Validated lost ${savedReport.category} (${savedReport.reportId}); isolated ${params.privateOwnershipClues.length} private clues`,
        telemetryExtra: {
          category: savedReport.category,
          missingHelpfulFields: analysis.missingHelpfulFields,
          ambiguousDetails: analysis.ambiguousDetails,
          privateClueCount: params.privateOwnershipClues.length,
        },
      };
    },
  });

  return { ...res, normalizedReport: savedReport, caseRecord: savedCase };
}

export async function runFoundIntakeAgent(params: {
  report: FoundReport;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  skipTelemetry?: boolean;
}): Promise<AgentExecutionResult<IntakeAgentOutput> & { normalizedReport?: FoundReport }> {
  let savedReport: FoundReport | undefined;

  const res = await runBoundedAgentStep({
    agentName: "AGENT_1_INTAKE",
    operation: "validate_and_create_found_report",
    caseId: params.report.reportId,
    inputReference: params.report.reportId,
    inputSchema: foundIntakeSchema,
    outputSchema: intakeOutputSchema,
    skipTelemetry: params.skipTelemetry,
    rawInput: {
      kind: "found",
      report: params.report,
      imageMimeType: params.imageMimeType,
      hasImageBuffer: Boolean(params.imageBuffer?.byteLength),
    },
    summarizeInput: (inp) =>
      `Found ${inp.report.category} intake (${inp.report.reportId}) with protected private storage location`,
    execute: async () => {
      if (params.imageBuffer && params.imageBuffer.byteLength > 0) {
        if (!params.imageMimeType || !ALLOWED_IMAGE_MIMES.has(params.imageMimeType)) {
          throw new Error("Unsupported image format. Only JPEG, PNG, and WebP are permitted.");
        }
        if (params.imageBuffer.byteLength > MAX_IMAGE_SIZE_BYTES) {
          throw new Error("Image exceeds maximum 10 MB size limit.");
        }
        if (!verifyImageMagicBytes(params.imageBuffer, params.imageMimeType)) {
          throw new Error("Invalid image signature detected during found-item intake validation.");
        }
      }
      const normalizedDescription = normalizeWhitespace(params.report.description);
      savedReport = {
        ...params.report,
        description: normalizedDescription,
      };
      await retraceRepo.saveFoundReport(savedReport);

      const analysis = analyzeAmbiguityAndMissing({
        itemName: savedReport.publicAttributes.itemName,
        brand: savedReport.publicAttributes.brand,
        primaryColor: savedReport.publicAttributes.primaryColor,
        description: normalizedDescription,
        hasPhoto: Boolean(savedReport.imageStoragePath || params.imageBuffer?.byteLength),
        distinctiveFeatures: savedReport.publicAttributes.distinctiveFeatures,
      });

      const output: IntakeAgentOutput = {
        kind: "found",
        reportId: savedReport.reportId,
        normalizedDescription,
        extractedObjectType: savedReport.publicAttributes.itemName,
        missingHelpfulFields: analysis.missingHelpfulFields,
        ambiguousDetails: analysis.ambiguousDetails,
        clarificationPrompts: analysis.clarificationPrompts,
        privateDataIsolated: true,
        privateClueLeakageBlocked: true,
      };

      return {
        output,
        status: "COMPLETED",
        nextWorkflowAction: "RUN_VISUAL_INTELLIGENCE",
        outputSummary: `Validated found ${savedReport.category} (${savedReport.reportId}); isolated private storage custody`,
        telemetryExtra: {
          category: savedReport.category,
          institutionId: savedReport.institutionId,
          privacyIsolatedStorageLocation: true,
          missingHelpfulFields: analysis.missingHelpfulFields,
        },
      };
    },
  });

  return { ...res, normalizedReport: savedReport };
}
