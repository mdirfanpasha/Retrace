# RETRACE — Privacy & Ethical Investigation Policy

## Core Privacy Commitments
1. **No Facial Recognition or Person Tracking:** RETRACE processes authorised camera recordings strictly for object attribute matching (colour, shape, bounding box). `video_intel_adapter.py` explicitly filters out `person`, `face`, `man`, and `woman` entity labels.
2. **Authorised Prerecorded Footage Only:** Only `STAFF` and `ADMIN` operators can register cameras or upload prerecorded MP4 clips. RETRACE never discovers or connects to arbitrary nearby CCTV streams.
3. **Private Ownership Clues Isolation:** Clues supplied during lost-item reporting are stored in `public.private_evidence` under strict owner + staff RLS and never exposed to finders, claimants, public report views, or notification messages.
4. **Custody Location Protection:** Exact `private_storage_location` on found items is masked for ordinary users unless they are the finder or authorised institutional staff.
5. **Conservative Evidence Terminology:** Sightings are labelled *Possible sighting*, *Candidate appearance*, or *Evidence-supported trail*—never claimed as real-time continuous tracking.
6. **Configurable Retention & Audit Logging:** Institutions configure `retentionDays` in `/admin/institution`, and all sensitive camera investigations, approvals, and handovers write immutable `public.audit_logs` records.
