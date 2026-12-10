/**
 * @vitest-environment jsdom
 */
import * as React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { NextRequest } from "next/server";

vi.mock("@/components/maps/campus-map", () => ({
  CampusMap: ({
    onSelectLocation,
    markers,
    accuracyCircle,
  }: {
    onSelectLocation?: (coords: { latitude: number; longitude: number }) => void;
    markers: Array<{ title: string; latitude?: number; longitude?: number }>;
    accuracyCircle?: { latitude: number; longitude: number; accuracyMeters: number } | null;
  }) => (
    <div data-testid="mock-campus-map">
      <span data-testid="map-marker-title">{markers[0]?.title ?? "none"}</span>
      <span data-testid="map-accuracy-circle">
        {accuracyCircle ? `${Math.round(accuracyCircle.accuracyMeters)}m` : "none"}
      </span>
      <button
        type="button"
        onClick={() => onSelectLocation?.({ latitude: 37.42862, longitude: -122.16812 })}
      >
        Simulate Map Click Near Cafeteria
      </button>
    </div>
  ),
}));

import { SmartLocationPicker } from "@/components/maps/smart-location-picker";
import {
  evaluateGpsAccuracy,
  findNearestCampusLandmark,
  resolveReadableLocation,
} from "@/lib/maps/location-intelligence";
import { issueLocalEvalToken } from "@/lib/server/auth";
import { POST as postLostReport, GET as getLostReports } from "@/app/api/v1/reports/lost/route";
import { POST as postFoundReport, GET as getFoundReports } from "@/app/api/v1/reports/found/route";
import type { CampusLocation, GeoPoint } from "@/types/domain";

const TEST_LANDMARKS: CampusLocation[] = [
  {
    id: "lm-1",
    institutionId: "nova-campus",
    name: "Main Library Entrance",
    description: "Library plaza",
    latitude: 37.4275,
    longitude: -122.1697,
    radiusMeters: 90,
    category: "library",
  },
  {
    id: "lm-2",
    institutionId: "nova-campus",
    name: "Campus Cafeteria",
    description: "Dining hall",
    latitude: 37.4286,
    longitude: -122.1681,
    radiusMeters: 85,
    category: "dining",
  },
];

function Harness({ mode = "lost" }: { mode?: "lost" | "found" }) {
  const [loc, setLoc] = React.useState<GeoPoint | null>(null);
  return (
    <div>
      <SmartLocationPicker
        mode={mode}
        value={loc}
        onChange={setLoc}
        landmarksOverride={TEST_LANDMARKS}
      />
      <pre data-testid="location-json">{JSON.stringify(loc)}</pre>
    </div>
  );
}

