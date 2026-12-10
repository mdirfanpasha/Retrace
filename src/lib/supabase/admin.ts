import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabaseUrl, isSupabaseAdminConfigured } from "@/lib/env";

let cachedAdminClient: SupabaseClient<Database> | null = null;

/**
 * Privileged server-only Supabase admin client using SUPABASE_SECRET_KEY.
 * Bypasses RLS: callers MUST independently validate identity, role, and institution scope.
 * Never import this module in browser code.
 */
export function getSupabaseAdminClient(): SupabaseClient<Database> | null {
  if (typeof window !== "undefined") {
    throw new Error("SECURITY VIOLATION: getSupabaseAdminClient cannot run in browser context.");
  }
  if (!isSupabaseAdminConfigured()) return null;
  if (cachedAdminClient) return cachedAdminClient;

  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY!;
  cachedAdminClient = createClient<Database>(
    getSupabaseUrl()!,
    secretKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
  return cachedAdminClient;
}
