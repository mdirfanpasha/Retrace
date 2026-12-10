"use client";

import Link from "next/link";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function GlobalErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12 text-[#334B46]">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-[#213D37]">
            <AlertTriangle className="h-5 w-5 text-amber-600" aria-hidden="true" />
            Something went wrong
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[#546D67]">
          <p>{error.message || "An unexpected error occurred while rendering this view."}</p>
          <div className="flex flex-wrap gap-2.5">
            <Button type="button" onClick={() => reset()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Try Again
            </Button>
            <Link href="/">
              <Button type="button" variant="secondary">
                Back to Home
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
