# RETRACE — Nova Campus Demonstration Guide

RETRACE includes a reproducible synthetic demonstration environment named **Nova Campus**.

## Seeded Scenario
- **3 Lost Reports:** Including `CASE-NOVA-001` (Black Backpack with Red Side Pocket and White Star Patch, lost at Main Library at 11:00 AM).
- **4 Found Reports (with realistic decoys):**
  - `FOUND-NOVA-001`: True matching Black Backpack with Red Side Pocket & White Star Patch found near East Gate (11:25 AM).
  - `FOUND-NOVA-DECOY-1`: Similar Black Backpack with **Blue** Side Pocket & no patch — automatically penalised by the Matching Engine for attribute contradictions.
  - `FOUND-NOVA-DECOY-2`: Plain Black Backpack found at **08:30 AM** — automatically penalised for timestamp contradiction.
  - `FOUND-NOVA-002`: Silver 14-inch Laptop matching `CASE-NOVA-002`.
- **5 Synthetic Campus Cameras:** Library Entrance (`CAM-NOVA-A`), Academic Corridor (`CAM-NOVA-B`), Cafeteria (`CAM-NOVA-C`), East Gate (`CAM-NOVA-D`), and Student Union Plaza (`CAM-NOVA-E`), with clearly labelled synthetic demonstration sightings (`syntheticDemo: true`).

## Walkthrough Steps
1. Open `/sign-in` and select **Maya Lin (USER — Student)**.
2. Open `/investigations/CASE-NOVA-001` from the Dashboard.
3. Inspect the Visual Fingerprint, ranked `FOUND-NOVA-001` match vs. penalised decoys, and the 4-node Nova Campus object trail on the map.
4. Click **Start Ownership Verification** and answer with `"Yellow smiley sticker inside the front zippered pouch"` and `"Small scuff mark near bottom-left strap buckle"`.
5. Sign out and sign in as **Officer Elena Vance (STAFF)**.
6. Navigate to `/staff/verification`, click **Approve Recovery**, then open `/staff/recovery` and click **Confirm Handover & Close Case**.
7. To restore the initial demo state at any time, click **RESET DEMO DATA** on `/staff`.
