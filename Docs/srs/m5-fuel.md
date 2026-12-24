# Module 5 — Fuel Management

Last reviewed: 2026-12-22.

Part of the [Core-2 SRS](README.md). Code: `apps/operations/app/Modules/Fuel/`.

## 5.1 Requests

- **FR-FUL-001** · Implemented — A field user with `fuel.request` submits a
  fuel request: quantity, fuel type, purpose, optional asset, dispatch and
  shift, optional urgency, needed-by time and current tank level. Phone
  requests carry a UUID `client_request_id` so retries do not duplicate.
- **BR-FUL-001** · Implemented — Quantity is 0.01–100,000 litres. Fuel type is
  `diesel` or `gasoline`. Purpose is required (max 2,000 characters).
- **BR-FUL-002** · Implemented — Urgency is `normal` (default), `urgent` or
  `critical`. Needed-by is within 30 days. Tank level is 0–100%. Pending
  queues sort by urgency.

## 5.2 Workflow

```
submitted → forwarded → approved → verified → logged
                     ↘ rejected       ↘ cancelled
submitted / forwarded ──requester withdraws──▶ withdrawn
approved / verified ────office cancels───────▶ cancelled
verified (0 logs) ──────office reissues──────▶ cancelled (superseded) + new verified request
```

- **BR-FUL-010** · Implemented — Statuses are `submitted`, `forwarded`,
  `approved`, `rejected`, `verified`, `logged`, `withdrawn`, and `cancelled`.
  Any other transition, or a transition from the wrong stage, is rejected.
  `FuelRequestStatus`, `TransitionFuelRequest`, `CancelFuelRequest`, `ReissueFuelPo`
- **BR-FUL-011** · Implemented — Each transition needs its permission:
  forward `fuel.forward`, approve/reject `fuel.approve`, verify
  `fuel.verify`, log `fuel.record` (own request or `fuel.view_all`), office
  proxy log `fuel.record_proxy` (`OperationsManager` only), cancel
  `fuel.approve` or `fuel.verify`, extend PO `fuel.verify`, reissue
  `fuel.approve` + `fuel.verify`.
- **BR-FUL-012** · Implemented — A reviewer holding `fuel.forward`,
  `fuel.approve`, and `fuel.verify` executes **Approve & release** in one step
  (`ReviewFuelRequest`), atomically storing and auditing `forwarded`,
  `approved`, and `verified` (plus fuel source and PO issuance) in one
  transaction and sending a single `verified` ("Ready to refuel") notification.
  Split-role reviewers holding `fuel.approve` without `fuel.verify` stop at
  `approved`, leaving standalone `Verify` as a fallback.
- **BR-FUL-013** · Implemented — Rejection, cancellation, PO expiry extension,
  PO reissuance, and approving `other_retail` each require a reason.
  `decision_reason` is preserved across subsequent `verified` and `logged`
  transitions.
- **BR-FUL-014** · Implemented — The requester (or `submitted_by` actor) cannot
  approve, reject, verify, cancel (post-approval), extend, reissue, or
  proxy-log their own request; neither the requester, `submitted_by` actor, nor
  the `recorded_by` actor may perform receipt-exception review on that log.
- **BR-FUL-015** · Implemented — Only the requester may withdraw, and only
  while `submitted` or `forwarded`. `withdrawn` is terminal; withdrawal is
  audited and idempotent.
- **FR-FUL-002** · Implemented — The requester is notified when a request is
  approved (split-role), rejected, verified/released (with PO/station details),
  extended, reissued, or cancelled. Holders of `fuel.forward` are notified of
  new submissions.

## 5.2a Fuel sources, Petron partner POs, and mid-flight controls

