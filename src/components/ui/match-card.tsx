import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Image as ImageIcon,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatTimestamp } from "@/lib/utils";
import type { CandidateMatch } from "@/types/domain";

export interface MatchSummaryItem {
  itemName: string;
  category: string;
  lastSeenLabel?: string;
  lastSeenTimestamp?: string;
  foundLocationLabel?: string;
  foundTimestamp?: string;
  thumbnailUrl?: string;
}

export function MatchCard({
  match,
  lostSummary,
  foundSummary,
  showTechnicalDetails = false,
}: {
  match: CandidateMatch;
  lostSummary?: MatchSummaryItem | null;
  foundSummary?: MatchSummaryItem | null;
  showTechnicalDetails?: boolean;
}) {
  const friendlyHeadline = foundSummary?.foundLocationLabel
    ? `Your ${lostSummary?.category?.toLowerCase() || "item"} may match an item reported near ${foundSummary.foundLocationLabel}.`
    : `Potential match found for case ${match.caseId}.`;

  const badgeVariant =
    match.rankingLabel === "Strong Candidate"
      ? "emerald"
      : match.rankingLabel === "Plausible Candidate"
        ? "cyan"
        : match.rankingLabel === "Rejected"
          ? "danger"
          : "neutral";

  return (
    <Card className="hover:shadow-md transition-all">
      <CardContent className="p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={badgeVariant}>
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {match.rankingLabel}
              </Badge>
              <StatusBadge status={match.status} />
            </div>
            <h3 className="pt-1 text-lg font-semibold text-[#213D37]">{friendlyHeadline}</h3>
            <p className="text-xs text-[#546D67]">
              Case {match.caseId} · Found {match.foundReportId}
            </p>
          </div>

          <Link href={`/investigations/${match.caseId}`}>
            <Button size="sm">
              Review Match
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </Link>
        </div>

        {/* Visual Side-by-Side Comparison */}
        {(lostSummary || foundSummary) && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex items-center gap-3.5 rounded-2xl bg-white/80 p-3.5 border border-white">
              {lostSummary?.thumbnailUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={lostSummary.thumbnailUrl}
                  alt={lostSummary.itemName}
                  className="h-14 w-14 shrink-0 rounded-xl object-cover border border-[#168B8D]/15"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#D4EEEA] text-[#087578]">
                  <ImageIcon className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 text-xs">
                <p className="font-semibold text-[#087578]">Your Lost Item</p>
                <p className="truncate font-medium text-[#213D37]">
                  {lostSummary?.itemName || match.lostReportId}
                </p>
                {lostSummary?.lastSeenLabel && (
                  <p className="truncate text-[#546D67]">
                    {lostSummary.lastSeenLabel}
                    {lostSummary.lastSeenTimestamp
                      ? ` · ${formatTimestamp(lostSummary.lastSeenTimestamp)}`
                      : ""}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3.5 rounded-2xl bg-white/80 p-3.5 border border-white">
              {foundSummary?.thumbnailUrl ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={foundSummary.thumbnailUrl}
                  alt={foundSummary.itemName}
                  className="h-14 w-14 shrink-0 rounded-xl object-cover border border-emerald-200"
                />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                  <ImageIcon className="h-5 w-5" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 text-xs">
                <p className="font-semibold text-emerald-700">Found Item</p>
                <p className="truncate font-medium text-[#213D37]">
                  {foundSummary?.itemName || match.foundReportId}
                </p>
                {foundSummary?.foundLocationLabel && (
                  <p className="truncate text-[#546D67]">
                    {foundSummary.foundLocationLabel}
                    {foundSummary.foundTimestamp
                      ? ` · ${formatTimestamp(foundSummary.foundTimestamp)}`
                      : ""}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Simple Human Explanations */}
        <div className="grid gap-3 md:grid-cols-2 text-xs">
          <div className="rounded-2xl bg-emerald-50/75 border border-emerald-200/80 p-4 space-y-1.5">
            <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              Key Matching Characteristics
            </p>
            {match.supportingEvidence.map((ev, i) => (
              <p key={i} className="text-emerald-950/85">
                • {ev}
              </p>
            ))}
          </div>

          <div
            className={`rounded-2xl border p-4 space-y-1.5 ${
              match.contradictions.length > 0
                ? "bg-amber-50/85 border-amber-200"
                : "bg-white/70 border-white"
            }`}
          >
            <p className="font-semibold text-[#213D37] flex items-center gap-1.5">
              <AlertTriangle
                className={`h-4 w-4 ${match.contradictions.length > 0 ? "text-amber-700" : "text-[#657C76]"}`}
                aria-hidden="true"
              />
              Important Differences ({match.contradictions.length})
            </p>
            {match.contradictions.length === 0 ? (
              <p className="text-[#546D67]">
                No conflicting details detected. Ownership verification can confirm the match.
              </p>
            ) : (
              match.contradictions.map((c, i) => (
                <p key={i} className="text-amber-950">
                  • {c}
                </p>
              ))
            )}
          </div>
        </div>

        {/* Staff-only technical signal breakdown */}
        {showTechnicalDetails && (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 border-t border-[#168B8D]/10 pt-3 text-xs">
            {[
              { label: "Rank Score", val: `${match.rankingScore}/100` },
              { label: "Image", val: `${Math.round(match.signals.imageSimilarity * 100)}%` },
              {
                label: "Attributes",
                val: `${Math.round(match.signals.attributeAgreement * 100)}%`,
              },
              {
                label: "Description",
                val: `${Math.round(match.signals.descriptionSimilarity * 100)}%`,
              },
              {
                label: "Location",
                val: `${Math.round(match.signals.locationCompatibility * 100)}%`,
              },
              { label: "Time", val: `${Math.round(match.signals.timeCompatibility * 100)}%` },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-white/70 px-2.5 py-2">
                <p className="text-[11px] text-[#546D67]">{s.label}</p>
                <p className="font-mono font-semibold text-[#213D37]">{s.val}</p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
