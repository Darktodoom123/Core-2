# Core Transaction 2 — Business Process Architecture (BPA)

> **Capstone Project Title:**  
> **DESIGN AND IMPLEMENTATION OF A GPT MINI POWERED DISPATCH AND RESOURCE MANAGEMENT PLATFORM WITH MOBILE APPLICATION FOR REAL TIME TRACKING FOR FIELD SERVICE MONITORING**

**Last updated:** 2026-12-09  
**Status:** Visual and architectural reference for business process taxonomy, value streams, swimlane workflows, and RACI governance.

This document defines the **Business Process Architecture (BPA)** for **Core Transaction 2**. It structures the business capabilities into end-to-end value chains across the **5 Main Operational Business Modules** for the **3 System Users** (`System Administrator`, `Operations Manager`, `Operator`).

For technical data flows, consult [dfd.md](./dfd.md); for system architecture, consult [Architecture.md](../../architecture/Architecture.md); for requirements and rules, consult the [SRS](../../srs/README.md); and for module definitions, consult [modules.md](../../architecture/modules.md).

---

## 1. End-to-End Enterprise Value Stream (Level 0 BPA)

Core Transaction 2 converts client heavy-equipment and logistics demand into safely executed, fully audited field operations.

```mermaid
flowchart LR
    subgraph VS1["1. Demand, Intake & Coverage"]
        A1[Core 1 Handoff / Direct Dispatch] --> A2[Schedule & Coverage Plans]
    end

    subgraph VS2["2. Resource Allocation"]
        B1[Dispatch Draft & Typed Plan] --> B2[Personnel, Asset & Permit Validation]
    end

    subgraph VS3["3. Readiness & Direct Activation"]
        C1[Server Readiness & Safety Check] --> C2[Direct Activation — All Priorities]
    end

    subgraph VS4["4. Field Execution & Safety"]
        D1[Unit Link & Pre-Trip DVIR Gate] --> D2[Forward Progression & DOLE HoS Tracking]
    end

    subgraph VS5["5. Fuel, Maintenance & Closeout"]
        E1[Petron Fuel PO & Anomaly Review] --> E2[Completion Record, Maintenance & Reports]
    end

    VS1 --> VS2 --> VS3 --> VS4 --> VS5
```

---

## 2. Business Process Hierarchy (Level 1 BPA)

