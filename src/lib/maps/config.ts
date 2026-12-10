export const MAP_CONFIG = {
  tileUrl: process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  attribution:
    process.env.NEXT_PUBLIC_MAP_ATTRIBUTION ||
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>',
  defaultCenter: { lat: 37.4281, lng: -122.1684 },
  defaultZoom: 16,
  minZoom: 3,
  maxZoom: 19,
  clusterThreshold: 25,
} as const;

export function hasValidCoordinates(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  // Treat exact (0,0) as uninitialized/missing coordinate
  if (lat === 0 && lng === 0) return false;
  return true;
}

export const NOVA_CAMPUS_COORDINATE_PRESETS = [
  { label: "Main Library Entrance", latitude: 37.4275, longitude: -122.1697 },
  { label: "Academic Hall Room 204", latitude: 37.4281, longitude: -122.1688 },
  { label: "Campus Cafeteria", latitude: 37.4286, longitude: -122.1681 },
  { label: "East Transit Gate", latitude: 37.4292, longitude: -122.1672 },
  { label: "Student Union Plaza", latitude: 37.427, longitude: -122.1685 },
] as const;

export function getRecoveryDeskCoordinates(collectionLocation: string): {
  latitude: number;
  longitude: number;
  approximate: boolean;
} | null {
  const lower = collectionLocation.toLowerCase();
  if (
    lower.includes("security desk") ||
    lower.includes("main lobby") ||
    lower.includes("east gate")
  ) {
    return { latitude: 37.4289, longitude: -122.1676, approximate: true };
  }
  if (lower.includes("library")) {
    return { latitude: 37.4275, longitude: -122.1697, approximate: true };
  }
  if (lower.includes("student union")) {
    return { latitude: 37.427, longitude: -122.1685, approximate: true };
  }
  return null;
}
