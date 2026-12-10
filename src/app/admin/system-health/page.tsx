"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { SupabaseConnectivityDiagnostic } from "@/components/supabase/connectivity-diagnostic";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/loading-state";

interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
  integrations: {
    supabaseConfigured: boolean;
    supabaseAdminConfigured: boolean;
    supabaseGoogleOAuthEnabled: boolean;
    geminiConfigured: boolean;
    geminiModel: string;
    geminiEmbeddingModel: string;
    vertexEmbeddingsEnabled: boolean;
    mapProvider: string;
    mapTileUrl: string;
    videoWorkerConfigured: boolean;
    videoWorkerReachable: boolean;
    videoIntelligenceEnabled: boolean;
    localTestFallbackEnabled: boolean;
    persistenceMode: string;
  };
}

export default function AdminSystemHealthPage() {
  const { data, isLoading } = useQuery<HealthResponse>({
    queryKey: ["system-health"],
    queryFn: async () => {
      const res = await fetch("/api/v1/health", { cache: "no-store" });
      return res.json();
    },
  });

  const rows = data
    ? [
        {
          name: "Supabase Auth, PostgreSQL (RLS) & Realtime",
          active: data.integrations.supabaseConfigured,
          detail: data.integrations.supabaseConfigured
            ? "NEXT_PUBLIC_SUPABASE_URL & publishable key configured; run diagnostic below to verify live RLS & Storage"
            : "Requires NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
        },
        {
          name: "Supabase Server Secret Key (Cross-User Matching & Audit)",
          active: data.integrations.supabaseAdminConfigured,
          detail: data.integrations.supabaseAdminConfigured
            ? "SUPABASE_SECRET_KEY active for privileged server orchestration"
            : `Persistence Mode: ${data.integrations.persistenceMode} (local JSON fallback disabled when Supabase active)`,
        },
        {
          name: `Gemini Multimodal API (${data.integrations.geminiModel})`,
          active: data.integrations.geminiConfigured,
          detail: data.integrations.geminiConfigured
            ? "Live API key configured"
            : "Degraded metadata extraction fallback active",
        },
        {
          name: `Visual Embeddings (${data.integrations.geminiEmbeddingModel})`,
          active: data.integrations.geminiConfigured || data.integrations.vertexEmbeddingsEnabled,
          detail: "Falls back to deterministic 64-D pixel-grid embeddings when image provided",
        },
        {
          name: `Interactive Mapping (${data.integrations.mapProvider})`,
          active: true,
          detail: `No API key required · Tiles: ${data.integrations.mapTileUrl}`,
        },
        {
          name: "FastAPI Video Worker",
          active: data.integrations.videoWorkerReachable,
          detail: data.integrations.videoWorkerConfigured
            ? data.integrations.videoWorkerReachable
              ? "Worker reachable"
              : "Configured URL unreachable"
            : "VIDEO_WORKER_URL unset",
        },
        {
          name: "Google Cloud Video Intelligence Adapter",
          active: data.integrations.videoIntelligenceEnabled,
          detail: "Optional object-tracking adapter",
        },
      ]
    : [];

  return (
    <AppShell
      requiredRoles={["ADMIN"]}
      title="System & Integration Health"
      subtitle="Live connectivity diagnostics across Supabase Auth, PostgreSQL, Storage, Gemini, and workers."
    >
      <div className="space-y-4">
        {isLoading || !data ? (
          <LoadingState label="Checking integrations…" cards={2} />
        ) : (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Activity className="h-5 w-5 text-emerald-700" aria-hidden="true" />
                  Core Web Service: {data.status.toUpperCase()}
                </CardTitle>
                <CardDescription>
                  Checked at {new Date(data.timestamp).toLocaleString()}
                </CardDescription>
              </CardHeader>
            </Card>

            <div className="grid gap-3">
              {rows.map((r) => (
                <Card key={r.name}>
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
                    <div>
                      <p className="font-semibold text-sm text-[#213D37]">{r.name}</p>
                      <p className="text-xs text-[#546D67]">{r.detail}</p>
                    </div>
                    <Badge variant={r.active ? "emerald" : "amber"}>
                      {r.active ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Active
                        </>
                      ) : (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          Degraded / Unconfigured
                        </>
                      )}
                    </Badge>
                  </CardContent>
                </Card>
              ))}
            </div>

            <SupabaseConnectivityDiagnostic />
          </>
        )}
      </div>
    </AppShell>
  );
}
