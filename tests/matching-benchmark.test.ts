import { describe, it, expect } from "vitest";
import {
  calculateCandidateMatch,
  evaluateMatchingBenchmark,
  type BenchmarkFixture,
} from "@/lib/matching/matching-engine";
import { buildConsistentObjectTrails } from "@/lib/agents/trail-builder";
import type { FoundReport, LostReport, SightingRecord } from "@/types/domain";

function makeLost(overrides: Partial<LostReport> = {}): LostReport {
  return {
    reportId: "LOST-T1",
    caseId: "CASE-T1",
    ownerId: "user-1",
    institutionId: "nova-campus",
    category: "Backpacks",
    description: "Black two-compartment backpack with red side pocket and white star patch",
    publicAttributes: {
      itemName: "Black Backpack",
      brand: "NorthTrail",
      model: "24L",
      primaryColor: "black",
      secondaryColor: "red",
      distinctiveFeatures: ["white star patch", "red side pocket"],
      accessories: ["carabiner"],
      contactPreference: "in_app",
    },
    lastSeenLocation: {
      label: "Library",
      latitude: 37.4275,
      longitude: -122.1696,
      approximate: false,
    },
    lastSeenTimestamp: "2026-12-10T11:00:00.000Z",
    status: "PENDING",
    createdAt: "2026-12-10T11:05:00.000Z",
    updatedAt: "2026-12-10T11:05:00.000Z",
    ...overrides,
  };
}

function makeFound(overrides: Partial<FoundReport> = {}): FoundReport {
  return {
    reportId: "FOUND-T1",
    finderId: "user-2",
    institutionId: "nova-campus",
    category: "Backpacks",
    description: "Black backpack with red side pocket and white star patch found near East Gate",
    publicAttributes: {
      itemName: "Black Backpack",
      brand: "NorthTrail",
      model: "Unknown",
      primaryColor: "black",
      secondaryColor: "red",
      distinctiveFeatures: ["white star patch", "red side pocket"],
      accessories: [],
      contactPreference: "institutional_desk",
    },
    foundLocation: {
      label: "East Gate",
      latitude: 37.4291,
      longitude: -122.1673,
      approximate: false,
    },
    foundTimestamp: "2026-12-10T11:25:00.000Z",
    storageLocationPrivate: "Security Locker B1",
    status: "PENDING",
    createdAt: "2026-12-10T11:30:00.000Z",
    updatedAt: "2026-12-10T11:30:00.000Z",
    ...overrides,
  };
}

