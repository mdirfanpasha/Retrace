import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";
import {
  createDemoFoundReport,
  createDemoLostReport,
  getDemoSandboxSnapshot,
  resetDemoSandbox,
} from "@/lib/demo/sandbox";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { checkRateLimit } from "@/lib/server/rate-limit";

const categoryEnum = z.enum(ITEM_CATEGORIES);

const sandboxActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("reset") }),
  z.object({
    action: z.literal("create_lost"),
    itemName: z.string().trim().min(2).max(100),
    category: categoryEnum,
    primaryColor: z.string().trim().min(2).max(40),
    secondaryColor: z.string().trim().max(40).optional(),
    description: z.string().trim().min(8).max(500),
    distinctiveFeatures: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
    locationLabel: z.string().trim().min(2).max(120),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
  z.object({
    action: z.literal("create_found"),
    itemName: z.string().trim().min(2).max(100),
    category: categoryEnum,
    primaryColor: z.string().trim().min(2).max(40),
    secondaryColor: z.string().trim().max(40).optional(),
    description: z.string().trim().min(8).max(500),
    distinctiveFeatures: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
    locationLabel: z.string().trim().min(2).max(120),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
]);

function getClientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = fwd ? fwd.split(",")[0]?.trim() : "local";
  return ip || "local";
}

/**
 * Isolated Public AI Evaluator Sandbox API.
 * Never reads or writes production Supabase tables, private_evidence, or real user accounts.
 */
export async function GET() {
  try {
    return NextResponse.json(getDemoSandboxSnapshot());
  } catch (err) {
    return handleApiError(err, "demo:sandbox:GET", "Failed to load demo sandbox snapshot.");
  }
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`demo-sandbox:${getClientKey(req)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Demo sandbox rate limit reached. Please wait a minute before trying again." },
      { status: 429 }
    );
  }

  try {
    const parsed = await parseValidatedJson(req, sandboxActionSchema);
    if ("response" in parsed) return parsed.response;

    const d = parsed.data;
    if (d.action === "reset") {
      return NextResponse.json(resetDemoSandbox());
    }

    if (d.action === "create_lost") {
      return NextResponse.json(
        createDemoLostReport({
          itemName: d.itemName,
          category: d.category,
          primaryColor: d.primaryColor,
          secondaryColor: d.secondaryColor,
          description: d.description,
          distinctiveFeatures: d.distinctiveFeatures,
          locationLabel: d.locationLabel,
          latitude: d.latitude,
          longitude: d.longitude,
        }),
        { status: 201 }
      );
    }

    return NextResponse.json(
      createDemoFoundReport({
        itemName: d.itemName,
        category: d.category,
        primaryColor: d.primaryColor,
        secondaryColor: d.secondaryColor,
        description: d.description,
        distinctiveFeatures: d.distinctiveFeatures,
        locationLabel: d.locationLabel,
        latitude: d.latitude,
        longitude: d.longitude,
      }),
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err, "demo:sandbox:POST", "Failed to execute demo sandbox action.");
  }
}
