"use client";

import "leaflet/dist/leaflet.css";
import * as React from "react";
import L from "leaflet";
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Crosshair, Maximize2, Minus, Plus } from "lucide-react";
import { MAP_CONFIG, hasValidCoordinates } from "@/lib/maps/config";
import {
  MARKER_STYLE_META,
  clusterMapMarkers,
  createMarkerSvgHtml,
  type MapEntityKind,
  type MapMarkerNode,
} from "@/lib/maps/markers";
import { formatTimestamp } from "@/lib/utils";

// Prevent broken default Leaflet asset icon lookups in Next.js
delete (L.Icon.Default.prototype as unknown as { _getIconUrl?: unknown })._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "",
  iconUrl: "",
  shadowUrl: "",
});

export interface TrailSegmentVisual {
  id: string;
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  style: "confirmed" | "human_reviewed" | "candidate" | "uncertain";
  label?: string;
}

export interface LeafletCampusMapProps {
  markers: MapMarkerNode[];
  trailSegments?: TrailSegmentVisual[];
  showCoverageZones?: boolean;
  showTrails?: boolean;
  selectedMarkerId?: string | null;
  onSelectMarker?: (marker: MapMarkerNode) => void;
  onInvestigateCamera?: (cameraId: string) => void;
  onSelectLocation?: (coords: { latitude: number; longitude: number }) => void;
  interactivePicker?: boolean;
  center?: { lat: number; lng: number };
  zoom?: number;
  accuracyCircle?: { latitude: number; longitude: number; accuracyMeters: number } | null;
}

function getTrailStyleOptions(style: TrailSegmentVisual["style"]): L.PathOptions {
  switch (style) {
    case "human_reviewed":
      return { color: "#22C55E", weight: 3.5, opacity: 0.95 };
    case "confirmed":
      return { color: "#38BDF8", weight: 3.5, opacity: 0.95 };
    case "candidate":
      return { color: "#8B5CF6", weight: 3, opacity: 0.85, dashArray: "6 6" };
    case "uncertain":
      return { color: "#F59E0B", weight: 2.5, opacity: 0.75, dashArray: "2 6" };
  }
}

