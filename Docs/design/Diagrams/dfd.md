# Core Transaction 2 — Data Flow Diagram (DFD)

**Last updated:** 2026-12-09  
**Status:** Visual DFD reference for system data flow, processes, data stores, and external entities

This document provides Level 0 (Context Diagram), Level 1 (Modular System DFD), and Level 2 (Detailed Workflow DFDs) data flow diagrams for **Core Transaction 2**. It visualizes how Core 1 sends service and rental handoffs into Core 2, how the **3 canonical roles** (`System Administrator`, `Operations Manager`, `Operator`) and external services interact with Core 2 processes, and how transformed data flows reach the **Operations PostgreSQL 16 database** and the isolated **Tracking microservice (`apps/tracking` / `core2_ms_tracking`)**.

For authoritative system definitions, consult [Architecture.md](../../architecture/Architecture.md), [modules.md](../../architecture/modules.md), [SRS](../../srs/README.md), and [database.md](../../architecture/database.md).

---

## 1. Level 0 DFD — Context Diagram

The Context Diagram defines the system boundary for Core Transaction 2, showing key external actors, external systems, system inputs, and system outputs.

```mermaid
flowchart TD
    %% External Entities
    CLIENT["🏢 Client / Customer"]
    SYSADMIN["🛡️ System Administrator (Web)"]
    MANAGER["👨‍💼 Operations Manager (Web)"]
    OPERATOR["🏗️ Operator (Android Field App)"]
    GPT["🤖 OpenAI GPT-6 Luna"]
    STORAGE["📁 Private Object Storage (R2/S3/Local)"]

    %% External Commercial System & Core-2 Boundary
    CORE1["External Core 1: CRM, Sales, Job Order, Rental, Project"]
    CORE3["External Core 3: Asset Register (Planned IF-C3-001)"]
    CT2(("Core Transaction 2\nOperations Monolith & BFF"))
    TRACK(("Core-2 Tracking Microservice\napps/tracking · core2_ms_tracking"))

    %% Upstream Context
    CLIENT <-->|"Commercial interaction"| CORE1
    CORE1 -.->|"Planned Service / Rental Handoff (IF-C1-001)"| CT2
    CORE3 -.->|"Planned Asset Register Feed (FR-AST-001)"| CT2

    %% Data Flows to/from System Administrator
    SYSADMIN -->|"Users, Roles, Credentials, SOS Contacts, Overrides"| CT2
    CT2 -->|"Audit Trail, AI Governance, Archive, System Health"| SYSADMIN

    %% Data Flows to/from Operations Manager
    MANAGER -->|"Draft / Direct Dispatch, Coverage Plans, Assignments, Direct Activation"| CT2
    MANAGER -->|"Workshop Inspections, Maintenance, Permits, Fuel PO Release, SOS Response"| CT2
    CT2 -->|"Today Decisions, Schedule, Live Tracking, Job Reports, Fuel Summary, SOS Strip"| MANAGER

    %% Data Flows to/from Operator
    CT2 -->|"Dispatch Push, Petron PO Pass, Notifications"| OPERATOR
    OPERATOR -->|"Accept / Decline, HoS Shifts (9h/10h), Unit Link & PIN Handover"| OPERATOR_IN["Field API /api/v1/*"]
    OPERATOR -->|"Pre-Trip DVIR, Forward Status, Delays, Completion Record"| OPERATOR_IN
    OPERATOR -->|"Fuel Request & Refuel Log, GPS Pings, 2s-Hold SOS"| OPERATOR_IN
    OPERATOR_IN -->|"Sanctum Bearer + Idempotent Command-Id"| CT2

    %% Internal Two-Service Tracking Boundary
    CT2 <-->|"HMAC-SHA256 HTTP (ValidateServiceSignature)\nGPS Relay & History · 30-day Prune"| TRACK

    %% Data Flows to/from External Services
    CT2 -->|"Redacted Dispatch Context"| GPT
    GPT -->|"Advisory Recommendation (Read-only)"| CT2
    CT2 -->|"Private File Uploads (DVIR, Receipts, Permits, Reports)"| STORAGE
    STORAGE -->|"Authorized Stream / 15m Temporary URL"| CT2
```

