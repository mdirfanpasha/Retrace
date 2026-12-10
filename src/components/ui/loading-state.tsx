import { Card, CardContent } from "@/components/ui/card";

export function LoadingState({
  label = "Loading…",
  cards = 2,
}: {
  label?: string;
  cards?: number;
}) {
  return (
    <div className="space-y-4" role="status" aria-live="polite" aria-label={label}>
      <div className="grid gap-4 sm:grid-cols-2">
        {Array.from({ length: cards }).map((_, idx) => (
          <Card key={idx} className="overflow-hidden">
            <CardContent className="p-6 space-y-3 animate-pulse">
              <div className="h-3 w-24 rounded-full bg-[#D4EEEA]" />
              <div className="h-5 w-48 rounded-full bg-[#D4EEEA]/80" />
              <div className="h-3 w-full rounded-full bg-slate-200/70" />
              <div className="h-3 w-2/3 rounded-full bg-slate-200/60" />
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="text-xs text-[#546D67]">{label}</p>
    </div>
  );
}
