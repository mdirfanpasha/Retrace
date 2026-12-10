import type { ReconstructedTrail } from "@/lib/agents/trail-builder";
import { getRecoveryDeskCoordinates, hasValidCoordinates } from "@/lib/maps/config";
import type { MapMarkerNode, TrailSegmentVisual } from "@/components/maps/campus-map";
import type {
  CameraRecord,
  FoundReport,
  LostReport,
  RecoveryRecord,
  SightingRecord,
} from "@/types/domain";

export function buildInvestigationMapData(params: {
  lostReport?: LostReport | null;
  foundReports?: FoundReport[];
  sightings: SightingRecord[];
  cameras: CameraRecord[];
  cameraRecordingCounts?: Record<string, number>;
  trails: ReconstructedTrail[];
  recovery?: RecoveryRecord | null;
}): { markers: MapMarkerNode[]; trailSegments: TrailSegmentVisual[] } {
  const {
    lostReport,
    foundReports = [],
    sightings,
    cameras,
    cameraRecordingCounts = {},
    trails,
    recovery,
  } = params;

  const markers: MapMarkerNode[] = [];

  if (lostReport) {
    markers.push({
      id: lostReport.reportId,
      kind: "lost",
      title: lostReport.publicAttributes.itemName,
      subtitle: lostReport.lastSeenLocation.label,
      latitude: lostReport.lastSeenLocation.latitude,
      longitude: lostReport.lastSeenLocation.longitude,
      approximate: lostReport.lastSeenLocation.approximate,
      timestamp: lostReport.lastSeenTimestamp,
      reportId: lostReport.reportId,
      caseId: lostReport.caseId,
      category: lostReport.category,
      status: lostReport.status,
    });
  }

  for (const f of foundReports) {
    markers.push({
      id: f.reportId,
      kind: "found",
      title: f.publicAttributes.itemName,
      subtitle: f.foundLocation.label,
      latitude: f.foundLocation.latitude,
      longitude: f.foundLocation.longitude,
      approximate: f.foundLocation.approximate,
      timestamp: f.foundTimestamp,
      reportId: f.reportId,
      category: f.category,
      status: f.status,
    });
  }

  // Sort sightings chronologically; highlight latest active sighting as last_known_sighting
  const activeSightings = [...sightings]
    .filter((s) => s.reviewStatus !== "DISMISSED")
    .sort((a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime());

  const lastSightingId = activeSightings[activeSightings.length - 1]?.sightingId;

  for (const s of activeSightings) {
    markers.push({
      id: s.sightingId,
      kind: s.sightingId === lastSightingId ? "last_known_sighting" : "sighting",
      title: `${s.cameraName} (${Math.round(s.similarityScore * 100)}%)`,
      subtitle: s.syntheticDemo
        ? "Synthetic Demonstration Candidate Appearance"
        : "Candidate Appearance",
      latitude: s.latitude,
      longitude: s.longitude,
      timestamp: s.observedAt,
      caseId: s.caseId,
      cameraId: s.cameraId,
      cameraName: s.cameraName,
      similarityScore: s.similarityScore,
      similarityEvidence: s.similarityEvidence,
      reviewStatus: s.reviewStatus,
    });
  }

  for (const c of cameras) {
    const assocCount = sightings.filter((s) => s.cameraId === c.cameraId).length;
    markers.push({
      id: `cam-${c.cameraId}`,
      kind: "camera",
      title: c.cameraName,
      subtitle: c.locationLabel,
      latitude: c.latitude,
      longitude: c.longitude,
      cameraId: c.cameraId,
      cameraName: c.cameraName,
      coverageZone: c.coverageDescription,
      coverageRadiusMeters: c.coverageRadiusMeters,
      authorized: c.authorized,
      recordingCount: cameraRecordingCounts[c.cameraId] ?? 0,
      associatedSightingsCount: assocCount,
    });
  }

  if (recovery) {
    const coords = getRecoveryDeskCoordinates(recovery.collectionLocation);
    markers.push({
      id: recovery.recoveryId,
      kind: "recovery",
      title: `Recovery Desk (${recovery.recoveryId})`,
      subtitle: recovery.collectionLocation,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      approximate: coords?.approximate ?? true,
      timestamp: recovery.completionTimestamp || recovery.scheduledCollectionTime,
      recoveryId: recovery.recoveryId,
      caseId: recovery.caseId,
      collectionLocation: recovery.collectionLocation,
      handoverConfirmed: recovery.handoverConfirmed,
    });
  }

  // Build polylines ONLY across plausible trail segments (never across rejected transitions)
  const trailSegments: TrailSegmentVisual[] = [];
  for (const trail of trails) {
    const validNodes = trail.sightings.filter((s) =>
      hasValidCoordinates(s.latitude, s.longitude)
    );
    for (let i = 0; i < validNodes.length - 1; i++) {
      const from = validNodes[i]!;
      const to = validNodes[i + 1]!;
      const bothReviewed =
        from.reviewStatus === "CONFIRMED_CANDIDATE" &&
        to.reviewStatus === "CONFIRMED_CANDIDATE";
      const anyConfirmed =
        from.reviewStatus === "CONFIRMED_CANDIDATE" ||
        to.reviewStatus === "CONFIRMED_CANDIDATE";

      trailSegments.push({
        id: `${trail.trailId}-${from.sightingId}-${to.sightingId}`,
        from: { lat: from.latitude, lng: from.longitude },
        to: { lat: to.latitude, lng: to.longitude },
        style: bothReviewed ? "human_reviewed" : anyConfirmed ? "confirmed" : "candidate",
        label: trail.checks[i]?.reason,
      });
    }
  }

  return { markers, trailSegments };
}
