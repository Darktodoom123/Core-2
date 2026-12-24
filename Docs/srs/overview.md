# 1. Overview

Part of the [Core-2 SRS](README.md).

## 1.1 Purpose

Core Transaction 2 (Core-2) is Alibaton's internal operations system for
heavy-equipment service and rental work. It turns work received from Core 1,
or created directly, into dispatch jobs that are scheduled, staffed, equipped,
inspected, fuelled, tracked and audited.

Capstone title: *Design and Implementation of a GPT Mini Powered Dispatch and
Resource Management Platform with Mobile Application for Real Time Tracking
for Field Service Monitoring.*

## 1.2 Problem

Field research with Alibaton staff ([capstone requirements
questionnaire](../references/capstone-requirements-questionnaire.md)) found scheduling kept in OneDrive/Excel
calendars, which caused double bookings. Qualifications were checked in paper
HR files, equipment breakdowns went unmonitored, heavy assets were untracked,
fuel use was excessive, and crews spent much of their time waiting. Core-2
gives office staff one place to decide, and gives field staff a safe phone
workflow that copes with poor signal.

## 1.3 Business requirements

What Alibaton needs from Core-2, each with a measurable success criterion and
the requirements that deliver it. A business requirement is met only when
every linked requirement is Implemented. Status here is the lowest status
among its linked requirements.

| ID | Business need | Success criterion | Delivered by | Status |
| :--- | :--- | :--- | :--- | :--- |
| **BRQ-01** | Stop double-booking of crews and equipment (replaces the Excel/OneDrive calendar). | No person or asset can hold overlapping active use across dispatches, rentals and coverage shifts; the losing request gets a conflict. | [BR-ASG-001](m2-assignment.md), [BR-ASG-003](m2-assignment.md), [BR-PLN-004](m1-dispatch.md), [BR-RNT-003](shared-services.md) | Implemented |
| **BRQ-02** | Assign only qualified, available people (replaces paper 201 files). | Assignment and activation are refused when the required credential is missing, expired or not yet valid, or the person is suspended, unavailable or on leave. | [BR-ASG-001](m2-assignment.md), [BR-ASG-002](m2-assignment.md), [FR-ASG-002](m2-assignment.md), [IF-HR-001](interfaces.md), [IF-WFM-001](interfaces.md) | Partial — credentials and leave are entered locally until Core HR and Workforce Management are connected |
| **BRQ-03** | Never send unsafe equipment to a job. | Activation is refused without a passing workshop inspection, valid permits, released maintenance and no overdue preventive maintenance; any DVIR defect takes the asset out of service at once. | [BR-DSP-030](m1-dispatch.md), [BR-AST-005](m3-fleet.md)–[BR-AST-008](m3-fleet.md), [BR-AST-021](m3-fleet.md), [BR-DVR-001](m3-fleet.md), [BR-DVR-002](m3-fleet.md) | Implemented |
| **BRQ-04** | Dispatch quickly without an approval bottleneck. | One Operations Manager can create, staff and activate a routine, priority or emergency job with no second approver, while the server rechecks every safety and eligibility rule at activation. | [FR-DSP-003](m1-dispatch.md), [FR-DSP-020](m1-dispatch.md), [BR-DSP-030](m1-dispatch.md), [BR-DSP-032](m1-dispatch.md) | Implemented |
| **BRQ-05** | Comply with the DOLE-OSHC operating limit for Operators. | Operators are warned at 9.0 h of operating + driving time and cannot start operating or driving after 10.0 h in a shift. | [BR-HOS-002](m2-assignment.md), [BR-HOS-003](m2-assignment.md) | Implemented |
| **BRQ-06** | Know where heavy assets are, without over-trusting old data or tracking people off duty. | Every position shows its freshness; precise location is collected only while sharing on assigned work with a linked unit, and deleted after 30 days. | [FR-TRK-001](shared-services.md), [BR-TRK-002](shared-services.md), [BR-TRK-004](shared-services.md), [BR-TRK-005](shared-services.md), [FR-TRK-003](shared-services.md), [FR-TRK-004](shared-services.md) | Partial — background-location proof on a locked phone is open |
| **BRQ-07** | Cut idle ("waiting") time by making field progress visible. | Every status step and delay is recorded with its time and reason and shown to the office within the field-execution view. | [BR-DSP-040](m1-dispatch.md), [FR-DSP-030](m1-dispatch.md), [FR-DSP-032](m1-dispatch.md), [FR-RT-001](shared-services.md) | Implemented |
| **BRQ-08** | Control fuel spending and detect misuse. | No fuel is logged without forward, approval and verification; nobody approves their own request; every log has a receipt or a reason; variance or burn rate 15% over baseline is flagged; a weekly summary exists. | [BR-FUL-010](m5-fuel.md)–[BR-FUL-015](m5-fuel.md), [BR-FUL-021](m5-fuel.md), [BR-FUL-032](m5-fuel.md), [FR-FUL-020](m5-fuel.md) | Implemented |
| **BRQ-09** | Get help to a worker in an emergency. | An SOS reaches Operations Managers in real time; if nobody acknowledges within 180 s it is escalated to company emergency contacts. | [FR-SOS-001](shared-services.md), [BR-SOS-004](shared-services.md), [BR-SOS-005](shared-services.md) | Partial — `SafetyServiceProvider` supports `null`, `log`, and `webhook` delivery drivers (default `null`), so no external message leaves the system until a delivery driver is configured |
| **BRQ-10** | Hold people accountable for operational decisions. | Every state change records actor, action, reason and time in the same transaction; history cannot be edited or deleted through the product. | [BR-AUD-001](shared-services.md), [BR-AUD-002](shared-services.md), [BR-DSP-031](m1-dispatch.md) | Implemented |
| **BRQ-11** | Give each role only what it needs. | Operators see only their own assigned work; every action is authorised on the server whatever the screen shows. | [BR-IAM-002](shared-services.md), [BR-ASG-006](m2-assignment.md), [NFR-SEC-003](non-functional.md) | Implemented |
| **BRQ-12** | Keep field work going on sites with no signal. | The phone queues actions through an 8-hour disconnected shift and replays them exactly once, with no silent overwrite of newer data. | [NFR-REL-004](non-functional.md), [NFR-REL-006](non-functional.md) | Implemented |
| **BRQ-13** | Use AI to speed up staffing without giving it authority. | AI never changes data; accepting a suggestion goes through the same checks as a manual change; per-user, daily and cost limits hold. | [BR-AI-001](shared-services.md)–[BR-AI-004](shared-services.md) | Implemented |
| **BRQ-14** | Plan multi-day lift projects with confirmed crews and equipment. | A coverage shift cannot activate without a confirmed baseline, complete crew and a full-shift equipment reservation. | [FR-PLN-001](m1-dispatch.md)–[FR-PLN-005](m1-dispatch.md), [BR-PLN-003](m1-dispatch.md) | Implemented |
| **BRQ-15** | Receive work from Core 1 without re-typing it. | Service and rental handoffs create Core-2 records once, keep the Core 1 reference, and pass every Core-2 check. | [IF-C1-001](interfaces.md), [FR-DSP-001](m1-dispatch.md), [FR-RNT-001](shared-services.md) | Planned — Core 1 is not connected |

