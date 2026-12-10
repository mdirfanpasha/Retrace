"use client";

import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { LoadingState } from "@/components/ui/loading-state";
import { formatTimestamp } from "@/lib/utils";
import type { AuditLogEntry } from "@/types/domain";

export default function StaffAuditPage() {
  const { user, getAuthHeaders } = useAuth();

  const { data, isLoading } = useQuery<{ logs: AuditLogEntry[] }>({
    queryKey: ["staff-audit", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/audit", { headers, cache: "no-store" });
      return res.json();
    },
    enabled: Boolean(user),
  });

  return (
    <AppShell
      requiredRoles={["STAFF", "ADMIN"]}
      title="Audit History"
      subtitle="Immutable trail of sensitive actions, evidence access, approvals, and handovers."
    >
      <Card>
        <CardContent className="p-0 overflow-x-auto">
          {isLoading ? (
            <div className="p-6">
              <LoadingState label="Loading audit logs…" cards={2} />
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#168B8D]/15 bg-[#EAF7F4] text-[#546D67]">
                <tr>
                  <th className="p-3.5 font-semibold">Timestamp</th>
                  <th className="p-3.5 font-semibold">Actor</th>
                  <th className="p-3.5 font-semibold">Action</th>
                  <th className="p-3.5 font-semibold">Entity</th>
                  <th className="p-3.5 font-semibold">Result</th>
                  <th className="p-3.5 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#168B8D]/10">
                {(data?.logs ?? []).map((log) => (
                  <tr key={log.auditId} className="hover:bg-[#D4EEEA]/35 transition-colors">
                    <td className="p-3.5 whitespace-nowrap text-[#546D67]">
                      {formatTimestamp(log.timestamp)}
                    </td>
                    <td className="p-3.5 font-mono text-[#213D37]">
                      {log.actorId} ({log.actorRole})
                    </td>
                    <td className="p-3.5 font-semibold text-[#213D37]">{log.action}</td>
                    <td className="p-3.5 font-mono text-[#087578]">
                      {log.entityType}:{log.entityId}
                    </td>
                    <td className="p-3.5">
                      <Badge variant={log.result === "SUCCESS" ? "emerald" : "danger"}>
                        {log.result}
                      </Badge>
                    </td>
                    <td className="p-3.5 text-[#546D67]">{log.details || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </AppShell>
  );
}
