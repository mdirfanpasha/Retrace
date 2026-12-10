"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, Plus } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CameraRecord } from "@/types/domain";

export default function StaffCamerasPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = React.useState("");
  const [locationLabel, setLocationLabel] = React.useState("");
  const [lat, setLat] = React.useState("37.4283");
  const [lng, setLng] = React.useState("-122.1680");
  const [coverage, setCoverage] = React.useState("");
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  const { data } = useQuery<{ cameras: CameraRecord[] }>({
    queryKey: ["staff-cameras", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/cameras", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function registerCamera(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/cameras", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({
          cameraName: name,
          locationLabel,
          latitude: Number(lat),
          longitude: Number(lng),
          coverageDescription: coverage,
          authorized: true,
          retentionPolicyDays: 30,
        }),
      });
      if (!res.ok) throw new Error("Failed to register camera");
      setMsg("Authorised camera added to institutional registry.");
      setName("");
      setLocationLabel("");
      setCoverage("");
      await qc.invalidateQueries({ queryKey: ["staff-cameras"] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Registration failed");
    }
  }

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Camera Registry"
      subtitle="Authorised institutional cameras and spatial coverage zones."
    >
      <div className="space-y-6">
        {msg && <Alert tone="success">{msg}</Alert>}
        {err && <Alert tone="danger">{err}</Alert>}

        <Card>
          <CardHeader>
            <CardTitle>Register Authorised Camera</CardTitle>
            <CardDescription>
              Only explicitly registered cameras can receive footage uploads.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={registerCamera} className="grid gap-3.5 sm:grid-cols-2">
              <div>
                <Label htmlFor="camName">Camera Name</Label>
                <Input
                  id="camName"
                  required
                  placeholder="Camera F — Science Quad"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="camLoc">Registered Location</Label>
                <Input
                  id="camLoc"
                  required
                  placeholder="Science Building South Entrance"
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="camLat">Latitude</Label>
                <Input
                  id="camLat"
                  type="number"
                  step="0.000001"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="camLng">Longitude</Label>
                <Input
                  id="camLng"
                  type="number"
                  step="0.000001"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="camCov">Coverage Description</Label>
                <Input
                  id="camCov"
                  required
                  placeholder="Entry walkway and bicycle stands"
                  value={coverage}
                  onChange={(e) => setCoverage(e.target.value)}
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" size="sm">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Register Camera
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <div className="grid gap-4 md:grid-cols-2">
          {(data?.cameras ?? []).map((c) => (
            <Card key={c.cameraId}>
              <CardHeader className="flex flex-row items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-xs font-semibold text-[#087578]">{c.cameraId}</p>
                  <CardTitle className="mt-1 flex items-center gap-2 text-base">
                    <Camera className="h-4 w-4 text-[#087578]" aria-hidden="true" />
                    {c.cameraName}
                  </CardTitle>
                  <CardDescription>{c.locationLabel}</CardDescription>
                </div>
                <Badge variant={c.authorized ? "emerald" : "danger"}>
                  {c.authorized ? "Authorised" : "Disabled"}
                </Badge>
              </CardHeader>
              <CardContent className="text-xs text-[#546D67] space-y-1">
                <p>{c.coverageDescription}</p>
                <p className="font-mono text-[#657C76]">
                  {c.latitude.toFixed(5)}, {c.longitude.toFixed(5)} · Retention:{" "}
                  {c.retentionPolicyDays}d
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
