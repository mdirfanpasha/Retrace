import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { resetAndSeedNovaCampusDemo } from "@/lib/server/demo-seed";
import { checkRateLimit } from "@/lib/server/rate-limit";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`demo-reset:${auth.actor.uid}`, 5, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded for demo reset." }, { status: 429 });
  }

  try {
    const stats = await resetAndSeedNovaCampusDemo(auth.actor.uid);
    return NextResponse.json({
      ok: true,
      message: "Nova Campus demonstration data reset cleanly.",
      ...stats,
    });
  } catch (err) {
    return handleApiError(err, "demo:reset:POST", "Failed to reset demo dataset.");
  }
}