- **FR-FUL-003** · Implemented — Office approval assigns a binding
  `fuel_source` (`FuelSource`): `petron_partner` (**Petron PO**),
  `on_site_bowser` (**On-site bowser / yard**), or `other_retail` (**Other
  retail station**). Curated Alibaton-corridor Petron branches (`PET-BLG`..`PET-BAT`)
  and bowser presets (`BWS-YARD`, `BWS-MOB-01`, `BWS-SITE`) live in
  `config/fuel.php` with custom free-text fallback; formal vendor masters and
  procurement stay in Core 3.
- **BR-FUL-016** · Implemented — Mobile request submission remains fast without
  an operator source picker; the web **Approve & release** dialog smart-defaults
  `fuel_source` from asset mobility (`on_site_bowser` for stationary/site rigs,
  `petron_partner` for road units). Approving `other_retail` requires a
  mandatory justification note stored in `decision_reason`.
- **FR-FUL-004** · Implemented — Releasing a `petron_partner` request
  atomically generates a unique, immutable, server-assigned monotonic PO number
  (`FPO-YYYY-NNNN` via `fuel_po_sequences`) with `po_issued_at`, `po_issued_by`,
  `po_expires_at` (default 48h, configurable 4–168h), and optional
  `external_po_number` (active-unique cross-reference for paper PO booklets or
  Core 3 POs). Operators view an offline-capable digital PO pass in the field
  app; office users can print a no contact/credential PII mPDF PO slip (display
  name and plate only) (`GET /operations/fuel-requests/{fuelRequest}/po-slip`,
  `verified`/`logged` Petron POs only, audited; displays an `EXPIRED` banner on
  expired POs).
- **BR-FUL-017** · Implemented — Cancelling an `approved` or `verified` request
  (`CancelFuelRequest`) permanently voids any issued `po_number` (never nulled
  or recycled) and blocks logging and PO slip printing.
- **BR-FUL-018** · Implemented — While `verified` with zero logs, managers may
  **Extend expiry** (`ExtendFuelPo`) on the same Petron branch (keeping the same
  `po_number`) or **Reissue / change station** (`ReissueFuelPo`), which
  atomically cancels the old request (voiding its PO number) and creates and
  releases a linked replacement (`superseded_from_request_id`) with a fresh
  monotonic PO number.

## 5.3 Logging, receipts, and proxy fallback

- **FR-FUL-010** · Implemented — Logging a `verified` request creates strictly
  one fuel log (`UNIQUE(fuel_request_id)`): litres dispensed, price per litre
  (auto-derived from `total_cost / quantity_litres` when omitted), total cost
  (optional for `petron_partner` SOA slips and `on_site_bowser`), odometer, hour
  meter, station (defaulted from `authorized_station_name`), receipt/charge-slip
  number, optional `dispensed_at`, and receipt image (staged and uploaded
  outside the database transaction in `TransitionFuelRequest`). Logging twice
  is rejected.
- **BR-FUL-020** · Implemented — Price, cost, odometer and hour meter cannot be
  negative and enforce safe numeric upper bounds. Receipt files are at most
  15 MiB; the receipt number is at most 64 characters. Cross-operator logging
  and attachment uploads are blocked (`requester_id === actor_id || fuel.view_all`).
- **BR-FUL-021** · Implemented — Every log needs a receipt image or a
  no-receipt reason (`on_site_bowser`, `vendor_no_receipt`, `receipt_lost`,
  `other`); `other` also needs a note. Authorized `on_site_bowser` logs
  auto-default `no_receipt_reason = on_site_bowser` when no photo is attached.
- **BR-FUL-022** · Implemented — A log without a receipt stays in a
  receipt-review queue until a `fuel.verify` holder marks it reviewed,
  **except** when `request.fuel_source = on_site_bowser` and
  `log.no_receipt_reason = on_site_bowser` (`FuelReceiptState::NotRequired`).
  Claiming `on_site_bowser` on a `petron_partner` or `other_retail` request
  still requires receipt review. An attached receipt is evidence, not
  verification.
