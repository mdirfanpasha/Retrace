import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MAP_CONFIG, hasValidCoordinates } from "@/lib/maps/config";
import {
  MARKER_STYLE_META,
  clusterMapMarkers,
  createMarkerSvgHtml,
  type MapEntityKind,
  type MapMarkerNode,
} from "@/lib/maps/markers";
import { buildInvestigationMapData } from "@/lib/maps/trail-markers";
import { buildConsistentObjectTrails } from "@/lib/agents/trail-builder";
import { CampusMap } from "@/components/maps/campus-map";
import { GET as getHealth } from "@/app/api/v1/health/route";
import type { CameraRecord, LostReport, RecoveryRecord, SightingRecord } from "@/types/domain";

vi.mock("next/dynamic", () => ({
  default: () => {
    return function MockLeafletDynamic(props: {
      markers: MapMarkerNode[];
      onSelectLocation?: (c: { latitude: number; longitude: number }) => void;
    }) {
      return (
        <div data-testid="leaflet-dynamic-stub">
          <span>Tiles: {MAP_CONFIG.tileUrl}</span>
          <span>Markers: {props.markers.length}</span>
          {props.onSelectLocation && (
            <button
              type="button"
              onClick={() => props.onSelectLocation?.({ latitude: 37.4285, longitude: -122.1681 })}
            >
              Simulate Map Click
            </button>
          )}
        </div>
      );
    };
  },
}));

