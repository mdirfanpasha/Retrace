"use client";

import dynamic from "next/dynamic";
import * as React from "react";
import { Compass, Eye, EyeOff, List, MapPin, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/alert";
import { MAP_CONFIG, NOVA_CAMPUS_COORDINATE_PRESETS, hasValidCoordinates } from "@/lib/maps/config";
import { MARKER_STYLE_META, type MapEntityKind, type MapMarkerNode } from "@/lib/maps/markers";
import type { TrailSegmentVisual } from "@/components/maps/leaflet-campus-map";
import { formatTimestamp, haversineDistanceMeters } from "@/lib/utils";

export type { MapEntityKind, MapMarkerNode } from "@/lib/maps/markers";
export type { TrailSegmentVisual } from "@/components/maps/leaflet-campus-map";

const DynamicLeafletMap = dynamic(() => import("./leaflet-campus-map"), {
  ssr: false,
  loading: () => (
    <div
      className="flex h-[420px] w-full items-center justify-center rounded-[20px] border border-white/85 bg-white/70 text-sm text-[#546D67]"
      role="status"
    >
      Loading OpenStreetMap view…
    </div>
  ),
});

interface CampusMapProps {
  markers: MapMarkerNode[];
  trailSegments?: TrailSegmentVisual[];
  trailCoordinates?: Array<{ lat: number; lng: number }>;
  onSelectLocation?: (coords: { latitude: number; longitude: number }) => void;
  onSelectMarker?: (marker: MapMarkerNode) => void;
  onInvestigateCamera?: (cameraId: string) => void;
  interactivePicker?: boolean;
  center?: { lat: number; lng: number };
  selectedMarkerId?: string | null;
  accuracyCircle?: { latitude: number; longitude: number; accuracyMeters: number } | null;
  hideRawCoordinates?: boolean;
  hidePresetBar?: boolean;
}

const ALL_KINDS: MapEntityKind[] = [
  "lost",
  "found",
  "camera",
  "sighting",
  "last_known_sighting",
  "recovery",
];

export function CampusMap({
  markers,
  trailSegments,
  trailCoordinates = [],
  onSelectLocation,
  onSelectMarker,
  onInvestigateCamera,
  interactivePicker = false,
  center = MAP_CONFIG.defaultCenter,
  selectedMarkerId: controlledSelectedId,
  accuracyCircle = null,
  hideRawCoordinates = false,
  hidePresetBar = false,
}: CampusMapProps) {
  const [viewMode, setViewMode] = React.useState<"map" | "list">("map");
  const [filterText, setFilterText] = React.useState("");
  const [visibleKinds, setVisibleKinds] = React.useState<Set<MapEntityKind>>(
    () => new Set(ALL_KINDS)
  );
  const [showCoverageZones, setShowCoverageZones] = React.useState(true);
  const [showTrails, setShowTrails] = React.useState(true);
  const [internalSelectedId, setInternalSelectedId] = React.useState<string | null>(null);

  const selectedMarkerId = controlledSelectedId ?? internalSelectedId;

  const toggleKind = (kind: MapEntityKind) => {
    setVisibleKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });
  };

  // Convert legacy trailCoordinates into segments when explicit trailSegments are not passed
  const effectiveSegments = React.useMemo<TrailSegmentVisual[]>(() => {
    if (trailSegments && trailSegments.length > 0) return trailSegments;
    if (trailCoordinates.length < 2) return [];
    const out: TrailSegmentVisual[] = [];
    for (let i = 0; i < trailCoordinates.length - 1; i++) {
      out.push({
        id: `seg-${i}`,
        from: trailCoordinates[i]!,
        to: trailCoordinates[i + 1]!,
        style: "confirmed",
      });
    }
    return out;
  }, [trailSegments, trailCoordinates]);

  const filteredMarkers = React.useMemo(() => {
    const q = filterText.trim().toLowerCase();
    return markers.filter((m) => {
      if (!visibleKinds.has(m.kind)) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        (m.subtitle || "").toLowerCase().includes(q) ||
        (m.reportId || "").toLowerCase().includes(q) ||
        (m.caseId || "").toLowerCase().includes(q) ||
        (m.cameraId || "").toLowerCase().includes(q) ||
        (m.category || "").toLowerCase().includes(q)
      );
    });
  }, [markers, visibleKinds, filterText]);

  const missingCoordMarkers = React.useMemo(
    () => filteredMarkers.filter((m) => !hasValidCoordinates(m.latitude, m.longitude)),
    [filteredMarkers]
  );

  const presentKinds = React.useMemo(() => {
    const set = new Set(markers.map((m) => m.kind));
    return ALL_KINDS.filter((k) => set.has(k));
  }, [markers]);

  const selectedMarker = React.useMemo(
    () => filteredMarkers.find((m) => m.id === selectedMarkerId) ?? null,
    [filteredMarkers, selectedMarkerId]
  );

  const handleMarkerSelect = (m: MapMarkerNode) => {
    setInternalSelectedId(m.id);
    onSelectMarker?.(m);
  };

  return (
    <div className="space-y-3">
      {/* Top Toolbar: Filter + View Mode */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <Input
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter markers by ID, camera, or label…"
            aria-label="Filter map markers"
            className="h-8 pl-8 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {presentKinds.includes("camera") && (
            <Button
              variant={showCoverageZones ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowCoverageZones((v) => !v)}
              aria-pressed={showCoverageZones}
            >
              {showCoverageZones ? (
                <Eye className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Coverage Zones
            </Button>
          )}

          {effectiveSegments.length > 0 && (
            <Button
              variant={showTrails ? "secondary" : "outline"}
              size="sm"
              onClick={() => setShowTrails((v) => !v)}
              aria-pressed={showTrails}
            >
              {showTrails ? (
                <Eye className="h-3.5 w-3.5 text-[#168B8D]" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Object Trails
            </Button>
          )}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => setViewMode((v) => (v === "map" ? "list" : "map"))}
            aria-label={
              viewMode === "map"
                ? "Switch to accessible list view"
                : "Switch to interactive map view"
            }
          >
            {viewMode === "map" ? (
              <>
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                Accessible List View
              </>
            ) : (
              <>
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                Interactive Map View
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Layer Visibility Toggles / Legend */}
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Toggle map entity layers"
      >
        {(presentKinds.length > 0 ? presentKinds : ALL_KINDS.slice(0, 4)).map((kind) => {
          const meta = MARKER_STYLE_META[kind];
          const active = visibleKinds.has(kind);
          return (
            <button
              key={kind}
              type="button"
              onClick={() => toggleKind(kind)}
              aria-pressed={active}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578] ${
                active
                  ? "border-white bg-white/85 text-[#213D37] shadow-xs"
                  : "border-white/50 bg-white/40 text-[#657C76] opacity-65"
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: meta.color }}
                aria-hidden="true"
              />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>

      {/* Interactive Picker Helper */}
      {interactivePicker && onSelectLocation && !hidePresetBar && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/80 bg-white/70 p-3">
          <span className="flex items-center gap-1.5 text-xs text-[#546D67]">
            <Compass className="h-3.5 w-3.5 text-[#087578]" aria-hidden="true" />
            Click anywhere on the OpenStreetMap canvas or pick a Nova Campus location:
          </span>
          {NOVA_CAMPUS_COORDINATE_PRESETS.map((loc) => (
            <Button
              key={loc.label}
              variant="secondary"
              size="sm"
              onClick={() => onSelectLocation({ latitude: loc.latitude, longitude: loc.longitude })}
            >
              {loc.label}
            </Button>
          ))}
        </div>
      )}

      {/* Map or Accessible List */}
      {viewMode === "list" ? (
        <div
          className="rounded-2xl border border-white/80 bg-white/80 divide-y divide-[#168B8D]/10"
          role="region"
          aria-label="Accessible location and sighting list"
        >
          {filteredMarkers.length === 0 ? (
            <p className="p-4 text-sm text-[#546D67]">
              No stored locations match the active filter.
            </p>
          ) : (
            filteredMarkers.map((m, idx) => {
              const meta = MARKER_STYLE_META[m.kind];
              const prev = idx > 0 ? filteredMarkers[idx - 1] : null;
              const valid = hasValidCoordinates(m.latitude, m.longitude);
              const prevValid = prev && hasValidCoordinates(prev.latitude, prev.longitude);
              const dist =
                valid && prevValid && prev
                  ? haversineDistanceMeters(
                      prev.latitude!,
                      prev.longitude!,
                      m.latitude!,
                      m.longitude!
                    )
                  : null;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleMarkerSelect(m)}
                  className={`flex w-full flex-wrap items-center justify-between gap-3 p-3.5 text-left text-sm transition-colors hover:bg-[#D4EEEA]/60 ${
                    selectedMarkerId === m.id ? "bg-[#D4EEEA]/80" : ""
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Badge variant={meta.badgeVariant}>{meta.label}</Badge>
                      <span className="font-medium text-[#213D37]">{m.title}</span>
                    </div>
                    {m.subtitle && <p className="text-xs text-[#546D67]">{m.subtitle}</p>}
                    {!hideRawCoordinates && (
                      <p className="font-mono text-xs text-[#657C76]">
                        {valid
                          ? `${m.latitude!.toFixed(5)}, ${m.longitude!.toFixed(5)}${m.approximate ? " (Approximate)" : ""}`
                          : "Coordinates unavailable — shown in timeline only"}
                      </p>
                    )}
                  </div>
                  <div className="text-right text-xs text-[#546D67]">
                    {m.timestamp && <p>{formatTimestamp(m.timestamp)}</p>}
                    {dist !== null && (
                      <p className="font-medium text-[#087578]">{dist}m from previous node</p>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      ) : (
        <DynamicLeafletMap
          markers={filteredMarkers}
          trailSegments={effectiveSegments}
          showCoverageZones={showCoverageZones}
          showTrails={showTrails}
          selectedMarkerId={selectedMarkerId}
          onSelectMarker={handleMarkerSelect}
          onInvestigateCamera={onInvestigateCamera}
          onSelectLocation={onSelectLocation}
          interactivePicker={interactivePicker}
          center={center}
          accuracyCircle={accuracyCircle}
        />
      )}

      {/* Selected Marker Quick Summary Bar */}
      {selectedMarker && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#168B8D]/25 bg-white/85 p-3 text-xs">
          <div>
            <span className="font-semibold text-[#087578]">
              Selected {MARKER_STYLE_META[selectedMarker.kind].label}:
            </span>{" "}
            <span className="font-medium text-[#213D37]">{selectedMarker.title}</span>
            {selectedMarker.similarityEvidence?.[0] && (
              <span className="ml-2 text-[#546D67]">— {selectedMarker.similarityEvidence[0]}</span>
            )}
          </div>
          {!hideRawCoordinates &&
            hasValidCoordinates(selectedMarker.latitude, selectedMarker.longitude) && (
              <span className="font-mono text-[#546D67]">
                {selectedMarker.latitude!.toFixed(5)}, {selectedMarker.longitude!.toFixed(5)}
              </span>
            )}
        </div>
      )}

      {/* Missing Coordinates Timeline Fallback Notice */}
      {missingCoordMarkers.length > 0 && (
        <Alert tone="warning" title="Records Without Coordinates">
          {missingCoordMarkers.length} record(s) do not have valid WGS84 coordinates and are shown
          in the accessible list/timeline without fabricating map pins.
        </Alert>
      )}
    </div>
  );
}