- **BR-FUL-023** · Implemented — Controlled office proxy logging
  (`RecordProxyFuelLog`, `POST /operations/fuel-requests/{fuelRequest}/proxy-log`)
  is restricted to `OperationsManager` (`fuel.record_proxy`, never
  `SystemAdministrator` or self-actor), requires a mandatory `proxy_reason`,
  enforces all receipt/variance/anomaly rules, flags `is_proxy_recorded = true`,
  and records a `fuel.proxy_logged` audit event.

## 5.4 Variance and anomalies

- **BR-FUL-030** · Implemented — Assets may carry a baseline burn rate
  (`>= 0`) and unit `L/hr`, `km/L`, or `L/km`.
- **BR-FUL-031** · Implemented — Effective burn rate is normalized internally to
  `L/km` (odometer assets, converting `km/L` baselines via `1 / baseline`) and
  `L/hr` (hour-meter assets), stored at `decimal(10,4)`, and displayed as
  `km/L` for road vehicles and `L/hr` for cranes (`FuelLog::displayBurnRate()`).
- **BR-FUL-032** · Implemented — A log is flagged as an anomaly
  (`is_anomaly = true`, with `anomaly_reason`) when either:
  - dispensed litres exceed requested litres by **15% or more**, or
  - the normalized effective burn rate exceeds the asset baseline by **15% or more**.

  `CalculateFuelVarianceAndBurnRate::ANOMALY_*`
- **BR-FUL-033** · Implemented — To avoid trapping offline mobile receipts in
  422 dead-letter outbox states, pump logs also raise non-blocking soft anomaly
  flags for: meter readings below the asset's current meter (while keeping
  `asset.meter_value` strictly monotonic), Petron PO logged past `po_expires_at`
  (evaluated against clamped `dispensed_at`), Petron `station_mismatch`,
  `source_mismatch`, `missing_retail_cost` on `other_retail`, and duplicate
  normalized `(fuel_station, receipt_number)` lookup.
- **FR-FUL-020** · Implemented — A weekly fuel consumption summary aggregates
  volume (`priced_litres` vs `unpriced_litres`), true priced `average_price_per_litre`,
  cost, anomalies, `by_fuel_source` (with Petron compliance %), `by_station`,
  PO hygiene counts (`poHygieneCounts` evaluated as-of `min(week_end, now)`),
  and `proxy_logged_count`, and can be filtered by `fuel_source` and exported.
  `GenerateWeeklyFuelConsumptionSummary`
- **FR-FUL-021** · Implemented — **Fuel anomaly review.** A verifier holding
  `fuel.verify` (subject to `BR-FUL-014` separation of duties) reviews an
  unreviewed anomaly via
  `POST /operations/fuel-logs/{fuelLog}/anomaly-review` (`ReviewFuelAnomaly`),
  recording `anomaly_reviewed_by`, `anomaly_reviewed_at`, and
  `anomaly_review_note` (audited as `fuel.anomaly_reviewed`). Reviewing clears
  the active `"Anomalies"` queue and count while keeping the immutable
  `is_anomaly` and `anomaly_reason` flags intact for audit and exports.

## 5.5 Fuel screen

- **FR-FUL-030** · Implemented — The Fuel page counts and filters requests by
  status (including `cancelled`, `active_po`, `expired_po`, defaulting to
  `fuel_status=logged` on the **Fuel logs** tab) and `fuel_source`, searches
  by reference/PO #/external PO/station/receipt #, shows decisions, PO
  controls, embedded **Recent fuel exports**, and `?inline=1` receipt previews
  beside the list, uses the shared list pager, and keeps the list query in the
  URL.
- **FR-FUL-031** · Implemented — The phone groups requests as **Ready to
  refuel** (with an offline high-daylight Petron PO / station authorization
  pass card), **In progress** and **Finished** (`logged`, `rejected`,
  `withdrawn`, `cancelled`), and persists `FuelLogForm` drafts in SQLite
  (`fuel_log_drafts`).
