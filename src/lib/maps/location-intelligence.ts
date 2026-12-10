import { haversineDistanceMeters } from "@/lib/utils";
import type { CampusLocation, LocationSource } from "@/types/domain";

export interface NearestLandmarkResult {
  landmark: CampusLocation | null;
  distanceMeters: number | null;
  matchedWithinRadius: boolean;
  label: string;
  isApproximate: boolean;
}

export type GpsAccuracyLevel = "high" | "moderate" | "poor";

export interface ResolvedLocationInfo {
  latitude: number;
  longitude: number;
  locationLabel: string;
  accuracyMeters: number | null;
  locationSource: LocationSource;
  isApproximate: boolean;
  matchedLandmark?: CampusLocation | null;
  distanceToLandmarkMeters?: number | null;
  reverseGeocodeStatus: "landmark" | "provider" | "unavailable";
}

export interface ReverseGeocodingProvider {
  name: string;
  reverseGeocode(params: {
    latitude: number;
    longitude: number;
    consentGranted: boolean;
    signal?: AbortSignal;
  }): Promise<{ label: string; isApproximate: boolean } | null>;
}

/**
 * Evaluates reported device GPS accuracy in metres without fabricating values.
 */
export function evaluateGpsAccuracy(accuracyMeters?: number | null): GpsAccuracyLevel {
  if (typeof accuracyMeters !== "number" || !Number.isFinite(accuracyMeters)) {
    return "moderate";
  }
  if (accuracyMeters <= 35) return "high";
  if (accuracyMeters <= 120) return "moderate";
  return "poor";
}

/**
 * Identifies the nearest registered campus landmark from geographic coordinates.
 * Never invents a specific building name when far outside all registered campus landmarks.
 */
export function findNearestCampusLandmark(
  latitude: number,
  longitude: number,
  landmarks: CampusLocation[]
): NearestLandmarkResult {
  if (!landmarks.length) {
    return {
      landmark: null,
      distanceMeters: null,
      matchedWithinRadius: false,
      label: "Selected Location",
      isApproximate: true,
    };
  }

  let best: CampusLocation | null = null;
  let bestDist = Infinity;

  for (const lm of landmarks) {
    const d = haversineDistanceMeters(latitude, longitude, lm.latitude, lm.longitude);
    if (d < bestDist) {
      bestDist = d;
      best = lm;
    }
  }

  if (!best || !Number.isFinite(bestDist)) {
    return {
      landmark: null,
      distanceMeters: null,
      matchedWithinRadius: false,
      label: "Selected Location",
      isApproximate: true,
    };
  }

  const radius = best.radiusMeters > 0 ? best.radiusMeters : 90;
  if (bestDist <= radius) {
    return {
      landmark: best,
      distanceMeters: bestDist,
      matchedWithinRadius: true,
      label: best.name,
      isApproximate: false,
    };
  }

  if (bestDist <= 450) {
    return {
      landmark: best,
      distanceMeters: bestDist,
      matchedWithinRadius: false,
      label: `Near ${best.name} (~${bestDist}m)`,
      isApproximate: true,
    };
  }

  return {
    landmark: null,
    distanceMeters: bestDist,
    matchedWithinRadius: false,
    label: "Approximate Area (Outside Registered Campus)",
    isApproximate: true,
  };
}

/**
 * Default client-callable reverse-geocoding provider backed by our rate-limited server endpoint.
 * Never sends coordinates externally unless explicit user consent is granted.
 */
export const serverApiReverseGeocodingProvider: ReverseGeocodingProvider = {
  name: "retrace-configurable-reverse-geocode",
  async reverseGeocode({ latitude, longitude, consentGranted, signal }) {
    if (!consentGranted) return null;
    try {
      const res = await fetch("/api/v1/locations/reverse-geocode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latitude, longitude, consentGranted: true }),
        signal,
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        label?: string;
        isApproximate?: boolean;
        available?: boolean;
      };
      if (!json.available || !json.label) return null;
      return {
        label: json.label,
        isApproximate: Boolean(json.isApproximate),
      };
    } catch {
      return null;
    }
  },
};

/**
 * Resolves a human-readable location label from coordinates using:
 * 1) Local registered `campus_locations` landmarks first (zero external calls).
 * 2) Optional privacy-consented reverse-geocoding provider when outside campus.
 * 3) Honest generic fallback label if reverse geocoding is disabled or unavailable.
 */
export async function resolveReadableLocation(params: {
  latitude: number;
  longitude: number;
  landmarks: CampusLocation[];
  source: LocationSource;
  accuracyMeters?: number | null;
  consentExternalReverseGeocode?: boolean;
  provider?: ReverseGeocodingProvider;
  signal?: AbortSignal;
}): Promise<ResolvedLocationInfo> {
  const nearest = findNearestCampusLandmark(params.latitude, params.longitude, params.landmarks);

  if (nearest.landmark) {
    return {
      latitude: params.latitude,
      longitude: params.longitude,
      locationLabel: nearest.label,
      accuracyMeters: params.accuracyMeters ?? null,
      locationSource: params.source,
      isApproximate:
        nearest.isApproximate ||
        (typeof params.accuracyMeters === "number" && params.accuracyMeters > 120),
      matchedLandmark: nearest.landmark,
      distanceToLandmarkMeters: nearest.distanceMeters,
      reverseGeocodeStatus: "landmark",
    };
  }

  if (params.consentExternalReverseGeocode && params.provider) {
    const ext = await params.provider.reverseGeocode({
      latitude: params.latitude,
      longitude: params.longitude,
      consentGranted: true,
      signal: params.signal,
    });
    if (ext) {
      return {
        latitude: params.latitude,
        longitude: params.longitude,
        locationLabel: ext.label,
        accuracyMeters: params.accuracyMeters ?? null,
        locationSource: params.source,
        isApproximate: ext.isApproximate,
        matchedLandmark: null,
        distanceToLandmarkMeters: nearest.distanceMeters,
        reverseGeocodeStatus: "provider",
      };
    }
  }

  return {
    latitude: params.latitude,
    longitude: params.longitude,
    locationLabel:
      params.source === "gps"
        ? "Detected Device Area (Outside Registered Campus)"
        : "Selected Map Area (Outside Registered Campus)",
    accuracyMeters: params.accuracyMeters ?? null,
    locationSource: params.source,
    isApproximate: true,
    matchedLandmark: null,
    distanceToLandmarkMeters: nearest.distanceMeters,
    reverseGeocodeStatus: "unavailable",
  };
}

export function formatGeolocationErrorMessage(
  error: { code?: number; message?: string } | null
): string {
  if (!error) {
    return "Unable to detect your device location. You can select your location directly on the map.";
  }
  switch (error.code) {
    case 1: // PERMISSION_DENIED
      return "Location access was denied. You can select your location directly on the map.";
    case 2: // POSITION_UNAVAILABLE
      return "Device location is unavailable right now. Please select a campus landmark or click the map.";
    case 3: // TIMEOUT
      return "GPS detection timed out after 15 seconds. You can detect again or select your location on the map.";
    default:
      return (
        error.message || "Unable to detect your location. Please select a location on the map."
      );
  }
}
