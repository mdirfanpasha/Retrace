"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Institution } from "@/types/domain";

export default function AdminInstitutionPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [name, setName] = React.useState<string | null>(null);
  const [description, setDescription] = React.useState<string | null>(null);
  const [retentionDays, setRetentionDays] = React.useState<number | null>(null);
  const [maxAttempts, setMaxAttempts] = React.useState<number | null>(null);
  const [requireStaff, setRequireStaff] = React.useState<boolean | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);

  const { data } = useQuery<{ institution: Institution }>({
    queryKey: ["admin-inst", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/institution", { headers });
      return res.json();
    },
    enabled: Boolean(user),
  });

  const currentName = name ?? data?.institution?.name ?? "";
  const currentDescription = description ?? data?.institution?.description ?? "";
  const currentRetention = retentionDays ?? data?.institution?.settings.retentionDays ?? 30;
  const currentMaxAttempts =
    maxAttempts ?? data?.institution?.settings.maxVerificationAttempts ?? 3;
  const currentRequireStaff =
    requireStaff ?? data?.institution?.settings.requireStaffHandoverApproval ?? true;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const headers = await getAuthHeaders();
    const res = await fetch("/api/v1/admin/institution", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify({
        name: currentName,
        description: currentDescription,
        retentionDays: Number(currentRetention),
        maxVerificationAttempts: Number(currentMaxAttempts),
        requireStaffHandoverApproval: currentRequireStaff,
      }),
    });
    if (res.ok) {
      setMsg("Institution policy updated.");
      await qc.invalidateQueries({ queryKey: ["admin-inst"] });
    }
  }

  return (
    <AppShell
      requiredRoles={["ADMIN"]}
      title="Institution Configuration"
      subtitle="Campus governance, data retention, and verification attempt policies."
    >
      <div className="mx-auto max-w-3xl space-y-4">
        {msg && <Alert tone="success">{msg}</Alert>}
        <Card>
          <CardHeader>
            <CardTitle>Nova Campus Configuration</CardTitle>
            <CardDescription>
              Applies across all matching, camera retention, and recovery flows.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <Label htmlFor="instName">Institution Name</Label>
                <Input
                  id="instName"
                  value={currentName}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="instDesc">Description</Label>
                <Textarea
                  id="instDesc"
                  value={currentDescription}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="retDays">Footage Retention Policy (Days)</Label>
                  <Input
                    id="retDays"
                    type="number"
                    min={1}
                    max={365}
                    value={currentRetention}
                    onChange={(e) => setRetentionDays(Number(e.target.value))}
                  />
                </div>
                <div>
                  <Label htmlFor="maxAtt">Max Ownership Verification Attempts</Label>
                  <Input
                    id="maxAtt"
                    type="number"
                    min={1}
                    max={10}
                    value={currentMaxAttempts}
                    onChange={(e) => setMaxAttempts(Number(e.target.value))}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2.5 rounded-2xl bg-[#EAF7F4]/80 px-4 py-3 border border-white">
                <input
                  id="reqStaff"
                  type="checkbox"
                  checked={currentRequireStaff}
                  onChange={(e) => setRequireStaff(e.target.checked)}
                  className="h-4 w-4 accent-[#168B8D]"
                />
                <Label htmlFor="reqStaff" className="mb-0 text-xs font-medium text-[#213D37]">
                  Require authorised staff confirmation before final handover
                </Label>
              </div>
              <Button type="submit">Save Configuration</Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
