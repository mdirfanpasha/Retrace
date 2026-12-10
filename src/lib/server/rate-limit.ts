const windows = new Map<string, number[]>();
const MAX_TRACKED_KEYS = 2_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAtMs: number;
}

function pruneExpiredWindows(cutoff: number): void {
  for (const [k, list] of windows.entries()) {
    const active = list.filter((t) => t > cutoff);
    if (active.length === 0) {
      windows.delete(k);
    } else {
      windows.set(k, active);
    }
  }
}

export function checkRateLimit(key: string, maxRequests = 60, windowMs = 60_000): RateLimitResult {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (windows.size > MAX_TRACKED_KEYS) {
    pruneExpiredWindows(cutoff);
  }

  const timestamps = (windows.get(key) ?? []).filter((t) => t > cutoff);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0] ?? now;
    return {
      allowed: false,
      remaining: 0,
      resetAtMs: oldest + windowMs,
    };
  }

  timestamps.push(now);
  windows.set(key, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - timestamps.length),
    resetAtMs: now + windowMs,
  };
}

export function clearRateLimitForTests(): void {
  windows.clear();
}
