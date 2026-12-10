"use client";

import * as React from "react";
import {
  CheckCircle2,
  Compass,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { CampusMap, type MapMarkerNode } from "@/components/maps/campus-map";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MAP_CONFIG, NOVA_CAMPUS_COORDINATE_PRESETS, hasValidCoordinates } from "@/lib/maps/config";
import {
  evaluateGpsAccuracy,
  formatGeolocationErrorMessage,
  resolveReadableLocation,
  serverApiReverseGeocodingProvider,
  type ReverseGeocodingProvider,
} from "@/lib/maps/location-intelligence";
import type { CampusLocation, GeoPoint, LocationSource } from "@/types/domain";

const DEFAULT_FALLBACK_LANDMARKS: CampusLocation[] = NOVA_CAMPUS_COORDINATE_PRESETS.map(
  (p, idx) => ({
    id: `landmark-${idx + 1}`,
    institutionId: "nova-campus",
    name: p.label,
    description: "Registered campus landmark",
    latitude: p.latitude,
    longitude: p.longitude,
    radiusMeters: 90,
    category: "campus_landmark",
  })
);

export interface SmartLocationPickerProps {
  mode: "lost" | "found";
  value: GeoPoint | null;
  onChange: (next: GeoPoint) => void;
  itemCategory?: string;
  getAuthHeaders?: () => Promise<Record<string, string>>;
  landmarksOverride?: CampusLocation[];
  reverseGeocodingProvider?: ReverseGeocodingProvider;
}