describe("Multimodal Matching Engine & Contradiction Detection", () => {
  it("scores true matching pair highly and flags degraded visual mode transparently", () => {
    const match = calculateCandidateMatch(makeLost(), makeFound());
    expect(match.rankingScore).toBeGreaterThanOrEqual(75);
    expect(match.rankingLabel).toBe("Strong Candidate");
    expect(match.contradictions).toEqual([]);
    expect(match.degradedVisualMode).toBe(true);
  });

  it("penalises similar-looking decoy with contradictory color/patch", () => {
    const decoy = makeFound({
      reportId: "FOUND-DECOY",
      description: "Black backpack with blue side pocket and no patch",
      publicAttributes: {
        itemName: "Black Backpack",
        brand: "NorthTrail",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "blue",
        distinctiveFeatures: ["blue side pocket", "no star patch"],
        accessories: [],
        contactPreference: "institutional_desk",
      },
    });
    const res = calculateCandidateMatch(makeLost(), decoy);
    expect(res.rankingScore).toBeLessThan(50);
    expect(res.contradictions.length).toBeGreaterThan(0);
  });

  it("penalises impossible spatial-temporal transitions and incompatible timestamps", () => {
    const tooEarly = makeFound({
      reportId: "FOUND-EARLY",
      foundTimestamp: "2026-12-10T08:00:00.000Z", // 3 hours BEFORE lost
    });
    const earlyRes = calculateCandidateMatch(makeLost(), tooEarly);
    expect(earlyRes.contradictions.some((c) => c.includes("Timestamp contradiction"))).toBe(true);

    const teleport = makeFound({
      reportId: "FOUND-FAR",
      foundLocation: {
        label: "Far City",
        latitude: 37.7749,
        longitude: -122.4194,
        approximate: false,
      },
      foundTimestamp: "2026-12-10T11:02:00.000Z", // ~50km in 2 min
    });
    const farRes = calculateCandidateMatch(makeLost(), teleport);
    expect(
      farRes.contradictions.some((c) => c.includes("Impossible spatial-temporal transition"))
    ).toBe(true);
  });

  it("achieves high precision and recall across curated benchmark fixture set", () => {
    const fixtures: BenchmarkFixture[] = [
      // True matches (3)
      { id: "tm-1", lost: makeLost(), found: makeFound(), expectedMatch: true },
      {
        id: "tm-2",
        lost: makeLost({
          reportId: "L-LAP",
          category: "Laptops",
          description: "Silver 14-inch laptop in charcoal sleeve",
          publicAttributes: {
            itemName: "Silver Laptop",
            brand: "ZenBook",
            model: "14",
            primaryColor: "silver",
            secondaryColor: "gray",
            distinctiveFeatures: ["charcoal sleeve"],
            accessories: [],
            contactPreference: "in_app",
          },
        }),
        found: makeFound({
          reportId: "F-LAP",
          category: "Laptops",
          description: "Silver laptop inside charcoal sleeve",
          publicAttributes: {
            itemName: "Silver Laptop",
            brand: "ZenBook",
            model: "14",
            primaryColor: "silver",
            secondaryColor: "gray",
            distinctiveFeatures: ["charcoal sleeve"],
            accessories: [],
            contactPreference: "institutional_desk",
          },
        }),
        expectedMatch: true,
      },
      {
        id: "tm-3",
        lost: makeLost({
          reportId: "L-MISSING-BRAND",
          publicAttributes: {
            itemName: "Black Backpack",
            brand: "Unknown",
            model: "Unknown",
            primaryColor: "black",
            secondaryColor: "red",
            distinctiveFeatures: ["red side pocket"],
            accessories: [],
            contactPreference: "in_app",
          },
        }),
        found: makeFound({
          reportId: "F-MISSING-BRAND",
          publicAttributes: {
            itemName: "Black Backpack",
            brand: "Unknown",
            model: "Unknown",
            primaryColor: "black",
            secondaryColor: "red",
            distinctiveFeatures: ["red side pocket"],
            accessories: [],
            contactPreference: "institutional_desk",
          },
        }),
        expectedMatch: true,
      },
      // False matches / decoys / no-match (4)
      {
        id: "fm-color-conflict",
        lost: makeLost(),
        found: makeFound({
          publicAttributes: {
            itemName: "Black Backpack",
            brand: "NorthTrail",
            model: "Unknown",
            primaryColor: "black",
            secondaryColor: "blue",
            distinctiveFeatures: ["blue side pocket"],
            accessories: [],
            contactPreference: "institutional_desk",
          },
        }),
        expectedMatch: false,
      },
      {
        id: "fm-wrong-category",
        lost: makeLost(),
        found: makeFound({ category: "Wallets", description: "Black leather wallet" }),
        expectedMatch: false,
      },
      {
        id: "fm-early-time",
        lost: makeLost(),
        found: makeFound({ foundTimestamp: "2026-12-10T07:00:00.000Z" }),
        expectedMatch: false,
      },
      {
        id: "fm-distant-location",
        lost: makeLost(),
        found: makeFound({
          foundLocation: { label: "Remote", latitude: 38.5, longitude: -121.5, approximate: false },
          foundTimestamp: "2026-12-10T11:01:00.000Z",
        }),
        expectedMatch: false,
      },
    ];

    const metrics = evaluateMatchingBenchmark(fixtures, 55);
    expect(metrics.datasetSize).toBe(7);
    expect(metrics.precision).toBeGreaterThanOrEqual(0.95);
    expect(metrics.recall).toBeGreaterThanOrEqual(0.95);
    expect(metrics.falsePositiveRate).toBeLessThanOrEqual(0.1);
  });

  it("rejects impossible camera sighting transitions and separates disconnected trails", () => {
    const sightings: SightingRecord[] = [
      {
        sightingId: "S1",
        recordingId: "R1",
        cameraId: "C1",
        cameraName: "Cam A",
        caseId: "CASE-1",
        timestampOffsetSeconds: 10,
        observedAt: "2026-12-10T11:00:00.000Z",
        latitude: 37.4275,
        longitude: -122.1697,
        boundingBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
        candidateObjectPath: "a.jpg",
        similarityScore: 0.85,
        similarityEvidence: [],
        reviewStatus: "CONFIRMED_CANDIDATE",
      },
      {
        sightingId: "S2",
        recordingId: "R2",
        cameraId: "C2",
        cameraName: "Cam Far",
        caseId: "CASE-1",
        timestampOffsetSeconds: 20,
        observedAt: "2026-12-10T11:00:10.000Z",
        latitude: 37.5, // ~8km away in 10 seconds -> impossible
        longitude: -122.2,
        boundingBox: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
        candidateObjectPath: "b.jpg",
        similarityScore: 0.8,
        similarityEvidence: [],
        reviewStatus: "PENDING_REVIEW",
      },
    ];

    const res = buildConsistentObjectTrails(sightings);
    expect(res.rejectedTransitions.length).toBe(1);
    expect(res.trails.length).toBe(2);
  });

  it("covers contradictory brand, distant location, multiple candidate ranking, and no-valid-match scenarios", () => {
    const lost = makeLost();

    // 3. Same category, contradictory brand
    const wrongBrand = makeFound({
      reportId: "FOUND-BRAND",
      publicAttributes: {
        ...makeFound().publicAttributes,
        brand: "AeroPack",
      },
    });
    const brandRes = calculateCandidateMatch(lost, wrongBrand);
    expect(brandRes.contradictions.some((c) => c.toLowerCase().includes("brand"))).toBe(true);
    expect(brandRes.rankingScore).toBeLessThan(
      calculateCandidateMatch(lost, makeFound()).rankingScore
    );

    // 4. Correct item, distant location (> 20km away)
    const distant = makeFound({
      reportId: "FOUND-DISTANT",
      foundLocation: {
        label: "Remote Campus",
        latitude: 37.65,
        longitude: -122.4,
        approximate: false,
      },
      foundTimestamp: "2026-12-10T16:00:00.000Z",
    });
    const distantRes = calculateCandidateMatch(lost, distant);
    expect(distantRes.signals.locationCompatibility).toBeLessThan(0.25);

    // 6. Multiple possible matches ranked cleanly
    const ranked = [wrongBrand, distant, makeFound()]
      .map((f) => calculateCandidateMatch(lost, f))
      .sort((a, b) => b.rankingScore - a.rankingScore);
    expect(ranked[0]!.foundReportId).toBe("FOUND-T1");

    // 7. No valid match (completely different category & colour)
    const unrelated = makeFound({
      reportId: "FOUND-NONE",
      category: "Watches",
      description: "Gold analog wristwatch with leather strap",
      publicAttributes: {
        itemName: "Gold Watch",
        brand: "Timex",
        model: "Classic",
        primaryColor: "gold",
        secondaryColor: "brown",
        distinctiveFeatures: ["leather strap"],
        accessories: [],
        contactPreference: "institutional_desk",
      },
    });
    const noMatchRes = calculateCandidateMatch(lost, unrelated);
    expect(noMatchRes.rankingScore).toBeLessThan(40);
    expect(["Weak Candidate", "Rejected"]).toContain(noMatchRes.rankingLabel);
  });
});
