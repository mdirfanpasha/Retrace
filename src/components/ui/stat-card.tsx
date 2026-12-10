import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = "teal",
  className,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: React.ReactNode;
  tone?: "teal" | "emerald" | "indigo" | "amber";
  className?: string;
}) {
  const iconBg = {
    teal: "bg-[#D4EEEA] text-[#087578]",
    emerald: "bg-emerald-100 text-emerald-700",
    indigo: "bg-indigo-100 text-indigo-700",
    amber: "bg-amber-100 text-amber-700",
  }[tone];

  return (
    <Card className={cn("hover:shadow-md transition-all", className)}>
      <CardContent className="flex items-center justify-between gap-4 p-5">
        <div>
          <p className="text-xs font-medium text-[#546D67]">{label}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-[#213D37]">{value}</p>
          {hint && <p className="mt-0.5 text-xs text-[#657C76]">{hint}</p>}
        </div>
        {icon && (
          <div
            className={cn(
              "flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl",
              iconBg
            )}
          >
            {icon}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
