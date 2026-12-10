import {
  CheckCircle2,
  Clock,
  ShieldAlert,
  Sparkles,
  XCircle,
  Archive,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CASE_STATUS_META } from "@/lib/constants/categories";
import type { CaseStatus } from "@/types/domain";

const STATUS_ICONS: Record<CaseStatus, typeof Clock> = {
  PENDING: Clock,
  POTENTIAL_MATCH: Sparkles,
  VERIFICATION_REQUIRED: ShieldAlert,
  VERIFIED: ShieldCheck,
  REJECTED: XCircle,
  RECOVERED: CheckCircle2,
  CLOSED: Archive,
};

export function StatusBadge({ status }: { status: CaseStatus }) {
  const meta = CASE_STATUS_META[status];
  const Icon = STATUS_ICONS[status];
  return (
    <Badge variant={meta.tone} title={meta.description}>
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{meta.label}</span>
    </Badge>
  );
}
