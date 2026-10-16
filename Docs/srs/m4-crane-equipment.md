# Module 4 — Crane and Equipment Management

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
- **FR-CEQ-002** · Implemented — An Operator may update the status of an
  assigned equipment asset (`equipment.update_status`), subject to the
  status guard and an audited reason (BR-AST-002).

## 4.3 Lifting data

- **FR-CEQ-010** · Partial — Dispatch lift data can record gross and net load,
  rigging weight, hook block weight, working radius and load moment. *Gap:*
  the system does not check these against a load chart or safe working load.
- **FR-CEQ-011** · Partial — A tower crane shift log model exists (pre-climb,
  harness, ladder, anemometer checks, operating hours, free slew).
  *Gap:* `RecordTowerCraneShiftLog` is not reachable from any route.
- **FR-CEQ-012** · Planned — Pre-lift checklists (outrigger pads, ground
  bearing, power-line clearance, wind speed) as server-recorded,
  activation-gating data. Today these exist only as guidance in the field
  app and dispatch notes.
