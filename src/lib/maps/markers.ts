export type MapEntityKind =
  "lost" | "found" | "camera" | "sighting" | "last_known_sighting" | "recovery";

export interface MapMarkerNode {
  id: string;
  kind: MapEntityKind;
  title: string;
  subtitle?: string;
  latitude?: number | null;
  longitude?: number | null;
  approximate?: boolean;
  timestamp?: string;
  // Structured entity metadata for privacy-safe popups
  reportId?: string;
  caseId?: string;
  category?: string;
  status?: string;
  cameraId?: string;
  cameraName?: string;
  coverageZone?: string;
  coverageRadiusMeters?: number;
  authorized?: boolean;
  recordingCount?: number;
  associatedSightingsCount?: number;
  similarityScore?: number;
  similarityEvidence?: string[];
  reviewStatus?: "PENDING_REVIEW" | "CONFIRMED_CANDIDATE" | "DISMISSED";
  recoveryId?: string;
  collectionLocation?: string;
  handoverConfirmed?: boolean;
}

export interface MarkerClusterNode {
  clusterId: string;
  latitude: number;
  longitude: number;
  items: MapMarkerNode[];
}

export const MARKER_STYLE_META: Record<
  MapEntityKind,
  {
    label: string;
    color: string;
    stroke: string;
    badgeVariant: "cyan" | "emerald" | "amber" | "violet" | "danger" | "neutral";
  }
> = {
  lost: {
    label: "Lost Item",
    color: "#3B82F6", // Blue
    stroke: "#DBEAFE",
    badgeVariant: "cyan",
  },
  found: {
    label: "Found Item",
    color: "#22C55E", // Green
    stroke: "#DCFCE7",
    badgeVariant: "emerald",
  },
  camera: {
    label: "Registered Camera",
    color: "#F59E0B", // Amber/Orange
    stroke: "#FEF3C7",
    badgeVariant: "amber",
  },
  sighting: {
    label: "Candidate Sighting",
    color: "#8B5CF6", // Violet
    stroke: "#EDE9FE",
    badgeVariant: "violet",
  },
  last_known_sighting: {
    label: "Last Known Sighting",
    color: "#EF4444", // Red
    stroke: "#FEE2E2",
    badgeVariant: "danger",
  },
  recovery: {
    label: "Recovery Location",
    color: "#10B981", // Emerald
    stroke: "#D1FAE5",
    badgeVariant: "emerald",
  },
};

export function createMarkerSvgHtml(kind: MapEntityKind, selected = false): string {
  const meta = MARKER_STYLE_META[kind];
  const halo = selected
    ? `<circle cx="18" cy="18" r="16" fill="none" stroke="#38BDF8" stroke-width="2.5" stroke-dasharray="3 2" />`
    : "";

  let innerGlyph = "";
  switch (kind) {
    case "lost":
      innerGlyph = `<circle cx="18" cy="17" r="4.5" fill="none" stroke="#FFFFFF" stroke-width="2"/><path d="M21.2 20.2L24 23" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/>`;
      break;
    case "found":
      innerGlyph = `<path d="M13 18l3.5 3.5L23.5 14.5" fill="none" stroke="#07111F" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
    case "camera":
      innerGlyph = `<rect x="11.5" y="14" width="9" height="8" rx="1.5" fill="#07111F"/><path d="M20.5 16.5l4-2v7l-4-2z" fill="#07111F"/>`;
      break;
    case "sighting":
      innerGlyph = `<circle cx="18" cy="18" r="5" fill="none" stroke="#FFFFFF" stroke-width="1.8"/><circle cx="18" cy="18" r="2" fill="#FFFFFF"/>`;
      break;
    case "last_known_sighting":
      innerGlyph = `<circle cx="18" cy="18" r="6" fill="none" stroke="#FFFFFF" stroke-width="1.8"/><path d="M18 14v4.5l2.5 1.5" fill="none" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round"/>`;
      break;
    case "recovery":
      innerGlyph = `<path d="M18 11.5l5 2v4c0 3.2-2.1 5.8-5 6.8-2.9-1-5-3.6-5-6.8v-4l5-2z" fill="none" stroke="#07111F" stroke-width="2"/><path d="M15.8 18l1.6 1.6 3-3" fill="none" stroke="#07111F" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
    ${halo}
    <circle cx="18" cy="18" r="12.5" fill="${meta.color}" stroke="${meta.stroke}" stroke-width="2" />
    ${innerGlyph}
  </svg>`;
}

/**
 * Lightweight deterministic spatial clustering when markers exceed threshold.
 */
export function clusterMapMarkers(
  markers: MapMarkerNode[],
  zoom: number,
  threshold = 25
): { singles: MapMarkerNode[]; clusters: MarkerClusterNode[] } {
  const valid = markers.filter(
    (m): m is MapMarkerNode & { latitude: number; longitude: number } =>
      typeof m.latitude === "number" &&
      typeof m.longitude === "number" &&
      Number.isFinite(m.latitude) &&
      Number.isFinite(m.longitude) &&
      !(m.latitude === 0 && m.longitude === 0)
  );

  if (valid.length <= threshold || zoom >= 17) {
    return { singles: valid, clusters: [] };
  }

  const gridSize = 0.002 / Math.pow(2, Math.max(0, zoom - 14));
  const buckets = new Map<string, Array<MapMarkerNode & { latitude: number; longitude: number }>>();

  for (const m of valid) {
    const gx = Math.floor(m.latitude / gridSize);
    const gy = Math.floor(m.longitude / gridSize);
    const key = `${gx}:${gy}`;
    const list = buckets.get(key) ?? [];
    list.push(m);
    buckets.set(key, list);
  }

  const singles: MapMarkerNode[] = [];
  const clusters: MarkerClusterNode[] = [];

  for (const [key, items] of buckets.entries()) {
    if (items.length === 1) {
      singles.push(items[0]!);
    } else {
      const avgLat = items.reduce((sum, x) => sum + x.latitude, 0) / items.length;
      const avgLng = items.reduce((sum, x) => sum + x.longitude, 0) / items.length;
      clusters.push({
        clusterId: `cluster-${key}`,
        latitude: avgLat,
        longitude: avgLng,
        items,
      });
    }
  }

  return { singles, clusters };
}
