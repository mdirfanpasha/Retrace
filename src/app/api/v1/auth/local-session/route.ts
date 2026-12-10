import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { issueLocalEvalToken } from "@/lib/server/auth";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { checkRateLimit } from "@/lib/server/rate-limit";

const bodySchema = z.object({
  personaId: z.enum(["user-student-1", "user-finder-1", "staff-nova-1", "admin-nova-1"]),
});

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(
    `local-auth:${req.headers.get("x-forwarded-for") || "local"}`,
    30,
    60_000
  );
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
  }

  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid evaluation persona ID." }, { status: 400 });
    }

    await ensureNovaCampusSeeded();
    const issued = issueLocalEvalToken(parsed.data.personaId);
    if (!issued) {
      return NextResponse.json(
        { error: "Local evaluation mode is disabled on this server." },
        { status: 403 }
      );
    }

    return NextResponse.json(issued);
  } catch {
    return NextResponse.json({ error: "Malformed request body." }, { status: 400 });
  }
}
