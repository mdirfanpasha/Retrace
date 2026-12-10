"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Targeted Supabase Realtime subscriptions scoped strictly to the signed-in user or case.
 * Cleans up WebSocket channels via removeChannel on component unmount.
 */
export function subscribeToUserNotifications(userId: string, onEvent: () => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel(`retrace:notifications:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${userId}`,
      },
      () => onEvent()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function subscribeToUserLostReports(userId: string, onEvent: () => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel(`retrace:lost_reports:${userId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "lost_reports",
        filter: `user_id=eq.${userId}`,
      },
      () => onEvent()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function subscribeToUserFoundReports(finderId: string, onEvent: () => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel(`retrace:found_reports:${finderId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "found_reports",
        filter: `finder_id=eq.${finderId}`,
      },
      () => onEvent()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function subscribeToUserCases(ownerId: string, onEvent: () => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel(`retrace:cases:${ownerId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "cases",
        filter: `owner_id=eq.${ownerId}`,
      },
      () => onEvent()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function subscribeToCaseDetails(caseUuid: string, onEvent: () => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel(`retrace:case:${caseUuid}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "cases",
        filter: `id=eq.${caseUuid}`,
      },
      () => onEvent()
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "candidate_matches",
        filter: `case_id=eq.${caseUuid}`,
      },
      () => onEvent()
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "investigations",
        filter: `case_id=eq.${caseUuid}`,
      },
      () => onEvent()
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "recovery_records",
        filter: `case_id=eq.${caseUuid}`,
      },
      () => onEvent()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export function subscribeToAgentRuns(onEvent: () => void): () => void {
  const supabase = getSupabaseBrowserClient();
  if (!supabase) return () => undefined;

  const channel = supabase
    .channel("retrace:agent_runs:staff")
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "agent_runs",
      },
      () => onEvent()
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
