import { NextResponse } from "next/server";
import { getServerIntegrationStatus } from "@/lib/env";

export async function GET() {
  const status = getServerIntegrationStatus();
  let videoWorkerReachable = false;
  let videoWorkerDetails: Record<string, unknown> | null = null;

  if (process.env.VIDEO_WORKER_URL) {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${process.env.VIDEO_WORKER_URL.replace(/\/$/, "")}/health`, {
        signal: controller.signal,
        cache: "no-store",
      });
      clearTimeout(t);
      if (res.ok) {
        videoWorkerReachable = true;
        videoWorkerDetails = (await res.json()) as Record<string, unknown>;
      }
    } catch {
      videoWorkerReachable = false;
    }
  }

  return NextResponse.json({
    status: "ok",
    service: "retrace-web",
    timestamp: new Date().toISOString(),
    integrations: {
      ...status,
      videoWorkerReachable,
      videoWorkerDetails,
    },
  });
}