| 5 Main Modules & Services | Process Code | Process Name | Trigger / Input | Primary Output |
| --- | --- | --- | --- | --- |
| **1. Dispatch Job and Scheduling (Real-Time Activation)** | `BP-1.1` | Incoming Work Intake (Core 1 Handoff) | Service job order or reserved delivery rental (`IF-C1-001`) | Read-only handoff ready for conversion |
| | `BP-1.2` | Draft Creation & Direct Dispatch | Service/Rental conversion or Direct dispatch (`source_type = manual`) | Uniquely referenced Dispatch Draft (`draft`, v1) |
| | `BP-1.3` | Priority / Emergency Approval Protocol (retired 2026-10-07, `BR-DSP-032`) | — | Priority and emergency jobs activate directly through `BP-1.4` |
| | `BP-1.4` | Server-Authoritative Dispatch Activation | Saved crew, assets & typed plan (`BR-DSP-030`) | Activated Dispatch (`dispatched`) pushed to Operator |
| | `BP-1.5` | Resource Coverage Planning (`Assign → Coverage plans`) | Multi-day project demand (`FR-PLN-001`–`FR-PLN-005`) | Confirmed baseline, equipment reservations & linked shifts |
| | `BP-1.6` | Field Execution & Status Progression | Operator acceptance + signed pre-trip DVIR (`BR-DSP-040`) | Forward transitions (`en_route → arrived → working → completed`) & delay logs |
| | `BP-1.7` | Job Completion Record & Closeout | Operator completes job (`FR-REC-001`) | Single Completion Record (`job_reports`, signature or no-client reason; no review gate) |
| **2. Assign Driver/Operator and Equipment** | `BP-2.1` | Personnel Eligibility & Credentials Check | Draft job staffing request (`BR-ASG-001`, `BR-ASG-002`) | Qualified Operator selection (LTO licence / operator certification) |
| | `BP-2.2` | Asset Readiness, Permit & Overlap Check | Draft job equipment request (`BR-ASG-003`) | Safe, permitted & conflict-free asset selection |
| | `BP-2.3` | Resource Assignment, Offer Response & Reassignment | Personnel & asset selection / Operator Accept or Decline | Active assignments, offer responses, atomic reassignments |
| | `BP-2.4` | DOLE-OSHC HoS Shift & Duty Logging | Operator duty status transitions (`BR-HOS-001`–`BR-HOS-006`) | Duty logs, 9.0h warning, 10.0h hard cap lockout & shift certification |
| | `BP-2.5` | Unit Link & Relief Handover | Operator at machine / relief shift change (`FR-ASG-040`–`FR-ASG-042`) | Bound GPS unit telemetry & 4-digit PIN custody transfer |
| **3. Fleet Management** | `BP-3.1` | Workshop Inspection & Readiness Gate | Scheduled, safety, or post-repair check (`FR-AST-003`, `BR-AST-007`) | Passed workshop clearance or `under_inspection` / blocking defect lockout |
| | `BP-3.2` | Maintenance Work Order, Repair & Safe Release | Any defect / open work order (`FR-AST-004`, `BR-AST-005`) | `under_maintenance` lockout, repair log, `post_repair` check & release (or audited override) |
| | `BP-3.3` | Pre-Trip Field DVIR & Automatic Safety Lockout | Operator pre-trip check before `en_route` (`BR-DVR-001`, `BR-DVR-002`) | Signed clean DVIR (clears transit) or automatic `under_maintenance` lockout |
| **4. Crane and Equipment Management** | `BP-4.1` | Lifting Asset Permit & Readiness Verification | Crane/equipment dispatch (`BR-CEQ-001`, `BR-CEQ-002`, `BR-AST-020`) | Validated load test certificate, insurance & readiness clearance |
| | `BP-4.2` | Crane Maintenance, Lockout & Release | Equipment defect / break-glass lockdown (`FR-AST-005`) | Audited maintenance release or break-glass lockdown |
| **5. Fuel Management** | `BP-5.1` | Fuel Request & Refuel Logging | Operator fuel request (`FR-FUL-001`) and pump/bowser log (`FR-FUL-010`) | Submitted request, dispensed log & receipt (or office proxy log via `fuel.record_proxy`) |
| | `BP-5.2` | Fuel PO Approval, Release & Mid-Flight Governance | Pending request review (`BR-FUL-012`, `FR-FUL-003`, `FR-FUL-004`) | Single-step `Approve & release`, `fuel_source`, `FPO-YYYY-NNNN` PO pass/slip, Extend / Reissue / Cancel |
| | `BP-5.3` | Fuel Anomaly Detection, Receipt Review & Weekly Summary | Logged dispense record (`BR-FUL-022`, `BR-FUL-032`, `BR-FUL-033`, `FR-FUL-020`) | 15% variance/burn-rate & soft anomaly flags, receipt-exception sign-off, weekly summary |
| **Inbound Flow: Rental** | `BP-6.1` | Rental Reservation, Checkout, Delivery & Return | Core 1 rental handoff (`FR-RNT-001`, `BR-RNT-001`–`BR-RNT-007`) | Reserved/checked-out assets, condition evidence, optional delivery dispatch, safe return |
| **Platform: SOS Emergency** | `BP-7.1` | 2-Second Hold SOS Trigger & Reverb Broadcast | Operator emergency distress (`FR-SOS-001`, `BR-SOS-004`) | `SOS-YYYY-NNNN` broadcast on `operations.sos` & Web SOS strip |
| | `BP-7.2` | SOS Response, 180s Escalation & Resolution | Manager triage or 180s timeout (`BR-SOS-003`, `BR-SOS-005`, `BR-SOS-006`) | Escalation to company contacts (no auto-911) or audited resolution / false alarm |
| **Platform: Administration** | `BP-8.1` | User Lifecycle, RBAC, Archive & Break-Glass Overrides | SysAdmin configuration or incident (`FR-IAM-003`, `FR-DSP-040`, `FR-AST-005`) | Provisioned 3-role accounts, credentials, SOS contacts, audit exports & overrides |

> **Out of Capstone Scope / Deferred Notes:** Mandatory between-shift HoS rest-period enforcement (`BR-HOS-001`), sleep-debt fatigue risk scoring (`BR-HOS-003`), +10% Night Shift Differential (`FR-HOS-004`), and mandatory post-trip DVIR / next-operator countersignature gating job completion (`FR-DVR-004`) are deferred or out of capstone scope per the SRS.

---

## 3. Detailed Process Swimlane Workflows (Level 2 BPA)

### BPA-1: End-to-End Dispatch Intake to Field Closeout

