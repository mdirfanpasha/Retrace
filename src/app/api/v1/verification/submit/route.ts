import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { evaluateOwnershipAnswers } from "@/lib/agents/orchestrator";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { submitVerificationSchema } from "@/lib/validation/schemas";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`ver-submit:${auth.actor.uid}`, 10, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Verification submission rate limit exceeded." },
      { status: 429 }
    );
  }

  const body = await req.json();
  const parsed = submitVerificationSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid verification answers payload." }, { status: 400 });
  }

  try {
    const updated = await evaluateOwnershipAnswers({
      verificationId: parsed.data.verificationId,
      claimantId: auth.actor.uid,
      answers: parsed.data.answers,
    });
    return NextResponse.json({ verification: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Verification evaluation failed.";
    const status = msg.includes("Forbidden") ? 403 : msg.includes("not found") ? 404 : 400;
    return NextResponse.json({ error: msg }, { status });
  }
}
