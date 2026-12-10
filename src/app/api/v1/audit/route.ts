import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  const logs = await retraceRepo.listAuditLogs(150);
  return NextResponse.json({ logs });
}
