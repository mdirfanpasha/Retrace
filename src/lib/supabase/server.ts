import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { getSupabasePublishableKey, getSupabaseUrl, isSupabaseClientConfigured } from "@/lib/env";

/**
 * Cookie-bound SSR Supabase client for Server Components, Route Handlers, and Server Actions.
 * Executes queries using the signed-in user's Row Level Security (RLS) permissions.
 */
export async function createSupabaseServerClient(): Promise<SupabaseClient<Database> | null> {
  if (!isSupabaseClientConfigured()) return null;
  const cookieStore = await cookies();

  return createServerClient<Database>(
    getSupabaseUrl()!,
    getSupabasePublishableKey()!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Safe to ignore when called inside read-only Server Components
          }
        },
      },
    }
  );
}

/**
 * Bearer-scoped Supabase client for API route handlers invoked with an Authorization header.
 * Still enforces RLS as the authenticated user (never bypasses RLS).
 */
export function createSupabaseUserClientForToken(
  accessToken: string
): SupabaseClient<Database> | null {
  if (!isSupabaseClientConfigured()) return null;
  return createClient<Database>(
    getSupabaseUrl()!,
    getSupabasePublishableKey()!,
    {
      global: {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    }
  );
}
