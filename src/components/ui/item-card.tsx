import Link from "next/link";
import { ArrowRight, Package } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { formatTimestamp } from "@/lib/utils";
import type { CaseStatus } from "@/types/domain";

export function ItemCard({
  idLabel,
  title,
  category,
  location,
  timestamp,
  description,
  status,
  thumbnailUrl,
  href,
  actionLabel = "View Details",
  extraNote,
}: {
  idLabel: string;
  title: string;
  category: string;
  location: string;
  timestamp: string;
  description: string;
  status: CaseStatus;
  thumbnailUrl?: string;
  href?: string;
  actionLabel?: string;
  extraNote?: string;
}) {
  return (
    <Card className="hover:-translate-y-0.5 hover:shadow-md transition-all">
      <CardContent className="p-5 space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0">
            {thumbnailUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={thumbnailUrl}
                alt={title}
                className="h-14 w-14 shrink-0 rounded-2xl border border-white object-cover shadow-xs"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#D4EEEA] text-[#087578]">
                <Package className="h-6 w-6" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold text-[#087578]">{idLabel}</p>
              <h3 className="truncate text-base font-semibold text-[#213D37]">{title}</h3>
              <p className="truncate text-xs text-[#546D67]">
                {category} · {location}
              </p>
            </div>
          </div>
          <StatusBadge status={status} />
        </div>

        <p className="line-clamp-2 text-xs leading-relaxed text-[#334B46]">{description}</p>

        {extraNote && (
          <p className="rounded-xl bg-[#D4EEEA]/50 px-3 py-1.5 text-xs text-[#213D37]">
            {extraNote}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[#168B8D]/10 pt-3 text-xs text-[#546D67]">
          <span>{formatTimestamp(timestamp)}</span>
          {href && (
            <Link href={href}>
              <Button variant="outline" size="sm">
                {actionLabel}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
