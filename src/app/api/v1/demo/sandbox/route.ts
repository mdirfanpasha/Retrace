import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ITEM_CATEGORIES } from "@/lib/constants/categories";
import {
  createDemoFoundReport,
  createDemoLostReport,
  getDemoSandboxSnapshot,
  resetDemoSandbox,
} from "@/lib/demo/sandbox";
import { checkRateLimit } from "@/lib/server/rate-limit";

const categoryEnum = z.enum(ITEM_CATEGORIES as unknown as [string, ...string[]]);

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
  return NextResponse.json(getDemoSandboxSnapshot());
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`demo-sandbox:${getClientKey(req)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Demo sandbox rate limit reached. Please wait a minute before trying again." },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = sandboxActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid demo sandbox input.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.action === "reset") {
    return NextResponse.json(resetDemoSandbox());
  }

  if (d.action === "create_lost") {
    return NextResponse.json(
      createDemoLostReport({
        itemName: d.itemName,
        category: d.category as never,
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
      category: d.category as never,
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
