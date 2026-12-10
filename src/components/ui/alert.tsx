import * as React from "react";
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
}

export function Alert({ tone = "info", title, children, className, ...props }: AlertProps) {
  const styles = {
    info: "border-[#168B8D]/25 bg-[#D4EEEA]/75 text-[#213D37]",
    success: "border-emerald-200 bg-emerald-50/90 text-emerald-950",
    warning: "border-amber-200 bg-amber-50/90 text-amber-950",
    danger: "border-rose-200 bg-rose-50/90 text-rose-950",
  }[tone];

  const iconStyles = {
    info: "text-[#087578]",
    success: "text-emerald-700",
    warning: "text-amber-700",
    danger: "text-rose-700",
  }[tone];

  const Icon = {
    info: Info,
    success: CheckCircle2,
    warning: AlertTriangle,
    danger: AlertCircle,
  }[tone];

  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-2xl border p-4 text-sm shadow-xs", styles, className)}
      {...props}
    >
      <Icon className={cn("h-5 w-5 shrink-0 mt-0.5", iconStyles)} aria-hidden="true" />
      <div className="space-y-1 flex-1 min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div className="text-xs leading-relaxed opacity-90">{children}</div>
      </div>
    </div>
  );
}