export function SmartLocationPicker({
  mode,
  value,
  onChange,
  itemCategory,
  getAuthHeaders,
  landmarksOverride,
  reverseGeocodingProvider = serverApiReverseGeocodingProvider,
}: SmartLocationPickerProps) {
  const [fetchedLandmarks, setFetchedLandmarks] = React.useState<CampusLocation[]>(
    DEFAULT_FALLBACK_LANDMARKS
  );
  const landmarks = landmarksOverride ?? fetchedLandmarks;
  const [detecting, setDetecting] = React.useState(false);
  const [geoError, setGeoError] = React.useState<string | null>(null);
  const [showMapAdjuster, setShowMapAdjuster] = React.useState(true);
  const [consentExternalGeo, setConsentExternalGeo] = React.useState(false);
  const [reverseGeoNotice, setReverseGeoNotice] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (landmarksOverride || !getAuthHeaders) return;
    let active = true;
    void getAuthHeaders()
      .then((headers) => fetch("/api/v1/locations/landmarks", { headers, cache: "no-store" }))
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { landmarks?: CampusLocation[] } | null) => {
        if (active && data?.landmarks && data.landmarks.length > 0) {
          setFetchedLandmarks(data.landmarks);
        }
      })
      .catch(() => {
        // Retain fallback campus landmarks silently if offline
      });
    return () => {
      active = false;
    };
  }, [getAuthHeaders, landmarksOverride]);

  const applyResolvedLocation = React.useCallback(
    async (params: {
      latitude: number;
      longitude: number;
      source: LocationSource;
      accuracyMeters?: number | null;
      explicitLabel?: string;
      autoConfirmed?: boolean;
    }) => {
      setReverseGeoNotice(null);
      if (params.explicitLabel) {
        onChange({
          label: params.explicitLabel,
          locationLabel: params.explicitLabel,
          latitude: params.latitude,
          longitude: params.longitude,
          approximate: false,
          accuracyMeters: params.accuracyMeters ?? null,
          locationSource: params.source,
          isApproximate: false,
          confirmedByUser: params.autoConfirmed ?? true,
        });
        return;
      }

      const resolved = await resolveReadableLocation({
        latitude: params.latitude,
        longitude: params.longitude,
        landmarks,
        source: params.source,
        accuracyMeters: params.accuracyMeters,
        consentExternalReverseGeocode: consentExternalGeo,
        provider: reverseGeocodingProvider,
      });

      if (resolved.reverseGeocodeStatus === "unavailable" && !resolved.matchedLandmark) {
        setReverseGeoNotice(
          consentExternalGeo
            ? "External address lookup is unavailable right now. Your pin is saved with an approximate area label."
            : "This spot is outside registered campus landmarks. Confirm the approximate label or enable privacy-disclosed lookup below."
        );
      }

      onChange({
        label: resolved.locationLabel,
        locationLabel: resolved.locationLabel,
        latitude: resolved.latitude,
        longitude: resolved.longitude,
        approximate: resolved.isApproximate,
        accuracyMeters: resolved.accuracyMeters,
        locationSource: resolved.locationSource,
        isApproximate: resolved.isApproximate,
        confirmedByUser: params.autoConfirmed ?? false,
      });
    },
    [landmarks, consentExternalGeo, reverseGeocodingProvider, onChange]
  );

  function handleDetectLocation() {
    setGeoError(null);
    setReverseGeoNotice(null);

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError(
        "Your browser does not support automatic GPS detection. Please select a campus landmark or click directly on the map."
      );
      setShowMapAdjuster(true);
      return;
    }

    setDetecting(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        const accuracy =
          typeof position.coords.accuracy === "number" && Number.isFinite(position.coords.accuracy)
            ? Math.round(position.coords.accuracy)
            : null;

        void applyResolvedLocation({
          latitude: lat,
          longitude: lng,
          source: "gps",
          accuracyMeters: accuracy,
          autoConfirmed: false,
        }).finally(() => {
          setDetecting(false);
        });
      },
      (err) => {
        setDetecting(false);
        setGeoError(formatGeolocationErrorMessage(err));
        setShowMapAdjuster(true);
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 60000,
      }
    );
  }

  function handleSelectLandmark(lm: CampusLocation) {
    setGeoError(null);
    setReverseGeoNotice(null);
    void applyResolvedLocation({
      latitude: lm.latitude,
      longitude: lm.longitude,
      source: "campus_landmark",
      accuracyMeters: null,
      explicitLabel: lm.name,
      autoConfirmed: true,
    });
  }

  function handleMapClick(coords: { latitude: number; longitude: number }) {
    setGeoError(null);
    void applyResolvedLocation({
      latitude: coords.latitude,
      longitude: coords.longitude,
      source: "map_pin",
      accuracyMeters: null,
      autoConfirmed: false,
    });
  }

  function handleConfirmLocation() {
    if (!value || !hasValidCoordinates(value.latitude, value.longitude)) return;
    onChange({
      ...value,
      confirmedByUser: true,
    });
  }

  const hasLocation = Boolean(value && hasValidCoordinates(value.latitude, value.longitude));
  const accuracyLevel = evaluateGpsAccuracy(value?.accuracyMeters);
  const accuracyCircle =
    hasLocation &&
    value?.locationSource === "gps" &&
    typeof value.accuracyMeters === "number" &&
    value.accuracyMeters > 0
      ? {
          latitude: value.latitude,
          longitude: value.longitude,
          accuracyMeters: value.accuracyMeters,
        }
      : null;

  const mapCenter = hasLocation
    ? { lat: value!.latitude, lng: value!.longitude }
    : MAP_CONFIG.defaultCenter;

  const mapMarkers: MapMarkerNode[] = hasLocation
    ? [
        {
          id: mode === "lost" ? "lost-draft" : "found-draft",
          kind: mode === "lost" ? "lost" : "found",
          title: value!.locationLabel || value!.label,
          subtitle: value!.confirmedByUser ? "Confirmed location" : "Pending confirmation",
          category: itemCategory,
          status: "PENDING",
          latitude: value!.latitude,
          longitude: value!.longitude,
          approximate: value!.isApproximate ?? value!.approximate,
        },
      ]
    : [];

  return (
    <div className="space-y-4">
      {/* Primary GPS Detection Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/85 bg-[#EAF7F4]/90 p-4 shadow-xs">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#087578]">
            {mode === "lost" ? "Last-Known Location" : "Found Item Location"}
          </p>
          <p className="text-sm text-[#334B46]">
            {mode === "lost"
              ? "Detect your current position or pin where you last saw your item on the map."
              : "Detect where you found the item or select a campus landmark below."}
          </p>
        </div>

        <Button
          type="button"
          onClick={handleDetectLocation}
          disabled={detecting}
          className="shrink-0"
        >
          {detecting ? (
            <>
              <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              Detecting Location…
            </>
          ) : (
            <>
              <LocateFixed className="h-4 w-4" aria-hidden="true" />
              {mode === "lost" ? "Detect My Location" : "Detect Where You Found It"}
            </>
          )}
        </Button>
      </div>

      {geoError && (
        <Alert tone="warning" title="Location Detection Notice">
          {geoError}
        </Alert>
      )}

      {/* Location Detected / Selected Card */}
      {hasLocation && value && (
        <div
          className={`rounded-2xl border p-4 transition-all ${
            value.confirmedByUser
              ? "border-emerald-200 bg-emerald-50/75"
              : "border-[#168B8D]/30 bg-white/85 shadow-xs"
          }`}
          role="region"
          aria-label="Selected location summary"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#087578]">
                  {value.locationSource === "gps"
                    ? "LOCATION DETECTED"
                    : value.locationSource === "campus_landmark"
                      ? "CAMPUS LANDMARK"
                      : "SELECTED ON MAP"}
                </span>
                {value.confirmedByUser ? (
                  <Badge variant="emerald">
                    <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                    Confirmed
                  </Badge>
                ) : (
                  <Badge variant="amber">Confirmation Required</Badge>
                )}
              </div>

              <p className="flex items-center gap-1.5 text-base font-bold text-[#213D37]">
                <MapPin className="h-4 w-4 shrink-0 text-[#168B8D]" aria-hidden="true" />
                <span>{value.locationLabel || value.label}</span>
              </p>

              {typeof value.accuracyMeters === "number" && (
                <p className="text-xs text-[#546D67]">
                  GPS accuracy: approximately {Math.round(value.accuracyMeters)} metres.
                </p>
              )}

              {!value.confirmedByUser && mode === "lost" && (
                <p className="text-xs font-medium text-[#087578]">
                  Was your item last seen here? Confirm below, or move the pin if you lost it
                  elsewhere.
                </p>
              )}
              {!value.confirmedByUser && mode === "found" && (
                <p className="text-xs font-medium text-[#087578]">
                  Please confirm this is where you found the item, or adjust the pin on the map.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!value.confirmedByUser && (
                <Button type="button" size="sm" onClick={handleConfirmLocation}>
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Confirm Location
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleDetectLocation}
                disabled={detecting}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Detect Again
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowMapAdjuster((v) => !v)}
              >
                <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                {showMapAdjuster ? "Hide Map" : "Change Location"}
              </Button>
            </div>
          </div>

          {value.locationSource === "gps" && accuracyLevel === "poor" && (
            <Alert tone="warning" title="Low GPS Accuracy" className="mt-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  GPS accuracy is low (approximately {Math.round(value.accuracyMeters ?? 0)}{" "}
                  metres). You can click Detect Again or pick the exact spot on the map.
                </span>
              </div>
            </Alert>
          )}
        </div>
      )}

      {reverseGeoNotice && (
        <Alert tone="info" title="Outside Registered Campus">
          {reverseGeoNotice}
        </Alert>
      )}

      {/* Registered Campus Landmark Quick Selector */}
      <div className="space-y-2 rounded-2xl border border-white/80 bg-white/70 p-3.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#213D37]">
          <Compass className="h-3.5 w-3.5 text-[#087578]" aria-hidden="true" />
          Or select a registered campus landmark:
        </p>
        <div className="flex flex-wrap gap-2">
          {landmarks.map((lm) => {
            const selected =
              value?.locationSource === "campus_landmark" &&
              (value.locationLabel || value.label) === lm.name;
            return (
              <Button
                key={lm.id}
                type="button"
                variant={selected ? "default" : "secondary"}
                size="sm"
                onClick={() => handleSelectLandmark(lm)}
              >
                {lm.name}
              </Button>
            );
          })}
        </div>

        <label className="mt-2 flex items-center gap-2 text-[11px] text-[#546D67] cursor-pointer">
          <input
            type="checkbox"
            checked={consentExternalGeo}
            onChange={(e) => setConsentExternalGeo(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-[#168B8D]/40 accent-[#168B8D]"
          />
          <span>
            Allow optional external area lookup only when a pin falls outside registered campus
            landmarks (no autocomplete or tracking).
          </span>
        </label>
      </div>

      {/* Interactive Leaflet + OpenStreetMap Picker (No raw coordinates displayed) */}
      {showMapAdjuster && (
        <CampusMap
          interactivePicker
          hidePresetBar
          hideRawCoordinates
          center={mapCenter}
          accuracyCircle={accuracyCircle}
          onSelectLocation={handleMapClick}
          markers={mapMarkers}
        />
      )}
    </div>
  );
}
