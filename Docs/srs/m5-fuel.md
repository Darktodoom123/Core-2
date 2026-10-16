# Module 5 — Fuel Management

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
                     ↘ rejected
submitted / forwarded ──requester withdraws──▶ withdrawn
```

- **BR-FUL-010** · Implemented — Statuses are `submitted`, `forwarded`,
  `approved`, `rejected`, `verified`, `logged`, `withdrawn`. Any other
  transition, or a transition from the wrong stage, is rejected.
  `FuelRequestStatus`, `TransitionFuelRequest`
- **BR-FUL-011** · Implemented — Each transition needs its permission:
  forward `fuel.forward`, approve/reject `fuel.approve`, verify
  `fuel.verify`, log `fuel.record`.
- **BR-FUL-012** · Implemented — A reviewer holding both `fuel.forward` and
  `fuel.approve` may decide a `submitted` request in one step; the server still
  stores and audits `forwarded` then `approved`/`rejected` in one
  transaction. Verification stays a separate step.
- **BR-FUL-013** · Implemented — Rejection needs a reason.
- **BR-FUL-014** · Implemented — The requester cannot approve their own
  request.
- **BR-FUL-015** · Implemented — Only the requester may withdraw, and only
  while `submitted` or `forwarded`. `withdrawn` is terminal; withdrawal is
  audited and idempotent.
- **FR-FUL-002** · Implemented — The requester is notified when a request is
  approved, rejected or verified. Holders of `fuel.forward` are notified of
  new submissions.

## 5.3 Logging and receipts

- **FR-FUL-010** · Implemented — Logging a `verified` request creates exactly
  one fuel log: litres dispensed, price per litre, total cost, odometer, hour
  meter, station, receipt/OR number and receipt image. Logging twice is
  rejected.
- **BR-FUL-020** · Implemented — Price, cost, odometer and hour meter cannot be
  negative. Receipt files are at most 15 MiB; the receipt number is at most 64
  characters.
- **BR-FUL-021** · Implemented — Every log needs a receipt image or a
  no-receipt reason (`on_site_bowser`, `vendor_no_receipt`, `receipt_lost`,
  `other`); `other` also needs a note.
- **BR-FUL-022** · Implemented — A log without a receipt stays in a
  receipt-review queue until a `fuel.verify` holder marks it reviewed. An
  attached receipt is evidence, not verification.

## 5.4 Variance and anomalies

- **BR-FUL-030** · Implemented — Assets may carry a baseline burn rate
  (`>= 0`) and unit `L/hr` or `km/L`.
- **BR-FUL-031** · Implemented — Effective burn rate is computed from the
  difference between the new meter reading (odometer or hour meter) and the
  asset's last meter value.
- **BR-FUL-032** · Implemented — A log is flagged as an anomaly
  (`is_anomaly = true`, with `anomaly_reason`) when either:
  - dispensed litres exceed requested litres by **15% or more**, or
  - the effective burn rate exceeds the asset baseline by **15% or more**.

  `CalculateFuelVarianceAndBurnRate::ANOMALY_*`
- **FR-FUL-020** · Implemented — A weekly fuel consumption summary aggregates
  volume, cost and anomalies, and can be exported.
  `GenerateWeeklyFuelConsumptionSummary`

## 5.5 Fuel screen

- **FR-FUL-030** · Implemented — The Fuel page counts and filters every
  request by status, shows decisions beside the list, uses the shared list
  pager, and keeps the list query in the URL.
- **FR-FUL-031** · Implemented — The phone groups requests as **Ready to
  refuel**, **In progress** and **Finished** (`logged`, `rejected`,
  `withdrawn`).
