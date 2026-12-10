import { LOCAL_EVAL_PERSONAS } from "@/lib/server/auth";
import {
  orchestrateFoundReportIntake,
  orchestrateLostReportIntake,
  recordAuditEvent,
} from "@/lib/agents/orchestrator";
import { retraceRepo } from "@/lib/server/repository";
import type {
  CameraRecord,
  CameraRecording,
  FoundReport,
  Institution,
  LostReport,
  SightingRecord,
} from "@/types/domain";

let seedPromise: Promise<void> | null = null;

export async function ensureNovaCampusSeeded(): Promise<void> {
  if (!retraceRepo.canSeedDemoData()) return;
  const existing = await retraceRepo.listLostReports(1);
  if (existing.length > 0) return;
  if (!seedPromise) {
    seedPromise = seedNovaCampusDemo().finally(() => {
      seedPromise = null;
    });
  }
  await seedPromise;
}

export async function resetAndSeedNovaCampusDemo(actorId = "SYSTEM"): Promise<{
  lostCount: number;
  foundCount: number;
  cameraCount: number;
  matchCount: number;
}> {
  if (!retraceRepo.hasAdminPrivileges()) {
    throw new Error("Admin or local test privileges required to reset demo data.");
  }
  await retraceRepo.clearAllForDemoReset();
  await seedNovaCampusDemo(actorId);
  await recordAuditEvent({
    actorId,
    actorRole: actorId === "SYSTEM" ? "SYSTEM" : "ADMIN",
    action: "RESET_DEMO_DATA",
    entityType: "institution",
    entityId: "nova-campus",
    result: "SUCCESS",
    details: "Restored reproducible Nova Campus synthetic demonstration scenario.",
  });

  const [lost, found, cams, matches] = await Promise.all([
    retraceRepo.listLostReports(50),
    retraceRepo.listFoundReports(50),
    retraceRepo.listCameras(),
    retraceRepo.listMatches(100),
  ]);

  return {
    lostCount: lost.length,
    foundCount: found.length,
    cameraCount: cams.length,
    matchCount: matches.length,
  };
}