function createClusterIcon(count: number): L.DivIcon {
  return L.divIcon({
    className: "retrace-div-icon",
    html: `<div style="display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:#FFFFFF;border:2px solid #168B8D;color:#213D37;font-size:12px;font-weight:700;box-shadow:0 4px 12px rgba(33,61,55,0.2);">${count}</div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

function MapBridge({
  interactivePicker,
  onSelectLocation,
  onZoomChange,
  onMapInstance,
  center,
}: {
  interactivePicker: boolean;
  onSelectLocation?: (coords: { latitude: number; longitude: number }) => void;
  onZoomChange: (zoom: number) => void;
  onMapInstance: (map: L.Map | null) => void;
  center?: { lat: number; lng: number };
}) {
  const map = useMap();
  const prevCenterRef = React.useRef<string>("");

  React.useEffect(() => {
    onMapInstance(map);
    return () => {
      onMapInstance(null);
    };
  }, [map, onMapInstance]);

  React.useEffect(() => {
    if (!center || !hasValidCoordinates(center.lat, center.lng)) return;
    const key = `${center.lat.toFixed(6)},${center.lng.toFixed(6)}`;
    if (prevCenterRef.current && prevCenterRef.current !== key) {
      map.setView([center.lat, center.lng], Math.max(map.getZoom(), 16));
    }
    prevCenterRef.current = key;
  }, [map, center]);

  useMapEvents({
    click(e) {
      if (interactivePicker && onSelectLocation) {
        onSelectLocation({
          latitude: Number(e.latlng.lat.toFixed(6)),
          longitude: Number(e.latlng.lng.toFixed(6)),
        });
      }
    },
    zoomend() {
      onZoomChange(map.getZoom());
    },
  });

  // ResizeObserver ensures crisp rendering across Next.js route changes and responsive drawers
  React.useEffect(() => {
    const container = map.getContainer();
    const ro = new ResizeObserver(() => {
      map.invalidateSize();
    });
    ro.observe(container);
    return () => {
      ro.disconnect();
    };
  }, [map]);

  return null;
}

const DIV_ICON_CACHE = new Map<string, L.DivIcon>();

function getCustomMarkerIcon(kind: MapEntityKind, selected: boolean): L.DivIcon {
  const key = `${kind}:${selected ? "1" : "0"}`;
  const cached = DIV_ICON_CACHE.get(key);
  if (cached) return cached;
  const icon = L.divIcon({
    className: "retrace-div-icon",
    html: createMarkerSvgHtml(kind, selected),
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    popupAnchor: [0, -16],
  });
  DIV_ICON_CACHE.set(key, icon);
  return icon;
}

export default function LeafletCampusMap({
  markers,
  trailSegments = [],
  showCoverageZones = true,
  showTrails = true,
  selectedMarkerId = null,
  onSelectMarker,
  onInvestigateCamera,
  onSelectLocation,
  interactivePicker = false,
  center = MAP_CONFIG.defaultCenter,
  zoom = MAP_CONFIG.defaultZoom,
  accuracyCircle = null,
}: LeafletCampusMapProps) {
  const [currentZoom, setCurrentZoom] = React.useState(zoom);
  const [mapInstance, setMapInstance] = React.useState<L.Map | null>(null);

  const validMarkers = React.useMemo(
    () =>
      markers.filter(
        (m): m is MapMarkerNode & { latitude: number; longitude: number } =>
          hasValidCoordinates(m.latitude, m.longitude)
      ),
    [markers]
  );

  const { singles, clusters } = React.useMemo(
    () => clusterMapMarkers(validMarkers, currentZoom, MAP_CONFIG.clusterThreshold),
    [validMarkers, currentZoom]
  );

  const handleFitMarkers = React.useCallback(() => {
    if (!mapInstance) return;
    if (validMarkers.length === 0) {
      mapInstance.setView([center.lat, center.lng], zoom);
      return;
    }
    if (validMarkers.length === 1) {
      const m = validMarkers[0]!;
      mapInstance.setView([m.latitude, m.longitude], Math.max(16, mapInstance.getZoom()));
      return;
    }
    const bounds = L.latLngBounds(
      validMarkers.map((m) => [m.latitude, m.longitude] as [number, number])
    );
    mapInstance.fitBounds(bounds, { padding: [36, 36], maxZoom: 18 });
  }, [mapInstance, validMarkers, center, zoom]);

  const initialCenter: [number, number] = React.useMemo(() => {
    if (validMarkers.length > 0) {
      return [validMarkers[0]!.latitude, validMarkers[0]!.longitude];
    }
    return [center.lat, center.lng];
  }, [validMarkers, center]);

  return (
    <div className="relative h-[420px] w-full overflow-hidden rounded-[20px] border border-white/85 bg-[#E3F2EE] shadow-sm">
      <MapContainer
        center={initialCenter}
        zoom={zoom}
        minZoom={MAP_CONFIG.minZoom}
        maxZoom={MAP_CONFIG.maxZoom}
        zoomControl={false}
        className="retrace-leaflet-container h-full w-full"
      >
        <TileLayer
          url={MAP_CONFIG.tileUrl}
          attribution={MAP_CONFIG.attribution}
          className="retrace-leaflet-tiles"
          maxZoom={MAP_CONFIG.maxZoom}
          keepBuffer={2}
        />

        <MapBridge
          interactivePicker={interactivePicker}
          onSelectLocation={onSelectLocation}
          onZoomChange={setCurrentZoom}
          onMapInstance={setMapInstance}
          center={center}
        />

        {/* Reported Device GPS Accuracy Radius */}
        {accuracyCircle &&
          hasValidCoordinates(accuracyCircle.latitude, accuracyCircle.longitude) &&
          accuracyCircle.accuracyMeters > 0 && (
            <Circle
              center={[accuracyCircle.latitude, accuracyCircle.longitude]}
              radius={Math.min(accuracyCircle.accuracyMeters, 2000)}
              pathOptions={{
                color: "#168B8D",
                weight: 1.5,
                dashArray: "4 4",
                fillColor: "#168B8D",
                fillOpacity: 0.14,
              }}
            >
              <Popup>
                <p className="text-xs text-[#213D37]">
                  Reported GPS accuracy: ~{Math.round(accuracyCircle.accuracyMeters)} metres
                </p>
              </Popup>
            </Circle>
          )}

        {/* Approximate Camera Coverage Circles */}
        {showCoverageZones &&
          validMarkers
            .filter((m) => m.kind === "camera")
            .map((cam) => (
              <Circle
                key={`cov-${cam.id}`}
                center={[cam.latitude, cam.longitude]}
                radius={cam.coverageRadiusMeters || 45}
                pathOptions={{
                  color: "#D97706",
                  weight: 1.5,
                  dashArray: "4 4",
                  fillColor: "#F59E0B",
                  fillOpacity: 0.14,
                }}
              >
                <Popup>
                  <div className="space-y-1 text-xs">
                    <p className="font-semibold text-amber-800">
                      Approximate Coverage Zone · {cam.cameraId || cam.id}
                    </p>
                    <p className="text-[#213D37]">{cam.coverageZone || cam.subtitle}</p>
                    <p className="text-[11px] text-[#546D67]">
                      Approximate visual representation (~{cam.coverageRadiusMeters || 45}m), not a
                      verified surveillance boundary.
                    </p>
                  </div>
                </Popup>
              </Circle>
            ))}

        {/* Plausible Chronological Object Trail Polylines */}
        {showTrails &&
          trailSegments.map((seg) => (
            <Polyline
              key={seg.id}
              positions={[
                [seg.from.lat, seg.from.lng],
                [seg.to.lat, seg.to.lng],
              ]}
              pathOptions={getTrailStyleOptions(seg.style)}
            >
              {seg.label && (
                <Popup>
                  <div className="text-xs text-[#213D37]">{seg.label}</div>
                </Popup>
              )}
            </Polyline>
          ))}

        {/* Clustered Markers when count > threshold */}
        {clusters.map((cluster) => (
          <Marker
            key={cluster.clusterId}
            position={[cluster.latitude, cluster.longitude]}
            icon={createClusterIcon(cluster.items.length)}
          >
            <Popup>
              <div className="space-y-1 text-xs">
                <p className="font-semibold text-[#087578]">
                  {cluster.items.length} markers in cluster
                </p>
                <p className="text-[#546D67]">Zoom in to inspect individual records.</p>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Individual Custom SVG Markers */}
        {singles.map((m) => {
          const validLat = m.latitude!;
          const validLng = m.longitude!;
          const isSelected = selectedMarkerId === m.id;
          const meta = MARKER_STYLE_META[m.kind];

          return (
            <Marker
              key={m.id}
              position={[validLat, validLng]}
              icon={getCustomMarkerIcon(m.kind, isSelected)}
              title={`${meta.label}: ${m.title}`}
              eventHandlers={{
                click: () => {
                  onSelectMarker?.(m);
                },
              }}
            >
              <Popup>
                <div className="min-w-[210px] max-w-[270px] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1">
                    <span
                      className="font-mono text-[11px] font-semibold uppercase"
                      style={{ color: meta.color }}
                    >
                      {meta.label}
                    </span>
                    {m.approximate && (
                      <span className="text-[10px] font-semibold text-amber-700">Approximate</span>
                    )}
                  </div>

                  <p className="text-sm font-semibold text-[#213D37]">{m.title}</p>

                  {m.kind === "camera" && (
                    <div className="space-y-1 text-[#546D67]">
                      <p>
                        <strong className="text-[#213D37]">Camera ID:</strong>{" "}
                        <span className="font-mono">{m.cameraId || m.id}</span>
                      </p>
                      <p>
                        <strong className="text-[#213D37]">Location:</strong> {m.subtitle || "—"}
                      </p>
                      <p>
                        <strong className="text-[#213D37]">Coverage:</strong>{" "}
                        {m.coverageZone || `~${m.coverageRadiusMeters || 45}m approximate`}
                      </p>
                      <p>
                        <strong className="text-[#213D37]">Status:</strong>{" "}
                        {m.authorized ? "Authorised" : "Suspended"}
                        {typeof m.recordingCount === "number"
                          ? ` · ${m.recordingCount} recording(s)`
                          : ""}
                      </p>
                      {typeof m.associatedSightingsCount === "number" && (
                        <p>
                          <strong className="text-[#213D37]">Candidate Sightings:</strong>{" "}
                          {m.associatedSightingsCount}
                        </p>
                      )}
                      {onInvestigateCamera && m.authorized && (
                        <button
                          type="button"
                          onClick={() => onInvestigateCamera(m.cameraId || m.id)}
                          className="mt-1.5 w-full rounded-xl bg-[#168B8D] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#087578]"
                        >
                          Start Authorised Investigation
                        </button>
                      )}
                    </div>
                  )}

                  {(m.kind === "sighting" || m.kind === "last_known_sighting") && (
                    <div className="space-y-1 text-[#546D67]">
                      {m.caseId && (
                        <p>
                          <strong className="text-[#213D37]">Case ID:</strong>{" "}
                          <span className="font-mono">{m.caseId}</span>
                        </p>
                      )}
                      <p>
                        <strong className="text-[#213D37]">Source Camera:</strong>{" "}
                        {m.cameraName || m.cameraId || "—"}
                      </p>
                      {m.timestamp && (
                        <p>
                          <strong className="text-[#213D37]">Timestamp:</strong>{" "}
                          {formatTimestamp(m.timestamp)}
                        </p>
                      )}
                      {typeof m.similarityScore === "number" && (
                        <p>
                          <strong className="text-[#213D37]">Similarity:</strong>{" "}
                          {Math.round(m.similarityScore * 100)}%
                        </p>
                      )}
                      {m.similarityEvidence && m.similarityEvidence.length > 0 && (
                        <p className="text-[#087578]">{m.similarityEvidence[0]}</p>
                      )}
                      {m.reviewStatus && (
                        <p>
                          <strong className="text-[#213D37]">Review Status:</strong>{" "}
                          {m.reviewStatus}
                        </p>
                      )}
                    </div>
                  )}

                  {m.kind === "lost" && (
                    <div className="space-y-1 text-[#546D67]">
                      <p>
                        <strong className="text-[#213D37]">Report ID:</strong>{" "}
                        <span className="font-mono">{m.reportId || m.id}</span>
                      </p>
                      {m.category && (
                        <p>
                          <strong className="text-[#213D37]">Category:</strong> {m.category}
                        </p>
                      )}
                      <p>
                        <strong className="text-[#213D37]">Last-Known:</strong> {m.subtitle || "—"}
                      </p>
                      {m.status && (
                        <p>
                          <strong className="text-[#213D37]">Status:</strong> {m.status}
                        </p>
                      )}
                    </div>
                  )}

                  {m.kind === "found" && (
                    <div className="space-y-1 text-[#546D67]">
                      <p>
                        <strong className="text-[#213D37]">Report ID:</strong>{" "}
                        <span className="font-mono">{m.reportId || m.id}</span>
                      </p>
                      {m.category && (
                        <p>
                          <strong className="text-[#213D37]">Category:</strong> {m.category}
                        </p>
                      )}
                      <p>
                        <strong className="text-[#213D37]">Found At:</strong> {m.subtitle || "—"}
                      </p>
                      {m.timestamp && (
                        <p>
                          <strong className="text-[#213D37]">Found Time:</strong>{" "}
                          {formatTimestamp(m.timestamp)}
                        </p>
                      )}
                      {m.status && (
                        <p>
                          <strong className="text-[#213D37]">Recovery Status:</strong> {m.status}
                        </p>
                      )}
                    </div>
                  )}

                  {m.kind === "recovery" && (
                    <div className="space-y-1 text-[#546D67]">
                      <p>
                        <strong className="text-[#213D37]">Recovery ID:</strong>{" "}
                        <span className="font-mono">{m.recoveryId || m.id}</span>
                      </p>
                      {m.caseId && (
                        <p>
                          <strong className="text-[#213D37]">Case ID:</strong>{" "}
                          <span className="font-mono">{m.caseId}</span>
                        </p>
                      )}
                      <p>
                        <strong className="text-[#213D37]">Collection Desk:</strong>{" "}
                        {m.collectionLocation || m.subtitle || "—"}
                      </p>
                      <p>
                        <strong className="text-[#213D37]">Handover:</strong>{" "}
                        {m.handoverConfirmed ? "Confirmed & Closed" : "Scheduled / Ready"}
                      </p>
                    </div>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      <div
        className="absolute right-3 top-3 z-[1000] flex flex-col gap-1.5 rounded-2xl border border-white/85 bg-white/90 p-1.5 shadow-lg backdrop-blur-md"
        role="group"
        aria-label="Map controls"
      >
        <button
          type="button"
          onClick={() => mapInstance?.zoomIn()}
          aria-label="Zoom in"
          title="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-[#213D37] hover:bg-[#D4EEEA] hover:text-[#087578] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => mapInstance?.zoomOut()}
          aria-label="Zoom out"
          title="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-[#213D37] hover:bg-[#D4EEEA] hover:text-[#087578] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578]"
        >
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={handleFitMarkers}
          aria-label="Fit map to markers"
          title="Fit to markers"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-[#213D37] hover:bg-[#D4EEEA] hover:text-[#087578] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578]"
        >
          <Maximize2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => mapInstance?.setView([center.lat, center.lng], zoom)}
          aria-label="Reset map center"
          title="Reset center"
          className="flex h-8 w-8 items-center justify-center rounded-xl text-[#213D37] hover:bg-[#D4EEEA] hover:text-[#087578] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#087578]"
        >
          <Crosshair className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
