# Non-functional requirements

Last reviewed: 2026-12-22.

Part of the [Core-2 SRS](README.md).

## N.1 Security and privacy

- **NFR-SEC-001** · Implemented — All untrusted input is validated at the HTTP
  boundary before it reaches domain logic.
- **NFR-SEC-002** · Implemented — Browser mutations use session
  authentication and CSRF protection; the mobile API uses Sanctum tokens.
- **NFR-SEC-003** · Implemented — Every endpoint and record is authorised on
  the server with least privilege and own/active-assignment scope (see
  [BR-IAM-002](shared-services.md), [BR-ASG-006](m2-assignment.md)).
- **NFR-SEC-004** · Implemented — Database tables are server-only. Only the
  Laravel services connect to PostgreSQL; browsers and the mobile app reach
  data through Laravel and never receive a database account.
- **NFR-SEC-005** · Implemented — Passwords, tokens, secrets, precise location,
  private attachments, exports and AI context never appear in logs, public
  storage or audit snapshots.
- **NFR-SEC-006** · Implemented — Attachment and export downloads are
  separately authorised and use signed links.
- **NFR-SEC-007** · Implemented — Service-to-service calls to Tracking are
  HMAC-signed ([IF-TRK-002](interfaces.md)).

## N.2 Rate limits

Defined in `apps/operations/app/Providers/AppServiceProvider.php`. A limited
request gets HTTP 429 with `Retry-After`.

| Limiter | Limit | Keyed by |
| :--- | :--- | :--- |
| `api` | 180/min signed in, 60/min anonymous | user / IP |
| `login` | 10/min per IP and 5/min per identifier+IP | IP, identifier |
| `password-reset` | 5/min | IP |
| `location` | 60/min | user |
| `uploads` | 20/min | user |
| `downloads` | 60/min | user |
| `exports` | 10/min | user |
| `gpt` | 10/min (plus quotas in BR-AI-003) | user |
| `gpt-governance` | 60/min | user |
| `handover-claims` | 10/min | user |
| `weather` | 60/min | user |
| `geocoding` | 120/min | user |
| `sos` | 12/min | user + token |

- **NFR-RL-001** · Implemented — The field app waits for `Retry-After` and
  backs off exponentially before replaying queued commands after a 429.

## N.3 Reliability and data integrity

- **NFR-REL-001** · Implemented — Multi-table writes run in short database
  transactions. Remote I/O (file uploads, external APIs) never runs inside a
  transaction; failures are compensated.
- **NFR-REL-002** · Implemented — Contended rows (assets, shifts, duty logs,
  assignments, safety lockouts) are locked with `lockForUpdate()`; asset
  rows are always locked in ascending ID order.
- **NFR-REL-003** · Implemented — Versioned records (dispatch jobs, coverage
  plans, SOS incidents) reject stale expected versions with a conflict;
  nothing is silently overwritten.
- **NFR-REL-004** · Implemented — Mutating API commands are idempotent through
  `IdempotentCommandService` and a UUID v4 command ID.
- **NFR-REL-005** · Implemented — Foreign keys and constraints protect
  referential and domain integrity; clients cannot override ownership keys.
- **NFR-REL-006** · Implemented — **Offline.** The field app keeps an
  actor-scoped SQLite outbox and replays it after restart or reconnect with
  bounded retries, exactly once on the server, with explicit conflict
  recovery, through a full 8-hour disconnected shift. Items leave live work
  only when the server confirms them.
- **NFR-REL-007** · Implemented — Dedicated queues isolate work: `default`,
  `high`, `ai`, `reports`, `emergency`.
- **NFR-REL-008** · Deferred — outside capstone scope. 99.5% monthly
  availability for critical authenticated operations (excluding announced
  maintenance), 15-minute RPO and 4-hour RTO, with monitoring and a rehearsed
  restore. _Reason:_ these need production hosting, monitoring and a restore
  rehearsal, which the capstone does not operate.

## N.4 Performance

- **NFR-PRF-001** · Implemented — Lists are paginated on the server and
  eager-load what they render; workspace queries are capability-scoped and
  bounded (initial snapshot at most 100 jobs).
- **NFR-PRF-002** · Implemented — Common status, schedule, ownership and
  relation lookups are indexed.
- **NFR-PRF-003** · Implemented — AI recommendations complete in the
  background; the client polls for at most one minute (target p95 under 30
  seconds).

## N.5 Retention

| Data | Kept for | Source |
| :--- | :--- | :--- |
| Precise location (both services) and idempotency response payloads (`command_logs`, `tracking_command_receipts`) | 30 days (coordinates redacted; `payload_hash` kept) | `location:prune` |
| HoS event coordinates | 30 days | `config/hours_of_service.php` |
| SOS coordinates | 30 days (configurable) | `config/sos.php` |
| AI recommendations and metrics | 90 days | `PruneGptRecommendationsJob` |
| Export files | 7 days | `CreateReportExportAction` |
| Private business attachments | 7 years (2,555 days) | `PruneExpiredAttachmentsJob` (daily `03:00`) |
| Operational records and audit | Not deleted through the product; formal policy (7 years proposed) undecided | — |

## N.6 Accessibility and responsiveness

- **NFR-ACC-001** · Implemented — The web meets WCAG 2.2 AA: keyboard access,
  visible focus, screen-reader announcements, reduced motion, 200% zoom.
- **NFR-ACC-002** · Implemented — Status never relies on colour alone; every
  status has a text label (and an icon where shown on maps).
- **NFR-ACC-003** · Implemented — Web click targets are at least 24 × 24 px
  for a mouse (WCAG 2.5.8) and 44 × 44 px on touch screens (`pointer: coarse`);
  field app targets are at least 48 dp.
- **NFR-ACC-004** · Implemented — Layouts work from 320 px phones to wide
  desktops without horizontal scrolling; maps have a list alternative.

## N.7 Maintainability

- **NFR-MNT-001** · Implemented — Controllers handle HTTP only; business rules
  live in domain actions and services within their module.
- **NFR-MNT-002** · Implemented — The quality gate `composer run ci:check`
  (lint, format, PHPStan level 7, web and mobile tests, full PHP suite) passes
  before merge. CI lanes: [runbooks/ci.md](../runbooks/ci.md).
