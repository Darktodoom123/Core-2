# Core Transaction 2 - Module and Flow Architecture Map

> **Capstone Project Title:**  
> **DESIGN AND IMPLEMENTATION OF A GPT MINI POWERED DISPATCH AND RESOURCE MANAGEMENT PLATFORM WITH MOBILE APPLICATION FOR REAL TIME TRACKING FOR FIELD SERVICE MONITORING**

**Last updated:** 2026-12-09  
**Status:** Canonical architecture and boundary diagram

This document visualizes the **5 Main Operational Business Modules** (1. Dispatch Job and Scheduling [Real-Time Activation], 2. Assign Driver/Operator and Equipment, 3. Fleet Management, 4. Crane and Equipment Management, 5. Fuel Management), the **2 Inbound Business Flows** (Service and Rental) plus direct dispatch, shared
platform services, role-based UI surfaces, and the operational dependency
flow for the **3 System Users** (`System Administrator`, `Operations Manager`, `Operator`). [modules.md](../../architecture/modules.md),
[the SRS](../../srs/README.md), migrations, and application code remain
authoritative.

## Status legend

- **Live backend/UI** - server-backed behavior is exposed through the current
  routed workspace or a dedicated UI surface.
- **Partial** - the backend or a meaningful UI slice exists, but the complete
  experience is still being connected.
- **Prototype** - demonstrated by fixture/reducer UI and not evidence of live
  product behavior.
- **Planned** - accepted direction without a complete implementation.

## System & Flow Architecture

```mermaid
flowchart TD
    subgraph C1[External Core 1: Commercial Boundary]
        C1_SVC["Service Demand / Contract"]
        C1_RNT["Rental Reservation / Agreement"]
    end

    subgraph FLOWS[Inbound Business Flows]
        F_SVC["1. Field Service Flow\n(Intake -> Planning -> Multi-Draft Dispatch -> Field Lifts)"]
        F_RNT["2. Equipment Rental Flow\n(Hire Window -> Inspection -> Checkout -> Return Diff)"]
    end

    C1_SVC --> F_SVC
    C1_RNT --> F_RNT

    subgraph CORE_MODULES[Core 2: 5 Main Operational Business Modules]
        D["1. Dispatch Job and Scheduling\n(Real-Time Activation & Coverage Plans)"]
        A["2. Assign Driver/Operator & Equipment\n(with DOLE-OSHC 9h/10h HoS)"]
        F["3. Fleet Management\n(with DVIR Inspections & GPS Tracking)"]
        C["4. Crane and Equipment Management\n(Permits, Inspections & Maintenance)"]
        U["5. Fuel Management\n(Petron POs, Logs & 15% Anomaly Detection)"]

        D --> A
        F --> A
        C --> A
        A --> X[Direct Activation & Batch Row Lock]
        D --> X
        X --> P[Field Status Progression]
        U -. optional job link .-> D
        U -. optional asset link .-> F
        U -. independently authorized .-> P
    end

    F_SVC ==> D
    F_RNT ==> D
    F_RNT ==> C

    subgraph SHARED[Shared Platform Services]
        S1[Auth, Spatie RBAC 3 Canonical Roles, Scoped Visibility]
        S2[Immutable Audit, Notifications, Completion Records]
        S3[MapLibre GL + apps/tracking HMAC Microservice, Outbox Replay, GPT-6 Luna]
        S5[SOS Emergency Response: 2s-Hold Button, Reverb Broadcast, 180s Escalation]
    end

    SHARED --- CORE_MODULES
```

Core 1 owns Sales, CRM, Client, Job Order, Rental, and Project Management and
is external to this repository. Core 2 receives two actionable business transaction flows:
**Service and Rental**, and also supports direct (manual) dispatch. Core 2 does not receive or fulfill sale handoffs. These flows are scheduled, staffed, equipped, and executed by the
**5 main operational business modules** (Dispatch with Planning, Assignment, Fleet, Cranes, Fuel), with DVIR, HoS, and SOS acting as integrated capabilities.

Rental operations use backend flow handlers in `app/Modules/Rental`
to coordinate equipment reservation, inspection diffs, and prevent inventory collisions with active dispatch operations.

## Module and Submodule Map

