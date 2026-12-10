export interface IntegrationStatus {
  supabaseConfigured: boolean;
  supabaseAdminConfigured: boolean;
  supabaseGoogleOAuthEnabled: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
  geminiEmbeddingModel: string;
  vertexEmbeddingsEnabled: boolean;
  mapProvider: string;
  mapTileUrl: string;
  videoWorkerConfigured: boolean;
  videoIntelligenceEnabled: boolean;
  localTestFallbackEnabled: boolean;
  persistenceMode: "supabase_admin" | "supabase_rls_only" | "local_test_fallback" | "unconfigured";
}

export function getSupabaseUrl(): string | undefined {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!raw) return undefined;
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

export function getSupabasePublishableKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    undefined
  );
}

export function isSupabaseClientConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabasePublishableKey());
}

export function isSupabaseAdminConfigured(): boolean {
  return Boolean(
    getSupabaseUrl() &&
      (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
  );
}

/**
 * Local JSON fallback is reserved exclusively for automated unit tests or explicit
 * offline demo mode when Supabase is unconfigured. Never silently fall back when
 * Supabase is configured or in production.
 */
export function isLocalTestFallbackAllowed(): boolean {
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") return true;
  if (process.env.PLAYWRIGHT_TEST === "true") return true;
  if (!isSupabaseClientConfigured() && !isSupabaseAdminConfigured()) {
    return process.env.RETRACE_LOCAL_DEMO_MODE === "true";
  }
  return false;
}

export function getServerIntegrationStatus(): IntegrationStatus {
  const supabaseConfigured = isSupabaseClientConfigured();
  const supabaseAdminConfigured = isSupabaseAdminConfigured();
  const localTestFallbackEnabled = isLocalTestFallbackAllowed();

  const persistenceMode: IntegrationStatus["persistenceMode"] =
    supabaseConfigured && supabaseAdminConfigured
      ? "supabase_admin"
      : supabaseConfigured
        ? "supabase_rls_only"
        : localTestFallbackEnabled
          ? "local_test_fallback"
          : "unconfigured";

  return {
    supabaseConfigured,
    supabaseAdminConfigured,
    supabaseGoogleOAuthEnabled: process.env.NEXT_PUBLIC_SUPABASE_GOOGLE_AUTH_ENABLED === "true",
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    geminiModel: process.env.GEMINI_MODEL || "gemini-3.8-flash",
    geminiEmbeddingModel: process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-2",
    vertexEmbeddingsEnabled: process.env.VERTEX_AI_EMBEDDINGS_ENABLED === "true",
    mapProvider: "Leaflet + OpenStreetMap",
    mapTileUrl:
      process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    videoWorkerConfigured: Boolean(process.env.VIDEO_WORKER_URL),
    videoIntelligenceEnabled: process.env.VIDEO_INTELLIGENCE_ENABLED === "true" ||
      process.env.GOOGLE_VIDEO_INTELLIGENCE_ENABLED === "true",
    localTestFallbackEnabled,
    persistenceMode,
  };
}
