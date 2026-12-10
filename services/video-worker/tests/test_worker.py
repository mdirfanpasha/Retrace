import os
from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "retrace-video-worker"


def test_process_recording_requires_service_token():
    res = client.post(
        "/api/v1/process-recording",
        json={
            "recordingId": "VID-001",
            "cameraId": "CAM-NOVA-A",
            "caseId": "CASE-001",
            "storagePath": "footage/test.mp4",
            "recordingStart": "2026-12-10T11:00:00Z",
        },
    )
    assert res.status_code == 401


def test_process_recording_extracts_frames_from_real_mp4(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("RETRACE_UPLOADS_ROOT", str(tmp_path))
    monkeypatch.setenv("VIDEO_WORKER_SERVICE_TOKEN", "test-worker-token")

    rel_path = "footage/nova-campus/CAM-NOVA-A/sample.mp4"
    full_path = tmp_path / rel_path
    full_path.parent.mkdir(parents=True, exist_ok=True)

    # Create a real synthetic MP4 with a black background and a red square region
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(full_path), fourcc, 10.0, (160, 120))
    for _ in range(15):
        frame = np.zeros((120, 160, 3), dtype=np.uint8)
        frame[30:90, 40:120] = (0, 0, 220)  # BGR red object
        writer.write(frame)
    writer.release()

    res = client.post(
        "/api/v1/process-recording",
        headers={"X-Service-Token": "test-worker-token"},
        json={
            "recordingId": "VID-REAL-1",
            "cameraId": "CAM-NOVA-A",
            "caseId": "CASE-NOVA-001",
            "storagePath": rel_path,
            "recordingStart": "2026-12-10T11:00:00Z",
            "targetAttributes": {"primaryColor": "black", "secondaryColor": "red"},
            "sampleIntervalSeconds": 0.5,
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "COMPLETED"
    assert len(body["sightings"]) >= 1
    assert body["sightings"][0]["cameraId"] == "CAM-NOVA-A"
    assert body["sightings"][0]["similarityScore"] >= 0.45


def test_missing_video_returns_404_never_fabricates(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("RETRACE_UPLOADS_ROOT", str(tmp_path))
    monkeypatch.setenv("VIDEO_WORKER_SERVICE_TOKEN", "test-worker-token")

    res = client.post(
        "/api/v1/process-recording",
        headers={"X-Service-Token": "test-worker-token"},
        json={
            "recordingId": "VID-MISSING",
            "cameraId": "CAM-NOVA-A",
            "caseId": "CASE-NOVA-001",
            "storagePath": "footage/does-not-exist.mp4",
            "recordingStart": "2026-12-10T11:00:00Z",
        },
    )
    assert res.status_code == 404
