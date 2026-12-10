import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <Card className="border-dashed border-[#168B8D]/25 bg-white/60">
      <CardContent className="flex flex-col items-center justify-center p-10 text-center">
        {icon && (
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D4EEEA] text-[#087578]">
            {icon}
          </div>
        )}
        <p className="text-base font-semibold text-[#213D37]">{title}</p>
        <p className="mt-1 max-w-md text-sm text-[#546D67]">{description}</p>
        {action && <div className="mt-5">{action}</div>}
      </CardContent>
    </Card>
  );
}