---

## 2. Level 1 DFD — Decomposed Modular Data Flow

Level 1 decomposes the system into the 5 core operational modules (Dispatch, Assignment, Fleet, Cranes, Fuel), the Rental flow, Field Execution & Safety (Tracking, SOS, Completion Records), and Identity/RBAC/Audit Platform services, detailing interactions with canonical data stores. Core 1 and Core 3 are external systems not built by this repository.

```mermaid
flowchart TB
    %% External Entities
    E_CORE1["External Core 1"]
    E_CORE3["External Core 3 (Asset Register)"]
    E_ADMIN["System Administrator"]
    E_MANAGER["Operations Manager"]
    E_OPERATOR["Operator (Android App)"]

    %% Data Stores (Operations PostgreSQL 16 + Tracking Microservice DB)
    D1[("D1: Upstream References & Service Requests")]
    D2[("D2: Dispatch Jobs & Coverage Plans")]
    D3[("D3: Users, Roles, Credentials & SOS Contacts")]
    D4[("D4: Personnel & Asset Assignments, HoS Shifts & Unit Links")]
    D5[("D5: Operational Assets & Permits (Fleet & Cranes)")]
    D6[("D6: Workshop Inspections, Maintenance & Field DVIRs")]
    D7[("D7: Fuel Requests, Petron POs & Fuel Logs")]
    D8[("D8: Tracking Service DB (core2_ms_tracking via HMAC HTTP, 30d Prune)")]
    D9[("D9: Audit Trail, Notifications & Report Exports")]
    D10[("D10: Rental Reservations, Checkouts & Returns")]
    D11[("D11: SOS Incidents & Completion Records (job_reports)")]

    %% Processes
    P0(("0.0 Core 1 Receiving Boundary"))
    P1(("1.0 Dispatch, Coverage & Direct Activation"))
    P2(("2.0 Assignment, Eligibility & DOLE HoS"))
    P3_P4(("3.0 & 4.0 Fleet, Cranes, Permits & DVIR"))
    P5(("5.0 Fuel PO, Proxy Logging & Anomalies"))
    P6(("6.0 Rental Operations"))
    P7(("7.0 Field Progression, Tracking, SOS & Closeout"))
    P8(("8.0 Auth, RBAC, AI Advisory, Reports & Audit"))

    %% Receiving Boundary
    E_CORE1 -.->|"Service / Rental Handoff"| P0
    P0 -.->|"Service"| P1
    P0 -.->|"Rental"| P6
    E_CORE3 -.->|"Seeded / Planned Asset Register (FR-AST-001)"| D5

    %% Process 1.0
    E_MANAGER -->|"Direct Dispatch, Schedule, Coverage Plans & Activate (All Priorities)"| P1
    P1 -->|"Read/Write Source Refs"| D1
    P1 -->|"Write Draft, Coverage Shifts & Activated Dispatches"| D2
    P1 -->|"Verify Coverage & Eligibility"| P2
    P1 -->|"Emit Audit Log"| D9

    %% Process 6.0 (Rental)
    E_MANAGER -->|"Approve, Checkout, Return & Optional Delivery"| P6
    E_OPERATOR -->|"Checkout / Return Condition Evidence"| P6
    P6 -->|"Persist Rental State & Condition Diffs"| D10
    P6 -->|"Lock & Check Asset Availability"| D5
    P6 -.->|"Optional Delivery Dispatch"| P1
    P6 -->|"Emit Audit Log"| D9

    %% Process 2.0 (Assignment & HoS)
    E_MANAGER -->|"Assign / Reassign Crew & Equipment"| P2
    P2 -->|"Check Credentials & Account Status"| D3
    P2 -->|"Check Asset Readiness, Maintenance & Permits"| D5
    P2 -->|"Verify Overlap & Persist Assignments"| D4
    E_OPERATOR -->|"Accept/Decline, Start Shift, DOLE HoS (9h/10h), Unit Link/PIN"| P2
    P2 -->|"Persist HoS Shifts, Duty Logs & Unit Links"| D4
    P2 -->|"Emit Audit & HoS Cap Alerts"| D9

    %% Process 3.0 & 4.0 (Fleet, Cranes & DVIR)
    E_MANAGER -->|"Workshop Inspections, Maintenance Release, Permits, Break-Glass Lockdown"| P3_P4
    E_OPERATOR -->|"Submit Pre/Post-Trip DVIR & Optional Photos"| P3_P4
    P3_P4 -->|"Record Inspections, Maintenance & DVIRs"| D6
    P3_P4 -->|"Update Asset Status (ready_for_service / under_maintenance) & Permits"| D5
    P3_P4 -->|"Emit Audit & DVIR Lockout Alert"| D9

    %% Process 5.0 (Fuel PO)
    E_OPERATOR -->|"Fuel Request (Optional Job/Asset) & Refuel Log"| P5
    E_MANAGER -->|"Approve & Release (Petron PO / Bowser / Other), Extend/Reissue/Cancel, Proxy Log, Receipt Review"| P5
    P5 -->|"Validate Optional Job / Asset & Baseline"| D2
    P5 -->|"Read Asset Baseline & Update Meter Monotonically"| D5
    P5 -->|"Persist POs (FPO-YYYY-NNNN), Logs, Anomalies & Weekly Summary"| D7
    P5 -->|"Emit Audit & Fuel Notifications"| D9

    %% Process 7.0 (Field Execution, Tracking, SOS & Completion)
    P1 -->|"Push Activated Job"| P7
    P7 -->|"Notify Assigned Operator"| E_OPERATOR
    E_OPERATOR -->|"Forward Status (en_route -> completed), Delays, Completion Record"| P7
    P7 -->|"Verify Pre-Trip DVIR Gate"| D6
    P7 -->|"Update Job Status & Version"| D2
    P7 -->|"Save Completion Record & SOS Incident"| D11
    E_OPERATOR -->|"Linked-Unit GPS Pings (25/batch) & 2s-Hold SOS"| P7
    P7 -->|"HMAC-Signed HTTP Relay (POST/GET /internal/v1/locations)"| D8
    E_MANAGER -->|"Acknowledge / Resolve SOS (or 180s Escalation)"| P7
    P7 -->|"Broadcast Reverb Updates & Emit Audit"| D9

    %% Process 8.0 (Platform)
    E_ADMIN -->|"Manage 3-Role Accounts, Credentials, SOS Contacts, Archive, AI Governance"| P8
    P8 -->|"Authorize Policies & Persist Identity"| D3
    P8 -->|"Write Immutable Audit, Exports & Notifications"| D9
    D8 -.->|"Live Map & 30d Trip History"| P8
    D11 -.->|"Job Reports & SOS History"| P8
    P8 -->|"Scoped Web Workspace, Reports & Exports"| E_MANAGER
    P8 -->|"Audit Trail & Governance Views"| E_ADMIN
```

