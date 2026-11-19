# Core-2 Software Requirements Specification

**Status:** Authoritative. Replaces `product/prd.md`, `product/requirements.md`,
`product/features.md`, `product/business_rules.md` and the overlapping user-flow
documents, which are archived.
**Last reviewed:** 2026-10-16 against the code on `feat/ops-ui-foundation`.
**Structure:** ISO/IEC/IEEE 29148, split into one file per area so a reader
loads only what they need.

## Read this first

1. **This SRS says what the system must do.** It does not describe screens,
   colours or layout (see [Docs/design/](../design/)), deployment
   (see [Docs/architecture/](../architecture/)) or procedures
   (see [Docs/runbooks/](../runbooks/)).
2. **Each requirement is written once.** Other documents link to its ID and do
   not restate it. If you need to change a rule, change it here.
3. **Code and passing tests win.** Every requirement here was checked against
   the code. If you find a difference, the code describes current behaviour:
   fix the SRS or log the gap in [open-issues.md](open-issues.md). Do not add a
   requirement the code does not have unless it is marked `Planned`.
4. **There are exactly five modules.** DVIR, Hours of Service, SOS, Rental,
   tracking, AI and completion records are *features* of a module or shared
   services. Never number them as modules.

## Contents

| File | Covers |
| :--- | :--- |
| [overview.md](overview.md) | Purpose, business requirements (BRQ) with success criteria, scope, business context, external system boundaries, users and roles, constraints, glossary |
| [m1-dispatch.md](m1-dispatch.md) | Module 1 — Dispatch Job and Scheduling (Real-Time Activation): intake, dispatch lifecycle, activation, field progression, resource coverage (project planning) |
| [m2-assignment.md](m2-assignment.md) | Module 2 — Assign Driver/Operator and Equipment: eligibility, conflicts, assignment offers, reassignment, unit link and handover, Hours of Service |
| [m3-fleet.md](m3-fleet.md) | Module 3 — Fleet Management: asset readiness, inspections, maintenance and release, permits, DVIR |
| [m4-crane-equipment.md](m4-crane-equipment.md) | Module 4 — Crane and Equipment Management: crane and equipment rules on top of the shared asset rules |
| [m5-fuel.md](m5-fuel.md) | Module 5 — Fuel Management: request workflow, logging, receipts, burn rate and anomalies |
| [shared-services.md](shared-services.md) | Identity and access, tracking, SOS, AI advice, completion records, attachments, notifications, exports, audit, Rental flow |
| [interfaces.md](interfaces.md) | Web, field mobile API, Tracking service, Core 1/3/4, Core HR/WFM, OpenAI and other external providers |
| [non-functional.md](non-functional.md) | Security, privacy, reliability, concurrency, offline, performance, rate limits, retention, accessibility |
| [open-issues.md](open-issues.md) | Contradictions found during consolidation and claims that the code does not implement |

## Requirement format

```
- **FR-DSP-012** · Implemented — The system shall … . `path/to/Code.php`
```

- **Prefixes:** `BRQ` business requirement (a business need with a success
  criterion, in [overview.md §1.3](overview.md)), `FR` functional, `BR`
  business rule (a fixed policy value or invariant), `NFR` non-functional,
  `IF` interface.
- **Areas:** `DSP` dispatch, `PLN` resource coverage, `ASG` assignment,
  `HOS` hours of service, `AST` shared asset rules, `FLT` fleet, `DVR` DVIR,
  `CEQ` crane and equipment, `FUL` fuel, `IAM` identity, `TRK` tracking,
  `SOS` emergency, `AI` AI advice, `REC` completion records and attachments,
  `NTF` notifications, `EXP` exports, `AUD` audit, `RNT` rental flow.
- **Status:**
  - **Implemented** — server-enforced and covered by tests.
  - **Partial** — part of the behaviour exists; the gap is stated.
  - **Planned** — intended, not built. Do not assume it exists.
  - **Deferred** — outside capstone scope: intended for the product but not part of the capstone delivery. Not built; the line states the reason. The ID is kept and may move back to Planned.
  - **Retired** — removed on purpose; the ID is not reused.
- **Evidence** is the main code path. Tests sit under
  `apps/operations/tests/`, `apps/tracking/tests/` and
  `packages/field-mobile/`.
- IDs are stable. When you retire a requirement, keep its line, mark it
  `Retired` with the date, and never reuse the ID.

## Old documents

The archived documents used IDs such as `FR-018` and `BR-020A`. The new IDs
replace them; no code or test refers to the old IDs. The old copies were
removed from the repository on 2026-10-16.