export async function seedNovaCampusDemo(actorId = "SYSTEM"): Promise<void> {
  const now = new Date();
  const todayIso = (hour: number, minute: number) => {
    const d = new Date(now);
    d.setHours(hour, minute, 0, 0);
    return d.toISOString();
  };

  const inst: Institution = {
    institutionId: "nova-campus",
    name: "Nova Campus",
    description:
      "Synthetic university demonstration campus for RETRACE multimodal lost & found intelligence.",
    campusBoundary: {
      centerLat: 37.4281,
      centerLng: -122.1684,
      radiusMeters: 900,
    },
    settings: {
      retentionDays: 30,
      maxVerificationAttempts: 3,
      requireStaffHandoverApproval: true,
    },
    createdAt: now.toISOString(),
  };
  await retraceRepo.saveInstitution(inst);

  const isLocalFallback = retraceRepo.canSeedDemoData();
  if (isLocalFallback) {
    for (const user of Object.values(LOCAL_EVAL_PERSONAS)) {
      await retraceRepo.saveUser(user);
    }
  }

  // 5 Synthetic Nova Campus Cameras
  const cameras: CameraRecord[] = [
    {
      cameraId: "CAM-NOVA-A",
      institutionId: "nova-campus",
      cameraName: "Camera A — Library Entrance",
      locationLabel: "Main Library North Doors",
      latitude: 37.4275,
      longitude: -122.1697,
      coverageDescription: "North entrance vestibule and bag check lobby (synthetic demo zone).",
      coverageRadiusMeters: 45,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-B",
      institutionId: "nova-campus",
      cameraName: "Camera B — Academic Corridor",
      locationLabel: "Academic Wing B Ground Walkway",
      latitude: 37.4281,
      longitude: -122.1689,
      coverageDescription: "Covered walkway linking Main Library to Academic Hall.",
      coverageRadiusMeters: 40,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-C",
      institutionId: "nova-campus",
      cameraName: "Camera C — Cafeteria",
      locationLabel: "Student Commons Dining Concourse",
      latitude: 37.4286,
      longitude: -122.1681,
      coverageDescription: "East dining seating entrance and tray return aisle.",
      coverageRadiusMeters: 50,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-D",
      institutionId: "nova-campus",
      cameraName: "Camera D — East Gate",
      locationLabel: "Nova Campus East Transit Gate",
      latitude: 37.4292,
      longitude: -122.1672,
      coverageDescription: "Pedestrian exit gate toward East Transit Stop.",
      coverageRadiusMeters: 55,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
    {
      cameraId: "CAM-NOVA-E",
      institutionId: "nova-campus",
      cameraName: "Camera E — Student Union Plaza",
      locationLabel: "Central Quad & Union Steps",
      latitude: 37.427,
      longitude: -122.1685,
      coverageDescription: "Outdoor plaza steps and bike rack perimeter.",
      coverageRadiusMeters: 60,
      authorized: true,
      retentionPolicyDays: 30,
      createdAt: now.toISOString(),
    },
  ];
  for (const cam of cameras) {
    await retraceRepo.saveCamera(cam);
  }

  // In live Supabase mode, stop after institution + cameras unless local test personas are active
  // (real users authenticate with Supabase Auth UUIDs; demo recordings/reports use local persona IDs).
  if (!isLocalFallback && actorId) {
    return;
  }

  // Synthetic Labelled Recordings
  const recordings: CameraRecording[] = [
    {
      recordingId: "REC-SYN-A1",
      cameraId: "CAM-NOVA-A",
      institutionId: "nova-campus",
      storagePath: "synthetic-demo://nova-campus/cam-a-library-1100.mp4",
      recordingStart: todayIso(11, 0),
      durationSeconds: 900,
      uploadedBy: "staff-nova-1",
      uploadTime: now.toISOString(),
      processingStatus: "COMPLETED",
      syntheticDemo: true,
      label: "Synthetic Demonstration Footage — Library Entrance (11:00-11:15)",
      createdAt: now.toISOString(),
    },
    {
      recordingId: "REC-SYN-B1",
      cameraId: "CAM-NOVA-B",
      institutionId: "nova-campus",
      storagePath: "synthetic-demo://nova-campus/cam-b-corridor-1105.mp4",
      recordingStart: todayIso(11, 5),
      durationSeconds: 900,
      uploadedBy: "staff-nova-1",
      uploadTime: now.toISOString(),
      processingStatus: "COMPLETED",
      syntheticDemo: true,
      label: "Synthetic Demonstration Footage — Academic Corridor (11:05-11:20)",
      createdAt: now.toISOString(),
    },
    {
      recordingId: "REC-SYN-C1",
      cameraId: "CAM-NOVA-C",
      institutionId: "nova-campus",
      storagePath: "synthetic-demo://nova-campus/cam-c-cafeteria-1110.mp4",
      recordingStart: todayIso(11, 10),
      durationSeconds: 900,
      uploadedBy: "staff-nova-1",
      uploadTime: now.toISOString(),
      processingStatus: "COMPLETED",
      syntheticDemo: true,
      label: "Synthetic Demonstration Footage — Cafeteria (11:10-11:25)",
      createdAt: now.toISOString(),
    },
    {
      recordingId: "REC-SYN-D1",
      cameraId: "CAM-NOVA-D",
      institutionId: "nova-campus",
      storagePath: "synthetic-demo://nova-campus/cam-d-eastgate-1115.mp4",
      recordingStart: todayIso(11, 15),
      durationSeconds: 900,
      uploadedBy: "staff-nova-1",
      uploadTime: now.toISOString(),
      processingStatus: "COMPLETED",
      syntheticDemo: true,
      label: "Synthetic Demonstration Footage — East Gate (11:15-11:30)",
      createdAt: now.toISOString(),
    },
  ];
  for (const rec of recordings) {
    await retraceRepo.saveRecording(rec);
  }

  // 3 Lost Reports (with Signature Demo Black Backpack + red side pocket + white star patch)
  const lostItems: Array<{ report: LostReport; clues: string[] }> = [
    {
      report: {
        reportId: "LOST-NOVA-001",
        caseId: "CASE-NOVA-001",
        ownerId: "user-student-1",
        institutionId: "nova-campus",
        category: "Backpacks",
        description:
          "Black two-compartment campus backpack with a red side pocket and a white star patch stitched on the front flap.",
        publicAttributes: {
          itemName: "Black Backpack with Red Side Pocket",
          brand: "NorthTrail",
          model: "Commuter 24L",
          primaryColor: "black",
          secondaryColor: "red",
          distinctiveFeatures: ["white star patch", "red side pocket", "two compartments"],
          accessories: ["carabiner clip"],
          contactPreference: "in_app",
        },
        lastSeenLocation: {
          label: "Nova Campus Main Library — 2nd Floor Study Table",
          latitude: 37.4275,
          longitude: -122.1696,
          approximate: false,
        },
        lastSeenTimestamp: todayIso(11, 0),
        status: "PENDING",
        createdAt: todayIso(11, 30),
        updatedAt: todayIso(11, 30),
      },
      clues: [
        "Yellow smiley sticker inside the front zippered pouch",
        "Small scuff mark near bottom-left strap buckle",
      ],
    },
    {
      report: {
        reportId: "LOST-NOVA-002",
        caseId: "CASE-NOVA-002",
        ownerId: "user-student-1",
        institutionId: "nova-campus",
        category: "Laptops",
        description:
          "Silver 14-inch aluminium laptop inside a charcoal padded sleeve left near the lecture podium.",
        publicAttributes: {
          itemName: "Silver 14-inch Laptop",
          brand: "ZenBook",
          model: "14 OLED",
          primaryColor: "silver",
          secondaryColor: "gray",
          distinctiveFeatures: ["charcoal padded sleeve", "silver aluminium lid"],
          accessories: ["USB-C adapter"],
          contactPreference: "institutional_desk",
        },
        lastSeenLocation: {
          label: "Academic Hall Room 204",
          latitude: 37.4281,
          longitude: -122.1688,
          approximate: false,
        },
        lastSeenTimestamp: todayIso(9, 30),
        status: "PENDING",
        createdAt: todayIso(10, 0),
        updatedAt: todayIso(10, 0),
      },
      clues: ["Geometric hexagon sticker on inner palm rest", "Tiny dent beside right hinge"],
    },
    {
      report: {
        reportId: "LOST-NOVA-003",
        caseId: "CASE-NOVA-003",
        ownerId: "user-finder-1",
        institutionId: "nova-campus",
        category: "Headphones",
        description:
          "Matte black over-ear wireless noise-cancelling headphones in a hard zip case.",
        publicAttributes: {
          itemName: "Matte Black Wireless Headphones",
          brand: "SoundCore",
          model: "Space Q45",
          primaryColor: "black",
          secondaryColor: "none",
          distinctiveFeatures: ["hard zip carry case", "matte black earcups"],
          accessories: ["audio cable"],
          contactPreference: "in_app",
        },
        lastSeenLocation: {
          label: "Student Union Cafeteria West Booth",
          latitude: 37.4285,
          longitude: -122.1682,
          approximate: true,
        },
        lastSeenTimestamp: todayIso(13, 15),
        status: "PENDING",
        createdAt: todayIso(13, 45),
        updatedAt: todayIso(13, 45),
      },
      clues: ["Blue silicone band wrapped around left earcup hinge"],
    },
  ];

  for (const item of lostItems) {
    await orchestrateLostReportIntake({
      report: item.report,
      privateOwnershipClues: item.clues,
    });
  }

  // Found Reports + Similar-Looking Decoys (so real deterministic matching & contradiction penalties run!)
  const foundItems: FoundReport[] = [
    {
      reportId: "FOUND-NOVA-001",
      finderId: "user-finder-1",
      institutionId: "nova-campus",
      category: "Backpacks",
      description:
        "Found a black backpack left near the East Gate bench featuring a red side pocket, two compartments, and a white star patch on the front.",
      publicAttributes: {
        itemName: "Black Backpack with Red Side Pocket",
        brand: "NorthTrail",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "red",
        distinctiveFeatures: ["white star patch", "red side pocket", "two compartments"],
        accessories: ["carabiner clip"],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "Nova Campus East Gate Bench",
        latitude: 37.4291,
        longitude: -122.1673,
        approximate: false,
      },
      foundTimestamp: todayIso(11, 25),
      storageLocationPrivate: "Nova Campus Security Desk — Locker B-14",
      staffReference: "SEC-LOG-402",
      status: "PENDING",
      createdAt: todayIso(11, 35),
      updatedAt: todayIso(11, 35),
    },
    {
      reportId: "FOUND-NOVA-DECOY-1",
      finderId: "staff-nova-1",
      institutionId: "nova-campus",
      category: "Backpacks",
      description:
        "Decoy similar backpack: black backpack with a blue side pocket and no patch, found in Academic Corridor.",
      publicAttributes: {
        itemName: "Black Backpack (Blue Side Pocket Decoy)",
        brand: "NorthTrail",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "blue",
        distinctiveFeatures: ["blue side pocket", "no star patch"],
        accessories: [],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "Academic Corridor Locker Bay",
        latitude: 37.4281,
        longitude: -122.1689,
        approximate: false,
      },
      foundTimestamp: todayIso(11, 10),
      storageLocationPrivate: "Nova Campus Security Desk — Shelf C-02",
      status: "PENDING",
      createdAt: todayIso(11, 20),
      updatedAt: todayIso(11, 20),
    },
    {
      reportId: "FOUND-NOVA-DECOY-2",
      finderId: "staff-nova-1",
      institutionId: "nova-campus",
      category: "Backpacks",
      description:
        "Plain black backpack found early morning near Athletic Field before 9 AM; no coloured pockets.",
      publicAttributes: {
        itemName: "Plain Black Backpack (Early Timestamp Decoy)",
        brand: "Generic",
        model: "Unknown",
        primaryColor: "black",
        secondaryColor: "none",
        distinctiveFeatures: ["plain canvas"],
        accessories: [],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "West Athletic Field Bleachers",
        latitude: 37.4262,
        longitude: -122.172,
        approximate: true,
      },
      foundTimestamp: todayIso(8, 30),
      storageLocationPrivate: "Athletics Lost Box 04",
      status: "PENDING",
      createdAt: todayIso(8, 45),
      updatedAt: todayIso(8, 45),
    },
    {
      reportId: "FOUND-NOVA-002",
      finderId: "user-finder-1",
      institutionId: "nova-campus",
      category: "Laptops",
      description: "Silver 14-inch laptop inside a charcoal padded sleeve handed in from Room 204.",
      publicAttributes: {
        itemName: "Silver Laptop in Charcoal Sleeve",
        brand: "ZenBook",
        model: "14 OLED",
        primaryColor: "silver",
        secondaryColor: "gray",
        distinctiveFeatures: ["charcoal padded sleeve", "silver aluminium lid"],
        accessories: ["USB-C adapter"],
        contactPreference: "institutional_desk",
      },
      foundLocation: {
        label: "Academic Hall Room 204",
        latitude: 37.4281,
        longitude: -122.1688,
        approximate: false,
      },
      foundTimestamp: todayIso(10, 5),
      storageLocationPrivate: "IT Services Vault — Drawer 2",
      status: "PENDING",
      createdAt: todayIso(10, 15),
      updatedAt: todayIso(10, 15),
    },
  ];

  for (const found of foundItems) {
    await orchestrateFoundReportIntake({ report: found });
  }

  // Synthetic Demonstration Sightings for CASE-NOVA-001 (explicitly marked syntheticDemo: true)
  const syntheticSightings: SightingRecord[] = [
    {
      sightingId: "SIGHT-SYN-01",
      recordingId: "REC-SYN-A1",
      cameraId: "CAM-NOVA-A",
      cameraName: "Camera A — Library Entrance",
      caseId: "CASE-NOVA-001",
      timestampOffsetSeconds: 240,
      observedAt: todayIso(11, 4),
      latitude: 37.4275,
      longitude: -122.1697,
      boundingBox: { x: 0.42, y: 0.38, width: 0.14, height: 0.22 },
      candidateObjectPath: "synthetic-demo://crops/case-nova-001-cam-a.png",
      similarityScore: 0.89,
      similarityEvidence: [
        "Synthetic demonstration crop: black backpack profile with red side accent",
        "Observed 4 minutes after last-seen timestamp at Library Entrance",
      ],
      reviewStatus: "CONFIRMED_CANDIDATE",
      trailGroupId: "TRAIL-1",
      syntheticDemo: true,
    },
    {
      sightingId: "SIGHT-SYN-02",
      recordingId: "REC-SYN-B1",
      cameraId: "CAM-NOVA-B",
      cameraName: "Camera B — Academic Corridor",
      caseId: "CASE-NOVA-001",
      timestampOffsetSeconds: 180,
      observedAt: todayIso(11, 8),
      latitude: 37.4281,
      longitude: -122.1689,
      boundingBox: { x: 0.51, y: 0.41, width: 0.12, height: 0.2 },
      candidateObjectPath: "synthetic-demo://crops/case-nova-001-cam-b.png",
      similarityScore: 0.86,
      similarityEvidence: [
        "Synthetic demonstration crop: black pack with white emblem visible on flap",
        "Spatial-temporal consistency: 97m from Camera A in 240s",
      ],
      reviewStatus: "CONFIRMED_CANDIDATE",
      trailGroupId: "TRAIL-1",
      syntheticDemo: true,
    },
    {
      sightingId: "SIGHT-SYN-03",
      recordingId: "REC-SYN-C1",
      cameraId: "CAM-NOVA-C",
      cameraName: "Camera C — Cafeteria",
      caseId: "CASE-NOVA-001",
      timestampOffsetSeconds: 120,
      observedAt: todayIso(11, 12),
      latitude: 37.4286,
      longitude: -122.1681,
      boundingBox: { x: 0.34, y: 0.44, width: 0.13, height: 0.21 },
      candidateObjectPath: "synthetic-demo://crops/case-nova-001-cam-c.png",
      similarityScore: 0.84,
      similarityEvidence: [
        "Synthetic demonstration crop: two-compartment black pack with red pocket",
        "Spatial-temporal consistency: 89m from Camera B in 240s",
      ],
      reviewStatus: "PENDING_REVIEW",
      trailGroupId: "TRAIL-1",
      syntheticDemo: true,
    },
    {
      sightingId: "SIGHT-SYN-04",
      recordingId: "REC-SYN-D1",
      cameraId: "CAM-NOVA-D",
      cameraName: "Camera D — East Gate",
      caseId: "CASE-NOVA-001",
      timestampOffsetSeconds: 180,
      observedAt: todayIso(11, 18),
      latitude: 37.4292,
      longitude: -122.1672,
      boundingBox: { x: 0.58, y: 0.47, width: 0.15, height: 0.23 },
      candidateObjectPath: "synthetic-demo://crops/case-nova-001-cam-d.png",
      similarityScore: 0.91,
      similarityEvidence: [
        "Synthetic demonstration crop: candidate appearance near East Gate bench",
        "Last known sighting 7 minutes before FOUND-NOVA-001 was logged nearby",
      ],
      reviewStatus: "PENDING_REVIEW",
      trailGroupId: "TRAIL-1",
      syntheticDemo: true,
    },
  ];

  for (const s of syntheticSightings) {
    await retraceRepo.saveSighting(s);
  }
}