describe("Automatic GPS Detection & Smart Location Picker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("identifies nearest campus landmark within radius and never invents building names outside campus", async () => {
    const nearLibrary = findNearestCampusLandmark(37.42752, -122.16968, TEST_LANDMARKS);
    expect(nearLibrary.matchedWithinRadius).toBe(true);
    expect(nearLibrary.label).toBe("Main Library Entrance");
    expect(nearLibrary.isApproximate).toBe(false);

    const farAway = await resolveReadableLocation({
      latitude: 40.7128,
      longitude: -74.006,
      landmarks: TEST_LANDMARKS,
      source: "gps",
      accuracyMeters: 25,
      consentExternalReverseGeocode: false,
    });
    expect(farAway.locationLabel).toContain("Outside Registered Campus");
    expect(farAway.isApproximate).toBe(true);
    expect(farAway.reverseGeocodeStatus).toBe("unavailable");

    const withConsent = await resolveReadableLocation({
      latitude: 40.7128,
      longitude: -74.006,
      landmarks: TEST_LANDMARKS,
      source: "map_pin",
      consentExternalReverseGeocode: true,
      provider: {
        name: "mock-provider",
        async reverseGeocode() {
          return { label: "Broadway & Park Row, Manhattan", isApproximate: false };
        },
      },
    });
    expect(withConsent.locationLabel).toBe("Broadway & Park Row, Manhattan");
    expect(withConsent.reverseGeocodeStatus).toBe("provider");
  });

  it("detects accurate GPS location, displays readable landmark & accuracy, requires confirmation, and hides manual coordinates", async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 37.42751,
          longitude: -122.16969,
          accuracy: 15,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    render(<Harness mode="lost" />);

    // Manual latitude/longitude inputs must not exist
    expect(screen.queryByLabelText(/Latitude/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Longitude/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Detect My Location/i }));

    await waitFor(() => {
      expect(screen.getByText("LOCATION DETECTED")).toBeInTheDocument();
    });

    expect(getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 60000,
      })
    );

    expect(screen.getAllByText("Main Library Entrance").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/GPS accuracy: approximately 15 metres\./i)).toBeInTheDocument();
    expect(screen.getByText(/Was your item last seen here\?/i)).toBeInTheDocument();
    expect(screen.getByTestId("map-accuracy-circle")).toHaveTextContent("15m");

    // Must confirm explicitly
    let parsed = JSON.parse(screen.getByTestId("location-json").textContent!) as GeoPoint;
    expect(parsed.confirmedByUser).toBe(false);
    expect(parsed.locationSource).toBe("gps");

    fireEvent.click(screen.getByRole("button", { name: /Confirm Location/i }));
    parsed = JSON.parse(screen.getByTestId("location-json").textContent!) as GeoPoint;
    expect(parsed.confirmedByUser).toBe(true);
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
  });

  it("handles permission denied, GPS timeout, and inaccurate GPS readings gracefully", async () => {
    const getCurrentPosition = vi
      .fn()
      // 1st call: permission denied (code 1)
      .mockImplementationOnce((_s: PositionCallback, error: PositionErrorCallback) => {
        error({
          code: 1,
          message: "User denied Geolocation",
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      })
      // 2nd call: timeout (code 3)
      .mockImplementationOnce((_s: PositionCallback, error: PositionErrorCallback) => {
        error({
          code: 3,
          message: "Timeout expired",
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      })
      // 3rd call: inaccurate GPS (> 120m)
      .mockImplementationOnce((success: PositionCallback) => {
        success({
          coords: {
            latitude: 37.42751,
            longitude: -122.16969,
            accuracy: 260,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        });
      });

    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition },
    });

    render(<Harness mode="found" />);

    fireEvent.click(screen.getByRole("button", { name: /Detect Where You Found It/i }));
    await waitFor(() => {
      expect(screen.getByText(/Location access was denied/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Detect Where You Found It/i }));
    await waitFor(() => {
      expect(screen.getByText(/GPS detection timed out/i)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Detect Where You Found It/i }));
    await waitFor(() => {
      expect(screen.getByText(/Low GPS Accuracy/i)).toBeInTheDocument();
    });
    expect(evaluateGpsAccuracy(260)).toBe("poor");
  });

  it("updates location when clicking the map and supports campus landmark selection", async () => {
    render(<Harness mode="lost" />);

    fireEvent.click(screen.getByRole("button", { name: /Simulate Map Click Near Cafeteria/i }));
    await waitFor(() => {
      expect(screen.getByText("SELECTED ON MAP")).toBeInTheDocument();
    });
    let parsed = JSON.parse(screen.getByTestId("location-json").textContent!) as GeoPoint;
    expect(parsed.locationSource).toBe("map_pin");
    expect(parsed.locationLabel).toBe("Campus Cafeteria");
    expect(parsed.confirmedByUser).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "Main Library Entrance" }));
    await waitFor(() => {
      expect(screen.getByText("CAMPUS LANDMARK")).toBeInTheDocument();
    });
    parsed = JSON.parse(screen.getByTestId("location-json").textContent!) as GeoPoint;
    expect(parsed.locationSource).toBe("campus_landmark");
    expect(parsed.confirmedByUser).toBe(true);
  });

  it("persists GPS location metadata for Lost and Found reports and restores them on reload", async () => {
    const owner = issueLocalEvalToken("user-student-1")!;
    const finder = issueLocalEvalToken("user-finder-1")!;

    const lostRes = await postLostReport(
      new NextRequest("http://localhost:3000/api/v1/reports/lost", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${owner.token}`,
        },
        body: JSON.stringify({
          category: "Backpacks",
          itemName: "GPS Persistence Test Pack",
          primaryColor: "black",
          description: "Black backpack detected by GPS near Main Library Entrance.",
          distinctiveFeatures: ["red zipper"],
          lastSeenLocation: {
            label: "Main Library Entrance",
            locationLabel: "Main Library Entrance",
            latitude: 37.42751,
            longitude: -122.16969,
            approximate: false,
            accuracyMeters: 14,
            locationSource: "gps",
            isApproximate: false,
            confirmedByUser: true,
          },
          lastSeenTimestamp: new Date().toISOString(),
          privateOwnershipClues: ["Blue keychain inside front pocket"],
        }),
      })
    );
    expect(lostRes.status).toBe(201);
    const createdLost = (await lostRes.json()).report;
    expect(createdLost.lastSeenLocation.locationSource).toBe("gps");
    expect(createdLost.lastSeenLocation.accuracyMeters).toBe(14);
    expect(createdLost.lastSeenLocation.confirmedByUser).toBe(true);

    const foundRes = await postFoundReport(
      new NextRequest("http://localhost:3000/api/v1/reports/found", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${finder.token}`,
        },
        body: JSON.stringify({
          category: "Backpacks",
          itemName: "GPS Found Pack",
          primaryColor: "black",
          description: "Found backpack near Campus Cafeteria.",
          foundLocation: {
            label: "Campus Cafeteria",
            locationLabel: "Campus Cafeteria",
            latitude: 37.4286,
            longitude: -122.1681,
            approximate: false,
            accuracyMeters: null,
            locationSource: "campus_landmark",
            isApproximate: false,
            confirmedByUser: true,
          },
          foundTimestamp: new Date().toISOString(),
          storageLocationPrivate: "Security Desk Locker A2",
        }),
      })
    );
    expect(foundRes.status).toBe(201);

    // Simulate page refresh fetch
    const reloadLostRes = await getLostReports(
      new NextRequest("http://localhost:3000/api/v1/reports/lost", {
        headers: { Authorization: `Bearer ${owner.token}` },
      })
    );
    const reloadedLost = (await reloadLostRes.json()).reports.find(
      (r: { reportId: string }) => r.reportId === createdLost.reportId
    );
    expect(reloadedLost.lastSeenLocation.locationLabel).toBe("Main Library Entrance");
    expect(reloadedLost.lastSeenLocation.accuracyMeters).toBe(14);

    const reloadFoundRes = await getFoundReports(
      new NextRequest("http://localhost:3000/api/v1/reports/found?mine=true", {
        headers: { Authorization: `Bearer ${finder.token}` },
      })
    );
    const reloadedFound = (await reloadFoundRes.json()).reports[0];
    expect(reloadedFound.foundLocation.locationLabel).toBe("Campus Cafeteria");
    expect(reloadedFound.foundLocation.locationSource).toBe("campus_landmark");
  });
});
