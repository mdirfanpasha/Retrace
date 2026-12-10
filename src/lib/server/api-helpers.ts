import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { SupabasePersistenceError } from "@/lib/server/errors";

export interface UploadedImageMeta {
  storagePath: string;
  imageUrl: string;
  thumbnailUrl: string;
  sha256: string;
}

/**
 * Normalizes server errors into safe, consistent JSON API responses without leaking
 * stack traces, database credentials, or sensitive server internals.
 */
export function handleApiError(err: unknown, context: string, fallbackMessage: string) {
  if (err instanceof SupabasePersistenceError) {
    console.error(`[api:${context}] SupabasePersistenceError(${err.code}): ${err.message}`);
    return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
  }

  const diagMsg = err instanceof Error ? err.message : fallbackMessage;
  console.error(`[api:${context}] UnexpectedError: ${diagMsg}`);
  return NextResponse.json({ error: fallbackMessage }, { status: 500 });
}

export function parsePaginationLimit(req: NextRequest, defaultLimit = 50, maxLimit = 100): number {
  const raw = Number(req.nextUrl.searchParams.get("limit") || String(defaultLimit));
  if (!Number.isFinite(raw)) return defaultLimit;
  return Math.min(maxLimit, Math.max(1, Math.floor(raw)));
}

export async function parseValidatedJson<Schema extends z.ZodTypeAny>(
  req: NextRequest,
  schema: Schema
): Promise<{ data: z.output<Schema> } | { response: NextResponse }> {
  const raw = await req.json().catch(() => null);
  if (!raw || typeof raw !== "object") {
    return {
      response: NextResponse.json(
        { error: "Malformed or missing JSON request body." },
        { status: 400 }
      ),
    };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      response: NextResponse.json(
        { error: "Validation failed", details: parsed.error.flatten() },
        { status: 400 }
      ),
    };
  }
  return { data: parsed.data as z.output<Schema> };
}