---

## 3. Level 2 DFD — Detailed Core Workflows

### 3.1 Dispatch Lifecycle, Readiness Gate & Field Execution Flow

```mermaid
flowchart TD
    %% Actors
    MANAGER["Operations Manager (Web)"]
    OPERATOR["Operator (Android App)"]

    %% Data Stores
    D_JOBS[("D2: Dispatch Jobs & Coverage Plans")]
    D_ASSIGN[("D4: Assignments, HoS & Unit Links")]
    D_ASSET[("D5: Operational Assets & Permits")]
    D_INSP[("D6: Workshop Inspections, Maintenance & DVIRs")]
    D_REC[("D11: Completion Records (job_reports)")]
    D_AUDIT[("D9: Immutable Audit Trail")]

    %% Processes
    P1_1(("1.1 Intake Handoff or Direct Draft"))
    P1_2(("1.2 Eligibility, Readiness & Assignment"))
    P1_4(("1.4 Direct Server Activation (All Priorities)"))
    P1_5(("1.5 Offer Response, Unit Link & Pre-Trip DVIR"))
    P1_6(("1.6 Forward Field Progression & Closeout"))

    %% Step 1: Draft Intake
    MANAGER -->|"1. Convert Core 1 Handoff or Create Direct Dispatch (source_type = manual)"| P1_1
    P1_1 -->|"Write Status: draft (v1) + Typed Resource Plan"| D_JOBS

    %% Step 2: Resource Assignment
    P1_1 -->|"Stage Crew & Equipment"| P1_2
    P1_2 -->|"Validate Credentials, Availability & Overlaps"| D_ASSIGN
    P1_2 -->|"Validate Asset Status, Permits & Maintenance"| D_ASSET
    P1_2 -->|"Persist Active Assignments"| D_ASSIGN

    %% Step 3: Direct Activation (No Approval Gate — BR-DSP-032)
    P1_2 -->|"All Priorities (Routine / Priority / Emergency)"| P1_4
    P1_4 -->|"Lock Assets, Verify Workshop Inspection, Permits, PM & Expected Version"| D_ASSET
    P1_4 -->|"Update Status: dispatched (v+1)"| D_JOBS
    P1_4 -->|"Record Activation Audit (Success or Blocked)"| D_AUDIT

    %% Step 4: Operator Response & Pre-Trip DVIR Gate
    P1_4 -->|"Push Assignment Offer"| OPERATOR
    OPERATOR -->|"Accept/Decline, Start Shift (HoS), Link Unit, Submit Pre-Trip DVIR"| P1_5
    P1_5 -->|"Record Response & Unit Link"| D_ASSIGN
    P1_5 -->|"Persist DVIR (Defect -> Auto under_maintenance Lockout)"| D_INSP
    P1_5 -->|"Audit Response & DVIR"| D_AUDIT

    %% Step 5: Field Progression & Completion Record
    P1_5 -->|"Signed Defect-Free Pre-Trip DVIR Passed"| P1_6
    OPERATOR -->|"Transition: dispatched -> en_route -> arrived -> working -> completed + Completion Record"| P1_6
    P1_6 -->|"Persist Forward Status & Version Increment"| D_JOBS
    P1_6 -->|"Save Single Completion Record (Signature or No-Client Reason)"| D_REC
    P1_6 -->|"Log Progression & Closeout Audit"| D_AUDIT
```

