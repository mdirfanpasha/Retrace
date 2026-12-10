import crypto from "crypto";
import sharp from "sharp";
import { GoogleGenAI } from "@google/genai";
import { retraceRepo } from "@/lib/server/repository";
import { withTimeout } from "@/lib/utils";

export interface EmbeddingResult {
  vector: number[];
  modelIdentifier: string;
  embeddingVersion: string;
  status: "active" | "local_fallback" | "degraded";
  note: string;
}

export interface VisualEmbeddingProvider {
  readonly name: string;
  embedImage(imageBuffer: Buffer, mimeType: string, sha256?: string): Promise<EmbeddingResult>;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(
    0,
    Math.min(1, (dot / denom + 1) / 2 === 0.5 ? dot / denom : Math.max(0, dot / denom))
  );
}

/**
 * Google Multimodal Embedding Adapter using @google/genai models.embedContent
 */
export class GoogleMultimodalEmbeddingAdapter implements VisualEmbeddingProvider {
  readonly name = "google-multimodal-embedding";

  async embedImage(
    imageBuffer: Buffer,
    mimeType: string,
    sha256?: string
  ): Promise<EmbeddingResult> {
    const apiKey = process.env.GEMINI_API_KEY;
    const model = process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2";
    const hash = sha256 || crypto.createHash("sha256").update(imageBuffer).digest("hex");

    const cached = await retraceRepo.getCachedEmbedding(hash);
    if (cached && cached.modelIdentifier === model) {
      return {
        vector: cached.vector,
        modelIdentifier: cached.modelIdentifier,
        embeddingVersion: cached.embeddingVersion,
        status: "active",
        note: "Loaded cached Google multimodal image embedding.",
      };
    }

    if (!apiKey) {
      throw new Error("GEMINI_API_KEY not configured");
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await withTimeout(
      ai.models.embedContent({
        model,
        contents: [
          {
            inlineData: {
              mimeType,
              data: imageBuffer.toString("base64"),
            },
          },
        ],
      }),
      3_500,
      "Gemini multimodal embedding"
    );

    const values = response.embeddings?.[0]?.values;
    if (!values || values.length === 0) {
      throw new Error("Empty embedding returned from Google GenAI");
    }

    await retraceRepo.setCachedEmbedding(hash, {
      vector: values,
      modelIdentifier: model,
      embeddingVersion: "v1-google-multimodal",
      createdAt: new Date().toISOString(),
    });

    return {
      vector: values,
      modelIdentifier: model,
      embeddingVersion: "v1-google-multimodal",
      status: "active",
      note: `Generated real multimodal image embedding via ${model}.`,
    };
  }
}

/**
 * Local pixel-based visual embedding fallback using sharp (64-dim normalized RGB spatial grid).
 * Never substitutes text similarity; operates purely on decoded image pixels.
 */
export class LocalPixelHistogramEmbeddingAdapter implements VisualEmbeddingProvider {
  readonly name = "local-pixel-spatial-embedding";

  async embedImage(
    imageBuffer: Buffer,
    _mimeType: string,
    sha256?: string
  ): Promise<EmbeddingResult> {
    const hash = sha256 || crypto.createHash("sha256").update(imageBuffer).digest("hex");
    const cached = await retraceRepo.getCachedEmbedding(`local:${hash}`);
    if (cached && cached.embeddingVersion === "v2-local-pixel") {
      return {
        vector: cached.vector,
        modelIdentifier: cached.modelIdentifier,
        embeddingVersion: cached.embeddingVersion,
        status: "local_fallback",
        note: "Loaded cached local pixel-grid visual embedding.",
      };
    }

    const { data } = await sharp(imageBuffer)
      .resize(4, 4, { fit: "fill" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // 4x4 RGB grid (48 values) + 16 luminance/contrast histogram bins = 64 dimensions
    const rawVec: number[] = [];
    for (let i = 0; i < data.length; i++) {
      rawVec.push((data[i] ?? 0) / 255);
    }
    const { data: gray } = await sharp(imageBuffer)
      .resize(16, 16, { fit: "fill" })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const bins = new Array<number>(16).fill(0);
    for (let i = 0; i < gray.length; i++) {
      const pos = ((gray[i] ?? 0) / 255) * 15;
      const lo = Math.floor(pos);
      const hi = Math.min(15, lo + 1);
      const frac = pos - lo;
      bins[lo] = (bins[lo] ?? 0) + (1 - frac) / gray.length;
      bins[hi] = (bins[hi] ?? 0) + frac / gray.length;
    }
    rawVec.push(...bins);

    // L2 normalize
    const norm = Math.sqrt(rawVec.reduce((acc, v) => acc + v * v, 0)) || 1;
    const normalized = rawVec.map((v) => Number((v / norm).toFixed(6)));

    await retraceRepo.setCachedEmbedding(`local:${hash}`, {
      vector: normalized,
      modelIdentifier: "sharp-spatial-rgb-64d",
      embeddingVersion: "v2-local-pixel",
      createdAt: new Date().toISOString(),
    });

    return {
      vector: normalized,
      modelIdentifier: "sharp-spatial-rgb-64d",
      embeddingVersion: "v2-local-pixel",
      status: "local_fallback",
      note: "Google multimodal embeddings unconfigured; computed deterministic 64-D pixel-grid visual fallback.",
    };
  }
}

export async function generateVisualEmbedding(
  imageBuffer?: Buffer,
  mimeType = "image/webp",
  sha256?: string
): Promise<EmbeddingResult> {
  if (!imageBuffer || imageBuffer.byteLength === 0) {
    return {
      vector: [],
      modelIdentifier: "none",
      embeddingVersion: "degraded-no-image",
      status: "degraded",
      note: "No image provided; visual similarity is operating in degraded mode (not substituted with text similarity).",
    };
  }

  if (
    process.env.GEMINI_API_KEY &&
    (process.env.VERTEX_AI_EMBEDDINGS_ENABLED === "true" || process.env.GEMINI_EMBEDDING_MODEL)
  ) {
    try {
      const googleAdapter = new GoogleMultimodalEmbeddingAdapter();
      return await googleAdapter.embedImage(imageBuffer, mimeType, sha256);
    } catch {
      // Fall through cleanly to local pixel embedding fallback
    }
  }

  try {
    const localAdapter = new LocalPixelHistogramEmbeddingAdapter();
    return await localAdapter.embedImage(imageBuffer, mimeType, sha256);
  } catch {
    return {
      vector: [],
      modelIdentifier: "none",
      embeddingVersion: "degraded-error",
      status: "degraded",
      note: "Visual embedding generation failed; visual similarity is operating in degraded mode.",
    };
  }
}
