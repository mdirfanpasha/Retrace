import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError, parsePaginationLimit } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["STAFF", "ADMIN"]);
  if ("response" in auth) return auth.response;

  try {
    const limit = parsePaginationLimit(req, 150, 250);
    const logs = await retraceRepo.listAuditLogs(limit);
    return NextResponse.json({ logs });
  } catch (err) {
    return handleApiError(err, "audit:GET", "Failed to load audit logs.");
  }
}
