import sharp from "sharp";
import { z } from "zod";
import { extractVisualFingerprint } from "@/lib/ai/visual-fingerprint";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";
import { verifyImageMagicBytes } from "@/lib/server/storage";
import { runBoundedAgentStep, type AgentExecutionResult } from "@/agents/shared/contracts";
import type { ItemCategory, PublicItemAttributes, VisualFingerprint } from "@/types/domain";

const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);

const visualAgentInputSchema = z.object({
  caseId: z.string().min(3),
  reportId: z.string().min(3),
  category: z.enum(ITEM_CATEGORIES),
  description: z.string().min(3),
  hasImageBuffer: z.boolean(),
  imageMimeType: z.string().optional(),
  imageSha256: z.string().optional(),
  skipTelemetry: z.boolean().optional(),
});

const visualAgentOutputSchema = z.object({
  category: z.string(),
  objectType: z.string(),
  primaryColor: z.string(),
  secondaryColor: z.string(),
  brand: z.string(),
  model: z.string(),
  shape: z.string(),
  material: z.string(),
  visibleFeatures: z.array(z.string()),
  accessories: z.array(z.string()),
  visibleDamage: z.array(z.string()),
  imageQuality: z.enum(["high", "medium", "low", "missing"]),
  uncertainAttributes: z.array(z.string()),
  embeddingStatus: z.enum(["active", "local_fallback", "degraded"]),
  embeddingDimensions: z.number().int().min(0),
  processingStatus: z.enum(["COMPLETED", "DEGRADED", "FAILED", "PENDING"]),
  modelIdentifier: z.string(),
  sourceNotes: z.array(z.string()),
});

export type VisualIntelligenceAgentOutput = z.infer<typeof visualAgentOutputSchema>;

export async function runVisualIntelligenceAgent(params: {
  caseId: string;
  reportId: string;
  category: ItemCategory;
  description: string;
  publicAttributes: PublicItemAttributes;
  imageBuffer?: Buffer;
  imageMimeType?: string;
  imageSha256?: string;
  skipTelemetry?: boolean;
}): Promise<
  AgentExecutionResult<VisualIntelligenceAgentOutput> & {
    fingerprint?: VisualFingerprint;
  }
> {
  let extractedFingerprint: VisualFingerprint | undefined;

  const res = await runBoundedAgentStep({
    agentName: "AGENT_2_VISUAL_INTELLIGENCE",
    operation: "extract_visual_fingerprint",
    caseId: params.caseId,
    inputReference: params.reportId,
    inputSchema: visualAgentInputSchema,
    outputSchema: visualAgentOutputSchema,
    skipTelemetry: params.skipTelemetry,
    maxTransientRetries: 0, // visual-fingerprint already manages bounded retries/timeouts
    rawInput: {
      caseId: params.caseId,
      reportId: params.reportId,
      category: params.category,
      description: params.description,
      hasImageBuffer: Boolean(params.imageBuffer && params.imageBuffer.byteLength > 0),
      imageMimeType: params.imageMimeType,
      imageSha256: params.imageSha256,
      skipTelemetry: params.skipTelemetry,
    },
    summarizeInput: (inp) =>
      `Visual analysis for ${inp.category} (${inp.reportId}) · image=${inp.hasImageBuffer ? "attached" : "none"}`,
    execute: async () => {
      if (params.imageBuffer && params.imageBuffer.byteLength > 0) {
        if (!params.imageMimeType || !ALLOWED_IMAGE_MIMES.has(params.imageMimeType)) {
          throw new Error("Unsupported image format for visual intelligence extraction.");
        }
        if (!verifyImageMagicBytes(params.imageBuffer, params.imageMimeType)) {
          throw new Error(
            "Corrupt or spoofed image file signature rejected before visual analysis."
          );
        }
        try {
          await sharp(params.imageBuffer).metadata();
        } catch {
          throw new Error("Unable to decode uploaded image bytes.");
        }
      }
      const fp = await extractVisualFingerprint({
        category: params.category,
        description: params.description,
        publicAttributes: params.publicAttributes,
        imageBuffer: params.imageBuffer,
        imageMimeType: params.imageMimeType,
        imageSha256: params.imageSha256,
      });
      extractedFingerprint = fp;

      const output: VisualIntelligenceAgentOutput = {
        category: fp.category,
        objectType: fp.objectType || params.publicAttributes.itemName,
        primaryColor: fp.primaryColor,
        secondaryColor: fp.secondaryColor,
        brand: fp.brand,
        model: fp.model,
        shape: fp.shape,
        material: fp.material || "unknown",
        visibleFeatures: fp.visibleFeatures,
        accessories: fp.accessories,
        visibleDamage: fp.visibleDamage ?? [],
        imageQuality: fp.imageQuality ?? "missing",
        uncertainAttributes: fp.uncertainAttributes,
        embeddingStatus: fp.embeddingStatus,
        embeddingDimensions: fp.embeddingVector?.length ?? 0,
        processingStatus: fp.processingStatus,
        modelIdentifier: fp.modelIdentifier,
        sourceNotes: fp.sourceNotes,
      };

      return {
        output,
        status: "COMPLETED",
        nextWorkflowAction: "RUN_CANDIDATE_MATCHING",
        outputSummary: `${fp.modelIdentifier} extracted ${fp.primaryColor} ${output.objectType} (quality=${output.imageQuality}, embedding=${fp.embeddingStatus})`,
        telemetryExtra: {
          modelIdentifier: fp.modelIdentifier,
          embeddingStatus: fp.embeddingStatus,
          imageQuality: output.imageQuality,
          uncertainAttributes: fp.uncertainAttributes,
          processingStatus: fp.processingStatus,
        },
      };
    },
  });

  return { ...res, fingerprint: extractedFingerprint };
}