### 3.2 Petron Fuel PO, Authorization, Proxy Logging & Anomaly Flow

```mermaid
flowchart TD
    OPERATOR["Operator (Android App)"]
    MANAGER["Operations Manager (Web)"]

    D_FUEL[("D7: Fuel Requests, Petron POs & Fuel Logs")]
    D_JOBS[("D2: Dispatch Jobs (Optional Link)")]
    D_ASSETS[("D5: Operational Assets & Baselines")]
    D_AUDIT[("D9: Immutable Audit Trail")]

    P5_1(("5.1 Fuel Request Intake (FR-FUL-001)"))
    P5_2(("5.2 Single-Step Approve & Release (BR-FUL-012)"))
    P5_3(("5.3 Mid-Flight PO Controls (Extend / Reissue / Cancel)"))
    P5_4(("5.4 Refuel Logging & Office Proxy Fallback"))
    P5_5(("5.5 Variance/Anomaly Check, Receipt Review & Weekly Summary"))

    OPERATOR -->|"1. Submit Request (Litres, Diesel/Gasoline, Purpose, Optional Job/Asset, client_request_id)"| P5_1
    P5_1 -.->|"Validate Optional Dispatch Link"| D_JOBS
    P5_1 -.->|"Validate Optional Asset"| D_ASSETS
    P5_1 -->|"Save Request (submitted)"| D_FUEL
    P5_1 -->|"Audit Submission"| D_AUDIT

    MANAGER -->|"2. Approve & Release (Assign fuel_source: Petron PO / Bowser / Other) OR Reject"| P5_2
    P5_2 -->|"Enforce No Self-Approval; Issue Monotonic FPO-YYYY-NNNN (48h default)"| D_FUEL
    P5_2 -->|"Audit Forward/Approve/Verify"| D_AUDIT
    P5_2 -->|"Deliver Offline PO Pass (Mobile) & Printable PO Slip (Web)"| OPERATOR

    MANAGER -.->|"Optional Before Logging: Extend Expiry / Reissue Station / Cancel PO"| P5_3
    P5_3 -->|"Void Old PO (Never Recycled) or Extend po_expires_at"| D_FUEL
    P5_3 -->|"Audit PO Mutation"| D_AUDIT

    OPERATOR -->|"3a. Record Refueling (Litres, Meter, Receipt Photo/No-Receipt Reason)"| P5_4
    MANAGER -.->|"3b. Office Proxy Log (fuel.record_proxy + Mandatory proxy_reason)"| P5_4
    P5_4 -->|"Persist Single FuelLog (UNIQUE fuel_request_id, status: logged)"| D_FUEL
    P5_4 -->|"Update Asset Meter Monotonically (Never Decrease)"| D_ASSETS
    P5_4 -->|"Audit Fuel Log / Proxy Log"| D_AUDIT

    P5_4 -->|"Evaluate Quantity & Burn-Rate Baseline"| P5_5
    P5_5 -->|"Flag >=15% Variance/Burn-Rate & Soft Anomalies (Expired PO, Station/Source Mismatch, Dup Receipt)"| D_FUEL
    MANAGER -->|"4. Review Non-Bowser Missing-Receipt Exceptions & Weekly Summary"| P5_5
    P5_5 -->|"Persist Receipt Review & Audit"| D_AUDIT
```

