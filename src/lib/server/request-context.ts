import { AsyncLocalStorage } from "node:async_hooks";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export interface RequestAuthContext {
  uid: string;
  bearerToken?: string;
  authMode: "supabase" | "local_test";
  supabaseClient?: SupabaseClient<Database>;
}

const requestContextStorage = new AsyncLocalStorage<RequestAuthContext>();

export function setRequestAuthContext(ctx: RequestAuthContext): void {
  requestContextStorage.enterWith(ctx);
}

export function runWithRequestAuthContext<T>(
  ctx: RequestAuthContext,
  fn: () => Promise<T>
): Promise<T> {
  return requestContextStorage.run(ctx, fn);
}

export function getRequestAuthContext(): RequestAuthContext | undefined {
  return requestContextStorage.getStore();
}
