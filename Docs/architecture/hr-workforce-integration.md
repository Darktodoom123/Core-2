# Core HR and Workforce Management Integration Architecture

**Status:** Planned System Architecture & Boundary Design (`CORE2-INT-V1` Transport Ready; Domain Payloads Pending [Open Issue C2](../srs/open-issues.md))  
**Last updated:** 2026-12-06  
**Applies to:** Core Transaction 2 (CT2) Identity Platform (`apps/operations/app/Platform/Identity`), Dispatch Assignment (`apps/operations/app/Modules/Assignment`), and System Administration

---

## 1. Executive Summary & Integration Context

In the Alibaton heavy equipment operational ecosystem, **Core-2 does not serve as the primary HR system of record or personnel registrar**. 

- **Core HR** is the upstream authoritative **System of Record (SoR)** for employee master identity, organizational hierarchy, employment status, and **personnel credentials** (`PersonnelCredential` — LTO driver's licenses, TESDA NC II / operator certifications; decided 2026-12-06).
- **Workforce Management (WFM)** is the upstream authoritative **System of Record** for shifts, attendance, rosters, and leave approvals.
- **Core-2 (CT2)** is the downstream **Operational Control Platform** responsible for user authentication, operational role-based access control (RBAC), equipment qualification eligibility, live field dispatch assignments, GPS tracking, and real-time operations. Future HTTP endpoints for `core_hr` and `wfm` use the **`CORE2-INT-V1`** HMAC-SHA256 transport defined in [external-integrations.md](external-integrations.md).

```mermaid
flowchart TD
    subgraph UPSTREAM_HR["External Enterprise Human Resources & Workforce Systems"]
        subgraph CORE_HR["Core HR (Identity & Lifecycle Master)"]
            A1["Core Human Capital Management (HCM)"]
            A2["Employee Self-Service (ESS)"]
            A3["Employee Records Management (added)"]
        end

        subgraph WFM["Workforce Management (Availability & Time Master)"]
            B1["Time and Attendance System"]
            B2["Shift and Schedule Management"]
            B3["Timesheet Management"]
            B4["Leave Management"]
            B5["Workforce Analytics (added)"]
        end
    end

    subgraph SYNC_ADAPTER["Core-2 Integration & Ingestion Layer"]
        S1["HR Ingestion Webhook & Sync Daemon (`hr:sync`)"]
        S2["WFM Roster & Leave Listener"]
    end

    subgraph CORE_2["Core Transaction 2 (CT2) Operational Platform"]
        C1["Identity & RBAC (`apps/operations/app/Platform/Identity`)<br/>User Accounts, Sanctum Tokens, Roles & Permissions"]
        C2["Personnel Profile (`PersonnelProfile`)<br/>`employee_number`, `availability_status` (Available vs On-Leave)"]
        C3["Credential & Eligibility Guard (`PersonnelCredential`)<br/>Crane NC II, Driver's License, Safety Qualifications"]
        C4["Dispatch & Field Execution (`apps/operations/app/Modules/Dispatch`)<br/>Assignments, Field Stepper, Crane Lifts, Fuel, Telemetry"]
    end

    A3 -->|1. Employee Master: #, Name, Contact, Statutory Records| S1
    A1 -->|2. Org Structure & Employment State: Active, Resigned, Terminated| S1
    S1 -->|Auto-Provision / Update User & Profile| C1
    S1 -->|Emergency Kill-Switch on Termination| C1

    B4 -->|3. Approved Leaves: Vacation, Sick, Emergency| S2
    B2 -->|4. Shift Rosters: Day / Night / Weekend| S2
    S2 -->|Set `availability_status = on_leave`| C2

    C3 -->|Validates License / Safety Eligibility| C4
    C4 -.->|5. Completed Dispatch Duration & Field Work Hours| B3
    C4 -.->|Operational KPI Feed| B5
```

---

## 2. Upstream Module Breakdown & System Boundaries

### A. Core HR Group (Source of Truth for Identity)

| Sub-Module | Upstream Responsibility | Ingestion into Core-2 (`CT2`) |
| :--- | :--- | :--- |
| **Core Human Capital Management (HCM)** | Defines corporate hierarchy: Official Department (*Heavy Lift Division, Logistics, Field Service*), Official Job Title (*Senior Heavy Equipment Operator, Transport Operator, Operations Manager*), and Employment Status (*Active, Probationary, Suspended, Resigned, Terminated*). | 1. **Interactive Software Roles (3 Canonical Users):** Maps Job Title $\rightarrow$ Core-2 System User Role (`System Administrator`, `Operations Manager`, `Operator`) and provisions `users` login account with mobile/web tokens. Core-2 has no Rigger role or non-software field crew accounts (removed 2026-09-29).<br/>2. **Lifecycle Control:** `Resigned` or `Terminated` status triggers instantaneous session termination, mobile token and trusted-device revocation, and assignment availability lockout (`is_active = false`, `availability_status = unavailable`). |
| **Employee Self-Service (ESS)** | Self-service portal where employees update phone numbers, addresses, or profile pictures. | Changes to contact information propagate to Core-2 via webhook to ensure operations managers and emergency notifications have up-to-date phone numbers. |
| **Employee Records Management (added)** | **Authoritative Master Data Store:** Maintains legal names, `employee_number`, official email, verified mobile number, emergency contacts, home address, and scanned compliance documents. | Synchronized into `users` (for software users) and `personnel_profiles` (`employee_number`, emergency contacts) via [`PersonnelProfile`](../../apps/operations/app/Platform/Identity/Models/PersonnelProfile.php) for employees who hold Core-2 accounts. |

---

### B. Workforce Management Group (Source of Truth for Availability & Time)

| Sub-Module | Upstream Responsibility | Ingestion & Interaction with Core-2 (`CT2`) |
| :--- | :--- | :--- |
| **Time and Attendance System** | Tracks corporate clock-in/out, biometric gate logs, and physical depot presence. | Can be correlated with Core-2 dispatch start times to detect discrepancies between depot clock-in and job departure. |
| **Shift and Schedule Management** | Plans worker rosters, shift rotations (Day Shift 07:00–16:00, Night Shift 19:00–04:00), and weekly rest days. | Core-2 evaluates shift alignment during dispatch planning to ensure operators and crew are not assigned outside their active working shift window. |
| **Timesheet Management** | Computes payroll-ready hours, overtime, night differential, and holiday premiums. | **Bidirectional Feed:** Core-2 transmits certified job execution timestamps (Arrival, Work Started, Lift Completed, Departure) back to Timesheet Management for field payroll processing. |
| **Leave Management** | Approves and tracks employee leaves: Vacation Leave, Sick Leave, Emergency Leave, and Bereavement. | **Critical Operational Guard:** When an employee has an active/approved leave period, Core-2 sets `PersonnelProfile::$availability_status = 'on_leave'`, preventing operations managers and automated assignment engines from scheduling them. |
| **Workforce Analytics (added)** | Analyzes labor productivity, overtime trends, and staffing utilization. | Ingests Core-2 dispatch operational metrics (completed dispatches, total crane operating hours, fuel economy index per driver). |

---

## 3. Data Synchronization & Lifecycles

### 3.1 Employee Provisioning Lifecycle

The ingestion pipeline processes employees according to their operational software interaction needs:

#### Path A: Interactive Software Users (3 System Users: System Administrator, Operations Manager, Operator)
1. **HR Ingestion Event**: Core HR creates/updates an employee record with `employee_number = 'EMP-2026-0891'`, `title = 'Mobile Crane Specialist'`, `department = 'Heavy Lift'`.
2. **Core-2 Staging & Role Mapping**:
   - The integration adapter maps `'Mobile Crane Specialist'` $\rightarrow$ [`RoleName::CraneOperator`](../../apps/operations/app/Platform/Identity/Enums/RoleName.php) (canonical `Operator` role).
   - Generates a normalized `username` (e.g., `marco.villanueva`).
   - Provisions a `users` record and binds [`PersonnelProfile`](../../apps/operations/app/Platform/Identity/Models/PersonnelProfile.php) with `employee_number` and `availability_status = 'available'`.
3. **Activation & Onboarding**:
   - Dispatches a secure, time-expiring setup token via email/SMS for web workspace and mobile field app access.
   - The employee sets their password and configures Multi-Factor Authentication (MFA) upon first login.

#### Riggers: out of scope
Core-2 has no Rigger role or rigger crew slot (removed 2026-09-29). Crews are staffed by Operators only, so the adapter does not stage HR records for riggers or other non-software field staff.

---

### 3.2 Automated Offboarding & Emergency Kill-Switch

When an employee resigns, is suspended, or is terminated in Core HR:

1. **Instant Webhook Notification**: Core HR emits `employee.terminated` or `employee.suspended`.
2. **Immediate Lockout in Core-2**:
   - Sets `users.is_active = false` and `users.suspended_at = now()`.
   - Deletes all active database sessions in the `sessions` table.
   - Revokes all Sanctum personal access tokens (`personal_access_tokens` table) to terminate active mobile app sessions immediately.
   - Sets `PersonnelProfile.availability_status = 'unavailable'`.
3. **Dispatch Safety Alert**:
   - If the terminated worker is assigned to any active (`dispatched`, `en_route`, `arrived`, `working`) or scheduled future dispatch, Core-2 generates high-priority in-app and WebSocket notifications to Operations Managers and Administrators requiring immediate personnel reassignment.
   - Records an immutable security audit event via [`RecordAuditEvent`](../../apps/operations/app/Platform/Audit/Actions/RecordAuditEvent.php) with `action = 'user.auto_terminated_from_hr'`.

---

### 3.3 Leave & Availability Synchronization

```mermaid
sequenceDiagram
    autonumber
    participant WFM as Workforce Management (Leave)
    participant Core2Sync as Core-2 HR/WFM Adapter
    participant DB as Core-2 Database (PersonnelProfile)
    participant Planner as Dispatch Workspace & AI Suggester

    WFM->>Core2Sync: Webhook: leave.approved (EMP-0891, 2026-08-20 to 2026-08-22)
    Core2Sync->>DB: Update PersonnelProfile (availability_status = 'on_leave')
    Core2Sync->>DB: RecordAuditEvent('personnel.leave_synced')
    Planner->>DB: Query Available Operators for 2026-08-21 Lift
    DB-->>Planner: Returns available operators (Excludes EMP-0891)
```

---

## 4. System Administrator Capabilities for HR & Workforce Governance

In Core-2, the **System Administrator** does not manually key in employee profile records, but instead governs the integration health, provisioning rules, and discrepancy resolution:

```mermaid
graph TD
    subgraph ADMIN_CAPABILITIES["Core-2 SysAdmin: HR & Workforce Integration Suite"]
        M1["1. Integration Health & Ingestion Console"]
        M2["2. Job Title-to-Role Mapping Engine"]
        M3["3. Discrepancy & Reconciliation Tool"]
        M4["4. Manual Sync & Ingestion Triggers"]
    end

    M1 --> D1[Webhook Status, Queue Latency, Ingestion Error DLQ]
    M2 --> D2[Map HR Job Code -> Spatie Operational Role & Permissions]
    M3 --> D3[Identify Unprovisioned HR Staff, Orphaned Core-2 Accounts, Credential Mismatches]
    M4 --> D4[Artisan Command `php artisan hr:sync` and 1-Click UI 'Sync from HR' Button]
```

### 1. Integration Health & Error Dead-Letter Queue (DLQ)
- View incoming webhook health, delivery latencies, and failed payload errors (e.g., malformed phone numbers or duplicate employee IDs).
- Single-click retry mechanism for failed ingestion events.

### 2. Job Title to Role Mapping Configuration
- UI/Configuration interface allowing SysAdmins to map newly created HR job titles to Core-2's three canonical Spatie roles:
  - *Example:* Map `"Heavy Lift Operations Supervisor"` $\rightarrow$ `OperationsManager` (`operations_manager`).

### 3. Discrepancy & Reconciliation Resolver
- An automated nightly reconciliation job (`hr:reconcile`) generating an admin dashboard report:
  - **Unprovisioned Staff**: Employees in Core HR who are active in software-required roles but have no Core-2 login account.
  - **Orphaned Accounts**: Core-2 user accounts with no corresponding active `employee_number` in Core HR.
  - **Status Mismatches**: Workers marked `On Leave` in WFM but still showing `Available` in Core-2.

### 4. Credential Compliance Ingestion (`IF-HR-001`)
- **Core HR** is the sole upstream authority for personnel credentials (decided 2026-12-06; **Core 4** owns asset permits/documents only). Future `IF-HR-001` ingestion mirrors official government driver's licenses (LTO) and heavy equipment operator certifications (TESDA NC II) into [`PersonnelCredential`](../../apps/operations/app/Platform/Identity/Models/PersonnelCredential.php) with soft-deleted history preserved, alerting administrators before field operator license expirations. Until Core HR connects, local credential create/edit stays active in Core-2.