**Traceability to the problem (§1.2):** double bookings → BRQ-01, BRQ-14;
qualifications in paper files → BRQ-02; unmonitored breakdowns → BRQ-03;
untracked assets → BRQ-06; excessive fuel use → BRQ-08; idle time → BRQ-07.

## 1.4 Scope

### The five modules

| # | Module | Features inside it |
| :- | :--- | :--- |
| 1 | Dispatch Job and Scheduling (Real-Time Activation) | Incoming work, direct dispatch, dispatch lifecycle, activation, field progression, resource coverage (project planning) |
| 2 | Assign Driver/Operator and Equipment | Eligibility, conflict checks, assignment offers, reassignment, unit link and handover, Hours of Service (HoS) |
| 3 | Fleet Management | Trucks and vehicles, readiness, inspections, maintenance, permits, DVIR |
| 4 | Crane and Equipment Management | Cranes and equipment, lifting permits, readiness, inspections, maintenance |
| 5 | Fuel Management | Fuel requests, approval, logging, receipts, burn rate, anomalies |

**Shared services:** identity and access, live tracking, SOS emergency
response, AI advice, completion records, attachments, notifications, exports,
audit, and real-time updates.

**Inbound flows** handled by the modules:

- **Service flow** — a Core 1 job order becomes one or more dispatch jobs.
- **Rental flow** — a Core 1 rental becomes a reservation, checkout and
  return, with an optional delivery dispatch.
- **Direct dispatch** — work created in Core-2 when no Core 1 handoff exists.

### Out of scope

- Building or maintaining Core 1 (sales, CRM, clients, job orders, rental
  contracts, project management), Core 3, Core 4, Core HR or Workforce
  Management.
- Sales. Core-2 does not receive or fulfil sale handoffs; the Sales module was
  removed on 2026-09-25.
- Quotations, contracts, deposits, pricing, payments, billing, invoicing,
  payroll, procurement, tax and accounting.
- Public registration or a customer portal.
- Autonomous dispatch, or applying AI output without a person.
- Hard deletion of operational history through normal workflows.
- A full office workspace on the phone. The phone app is for Operators only.
- iOS and tablet apps. The field app targets Android 11+ phones.

## 1.5 External system boundaries

Core-2 is one of several Alibaton systems. It owns operational execution only.