---

## 4. DFD Element Legend & Conventions

| DFD Element | Symbol / Notation | Description in Core Transaction 2 |
| --- | --- | --- |
| **External Entity** | `[Rectangle]` | The 3 canonical roles (`System Administrator`, `Operations Manager`, `Operator`) or external systems (Core 1, Core 3, OpenAI GPT-6 Luna, Private Object Storage) |
| **Process** | `((Circle / Bubble))` | Server-authoritative domain logic action (e.g. `ActivateDispatchJob`, `AssignDispatchResources`, `ReviewFuelRequest`) |
| **Data Store** | `[(Database / Cylinder)]` | PostgreSQL 16 relational tables across Operations (`core2_operations`) and Tracking (`core2_ms_tracking`) |
| **Data Flow** | `-->|Data Label|` | Typed parameters, JSON/Inertia payloads, HMAC HTTP calls, or domain events passing between components |

---

## 5. Architectural Data Flow Rules & Constraints

1. **Server Authority**: All data flow transitions are validated by Laravel Policies, Form Requests, and domain Actions. Frontend components do not directly write to Data Stores.
2. **Immutable Audit Trails**: Every state change in Processes `1.0` through `8.0` automatically triggers an append-only write to `D9: Audit Trail` within the same database transaction (`BR-AUD-001`).
3. **Two-Service Tracking & Offline Outbox**: Location pings from the Operator's Android app are queued in Expo SQLite and flushed in idempotent batches (25 pings/request mobile, max 50 server) through Operations BFF to the isolated Tracking microservice (`apps/tracking` / `core2_ms_tracking`) over HMAC-SHA256 HTTP (`ValidateServiceSignature`), with automated 30-day coordinate pruning (`location:prune`).
4. **Advisory GPT Integration**: OpenAI GPT-6 Luna reads redacted dispatch context from `D2`/`D5` and produces advisory recommendations only (`BR-AI-001`). Human confirmation through normal server-validated assignment actions is always required.