```mermaid
sequenceDiagram
    autonumber
    actor Core1 as 🏢 Core 1 / Client Demand
    actor OpsManager as 👨‍💼 Operations Manager (Web)
    actor Operator as 🏗️ Operator (Android App)
    participant Server as ⚙️ Laravel Authority (Actions/Policies)
    participant DB as 🗄️ PostgreSQL + Tracking Service

    Core1-->>OpsManager: Incoming Service Job Order / Rental Delivery (or Direct Dispatch)
    OpsManager->>Server: Create Draft Dispatch (BP-1.2, BP-1.5)
    Server->>DB: Save Dispatch Draft (status: draft, version: 1)

    OpsManager->>Server: Assign Qualified Operator & Safe Equipment (BP-2.3)
    Server->>DB: Lock Assets, Validate Credentials, Permits, Maintenance & Overlaps

    OpsManager->>Server: Command: Activate Dispatch — All Priorities (BP-1.4, no approval gate)
    Server->>DB: Recheck Readiness, Optimistic Version & Asset Safety Under Lock
    DB-->>Server: Atomic Commit (status: dispatched) + Audit Event
    Server->>Operator: Push Assignment Offer to Field App ("Respond")

    Operator->>Server: Respond to Assignment (Accept or Decline)
    alt Operator Declines Assignment
        Operator->>Server: Submit Decline with Mandatory Reason
        Server->>OpsManager: End Assignment Interval & Notify for Reassignment
    else Operator Accepts Assignment
        Operator->>Server: Start Shift (DOLE HoS 9h/10h, BP-2.4) & Link Unit (BP-2.5)
        Server->>DB: Bind Unit Telemetry (HMAC Relay to apps/tracking)
        Operator->>Server: Submit Signed Pre-Trip DVIR (BP-3.3, BR-DVR-001)
        alt Pre-Trip Defect Declared
            Server->>DB: Automatic Safety Lockout (under_maintenance) + Notify Office
        else Pre-Trip Passed (Defect-Free)
            Operator->>Server: Forward Progression: dispatched -> en_route -> arrived -> working -> completed (BP-1.6)
            Operator->>Server: Save Completion Record with Client Signature or No-Client Reason (BP-1.7)
            Server->>DB: Increment Version, Store Completion Record & Immutable Audit Event
            Operator->>Server: Release Unit (GPS -> offline) & End Shift (HoS Off Duty)
        end
    end
```

### BPA-2: Operational Asset Inspection, DVIR Lockout, Maintenance & Safe Release Protocol

```mermaid
flowchart TD
    START([Workshop Inspection by Operations Manager OR Pre/Post-Trip DVIR by Operator]) --> SOURCE{Inspection Source?}

    SOURCE -->|Field DVIR| DVIR[Submit Field DVIR Checklist & Optional Photos]
    DVIR --> DVIR_DEC{Any Attention or Critical Defect?}
    DVIR_DEC -->|Clean Pass| DVIR_OK([Clears Pre-Trip Transit Gate — Does Not Replace Workshop Clearance])
    DVIR_DEC -->|Defect Declared| LOCKOUT["Automatic Safety Lockout: under_maintenance (BR-DVR-002)"]

    SOURCE -->|Workshop Inspection| INSP[Record Workshop Inspection Checklist & Result]
    INSP --> INSP_DEC{Workshop Result?}
    INSP_DEC -->|Passed & No Blocking Work| READY["Asset Status: ready_for_service (Workshop Clearance Valid)"]
    INSP_DEC -->|Failed / Conditional, Non-Critical| CLEAR_WI["Clears Workshop Readiness -> Status: under_inspection (BR-AST-004, BR-AST-007)"]
    INSP_DEC -->|Failed with Critical Item| LOCKOUT

    BREAKGLASS([Manager or SysAdmin Break-Glass Lockdown — FR-AST-005]) --> LOCKOUT
    CLEAR_WI --> WO["Open Maintenance Work Order -> Status: under_maintenance (FR-AST-004)"]
    LOCKOUT --> WO

    WO --> REPAIR["Record Repair Completion (Work Performed & Parts Used)"]
    REPAIR --> RETEST["Perform Mandatory post_repair Workshop Inspection at/after Completion"]
    RETEST --> RETEST_DEC{post_repair Passed?}
    RETEST_DEC -->|Failed / Conditional| REPAIR
    RETEST_DEC -->|Passed| RELEASE["Operations Manager Releases Work Order (BR-AST-005)"]

    WO -.->|"Audited Emergency Exception (release_override_reason)"| OVERRIDE["Managerial Release Override (Audited — BR-AST-005)"]
    OVERRIDE --> GATE
    RELEASE --> GATE{Any Other Unreleased Blocking Work?}
    GATE -->|Yes| WO
    GATE -->|No| READY

    READY --> END([Asset Dispatchable — Subject to Valid Permits & PM Due Date])
```

