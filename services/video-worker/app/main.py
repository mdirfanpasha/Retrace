import os
import tempfile
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Optional
import uuid

import cv2
import numpy as np
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from app.video_intel_adapter import (
    is_video_intelligence_enabled,
    track_objects_with_google_video_intel,
)

app = FastAPI(
    title="RETRACE Video Investigation Worker",
    version="1.0.0",
    description="Controlled frame sampling and object-crop visual matching without facial recognition.",
)

COLOR_HSV_RANGES: dict[str, tuple[tuple[int, int, int], tuple[int, int, int]]] = {
    "black": ((0, 0, 0), (180, 255, 55)),
    "white": ((0, 0, 200), (180, 45, 255)),
    "red": ((0, 90, 60), (12, 255, 255)),
    "blue": ((95, 70, 50), (130, 255, 255)),
    "green": ((35, 60, 50), (85, 255, 255)),
    "yellow": ((18, 80, 80), (34, 255, 255)),
    "silver": ((0, 0, 120), (180, 40, 210)),
    "gray": ((0, 0, 60), (180, 40, 160)),
}


class ProcessRecordingRequest(BaseModel):
    recordingId: str = Field(..., min_length=3)
    cameraId: str = Field(..., min_length=2)
    caseId: str = Field(..., min_length=3)
    storagePath: str = Field(..., min_length=3)
    signedUrl: Optional[str] = Field(default=None)
    recordingStart: str
    targetAttributes: dict[str, Any] = Field(default_factory=dict)
    sampleIntervalSeconds: float = Field(default=2.0, ge=0.5, le=30.0)


class RecordingInput(BaseModel):
    recordingId: str
    cameraId: str
    storagePath: str
    recordingStart: str
    syntheticDemo: bool = False


class ProcessCaseRequest(BaseModel):
    caseId: str = Field(..., min_length=3)
    targetAttributes: dict[str, Any] = Field(default_factory=dict)
    recordings: list[RecordingInput] = Field(default_factory=list)


def verify_service_token(x_service_token: Optional[str]) -> None:
    expected = os.getenv("VIDEO_WORKER_SERVICE_TOKEN", "change-me-shared-worker-token")
    if not x_service_token or x_service_token != expected:
        raise HTTPException(status_code=401, detail="Unauthorized service token.")


def resolve_local_video_path(storage_path: str) -> Optional[Path]:
    if storage_path.startswith("synthetic-demo://") or storage_path.startswith("gs://"):
        return None
    base = Path(os.getenv("RETRACE_UPLOADS_ROOT", Path.cwd().parent.parent / ".retrace-local" / "uploads")).resolve()
    candidate = (base / storage_path).resolve()
    if not str(candidate).startswith(str(base)):
        raise HTTPException(status_code=400, detail="Invalid storage path traversal rejected.")
    return candidate


def score_frame_against_target(frame_bgr: np.ndarray, target_attrs: dict[str, Any]) -> tuple[float, dict[str, float], list[str]]:
    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    primary = str(target_attrs.get("primaryColor", "black")).lower().strip()
    secondary = str(target_attrs.get("secondaryColor", "")).lower().strip()

    # Find foreground/salient non-background contour via adaptive edge + color mask
    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 40, 130)
    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    h, w = frame_bgr.shape[:2]
    best_box = {"x": 0.25, "y": 0.25, "width": 0.5, "height": 0.5}
    if contours:
        largest = max(contours, key=cv2.contourArea)
        bx, by, bw, bh = cv2.boundingRect(largest)
        if bw * bh > (w * h * 0.01):
            best_box = {
                "x": round(bx / w, 4),
                "y": round(by / h, 4),
                "width": round(bw / w, 4),
                "height": round(bh / h, 4),
            }

    evidence: list[str] = []
    score = 0.0

    if primary in COLOR_HSV_RANGES:
        lo, hi = COLOR_HSV_RANGES[primary]
        mask = cv2.inRange(hsv, np.array(lo), np.array(hi))
        ratio = float(np.count_nonzero(mask)) / float(mask.size)
        if ratio > 0.05:
            score += min(0.6, 0.35 + ratio)
            evidence.append(f"Primary colour '{primary}' detected across {ratio * 100:.1f}% of frame pixels.")
    else:
        score += 0.25

    if secondary in COLOR_HSV_RANGES and secondary not in {"none", "unknown", ""}:
        lo2, hi2 = COLOR_HSV_RANGES[secondary]
        mask2 = cv2.inRange(hsv, np.array(lo2), np.array(hi2))
        ratio2 = float(np.count_nonzero(mask2)) / float(mask2.size)
        if ratio2 > 0.015:
            score += min(0.35, 0.2 + ratio2)
            evidence.append(f"Secondary accent '{secondary}' detected ({ratio2 * 100:.1f}% coverage).")

    return round(min(0.98, score), 3), best_box, evidence


