# Crane and Trucking Management System — Enterprise Subsystem & Module Reference

**Last updated:** 2026-12-06  
**Original image:** [enterprise-system-modules.png](enterprise-system-modules.png)  
**Purpose:** Reference catalog of all Alibaton enterprise subsystems and their submodules so Core-2 boundaries and external sibling integrations stay aligned with the full system map. For authoritative Core-2 requirements and interface rules, see [Docs/srs/overview.md](../srs/overview.md), [Docs/srs/interfaces.md](../srs/interfaces.md), and [Docs/architecture/external-integrations.md](../architecture/external-integrations.md).

![Crane and Trucking Management System — Enterprise Subsystems and Submodules](enterprise-system-modules.png)

---

## 1. Human Resource Management System (HRMS / HCM)

### Recruitment & Onboarding
- Applicant Management
- Recruitment Management
- New Hire Onboarding

### Core HR
- Core Human Capital Management (HCM)
- Employee Self-Service (ESS)
- Employee Records Management *(added)*

### Workforce Management
- Time and Attendance System
- Shift and Schedule Management
- Timesheet Management
- Leave Management
- Workforce Analytics *(added)*

### Performance & Development
- Performance Management
- Competency Management
- Learning Management
- Training Management
- Succession Planning
- Social Recognition

### Payroll & Benefits
- Payroll Management
- Compensation Planning
- Claims and Reimbursement
- HMO & Benefits Administration
- HR Analytics Dashboard

---

## 2. Financial Management System (TRANSACTION CORE)

- General Ledger
- Accounts Payable (AP)
- Accounts Receivable (AR)
- Disbursement Management
- Collection Management
- Budget Management
- Cash Management *(added)*
- Financial Reporting & Analytics *(added)*
- Tax Management *(added)*

---

## 3. Facilities & Administrative Management

- Facilities Reservation System
- Visitor Management System
- Document Management (Archiving System)
- Records Retention & Compliance *(added)*
- Legal Management System
- Contract Management *(added)*

---

## 4. CORE TRANSACTION 1 – SALES, CUSTOMER, AND JOB ORDER MANAGEMENT

- Customer Relationship Management (CRM)
- Client Management Module
- Job Order Registration Management
- Rental Management
- Project Management

---

## 5. CORE TRANSACTION 2 – OPERATIONS, DISPATCH, AND RESOURCE MANAGEMENT *(This Repository)*

- Dispatch Job and Scheduling (Real-Time Activation)
- Assign Driver/Operator and Equipment
- Fleet Management
- Crane and Equipment Management
- Fuel Management

---

## 6. CORE TRANSACTION 3 – PROCUREMENT, INVENTORY, AND ASSET MANAGEMENT

- Procurement Management
- Vendor & Supplier Management
- Warehousing and Inventory Management
- Asset Management
- Schedule Preventive Maintenance

---

## 7. CORE TRANSACTION 4 – FINANCIAL, CONTRACT, AND REPORTING MANAGEMENT

- Billing and Invoicing Module
- Record and Payment Management
- Contract and Permit Management
- Document Management and Regulatory Compliance
- Reporting and Analytics

---

## Core-2 Integration Peer Mapping

| Subsystem | Core-2 Peer Slug | SRS Interface(s) | Direct Integration with Core-2? |
| :--- | :---: | :---: | :--- |
| **Core Transaction 1** | `core1` | `IF-C1-001` | Yes — inbound `service` and `rental` handoffs |
| **Core Transaction 3** | `core3` | `IF-C3-001` | Yes — asset register, inspections, preventive maintenance schedule |
| **Core Transaction 4** | `core4` | `IF-C4-001` | Yes — asset permits/documents (`asset_documents`); future outbound billable facts |
| **HRMS → Core HR** | `core_hr` | `IF-HR-001` | Yes — employee identity, employment status, and personnel credentials (`personnel_credentials`) |
| **HRMS → Workforce Management** | `wfm` | `IF-WFM-001`, `IF-WFM-002` | Yes — inbound leave/rosters; outbound certified field hours |
| **HRMS → Recruitment, Performance & Development, Payroll & Benefits** | — | — | No direct Core-2 link (sits behind Core HR / WFM) |
| **Financial Management System** | — | — | No direct Core-2 link (sits behind Core 4 / Core 3) |
| **Facilities & Administrative Management** | — | — | No direct Core-2 link (governs enterprise retention policy for open issue `C1`) |