| System | Owns | Relationship to Core-2 | Integration today |
| :--- | :--- | :--- | :--- |
| Core 1 | Customers (CRM and client management), sales, job order registration, rental management, project management | Sends service and rental handoffs | **Not connected.** Seed data only; Core-2 has no local client or order entry (FR-DSP-002 retired) |
| Core 3 | Procurement, vendors and suppliers, warehousing and inventory, asset management (asset registration and equipment inspections), scheduled preventive maintenance | Future source of the asset register and equipment inspections | **Not connected.** Core-2 does not register assets ([FR-AST-001](m3-fleet.md)); until Core 3 is connected, assets come from seed data |
| Core 4 | Billing and invoicing, payment records, contracts and permits, document management and regulatory compliance, reporting and analytics | Source of asset permit and document records; Core-2 records billable facts (e.g. billable standby, rental totals) for it | **Not connected.** Core-2 still has local create/edit for asset documents |
| Core HR | Employee identity, employment status, and personnel credentials (LTO licences, TESDA NC II / operator certifications) | Feeds accounts, personnel profiles, and personnel credentials | **Not connected.** Core-2 still has local create/edit for personnel credentials |
| Workforce Management | Rosters, shifts, leave, timesheets | Feeds leave/availability; receives field hours | **Not connected** |
| Tracking service (`apps/tracking`) | Location samples (Core-2's own microservice) | Stores and serves positions | Connected over HMAC-signed HTTP |
| OpenAI | AI model `gpt-6-luna` | Advisory recommendations | Connected when configured |

Detail is in [interfaces.md](interfaces.md).

## 1.6 Users and roles

Core-2 has exactly three roles. Each user has one role. There is no Rigger
role or rigger crew slot; crews are made up of Operators only.

| Role (code) | Who | Main responsibilities | Client |
| :--- | :--- | :--- | :--- |
| System Administrator (`system_administrator`) | IT/platform owner | Users, roles, configuration, audit, archive and restore, break-glass overrides, system health | Web |
| Operations Manager (`operations_manager`) | Dispatch and operations authority | Intake, scheduling, resource coverage, assignment, activation, reassignment, fleet and equipment oversight, fuel decisions, SOS response, reports | Web |
| Operator (`crane_operator`, labelled "Operator") | Crane operators and drivers | Accept or decline assigned work, HoS duty status, DVIR, field progression, unit link and handover, fuel requests and logs, completion records, location sharing, SOS | Android app |

The role-to-permission map is in
`apps/operations/database/seeders/RolePermissionSeeder.php`. Notable points:

- The System Administrator holds every permission **except** `tracking.share_own`,
  `sos.trigger`, `sos.respond`, `fuel.request`, `fuel.record`, and `fuel.record_proxy`.
- The Operations Manager additionally holds `fuel.record_proxy` for audited
  office proxy fuel logging when an operator cannot log from the phone
  (never blanket `fuel.record`).
- The Operator holds only own-scope and field permissions (`*.view_own`,
  `*.view_assigned`, `dispatch.respond_own`, `dispatch.update_own_status`,
  `fuel.request`, `fuel.record`,
  `tracking.share_own`, `rental.operate`, `sos.trigger`).

## 1.7 Constraints

- **Stack:** Laravel 13 / PHP 8.4, Inertia 3 + React 19 web client, Expo 57 /
  React Native 0.86 Android client, PostgreSQL 16, Redis 7, Laravel Reverb.
- **Services:** two services. Operations (monolith and BFF, `apps/operations`)
  and Tracking (`apps/tracking`, own database `core2_ms_tracking`).
- **Jurisdiction:** Philippines. Time zone `Asia/Manila`. DOLE-OSHC operating
  limits apply to Operators.
- **Language:** English UI.

## 1.8 Assumptions and dependencies

- Upstream systems (Core 1, 3, 4, HR, WFM) will provide authenticated
  handoffs once their contracts are agreed. Until then, Core-2 data for those
  domains is local or seeded.
- Operators carry an Android phone with GPS during assigned work.
- The OpenAI key, queue workers and Reverb are configured per environment.

## 1.9 Glossary

| Term | Meaning |
| :--- | :--- |
| Dispatch (job) | One scheduled unit of field work with crew, equipment, a site and a time window |
| Direct dispatch | A dispatch created in Core-2 without a Core 1 handoff (`source_type = manual`) |
| Activation | Moving a ready dispatch to `dispatched` so the crew can act on it |
| Assignment | A link between a dispatch and one person or one asset, with an active interval |
| Assignment offer | The request to an Operator to accept or decline their assignment |
| Resource coverage | Core-2's operational plan for a multi-day project: phases, equipment reservations, shifts and crews (code name: project planning) |
| Baseline | The confirmed set of phases and equipment reservations in a coverage plan |
| Unit link | The Operator binding their phone to an asset so the phone's location represents that asset |
| Handover | Transfer of a linked unit from one Operator to another using a PIN |
| HoS | Hours of Service: an Operator's shift and duty statuses |
| DVIR | Driver Vehicle Inspection Report: the Operator's pre-trip or post-trip check |
| Workshop inspection | A technician inspection of an asset, separate from the DVIR |
| Post-repair verification | A passing inspection recorded after repair, required to release maintenance |
| Completion record | The single record the crew saves when completing a job (code: `job_reports`) |
| Freshness | How recent the last location is: fresh, delayed, stale or offline |
| Expected version | The record version the client last saw; stale versions are rejected |
| Command ID | A UUID v4 that makes a mutating request idempotent |