```mermaid
flowchart TB
    subgraph MOD_1["1. Dispatch Job and Scheduling (Real-Time Activation)"]
        D1[Core 1 service & rental handoff intake plus direct manual dispatch]
        D2[Resource Coverage Plans: multi-day phases, baselines & linked shifts]
        D3[Draft job creation, schedule window & typed resource plan]
        D4[Direct activation for Routine, Priority & Emergency — no approval gate]
        D5[Server readiness checks, batch row locking & optimistic versioning]
        D6[Forward-only field status progression & delay reporting]
        D7[Reason-coded cancellation, reopen, archive & restore]
        D8[Day/Week/Month schedule calendar boards]
    end

    subgraph MOD_2["2. Assign Driver/Operator and Equipment"]
        A1[Personnel eligibility, availability & credentials — LTO / Operator Cert]
        A2[Assignment offers, Operator accept/decline & mandatory reject reasons]
        A3[Operational asset readiness, maintenance lockouts & permit validity]
        A4[Multi-asset assignment linking & unit custody handover via 4-digit PIN]
        A5[Overlapping schedule conflict review & atomic reassignment]
        H1[HoS duty statuses: operating, driving, standby, on_break, off_duty]
        H2[DOLE-OSHC operating limit: 9.0h warning & 10.0h hard cap]
        H3[Automatic 10h shift lockout, office alert & shift certification]
        H4[Billable standby demurrage tracking & read-only web Hours history]
    end

    subgraph MOD_3["3. Fleet Management"]
        F1[Fleet asset catalog for trucks & vehicles — Core 3 register]
        F2[Operational status lifecycle, permits & 30-day expiry warnings]
        F3[Maintenance work orders, repair completion & post_repair release gate]
        F4[GPS freshness, live MapLibre map & 30-day Trip History]
        V1[Pre-trip DVIR gating en_route & optional post-trip DVIR]
        V2[Optional 4-angle walkaround + cab/defect photo capture]
        V3[Automatic under_maintenance safety lockout on any DVIR defect]
    end

    subgraph MOD_4["4. Crane and Equipment Management"]
        C1[Crane & equipment catalog: crane, mobile_crane, tower_crane, equipment]
        C2[Load test certificates & permit expiry validation]
        C3[Workshop inspections, preventive maintenance & safe-release verification]
        C4[Equipment readiness, DVIR lockouts & break-glass safety lockdown]
        C5[Weekly utilization % & deployment history — load-chart engineering retired]
    end

    subgraph MOD_5["5. Fuel Management"]
        U1[Operator fuel request with optional job/asset & client_request_id]
        U2[Single-step Approve & release assigning fuel_source & FPO-YYYY-NNNN PO]
        U3[Mid-flight PO governance: Extend expiry, Reissue/change station, Cancel]
        U4[Operator refuel logging with offline PO pass & Office proxy logging]
        U5[Receipt photo / non-bowser receipt-exception review & monotonic meters]
        U6[15% variance/burn-rate & soft anomaly flags plus Weekly summary]
    end
```

### Inbound Flow Lifecycle Steps

```mermaid
flowchart LR
    subgraph SVC_STEPS["1. Field Service Flow"]
        S_IN["Service Request"] --> S_DSP["Dispatch Draft"] --> S_ASN["Resource Assign"] --> S_ACT["Activate & Progress"] --> S_RPT["Job Report"]
    end

    subgraph RNT_STEPS["2. Equipment Rental Flow"]
        R_RES["Reservation"] --> R_CHK["Pre-Checkout Inspection"] --> R_DEP["Active Rental Window"] --> R_DIF["Return Condition Diff"] --> R_REL["Safe Release"]
    end
```

## Role-based UI/UX surfaces

```mermaid
flowchart LR
    subgraph Office[Office web workspace]
        W[Live role-filtered Inertia/React workspace]
        B[Dispatch board, project plans and decision workspace]
        R[Asset register, DVIR review, fuel, safety, user, and audit surfaces]
        T[Tracking map and synchronized list]
        E[SOS emergency response banner & dashboard]
        W --> B
        W --> R
        W --> T
        W --> E
    end

    subgraph Field[Field experience]
        M[Native Android Field App — Daylight / Dark HUD]
        N[External Maps Directions Handoff]
        D[Pre-Trip DVIR & Optional Walkaround Photos]
        H[DOLE-OSHC HoS 9h/10h Shift & Unit Link]
        S[2-Second Hold Floating SOS Emergency Button]
        J[Job detail, forward stepper & Completion record]
        O[Offline SQLite outbox, Petron PO pass & conflict states]
        M --> N
        M --> D
        M --> H
        M --> S
        M --> J --> O
    end

    SA[System Administrator] --> W
    OM[Operations Manager] --> W
    CO[Operator] --> M

    M -. shipped Expo / React Native app .-> RN[packages/field-mobile]
```

The production surfaces are the routed Web v3 office workspace (`apps/operations`, for System Administrator and Operations Manager — Operators are blocked by `EnsureWebWorkspaceRole`) and the shipped native Android field application (`packages/field-mobile`, for Operators). The native app is intentionally focused on field work and does not reproduce the office administration workspace.

## Operational dependency flow

