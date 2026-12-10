import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { handleApiError } from "@/lib/server/api-helpers";
import { retraceRepo } from "@/lib/server/repository";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    await ensureNovaCampusSeeded();
    const existing = await retraceRepo.getUser(auth.actor.uid);
    const now = new Date().toISOString();

    const profile = existing ?? {
      uid: auth.actor.uid,
      displayName: auth.actor.displayName,
      email: auth.actor.email,
      role: auth.actor.role,
      institutionId: auth.actor.institutionId,
      createdAt: now,
      updatedAt: now,
    };

    if (!existing && auth.actor.authMode === "supabase") {
      await retraceRepo.saveUser(profile);
    }

    return NextResponse.json({
      user: profile,
      authMode: auth.actor.authMode,
      databasePersistence: retraceRepo.hasAdminPrivileges()
        ? "supabase_admin"
        : auth.actor.authMode === "supabase"
          ? "supabase_rls_user"
          : "local_test_fallback",
    });
  } catch (err) {
    return handleApiError(err, "auth:session:GET", "Failed to initialize Supabase session.");
  }
}