---

## 4. Organizational Governance & RACI Matrix

The RACI matrix defines role accountability across Core Transaction 2 business processes:
- **R (Responsible)**: The role that completes the activity.
- **A (Accountable)**: The sole role with final approval and decision authority.
- **C (Consulted)**: Role offering advisory input or requirements.
- **I (Informed)**: Role updated on process progress.

*(Note: The 3 canonical system users are **Operations Manager**, **Operator**, and **System Administrator**. Core 1 / Client represents external commercial intake).*

| Process Name | Process Code | Core 1 / Client | Operations Manager | Operator | System Admin |
| --- | --- | :---: | :---: | :---: | :---: |
| Incoming Work Intake & Draft Creation | `BP-1.1 / 1.2` | **C** | **R / A** | **I** | - |
| Resource Coverage Planning (Projects & Shifts) | `BP-1.5` | **C** | **R / A** | **I** | - |
| Personnel & Equipment Assignment / Reassignment | `BP-2.1 / 2.2 / 2.3` | - | **R / A** | **C** | - |
| Dispatch Activation (Routine, Priority, Emergency) | `BP-1.4` | **I** | **R / A** | **I** | - |
| Field Execution & Forward Status Progression | `BP-1.6` | **I** | **I** | **R / A** | - |
| Completion Record & Site Sign-Off | `BP-1.7` | **C** | **I** | **R / A** | - |
| DOLE-OSHC HoS Duty Logging & Shift Certification | `BP-2.4` | - | **A** | **R** | - |
| Unit Link & PIN Relief Handover | `BP-2.5` | - | **I** | **R / A** | - |
| Pre-Trip DVIR & Defect Reporting | `BP-3.3` | - | **A** | **R** | - |
| Workshop Inspection, Maintenance & Safe Release | `BP-3.1 / 3.2` | - | **R / A** | **I** | **C** |
| Crane Permit Verification & Break-Glass Lockdown | `BP-4.1 / 4.2` | - | **R / A** | **C** | **R** |
| Fuel Request & Refuel Logging (plus Office Proxy Fallback) | `BP-5.1` | - | **A** *(R for proxy)* | **R** | - |
| Fuel PO Approval/Release, Mid-Flight Controls & Anomaly/Receipt Review | `BP-5.2 / 5.3` | - | **R / A** | **I** | - |
| Rental Reservation, Checkout, Return & Delivery Handover | `BP-6.1` | **C** | **R / A** | **C** *(condition evidence)* | - |
| SOS Emergency Trigger & Response / Resolution | `BP-7.1 / 7.2` | - | **R / A** *(response)* | **R** *(trigger)* | **I** *(view / contacts)* |
| System RBAC, Credentials, Archive & Break-Glass Overrides | `BP-8.1` | - | **C** | - | **R / A** |

---

## 5. Key Business Invariants & Policy Controls

1. **No Dispatch Approval Step** (since 2026-10-07, `BR-DSP-032`):
   The Operations Manager activates routine, priority and emergency jobs directly. The server still rechecks crew and equipment, personnel eligibility, asset safety and the job version at activation (`BR-DSP-030`).

2. **Asset Safety Release Gate** (`BR-AST-005`, `BR-AST-007`, `BR-DVR-002`):
   Opening any maintenance work order or reporting any DVIR defect moves the asset to `under_maintenance` and blocks assignment/activation until repair completion, a passing `post_repair` workshop inspection at or after completion, and release (or an audited managerial override).

3. **Strict Field State Progression Invariant** (`BR-DSP-040`, `BR-DVR-001`):
   Operators must advance work in strict linear sequence (`dispatched` → `en_route` → `arrived` → `working` → `completed`), gated by a signed defect-free pre-trip DVIR before `en_route`. Out-of-order, skipped, or backward state jumps strictly fail.

4. **Fuel PO Governance & Separation of Duties** (`BR-FUL-012`, `BR-FUL-014`, `BR-FUL-023`, `BR-FUL-032`):
   Single-step `Approve & release` assigns `fuel_source` and generates immutable monotonic `FPO-YYYY-NNNN` POs; no actor may approve, cancel, extend, reissue, or proxy-log their own fuel request; variance or normalized burn rate ≥15% over baseline and soft PO/receipt mismatches are flagged for review.

5. **Human-in-the-Loop GPT Control** (`BR-AI-001`):
   OpenAI GPT-6 Luna assistance generates advisory suggestions only. AI models cannot directly mutate persistence states or trigger activations without explicit human review and authorization.
