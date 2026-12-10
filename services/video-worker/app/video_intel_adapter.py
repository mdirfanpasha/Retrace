import os
from typing import Any


def is_video_intelligence_enabled() -> bool:
    return os.getenv("GOOGLE_VIDEO_INTELLIGENCE_ENABLED", "false").lower() == "true"


def track_objects_with_google_video_intel(gcs_uri: str) -> list[dict[str, Any]]:
    """
    Optional Google Cloud Video Intelligence API Object Tracking adapter.
    Only invoked when GOOGLE_VIDEO_INTELLIGENCE_ENABLED=true and gcs_uri starts with gs://.
    Produces object labels, bounding boxes, and timestamped segments.
    """
    if not is_video_intelligence_enabled():
        return []
    if not gcs_uri.startswith("gs://"):
        return []

    try:
        from google.cloud import videointelligence  # type: ignore

        client = videointelligence.VideoIntelligenceServiceClient()
        features = [videointelligence.Feature.OBJECT_TRACKING]
        operation = client.annotate_video(request={"features": features, "input_uri": gcs_uri})
        result = operation.result(timeout=180)
        annotations = result.annotation_results[0].object_annotations

        detections: list[dict[str, Any]] = []
        for obj in annotations:
            label = obj.entity.description
            if label.lower() in {"person", "face", "man", "woman"}:
                # Privacy rule: do not identify or track people
                continue
            for frame in obj.frames[:5]:
                offset = frame.time_offset.seconds + frame.time_offset.microseconds / 1e6
                box = frame.normalized_bounding_box
                detections.append(
                    {
                        "label": label,
                        "confidence": float(obj.confidence),
                        "timestampOffsetSeconds": round(offset, 2),
                        "boundingBox": {
                            "x": round(box.left, 4),
                            "y": round(box.top, 4),
                            "width": round(box.right - box.left, 4),
                            "height": round(box.bottom - box.top, 4),
                        },
                    }
                )
        return detections
    except Exception as exc:
        raise RuntimeError(f"Video Intelligence API adapter error: {exc}") from exc
