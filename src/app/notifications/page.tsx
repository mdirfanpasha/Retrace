"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { AppShell } from "@/components/layout/app-shell";
import { useAuth } from "@/components/providers/auth-provider";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadingState } from "@/components/ui/loading-state";
import { NotificationItemRow } from "@/components/ui/notification-item";
import { subscribeToUserNotifications } from "@/lib/supabase/realtime";
import type { NotificationItem } from "@/types/domain";

export default function NotificationsPage() {
  const { user, authMode, getAuthHeaders } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading, refetch } = useQuery<{ notifications: NotificationItem[] }>({
    queryKey: ["notifications", user?.uid],
    queryFn: async () => {
      const headers = await getAuthHeaders();
      const res = await fetch("/api/v1/notifications", { headers, cache: "no-store" });
      if (!res.ok) throw new Error("Failed to fetch notifications");
      return res.json();
    },
    enabled: Boolean(user),
  });

  React.useEffect(() => {
    if (authMode !== "supabase" || !user?.uid) return;
    return subscribeToUserNotifications(user.uid, () => {
      void refetch();
    });
  }, [authMode, user?.uid, refetch]);

  async function markRead(id: string) {
    const headers = await getAuthHeaders();
    await fetch(`/api/v1/notifications/${id}/read`, { method: "POST", headers });
    await qc.invalidateQueries({ queryKey: ["notifications", user?.uid] });
  }

  const notifications = data?.notifications ?? [];

  return (
    <AppShell
      title="Notifications"
      subtitle="Privacy-safe updates for candidate matches, ownership verification, and item collection."
    >
      <div className="mx-auto max-w-3xl space-y-3">
        {isLoading ? (
          <LoadingState label="Loading notifications…" cards={2} />
        ) : !notifications.length ? (
          <EmptyState
            icon={<Bell className="h-6 w-6" aria-hidden="true" />}
            title="All caught up"
            description="Notifications for new matches, verification checks, and recovery pickup times will appear here."
          />
        ) : (
          notifications.map((n) => (
            <NotificationItemRow
              key={n.notificationId}
              item={n}
              onMarkRead={(id) => void markRead(id)}
            />
          ))
        )}
      </div>
    </AppShell>
  );
}
