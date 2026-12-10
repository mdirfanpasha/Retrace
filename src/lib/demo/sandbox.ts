import { calculateCandidateMatch } from "@/lib/matching/matching-engine";
import { buildConsistentObjectTrails } from "@/lib/agents/trail-builder";
import { DEFAULT_MATCHING_WEIGHTS } from "@/lib/constants/categories";
import type {
  AgentRunRecord,
  CameraRecord,
  CandidateMatch,
  FoundReport,
  LostReport,
  SightingRecord,
} from "@/types/domain";

export interface DemoSandboxSnapshot {
  isDemoData: true;
  institutionName: string;
  lostReports: LostReport[];
  foundReports: FoundReport[];
  matches: CandidateMatch[];
  cameras: CameraRecord[];
  sightings: SightingRecord[];
  trails: ReturnType<typeof buildConsistentObjectTrails>;
  agentRuns: AgentRunRecord[];
  recoveryPreview: {
    caseId: string;
    verificationStatus: string;
    recoveryStatus: string;
    collectionLocation: string;
    note: string;
  };
  weights: typeof DEFAULT_MATCHING_WEIGHTS;
  lastResetAt: string;
}

function buildInitialSandboxData(): {
  lostReports: LostReport[];
  foundReports: FoundReport[];
  cameras: CameraRecord[];
  sightings: SightingRecord[];
  agentRuns: AgentRunRecord[];
  lastResetAt: string;
} {
  const now = new Date();
  const todayIso = (hour: number, minute: number) => {
    const d = new Date(now);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  const cameras: CameraRecord[] = [
    {
      cameraId: "CAM-NOVA-A",
      institutionId: "nova-campus-demo",
      cameraName: "Camera A — Library Entrance (DEMO)",
      locationLabel: "Main Library Entrance",
      latitude: 37.4275,
      longitude: -122.1697,
      coverageDescription: "Synthetic demo coverage of library south doors.",
      coverageRadiusMeters: 65,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-B",
      institutionId: "nova-campus-demo",
      cameraName: "Camera B — Academic Corridor (DEMO)",
      locationLabel: "Academic Hall Room 204",
      latitude: 37.4281,
      longitude: -122.1688,
      coverageDescription: "Synthetic demo hallway overlooking main staircase.",
      coverageRadiusMeters: 55,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-C",
      institutionId: "nova-campus-demo",
      cameraName: "Camera C — Campus Cafeteria (DEMO)",
      locationLabel: "Campus Cafeteria",
      latitude: 37.4286,
      longitude: -122.1681,
      coverageDescription: "Synthetic demo food-court patio & dining entrance.",
      coverageRadiusMeters: 60,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-D",
      institutionId: "nova-campus-demo",
      cameraName: "Camera D — East Transit Gate (DEMO)",
      locationLabel: "East Transit Gate",
      latitude: 37.4292,
      longitude: -122.1672,
      coverageDescription: "Synthetic demo bus loop & east turnstile.",
      coverageRadiusMeters: 70,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-E",
      institutionId: "nova-campus-demo",
      cameraName: "Camera E — Student Union Plaza (DEMO)",
      locationLabel: "Student Union Plaza",
      latitude: 37.427,
      longitude: -122.1685,
      coverageDescription: "Synthetic demo outdoor plaza & bike racks.",
      coverageRadiusMeters: 65,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
  ];

  const lostReports: LostReport[] = [
    {
      reportId: "LOST-DEMO-001",
      caseId: "CASE-DEMO-001",
      ownerId: "demo-visitor-a",
      institutionId: "nova-campus-demo",
      category: "Backpacks",
      description:
        "[DEMO DATA] Black two-compartment campus backpack with a red side pocket and a white star patch stitched on the front flap.",
      publicAttributes: {
        itemName: "Black Backpack (Red Pocket & Star Patch)",
        brand: "NorthTrail",
        model: "Commuter 24L",
        primaryColor: "black",
        secondaryColor: "red",
        distinctiveFeatures: ["red side pocket", "white star patch", "two compartments"],
        accessories: ["silver carabiner"],
        contactPreference: "in_app",
      },
      visualFingerprint: {
        category: "Backpacks",
        primaryColor: "black",
        secondaryColor: "red",
        brand: "NorthTrail",
        model: "Commuter 24L",
        shape: "rectangular",
        visibleFeatures: ["red side pocket", "white star patch", "two compartments"],
        accessories: ["silver carabiner"],
        condition: "good",
        uncertainAttributes: [],
        sourceNotes: ["Synthetic Nova Campus demonstration fixture"],
        modelIdentifier: "demo-fixture-v1",
        embeddingVersion: "demo-fixture",
        embeddingStatus: "local_fallback",
        extractionTimestamp: todayIso(11, 2),
        processingStatus: "COMPLETED",
      },
      lastSeenLocation: {
        label: "Main Library Entrance (DEMO)",
        locationLabel: "Main Library Entrance (DEMO)",
        latitude: 37.4275,
        longitude: -122.1697,
        approximate: false,
        locationSource: "campus_landmark",
        confirmedByUser: true,
      },
      lastSeenTimestamp: todayIso(11, 0),
      status: "POTENTIAL_MATCH",
      createdAt: todayIso(11, 5),
      updatedAt: todayIso(11, 30),
    },
    {
      reportId: "LOST-DEMO-002",
      caseId: "CASE-DEMO-002",
      ownerId: "demo-visitor-b",
      institutionId: "nova-campus-demo",
      category: "Laptops",
      description:
        "[DEMO DATA] Silver 14-inch aluminum laptop in a charcoal neoprene sleeve with a teal geometric sticker.",
      publicAttributes: {
        itemName: "Silver 14-inch Laptop",
        brand: "ZenBook",
        model: "14 OLED",
        primaryColor: "silver",
        secondaryColor: "charcoal",
        distinctiveFeatures: ["teal geometric sticker", "charcoal sleeve"],
        accessories: ["USB-C adapter"],
        contactPreference: "institutional_desk",
      },
      lastSeenLocation: {
        label: "Academic Hall Room 204 (DEMO)",
        locationLabel: "Academic Hall Room 204 (DEMO)",
        latitude: 37.4281,
        longitude: -122.1688,
        approximate: false,
        locationSource: "campus_landmark",
        confirmedByUser: true,
      },
      lastSeenTimestamp: todayIso(10, 15),
      status: "POTENTIAL_MATCH",
      createdAt: todayIso(10, 30),
      updatedAt: todayIso(11, 10),
    },
  ];

  const foundReports: FoundReport[] = [
    {
      reportId: "FOUND-DEMO-001",
      finderId: "demo-finder-1",
      institutionId: "nova-campus-demo",
      category: "Backpacks",
      description:
        "[DEMO DATA] Black NorthTrail backpack with a bright red side water-bottle pocket and a white star patch on the front.",
      publicAttributes: {
        itemName: "Black Backpack w/ Red Pocket & Star Patch",
        brand: "NorthTrail",
        model: "Commuter 24L",
        primaryColor: "black",
        secondaryColor: "red",
        distinctiveFeatures: ["red side pocket", "white star patch", "two compartments"],
        accessories: ["silver carabiner"],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "East Transit Gate (DEMO)",
        locationLabel: "East Transit Gate (DEMO)",
        latitude: 37.4291,
        longitude: -122.1673,
        approximate: false,
        locationSource: "campus_landmark",
        confirmedByUser: true,
      },
      foundTimestamp: todayIso(11, 25),
      storageLocationPrivate: "DEMO — Protected from public view (Campus Security Desk)",
      status: "POTENTIAL_MATCH",
      createdAt: todayIso(11, 30),
      updatedAt: todayIso(11, 30),
    },
    {
      reportId: "FOUND-DEMO-DECOY-1",
      finderId: "demo-finder-2",
      institutionId: "nova-campus-demo",
      category: "Backpacks",
      description:
        "[DEMO DECOY] Black backpack with a blue side pocket and yellow lightning patch near the cafeteria.",
      publicAttributes: {
        itemName: "Black Backpack (Blue Pocket Decoy)",
        brand: "NorthTrail",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "blue",
        distinctiveFeatures: ["blue side pocket", "yellow lightning patch"],
        accessories: [],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "Campus Cafeteria (DEMO)",
        locationLabel: "Campus Cafeteria (DEMO)",
        latitude: 37.4286,
        longitude: -122.1681,
        approximate: false,
        locationSource: "campus_landmark",
        confirmedByUser: true,
      },
      foundTimestamp: todayIso(11, 40),
      storageLocationPrivate: "DEMO — Protected from public view",
      status: "PENDING",
      createdAt: todayIso(11, 45),
      updatedAt: todayIso(11, 45),
    },
    {
      reportId: "FOUND-DEMO-DECOY-2",
      finderId: "demo-finder-3",
      institutionId: "nova-campus-demo",
      category: "Backpacks",
      description:
        "[DEMO DECOY] Plain black single-zip backpack turned in early morning before the lost item was even misplaced.",
      publicAttributes: {
        itemName: "Plain Black Backpack (Early Timestamp Decoy)",
        brand: "Generic",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "black",
        distinctiveFeatures: ["plain front pocket"],
        accessories: [],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "Student Union Plaza (DEMO)",
        locationLabel: "Student Union Plaza (DEMO)",
        latitude: 37.427,
        longitude: -122.1685,
        approximate: false,
        locationSource: "campus_landmark",
        confirmedByUser: true,
      },
      foundTimestamp: todayIso(8, 30),
      storageLocationPrivate: "DEMO — Protected from public view",
      status: "PENDING",
      createdAt: todayIso(8, 45),
      updatedAt: todayIso(8, 45),
    },
    {
      reportId: "FOUND-DEMO-002",
      finderId: "demo-finder-4",
      institutionId: "nova-campus-demo",
      category: "Laptops",
      description:
        "[DEMO DATA] Silver 14-inch ZenBook laptop inside a charcoal sleeve with a teal geometric sticker.",
      publicAttributes: {
        itemName: "Silver 14-inch Laptop in Charcoal Sleeve",
        brand: "ZenBook",
        model: "14 OLED",
        primaryColor: "silver",
        secondaryColor: "charcoal",
        distinctiveFeatures: ["teal geometric sticker", "charcoal sleeve"],
        accessories: ["USB-C adapter"],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "Academic Hall Room 204 (DEMO)",
        locationLabel: "Academic Hall Room 204 (DEMO)",
        latitude: 37.4281,
        longitude: -122.1688,
        approximate: false,
        locationSource: "campus_landmark",
        confirmedByUser: true,
      },
      foundTimestamp: todayIso(10, 50),
      storageLocationPrivate: "DEMO — Protected from public view",
      status: "POTENTIAL_MATCH",
      createdAt: todayIso(11, 0),
      updatedAt: todayIso(11, 0),
    },
  ];

  const sightings: SightingRecord[] = [
    {
      sightingId: "SIG-DEMO-001",
      recordingId: "REC-SYN-A1",
      cameraId: "CAM-NOVA-A",
      cameraName: "Camera A — Library Entrance (DEMO)",
      caseId: "CASE-DEMO-001",
      observedAt: todayIso(11, 4),
      timestampOffsetSeconds: 240,
      boundingBox: { x: 180, y: 140, width: 88, height: 112 },
      candidateObjectPath: "synthetic-demo://sighting-001",
      similarityScore: 0.88,
      similarityEvidence: [
        "[SYNTHETIC DEMO] Black backpack with red side accent spotted leaving Main Library Entrance.",
      ],
      reviewStatus: "CONFIRMED_CANDIDATE",
      syntheticDemo: true,
      latitude: 37.4275,
      longitude: -122.1697,
    },
    {
      sightingId: "SIG-DEMO-002",
      recordingId: "REC-SYN-B1",
      cameraId: "CAM-NOVA-B",
      cameraName: "Camera B — Academic Corridor (DEMO)",
      caseId: "CASE-DEMO-001",
      observedAt: todayIso(11, 11),
      timestampOffsetSeconds: 360,
      boundingBox: { x: 240, y: 160, width: 82, height: 108 },
      candidateObjectPath: "synthetic-demo://sighting-002",
      similarityScore: 0.84,
      similarityEvidence: [
        "[SYNTHETIC DEMO] Plausible walking transition through Academic Corridor.",
      ],
      reviewStatus: "PENDING_REVIEW",
      syntheticDemo: true,
      latitude: 37.4281,
      longitude: -122.1688,
    },
    {
      sightingId: "SIG-DEMO-003",
      recordingId: "REC-SYN-C1",
      cameraId: "CAM-NOVA-C",
      cameraName: "Camera C — Campus Cafeteria (DEMO)",
      caseId: "CASE-DEMO-001",
      observedAt: todayIso(11, 17),
      timestampOffsetSeconds: 420,
      boundingBox: { x: 310, y: 155, width: 84, height: 110 },
      candidateObjectPath: "synthetic-demo://sighting-003",
      similarityScore: 0.82,
      similarityEvidence: [
        "[SYNTHETIC DEMO] Candidate dark backpack with red side pocket near Cafeteria patio.",
      ],
      reviewStatus: "PENDING_REVIEW",
      syntheticDemo: true,
      latitude: 37.4286,
      longitude: -122.1681,
    },
    {
      sightingId: "SIG-DEMO-004",
      recordingId: "REC-SYN-D1",
      cameraId: "CAM-NOVA-D",
      cameraName: "Camera D — East Transit Gate (DEMO)",
      caseId: "CASE-DEMO-001",
      observedAt: todayIso(11, 23),
      timestampOffsetSeconds: 480,
      boundingBox: { x: 145, y: 132, width: 92, height: 116 },
      candidateObjectPath: "synthetic-demo://sighting-004",
      similarityScore: 0.91,
      similarityEvidence: [
        "[SYNTHETIC DEMO] Last known candidate sighting near East Transit Gate before hand-in.",
      ],
      reviewStatus: "CONFIRMED_CANDIDATE",
      syntheticDemo: true,
      latitude: 37.4292,
      longitude: -122.1672,
    },
  ];

  const agentRuns: AgentRunRecord[] = [
    {
      runId: "RUN-DEMO-1",
      executionId: "EXEC-DEMO-1",
      caseId: "CASE-DEMO-001",
      agentId: "AGENT_1_INTAKE",
      operation: "Validate demo lost report & isolate private clues",
      inputReference: "LOST-DEMO-001",
      structuredOutput: {
        status: "INTAKE_COMPLETE",
        privateEvidenceIsolated: true,
        syntheticDemo: true,
      },
      executionStatus: "SUCCESS",
      createdAt: todayIso(11, 5),
    },
    {
      runId: "RUN-DEMO-2",
      executionId: "EXEC-DEMO-2",
      caseId: "CASE-DEMO-001",
      agentId: "AGENT_2_VISUAL_INTELLIGENCE",
      operation: "Extract structured visual attributes",
      inputReference: "LOST-DEMO-001",
      structuredOutput: {
        primaryColor: "black",
        secondaryColor: "red",
        visibleFeatures: ["red side pocket", "white star patch"],
        syntheticDemo: true,
      },
      executionStatus: "SUCCESS",
      createdAt: todayIso(11, 6),
    },
    {
      runId: "RUN-DEMO-3",
      executionId: "EXEC-DEMO-3",
      caseId: "CASE-DEMO-001",
      agentId: "AGENT_3_MATCHING",
      operation: "Deterministic weighted candidate ranking & decoy penalty",
      inputReference: "CASE-DEMO-001",
      structuredOutput: { evaluatedCandidates: 4, topMatch: "FOUND-DEMO-001", decoysPenalized: 2 },
      executionStatus: "SUCCESS",
      createdAt: todayIso(11, 31),
    },
    {
      runId: "RUN-DEMO-4",
      executionId: "EXEC-DEMO-4",
      caseId: "CASE-DEMO-001",
      agentId: "AGENT_4_INVESTIGATION",
      operation: "Build consistent spatial-temporal sighting trail",
      inputReference: "CASE-DEMO-001",
      structuredOutput: { camerasChecked: 5, sightingsLinked: 4, syntheticDemo: true },
      executionStatus: "SUCCESS",
      createdAt: todayIso(11, 38),
    },
    {
      runId: "RUN-DEMO-5",
      executionId: "EXEC-DEMO-5",
      caseId: "CASE-DEMO-001",
      agentId: "AGENT_5_OWNERSHIP_VERIFICATION",
      operation: "Prepare private ownership verification prompt (redacted in demo)",
      inputReference: "FOUND-DEMO-001",
      structuredOutput: { challengeReady: true, privateCluesExposed: false },
      executionStatus: "SUCCESS",
      createdAt: todayIso(11, 39),
    },
    {
      runId: "RUN-DEMO-6",
      executionId: "EXEC-DEMO-6",
      caseId: "CASE-DEMO-001",
      agentId: "AGENT_6_RECOVERY",
      operation: "Simulated staff handover preview ready",
      inputReference: "CASE-DEMO-001",
      structuredOutput: { recoveryStatus: "AWAITING_STAFF_APPROVAL_DEMO", productionWrites: 0 },
      executionStatus: "SUCCESS",
      createdAt: todayIso(11, 40),
    },
  ];

  return {
    lostReports,
    foundReports,
    cameras,
    sightings,
    agentRuns,
    lastResetAt: now.toISOString(),
  };
}

let sandboxState = buildInitialSandboxData();

function recomputeMatches(): CandidateMatch[] {
  const matches: CandidateMatch[] = [];
  for (const lost of sandboxState.lostReports) {
    for (const found of sandboxState.foundReports) {
      if (lost.category !== found.category) continue;
      matches.push(calculateCandidateMatch(lost, found, DEFAULT_MATCHING_WEIGHTS));
    }
  }
  return matches.sort((a, b) => b.rankingScore - a.rankingScore);
}

export function getDemoSandboxSnapshot(): DemoSandboxSnapshot {
  return {
    isDemoData: true,
    institutionName: "Nova Campus (Synthetic Demo Sandbox)",
    lostReports: [...sandboxState.lostReports],
    foundReports: [...sandboxState.foundReports],
    matches: recomputeMatches(),
    cameras: [...sandboxState.cameras],
    sightings: [...sandboxState.sightings],
    trails: buildConsistentObjectTrails(sandboxState.sightings),
    agentRuns: [...sandboxState.agentRuns],
    recoveryPreview: {
      caseId: "CASE-DEMO-001",
      verificationStatus: "DEMO_READY",
      recoveryStatus: "SIMULATED_PREVIEW",
      collectionLocation: "Nova Campus Security Desk (Simulated)",
      note: "Public demo mode never accesses production user accounts, private ownership clues, or real CCTV footage.",
    },
    weights: DEFAULT_MATCHING_WEIGHTS,
    lastResetAt: sandboxState.lastResetAt,
  };
}

export function resetDemoSandbox(): DemoSandboxSnapshot {
  sandboxState = buildInitialSandboxData();
  return getDemoSandboxSnapshot();
}

export function createDemoLostReport(input: {
  itemName: string;
  category: LostReport["category"];
  primaryColor: string;
  secondaryColor?: string;
  description: string;
  distinctiveFeatures: string[];
  locationLabel: string;
  latitude: number;
  longitude: number;
}): DemoSandboxSnapshot {
  if (sandboxState.lostReports.length >= 25) {
    sandboxState.lostReports = sandboxState.lostReports.slice(0, 2);
  }
  const idNum = sandboxState.lostReports.length + 1;
  const now = new Date().toISOString();
  const reportId = `LOST-DEMO-SANDBOX-${idNum}`;
  const caseId = `CASE-DEMO-SANDBOX-${idNum}`;

  const created: LostReport = {
    reportId,
    caseId,
    ownerId: "demo-sandbox-visitor",
    institutionId: "nova-campus-demo",
    category: input.category,
    description: `[DEMO SANDBOX] ${input.description}`,
    publicAttributes: {
      itemName: input.itemName,
      brand: "Demo Entry",
      model: "Unknown",
      primaryColor: input.primaryColor,
      secondaryColor: input.secondaryColor || "None",
      distinctiveFeatures: input.distinctiveFeatures,
      accessories: [],
      contactPreference: "in_app",
    },
    lastSeenLocation: {
      label: input.locationLabel,
      locationLabel: input.locationLabel,
      latitude: input.latitude,
      longitude: input.longitude,
      approximate: false,
      locationSource: "campus_landmark",
      confirmedByUser: true,
    },
    lastSeenTimestamp: now,
    status: "POTENTIAL_MATCH",
    createdAt: now,
    updatedAt: now,
  };

  sandboxState.lostReports = [created, ...sandboxState.lostReports];
  return getDemoSandboxSnapshot();
}

export function createDemoFoundReport(input: {
  itemName: string;
  category: FoundReport["category"];
  primaryColor: string;
  secondaryColor?: string;
  description: string;
  distinctiveFeatures: string[];
  locationLabel: string;
  latitude: number;
  longitude: number;
}): DemoSandboxSnapshot {
  if (sandboxState.foundReports.length >= 25) {
    sandboxState.foundReports = sandboxState.foundReports.slice(0, 4);
  }
  const idNum = sandboxState.foundReports.length + 1;
  const now = new Date().toISOString();
  const reportId = `FOUND-DEMO-SANDBOX-${idNum}`;

  const created: FoundReport = {
    reportId,
    finderId: "demo-sandbox-finder",
    institutionId: "nova-campus-demo",
    category: input.category,
    description: `[DEMO SANDBOX] ${input.description}`,
    publicAttributes: {
      itemName: input.itemName,
      brand: "Demo Entry",
      model: "Unknown",
      primaryColor: input.primaryColor,
      secondaryColor: input.secondaryColor || "None",
      distinctiveFeatures: input.distinctiveFeatures,
      accessories: [],
      contactPreference: "institutional_desk",
    },
    foundLocation: {
      label: input.locationLabel,
      locationLabel: input.locationLabel,
      latitude: input.latitude,
      longitude: input.longitude,
      approximate: false,
      locationSource: "campus_landmark",
      confirmedByUser: true,
    },
    foundTimestamp: now,
    storageLocationPrivate: "DEMO — Protected from public view",
    status: "PENDING",
    createdAt: now,
    updatedAt: now,
  };

  sandboxState.foundReports = [created, ...sandboxState.foundReports];
  return getDemoSandboxSnapshot();
}
