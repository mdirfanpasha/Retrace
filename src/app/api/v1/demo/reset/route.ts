import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { resetAndSeedNovaCampusDemo } from "@/lib/server/demo-seed";

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const stats = await resetAndSeedNovaCampusDemo(auth.actor.uid);
  return NextResponse.json({
    ok: true,
    message: "Nova Campus demonstration data reset cleanly.",
    ...stats,
  });
}
