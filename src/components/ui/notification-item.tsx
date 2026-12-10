import Link from "next/link";
import { Bell, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatTimestamp } from "@/lib/utils";
import type { NotificationItem } from "@/types/domain";

export function NotificationItemRow({
  item,
  onMarkRead,
}: {
  item: NotificationItem;
  onMarkRead?: (id: string) => void;
}) {
  return (
    <Card className={item.read ? "opacity-80" : "ring-1 ring-[#168B8D]/30"}>
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${
              item.read ? "bg-white text-[#657C76]" : "bg-[#D4EEEA] text-[#087578]"
            }`}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={item.read ? "neutral" : "cyan"}>
                {item.type.replaceAll("_", " ")}
              </Badge>
              <span className="font-mono text-xs text-[#546D67]">{item.caseId}</span>
            </div>
            <p className="text-sm font-medium text-[#213D37]">{item.message}</p>
            <p className="text-xs text-[#657C76]">{formatTimestamp(item.createdAt)}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link href={`/investigations/${item.caseId}`}>
            <Button variant="outline" size="sm">
              View Case
            </Button>
          </Link>
          {!item.read && onMarkRead && (
            <Button variant="ghost" size="sm" onClick={() => onMarkRead(item.notificationId)}>
              <Check className="h-4 w-4" aria-hidden="true" />
              Mark Read
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