def extract_candidate_sightings_from_mp4(req: ProcessRecordingRequest) -> list[dict[str, Any]]:
    temp_download_path: Optional[Path] = None
    local_path: Optional[Path] = None

    if req.signedUrl and req.signedUrl.startswith("https://"):
        try:
            fd, tmp_name = tempfile.mkstemp(suffix=".mp4")
            os.close(fd)
            urllib.request.urlretrieve(req.signedUrl, tmp_name)
            temp_download_path = Path(tmp_name)
            local_path = temp_download_path
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail=f"Unable to fetch authorised Supabase Storage clip via signed URL: {exc}",
            ) from exc
    else:
        local_path = resolve_local_video_path(req.storagePath)

    if local_path is None:
        if req.storagePath.startswith("gs://") and is_video_intelligence_enabled():
            intel_hits = track_objects_with_google_video_intel(req.storagePath)
            return [
                {
                    "sightingId": f"SIGHT-{uuid.uuid4().hex[:8].upper()}",
                    "recordingId": req.recordingId,
                    "cameraId": req.cameraId,
                    "cameraName": req.cameraId,
                    "caseId": req.caseId,
                    "timestampOffsetSeconds": hit["timestampOffsetSeconds"],
                    "observedAt": req.recordingStart,
                    "latitude": 0.0,
                    "longitude": 0.0,
                    "boundingBox": hit["boundingBox"],
                    "candidateObjectPath": f"video-intel://{req.recordingId}/{hit['timestampOffsetSeconds']}",
                    "similarityScore": hit["confidence"],
                    "similarityEvidence": [f"Video Intelligence object label: {hit['label']}"],
                    "reviewStatus": "PENDING_REVIEW",
                    "syntheticDemo": False,
                }
                for hit in intel_hits
            ]
        raise HTTPException(
            status_code=422,
            detail="Recording is not a readable local MP4 file, signed URL is absent, and Video Intelligence is disabled.",
        )

    if not local_path.exists():
        raise HTTPException(status_code=404, detail=f"Video file not found at {req.storagePath}")

    cap = cv2.VideoCapture(str(local_path))
    if not cap.isOpened():
        if temp_download_path and temp_download_path.exists():
            temp_download_path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail="Unable to open MP4 stream with OpenCV.")

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    frame_step = max(1, int(fps * req.sampleIntervalSeconds))
    start_dt = datetime.fromisoformat(req.recordingStart.replace("Z", "+00:00"))
    if start_dt.tzinfo is None:
        start_dt = start_dt.replace(tzinfo=timezone.utc)

    sightings: list[dict[str, Any]] = []
    frame_idx = 0
    max_samples = 120

    try:
        while len(sightings) < 10 and (frame_idx // frame_step) < max_samples:
            cap.set(cv2.CAP_PROP_POS_FRAMES, frame_idx)
            ok, frame = cap.read()
            if not ok or frame is None:
                break

            score, box, evidence = score_frame_against_target(frame, req.targetAttributes)
            if score >= 0.45:
                offset_sec = round(frame_idx / fps, 2)
                observed_dt = start_dt + timedelta(seconds=offset_sec)
                sightings.append(
                    {
                        "sightingId": f"SIGHT-{uuid.uuid4().hex[:8].upper()}",
                        "recordingId": req.recordingId,
                        "cameraId": req.cameraId,
                        "cameraName": req.cameraId,
                        "caseId": req.caseId,
                        "timestampOffsetSeconds": offset_sec,
                        "observedAt": observed_dt.isoformat(),
                        "latitude": 37.4281,
                        "longitude": -122.1684,
                        "boundingBox": box,
                        "candidateObjectPath": f"worker-crop://{req.recordingId}/{offset_sec}.jpg",
                        "similarityScore": score,
                        "similarityEvidence": evidence or ["Frame sampled at controlled interval."],
                        "reviewStatus": "PENDING_REVIEW",
                        "syntheticDemo": False,
                    }
                )
            frame_idx += frame_step
    finally:
        cap.release()
        if temp_download_path and temp_download_path.exists():
            temp_download_path.unlink(missing_ok=True)

    return sightings


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "retrace-video-worker",
        "opencvVersion": cv2.__version__,
        "videoIntelligenceEnabled": is_video_intelligence_enabled(),
    }


@app.post("/api/v1/process-recording")
def process_recording(
    req: ProcessRecordingRequest,
    x_service_token: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    verify_service_token(x_service_token)
    sightings = extract_candidate_sightings_from_mp4(req)
    return {
        "jobId": f"JOB-{uuid.uuid4().hex[:8].upper()}",
        "status": "COMPLETED",
        "sightings": sightings,
    }


@app.post("/api/v1/process-case")
def process_case(
    req: ProcessCaseRequest,
    x_service_token: Optional[str] = Header(default=None),
) -> dict[str, Any]:
    verify_service_token(x_service_token)
    all_sightings: list[dict[str, Any]] = []
    errors: list[str] = []

    for rec in req.recordings:
        if rec.syntheticDemo:
            # Do not fabricate new detections for synthetic pointer URIs
            continue
        try:
            hits = extract_candidate_sightings_from_mp4(
                ProcessRecordingRequest(
                    recordingId=rec.recordingId,
                    cameraId=rec.cameraId,
                    caseId=req.caseId,
                    storagePath=rec.storagePath,
                    recordingStart=rec.recordingStart,
                    targetAttributes=req.targetAttributes,
                )
            )
            all_sightings.extend(hits)
        except HTTPException as exc:
            errors.append(f"{rec.recordingId}: {exc.detail}")

    return {
        "caseId": req.caseId,
        "status": "COMPLETED" if not errors else "PARTIAL",
        "sightings": all_sightings,
        "errors": errors,
    }