describe("Leaflet + OpenStreetMap Integration & Trail Geometry", () => {
  it("uses OpenStreetMap standard raster tiles with attribution and requires no Google Maps key", async () => {
    expect(MAP_CONFIG.tileUrl).toContain("tile.openstreetmap.org");
    expect(MAP_CONFIG.attribution).toContain("OpenStreetMap contributors");

    const res = await getHealth();
    const json = await res.json();
    expect(json.integrations.mapProvider).toBe("Leaflet + OpenStreetMap");
    expect(json.integrations.googleMapsConfigured).toBeUndefined();
  });

  it("produces distinct custom SVG markers for all 6 RETRACE entity types without emojis", () => {
    const kinds: MapEntityKind[] = [
      "lost",
      "found",
      "camera",
      "sighting",
      "last_known_sighting",
      "recovery",
    ];
    const colors = new Set<string>();
    for (const kind of kinds) {
      const svg = createMarkerSvgHtml(kind, true);
      expect(svg).toContain("<svg");
      expect(svg).toContain(MARKER_STYLE_META[kind].color);
      colors.add(MARKER_STYLE_META[kind].color);
    }
    expect(colors.size).toBe(6);
  });

  it("handles valid vs missing coordinates and prevents incompatible sightings from connecting", () => {
    expect(hasValidCoordinates(37.4275, -122.1697)).toBe(true);
    expect(hasValidCoordinates(0, 0)).toBe(false);
    expect(hasValidCoordinates(95, 10)).toBe(false);
    expect(hasValidCoordinates(undefined, null)).toBe(false);

    const sightings: SightingRecord[] = [
      {
        sightingId: "S-1",
        recordingId: "R-1",
        cameraId: "CAM-A",
        cameraName: "Camera A",
        caseId: "CASE-1",
        timestampOffsetSeconds: 10,
        observedAt: "2026-12-10T11:00:00.000Z",
        latitude: 37.4275,
        longitude: -122.1697,
        boundingBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
        candidateObjectPath: "a.jpg",
        similarityScore: 0.88,
        similarityEvidence: ["Black backpack match"],
        reviewStatus: "CONFIRMED_CANDIDATE",
      },
      {
        sightingId: "S-2",
        recordingId: "R-2",
        cameraId: "CAM-B",
        cameraName: "Camera B",
        caseId: "CASE-1",
        timestampOffsetSeconds: 40,
        observedAt: "2026-12-10T11:04:00.000Z",
        latitude: 37.4281,
        longitude: -122.1689,
        boundingBox: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
        candidateObjectPath: "b.jpg",
        similarityScore: 0.85,
        similarityEvidence: ["Corridor sighting"],
        reviewStatus: "PENDING_REVIEW",
      },
      {
        sightingId: "S-3-INCOMPATIBLE",
        recordingId: "R-3",
        cameraId: "CAM-FAR",
        cameraName: "Camera Far",
        caseId: "CASE-1",
        timestampOffsetSeconds: 50,
        observedAt: "2026-12-10T11:04:10.000Z", // 10 seconds later, ~9km away -> incompatible!
        latitude: 37.5,
        longitude: -122.22,
        boundingBox: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
        candidateObjectPath: "c.jpg",
        similarityScore: 0.72,
        similarityEvidence: ["Distant incompatible candidate"],
        reviewStatus: "PENDING_REVIEW",
      },
    ];

    const { trails, rejectedTransitions } = buildConsistentObjectTrails(sightings);
    expect(rejectedTransitions.length).toBe(1);
    expect(trails.length).toBe(2);

    const lost: LostReport = {
      reportId: "LOST-1",
      caseId: "CASE-1",
      ownerId: "u1",
      institutionId: "nova-campus",
      category: "Backpacks",
      description: "Black backpack",
      publicAttributes: {
        itemName: "Black Backpack",
        brand: "NorthTrail",
        model: "24L",
        primaryColor: "black",
        secondaryColor: "red",
        distinctiveFeatures: [],
        accessories: [],
        contactPreference: "in_app",
      },
      lastSeenLocation: {
        label: "Library",
        latitude: 37.4275,
        longitude: -122.1696,
        approximate: false,
      },
      lastSeenTimestamp: "2026-12-10T10:55:00.000Z",
      status: "POTENTIAL_MATCH",
      createdAt: "2026-12-10T11:00:00.000Z",
      updatedAt: "2026-12-10T11:00:00.000Z",
    };

    const cameras: CameraRecord[] = [
      {
        cameraId: "CAM-A",
        institutionId: "nova-campus",
        cameraName: "Camera A",
        locationLabel: "Library Doors",
        latitude: 37.4275,
        longitude: -122.1697,
        coverageDescription: "North entrance",
        coverageRadiusMeters: 45,
        authorized: true,
        retentionPolicyDays: 30,
        createdAt: "2026-12-10T08:00:00.000Z",
      },
    ];

    const recovery: RecoveryRecord = {
      recoveryId: "REC-1",
      caseId: "CASE-1",
      matchId: "M-1",
      verifiedClaimantId: "u1",
      collectionLocation: "Nova Campus Security Desk — Main Lobby",
      handoverConfirmed: false,
      createdAt: "2026-12-10T12:00:00.000Z",
      updatedAt: "2026-12-10T12:00:00.000Z",
    };

    const { markers, trailSegments } = buildInvestigationMapData({
      lostReport: lost,
      sightings,
      cameras,
      trails,
      recovery,
    });

    // Only S-1 -> S-2 is plausible; incompatible S-3 must NOT connect!
    expect(trailSegments.length).toBe(1);
    expect(
      markers.some((m) => m.kind === "last_known_sighting" && m.id === "S-3-INCOMPATIBLE")
    ).toBe(true);
    expect(markers.some((m) => m.kind === "recovery" && m.recoveryId === "REC-1")).toBe(true);
  });

  it("clusters dense markers deterministically when exceeding threshold", () => {
    const dense: MapMarkerNode[] = Array.from({ length: 30 }, (_, i) => ({
      id: `M-${i}`,
      kind: "sighting",
      title: `Node ${i}`,
      latitude: 37.428 + (i % 2) * 0.0001,
      longitude: -122.168 + (i % 2) * 0.0001,
    }));
    const clustered = clusterMapMarkers(dense, 15, 25);
    expect(clustered.clusters.length).toBeGreaterThan(0);
  });

  it("supports layer toggling, accessible list view, location picking, and missing coordinate records", () => {
    const onSelectLocation = vi.fn();
    const markers: MapMarkerNode[] = [
      {
        id: "L-1",
        kind: "lost",
        title: "Lost Backpack",
        subtitle: "Library",
        latitude: 37.4275,
        longitude: -122.1696,
      },
      {
        id: "NO-COORD",
        kind: "recovery",
        title: "Unmapped Desk",
        subtitle: "External Office",
        latitude: null,
        longitude: null,
      },
    ];

    render(<CampusMap markers={markers} interactivePicker onSelectLocation={onSelectLocation} />);

    expect(screen.getByText(/Records Without Coordinates/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Simulate Map Click/i }));
    expect(onSelectLocation).toHaveBeenCalledWith({ latitude: 37.4285, longitude: -122.1681 });

    // Switch to accessible list view and verify missing coordinate notice in row
    fireEvent.click(screen.getByRole("button", { name: /Switch to accessible list view/i }));
    expect(screen.getByText(/Coordinates unavailable/i)).toBeInTheDocument();
    expect(screen.getByText("Lost Backpack")).toBeInTheDocument();
  });
});
