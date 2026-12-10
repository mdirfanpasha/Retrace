import { haversineDistanceMeters } from "@/lib/utils";
import type { SightingRecord } from "@/types/domain";

export interface TrailSegmentCheck {
  fromSightingId: string;
  toSightingId: string;
  distanceMeters: number;
  deltaSeconds: number;
  impliedSpeedMps: number;
  plausible: boolean;
  reason: string;
}

export interface ReconstructedTrail {
  trailId: string;
  sightings: SightingRecord[];
  checks: TrailSegmentCheck[];
  summaryLabel: string;
}

const MAX_PLAUSIBLE_CAMPUS_SPEED_MPS = 5.5; // ~20 km/h upper bound for carrying/cycling across campus

/**
 * Evaluates spatial-temporal plausibility between chronological sightings.
 * Rejects impossible transitions and separates disconnected sighting sequences
 * into distinct possible trails rather than claiming continuous tracking.
 */
export function buildConsistentObjectTrails(rawSightings: SightingRecord[]): {
  trails: ReconstructedTrail[];
  rejectedTransitions: TrailSegmentCheck[];
} {
  if (rawSightings.length === 0) {
    return { trails: [], rejectedTransitions: [] };
  }

  const sorted = [...rawSightings]
    .filter((s) => s.reviewStatus !== "DISMISSED")
    .sort((a, b) => new Date(a.observedAt).getTime() - new Date(b.observedAt).getTime());

  const trails: ReconstructedTrail[] = [];
  const rejectedTransitions: TrailSegmentCheck[] = [];

  for (const sighting of sorted) {
    const activeTrail = trails[trails.length - 1];
    if (!activeTrail) {
      const trailId = `TRAIL-1`;
      sighting.trailGroupId = trailId;
      trails.push({
        trailId,
        sightings: [sighting],
        checks: [],
        summaryLabel: "Evidence-supported trail 1",
      });
      continue;
    }

    const prev = activeTrail.sightings[activeTrail.sightings.length - 1]!;
    const dist = haversineDistanceMeters(
      prev.latitude,
      prev.longitude,
      sighting.latitude,
      sighting.longitude
    );
    const deltaSeconds = Math.max(
      1,
      Math.round(
        (new Date(sighting.observedAt).getTime() - new Date(prev.observedAt).getTime()) / 1000
      )
    );
    const speed = dist / deltaSeconds;

    // Also split trail if time gap is > 2 hours without intermediate evidence
    const plausible = speed <= MAX_PLAUSIBLE_CAMPUS_SPEED_MPS && deltaSeconds <= 7200;
    const check: TrailSegmentCheck = {
      fromSightingId: prev.sightingId,
      toSightingId: sighting.sightingId,
      distanceMeters: dist,
      deltaSeconds,
      impliedSpeedMps: Number(speed.toFixed(2)),
      plausible,
      reason: plausible
        ? `Plausible campus movement (${dist}m in ${deltaSeconds}s, ${speed.toFixed(2)} m/s).`
        : speed > MAX_PLAUSIBLE_CAMPUS_SPEED_MPS
          ? `Rejected impossible transition: ${dist}m in ${deltaSeconds}s (${speed.toFixed(2)} m/s > ${MAX_PLAUSIBLE_CAMPUS_SPEED_MPS} m/s).`
          : `Disconnected sightings: ${Math.round(deltaSeconds / 60)} min gap; separated into distinct possible trail.`,
    };

    if (plausible) {
      sighting.trailGroupId = activeTrail.trailId;
      activeTrail.sightings.push(sighting);
      activeTrail.checks.push(check);
    } else {
      rejectedTransitions.push(check);
      const nextIdx = trails.length + 1;
      const trailId = `TRAIL-${nextIdx}`;
      sighting.trailGroupId = trailId;
      trails.push({
        trailId,
        sightings: [sighting],
        checks: [],
        summaryLabel: `Possible separate trail ${nextIdx}`,
      });
    }
  }

  return { trails, rejectedTransitions };
}
