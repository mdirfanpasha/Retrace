"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabasePublishableKey, getSupabaseUrl, isSupabaseClientConfigured } from "@/lib/env";

let cachedBrowserClient: SupabaseClient<Database> | null = null;

export function getSupabaseBrowserClient(): SupabaseClient<Database> | null {
  if (typeof window === "undefined") return null;
  if (!isSupabaseClientConfigured()) return null;
  if (cachedBrowserClient) return cachedBrowserClient;

  cachedBrowserClient = createBrowserClient<Database>(
    getSupabaseUrl()!,
    getSupabasePublishableKey()!
  );
  return cachedBrowserClient;
}

export function resetBrowserClientForTests(): void {
  cachedBrowserClient = null;
}
