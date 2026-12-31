# Module 4 — Crane and Equipment Management

Last reviewed: 2026-12-22.

Part of the [Core-2 SRS](README.md). Code: `apps/operations/app/Modules/CraneEquipment/`
(screens) over the shared asset kernel in `app/Shared/Assets/`.

Cranes and equipment follow every **shared asset rule** in
[Module 3 §3.1–3.2](m3-fleet.md) (status, inspections, maintenance and
release, workshop inspection, preventive maintenance, permits). DVIR rules in
[Module 3 §3.4](m3-fleet.md) also apply to cranes. This file lists only what is
specific to cranes and equipment.

## 4.1 Scope

- **BR-CEQ-001** · Implemented — Crane and Equipment Management covers asset
  kinds `crane`, `mobile_crane`, `tower_crane` and `equipment`. Permissions use
  the `equipment.*` family (`equipment.view_all`, `equipment.view_assigned`,
  `equipment.update_status`, `equipment.inspect`, `equipment.maintain`);
  fleet assets use `fleet.*`.
- **BR-CEQ-002** · Implemented — Lifting assets (`crane`, `mobile_crane`,
  `tower_crane`) require a valid **load test certificate** through the
  dispatch window, in addition to their other permits (BR-AST-020).

## 4.2 Screens

- **FR-CEQ-001** · Implemented — Users with equipment visibility can list and
  open crane and equipment assets (`/operations/equipment/assets`) with
  their status and details.
  `AssetCatalogController`
- **FR-CEQ-002** · Retired 2026-11-03 — Operators no longer change an
  equipment asset's status. They report problems through the DVIR and the
  Report a defect action, which lock the asset out automatically
  (BR-DVR-002); office users change status (BR-AST-002).

## 4.3 Lifting data

- **FR-CEQ-010** · Retired 2026-11-02 — Dispatch lift data (gross and net
  load, rigging weight, hook block weight, working radius, load moment) and
  load-chart checks are out of scope. Lift engineering belongs to the site's
  lift plan; Core-2 dispatches the crane, operator and permits.
- **FR-CEQ-011** · Implemented — Tower crane shift logs (pre-climb, harness,
  ladder, anemometer checks, operating hours, free slew) are recorded via
  `POST /api/v1/tower-crane-shift-logs` (UUID-idempotent) and listed via
  `GET /api/v1/tower-crane-shift-logs` and
  `GET /operations/equipment/assets/{operationalAsset}/tower-crane-shift-logs`.
  On the web, a tower crane's **Inspections** tab lists them, read only, with
  paging. A check the request did not send (harness, ladder, anemometer, free
  slew) is stored as false, so it reads "No", not "Not recorded".
  `RecordTowerCraneShiftLog`, `TowerCraneShiftLogPolicy`
- **FR-CEQ-012** · Deferred — outside capstone scope. Pre-lift checklists
  (outrigger pads, ground bearing, power-line clearance, wind speed) as
  server-recorded, activation-gating data. Today these exist only as guidance
  in the field app and dispatch notes. _Reason:_ lift engineering belongs to
  the site's lift plan (see FR-CEQ-010); the capstone gates activation on
  inspections, permits and maintenance instead.