```mermaid
flowchart TD
    subgraph Intake["1. Service Request Intake & Project Planning (Module 1)"]
        RQ["Client Service Request / Project Plan"] --> DRAFT["Create Draft Dispatch Job"]
        DRAFT --> SCHED["Set Schedule, Site & Requirements"]
        SCHED --> BOARD["Schedule Board & Multi-Crane Conflict Review"]
    end

    subgraph Assignment["2. Resource Qualification & Assignment (Modules 2, 3, 4)"]
        BOARD --> CHECK_PERS["Check Personnel Availability & Credentials (Module 2)"]
        BOARD --> CHECK_ASSETS["Check Asset Readiness, Permits, Workshop Inspection & PM (Modules 3 & 4)"]
        
        CHECK_PERS --> LOCK_BATCH["Lock & Revalidate Resource Batch"]
        CHECK_ASSETS --> LOCK_BATCH
    end

    subgraph Activation["3. Direct Activation (Module 1 — All Priorities, No Approval Gate)"]
        LOCK_BATCH --> ACTIVATION["Activate Dispatch -> Status: dispatched"]
    end

    subgraph WorkerResponse["4. Operator Response (Module 2)"]
        ACTIVATION --> RESP{"Assigned Operator Response"}
        RESP -- "Accept" --> DISPATCHED["Assignment Accepted (Job stays dispatched)"]
        RESP -- "Reject (Reason Required)" --> REASSIGN["Close Interval & Flag for Reassignment"]
    end

    subgraph FieldExecution["5. Field Progression & Safety Gates (Modules 1, 2, 3)"]
        DISPATCHED --> SHIFT_LINK["Start Shift (DOLE HoS 9h/10h) & Link Unit (GPS starts)"]
        SHIFT_LINK --> DVIR_PRE["Signed Defect-Free Pre-Trip DVIR Gate (Module 3)"]
        DVIR_PRE --> EN_ROUTE["Status: en_route (External Maps Directions)"]
        EN_ROUTE --> ARRIVED["Status: arrived"]
        ARRIVED --> WORKING["Status: working (DOLE HoS Tracked)"]
        WORKING --> COMPLETED["Status: completed"]
        COMPLETED --> COMP_REC["Completion Record (Signature or No-Client Reason; No Approval)"]
        
        DISPATCHED -. "Authorized Cancel" .-> CANCEL["Cancel (Reason Required) / Reopen"]
        EN_ROUTE -. "Authorized Cancel" .-> CANCEL
        WORKING -. "Authorized Cancel" .-> CANCEL
    end

    subgraph FuelMgmt["6. Petron Fuel PO Workflow (Module 5)"]
        WORKING -. "Optional Job/Asset Link" .-> FUEL_SUB["Operator Submits Fuel Request"]
        FUEL_SUB --> FUEL_DECISION{"Manager Decision (No Self-Approval)"}
        FUEL_DECISION -- "Approve & Release" --> FUEL_PO["Assign Fuel Source & Issue FPO-YYYY-NNNN (Extend / Reissue / Cancel)"]
        FUEL_PO --> FUEL_LOG["Operator Refuel Log (or Office Proxy Log)"]
        FUEL_LOG --> FUEL_REVIEW["15% Variance / Soft Anomalies & Non-Bowser Receipt Review"]
        FUEL_DECISION -- "Reject (Reason)" --> FUEL_REJ["Fuel Request Rejected"]
    end

    subgraph Maintenance["7. Unified Asset Maintenance & Safe Release (Modules 3 & 4)"]
        INSPECT["Workshop Inspection or Field DVIR"] --> COND{"Result / Defect?"}
        COND -- "Workshop Pass" --> READY["Ready for Service (No Blocking Work)"]
        COND -- "DVIR Defect or Open WO" --> DEFECT["Automatic Lockout -> under_maintenance"]
        DEFECT --> REPAIR["Record Repair Completion & Parts"]
        REPAIR --> REINSPECT["Mandatory post_repair Workshop Inspection"]
        REINSPECT -- "Pass" --> RELEASE["Manager Releases Work Order -> ready_for_service"]
    end

    subgraph SharedServices["Shared Platform Services"]
        AUTH["Auth, Spatie RBAC 3 Canonical Roles & Scoped Visibility"]
        AUDIT["Versioned Immutable Audit Trail & Notifications"]
        TRACK["MapLibre Tracking + apps/tracking HMAC Microservice (30d Prune)"]
        GPT["OpenAI GPT-6 Luna Advisory Engine"]
        SOS["SOS Emergency Response: 2s-Hold Button, Reverb Broadcast, 180s Escalation"]
    end

    FieldExecution --> AUDIT
    FieldExecution --> TRACK
    FieldExecution --> SOS
    FuelMgmt --> AUDIT
    Maintenance --> AUDIT
    GPT -. "Human Confirms in Picker" .-> DRAFT
    SharedServices -. "Enforces System Invariants" .-> Intake
```

Every state-changing action remains subject to server-side authorization,
validation, optimistic-version checks where applicable, and audit recording.
The UI should explain the next decision, its consequence, and any stale,
blocked, offline, or conflicting state before the user confirms an action.

## Current implementation references

- Live web entry point: `apps/operations/resources/js/pages/workspace.tsx`
- Live dispatch detail: `apps/operations/resources/js/pages/dispatch-detail.tsx`
- Live workspace sections: `apps/operations/resources/js/components/workspace/`
- Native field entry point: `packages/field-mobile/src/navigation/AppNavigator.tsx`
- Server-side role navigation and capabilities:
  `apps/operations/app/Platform/Workspace/ViewModels/OperationsWorkspaceViewModel.php`
