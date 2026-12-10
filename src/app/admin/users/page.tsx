"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import type { UserProfile, UserRole } from "@/types/domain";

export default function AdminUsersPage() {
  const { user, getAuthHeaders } = useAuth();
  const qc = useQueryClient();
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  const { data } = useQuery<{ users: UserProfile[] }>({
    queryKey: ["admin-users", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/users", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Forbidden");
      return res.json();
    },
    enabled: Boolean(user),
  });

  async function updateRole(uid: string, role: UserRole) {
    setMsg(null);
    setErr(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ uid, role }),
      });
      if (!res.ok) throw new Error("Role assignment failed");
      setMsg(`Updated role for ${uid} to ${role} (audit logged).`);
      await qc.invalidateQueries({ queryKey: ["admin-users"] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <AppShell
      requiredRoles={["ADMIN"]}
      title="User & Role Management"
      subtitle="Administrator-controlled role assignment across Supabase profiles and server app_metadata."
    >
      <div className="space-y-4">
        {msg && <Alert tone="success">{msg}</Alert>}
        {err && <Alert tone="danger">{err}</Alert>}

        <div className="space-y-3">
          {(data?.users ?? []).map((u) => (
            <Card key={u.uid}>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div>
                  <p className="font-semibold text-[#213D37]">{u.displayName}</p>
                  <p className="text-xs text-[#546D67]">
                    {u.email} · <span className="font-mono">{u.uid}</span>
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge
                    variant={
                      u.role === "ADMIN" ? "violet" : u.role === "STAFF" ? "cyan" : "neutral"
                    }
                  >
                    {u.role}
                  </Badge>
                  <Select
                    aria-label={`Role for ${u.displayName}`}
                    value={u.role}
                    className="w-32"
                    onChange={(e) => void updateRole(u.uid, e.target.value as UserRole)}
                  >
                    <option value="USER">USER</option>
                    <option value="STAFF">STAFF</option>
                    <option value="ADMIN">ADMIN</option>
                  </Select>
                  <Button variant="ghost" size="sm" onClick={() => void updateRole(u.uid, u.role)}>
                    Sync
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
