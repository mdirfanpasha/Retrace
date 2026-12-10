"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { CameraRecord } from "@/types/domain";

export default function AdminCameraAccessPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();

  const { data } = useQuery<{ cameras: CameraRecord[] }>({
    queryKey: ["admin-cam-access", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/cameras", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function toggleAuth(cam: CameraRecord) {
    const headers = await getAuthHeaders();
    await fetch("/api/v1/cameras", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({ cameraId: cam.cameraId, authorized: !cam.authorized }),
    });
    await qc.invalidateQueries({ queryKey: ["admin-cam-access"] });
  }

  return (
    <AppShell
      requiredRoles={["ADMIN"]}
      title="Camera Access Configuration"
      subtitle="Authorize or suspend institutional camera feeds from investigation pipelines."
    >
      <div className="space-y-3">
        {(data?.cameras ?? []).map((cam) => (
          <Card key={cam.cameraId}>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
              <div>
                <p className="font-mono text-xs font-semibold text-[#087578]">{cam.cameraId}</p>
                <p className="text-sm font-semibold text-[#213D37]">{cam.cameraName}</p>
                <p className="text-xs text-[#546D67]">
                  {cam.locationLabel} · Retention: {cam.retentionPolicyDays} days
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant={cam.authorized ? "emerald" : "danger"}>
                  {cam.authorized ? "Authorised" : "Suspended"}
                </Badge>
                <Button variant="secondary" size="sm" onClick={() => void toggleAuth(cam)}>
                  {cam.authorized ? "Suspend Access" : "Authorize Camera"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </AppShell>
  );
}
