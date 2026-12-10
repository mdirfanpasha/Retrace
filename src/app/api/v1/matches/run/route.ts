import { NextResponse, type NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/auth";
import { ensureNovaCampusSeeded } from "@/lib/server/demo-seed";
import { runMatchingForFoundReport, runMatchingForLostReport } from "@/lib/agents/orchestrator";
import { DEFAULT_MATCHING_WEIGHTS } from "@/lib/constants/categories";
import { handleApiError, parseValidatedJson } from "@/lib/server/api-helpers";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { retraceRepo } from "@/lib/server/repository";
import { runMatchSchema } from "@/lib/validation/schemas";

export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  try {
    await ensureNovaCampusSeeded();
    const [allMatches, allCases, allLost, allFound] = await Promise.all([
      retraceRepo.listMatches(200),
      retraceRepo.listCases(200),
      retraceRepo.listLostReports(100),
      retraceRepo.listFoundReports(100),
    ]);

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";
    const ownedCaseIds = new Set(
      allCases.filter((c) => c.ownerId === auth.actor.uid).map((c) => c.caseId)
    );

    const visibleMatches = isStaff
      ? allMatches
      : allMatches.filter((m) => ownedCaseIds.has(m.caseId));

    const lostMap = new Map(allLost.map((l) => [l.reportId, l]));
    const foundMap = new Map(allFound.map((f) => [f.reportId, f]));

    const enriched = visibleMatches.map((m) => {
      const lost = lostMap.get(m.lostReportId);
      const found = foundMap.get(m.foundReportId);
      return {
        ...m,
        lostSummary: lost
          ? {
              itemName: lost.publicAttributes.itemName,
              category: lost.category,
              primaryColor: lost.publicAttributes.primaryColor,
              secondaryColor: lost.publicAttributes.secondaryColor,
              lastSeenLabel: lost.lastSeenLocation.label,
              lastSeenTimestamp: lost.lastSeenTimestamp,
              thumbnailUrl: lost.thumbnailUrl,
            }
          : null,
        foundSummary: found
          ? {
              itemName: found.publicAttributes.itemName,
              category: found.category,
              primaryColor: found.publicAttributes.primaryColor,
              secondaryColor: found.publicAttributes.secondaryColor,
              distinctiveFeatures: found.publicAttributes.distinctiveFeatures,
              foundLocationLabel: found.foundLocation.label,
              foundTimestamp: found.foundTimestamp,
              thumbnailUrl: found.thumbnailUrl,
            }
          : null,
      };
    });

    return NextResponse.json({
      matches: enriched,
      weights: DEFAULT_MATCHING_WEIGHTS,
    });
  } catch (err) {
    return handleApiError(err, "matches:run:GET", "Failed to load matches.");
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req);
  if ("response" in auth) return auth.response;

  const rl = checkRateLimit(`match-run:${auth.actor.uid}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Rate limit exceeded for matching." }, { status: 429 });
  }

  try {
    const parsed = await parseValidatedJson(req, runMatchSchema);
    if ("response" in parsed) return parsed.response;

    const isStaff = auth.actor.role === "STAFF" || auth.actor.role === "ADMIN";

    if (parsed.data.lostReportId) {
      const lost = await retraceRepo.getLostReport(parsed.data.lostReportId);
      if (!lost) return NextResponse.json({ error: "Lost report not found." }, { status: 404 });
      if (lost.ownerId !== auth.actor.uid && !isStaff) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      const matches = await runMatchingForLostReport(lost, undefined, parsed.data.weights);
      return NextResponse.json({ matches });
    }

    if (parsed.data.foundReportId) {
      const found = await retraceRepo.getFoundReport(parsed.data.foundReportId);
      if (!found) return NextResponse.json({ error: "Found report not found." }, { status: 404 });
      if (found.finderId !== auth.actor.uid && !isStaff) {
        return NextResponse.json({ error: "Forbidden." }, { status: 403 });
      }
      const matches = await runMatchingForFoundReport(found, parsed.data.weights);
      return NextResponse.json({ matches });
    }

    return NextResponse.json({ error: "Provide lostReportId or foundReportId." }, { status: 400 });
  } catch (err) {
    return handleApiError(err, "matches:run:POST", "Failed to run candidate matching.");
  }
}
