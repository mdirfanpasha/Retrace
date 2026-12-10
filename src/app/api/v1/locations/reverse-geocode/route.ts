import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";

const reverseGeocodeRequestSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  consentGranted: z.literal(true),
});

/**
 * Privacy-respecting, rate-limited reverse geocoding proxy.
 * - Requires authenticated session + explicit user consent flag.
 * - Never performs autocomplete or bulk requests.
 * - Returns `{ available: false }` cleanly when no external provider URL is configured.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  // Strict per-user rate limit (max 6 lookups per minute)
  const rl = checkRateLimit(`reverse-geocode:${auth.actor.uid}`, 6, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { available: false, error: "Reverse geocoding rate limit exceeded. Please wait briefly." },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = reverseGeocodeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { available: false, error: "Invalid coordinates or missing consent." },
      { status: 400 }
    );
  }

  const providerUrl = process.env.REVERSE_GEOCODE_PROVIDER_URL?.trim();
  if (!providerUrl || process.env.REVERSE_GEOCODE_ENABLED !== "true") {
    return NextResponse.json({
      available: false,
      label: null,
      isApproximate: true,
    });
  }

  try {
    const target = new URL(providerUrl);
    target.searchParams.set("lat", parsed.data.latitude.toFixed(5));
    target.searchParams.set("lon", parsed.data.longitude.toFixed(5));
    target.searchParams.set("format", "jsonv2");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(target.toString(), {
      headers: {
        "User-Agent": "RETRACE-Campus-Recovery/1.0 (privacy-safe-single-lookup)",
        Accept: "application/json",
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (!res.ok) {
      return NextResponse.json({ available: false, label: null, isApproximate: true });
    }

    const payload = (await res.json()) as {
      name?: string;
      display_name?: string;
      address?: {
        building?: string;
        road?: string;
        neighbourhood?: string;
        suburb?: string;
        city?: string;
      };
    };

    const parts = [
      payload.name || payload.address?.building,
      payload.address?.road,
      payload.address?.neighbourhood || payload.address?.suburb || payload.address?.city,
    ].filter((p): p is string => Boolean(p && p.trim().length > 0));

    const label =
      parts.length > 0
        ? parts.slice(0, 2).join(", ")
        : payload.display_name?.split(",").slice(0, 2).join(",").trim() || null;

    if (!label) {
      return NextResponse.json({ available: false, label: null, isApproximate: true });
    }

    return NextResponse.json({
      available: true,
      label,
      isApproximate: false,
    });
  } catch {
    return NextResponse.json({ available: false, label: null, isApproximate: true });
  }
}
