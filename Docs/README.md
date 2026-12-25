# Core-2 Documentation

Last reviewed: 2026-12-09.

Core-2 is organized as an isolated two-service monorepo:
- `apps/operations/`: Operations Monolith & BFF (Laravel 13, Inertia 3, React 19, Vite 8, Tailwind CSS v4, Pest 4) with dedicated queue workers (`operational`, `ai`, `reports`, `emergency`).
- `apps/tracking/`: Standalone Tracking microservice with dedicated database (`core2_ms_tracking`) and HMAC-signed telemetry REST API.
- `packages/field-mobile/`: Native Expo React Native field mobile client (Expo 57, React Native 0.86, Expo SQLite offline outbox, Detox E2E).
- `Dockerfile` (repo root): Multi-stage container definitions for Operations, Tracking, and test targets.
- `infra/docker/`: Entrypoints, Nginx configs, and Supervisor process topologies used by the Dockerfile.

---

## 🗂️ Documentation Landscape & Git Tracking Policy

Per the repository's `.gitignore` policy:
- **Tracked in Git**: `Docs/README.md`, the requirements under `Docs/srs/`, the active documentation under `Docs/product/`, `Docs/architecture/`, `Docs/prds/`, `Docs/design/`, `Docs/runbooks/`, and `Docs/references/`, plus the active plans listed below.
- **Workspace-Local Documentation**: `Docs/AGENTS.md` and `Docs/plans/long-term-plan.md` remain local to the development workspace.

Implementation, manifests, lockfiles, migrations, and passing tests show actual behavior; product documents show intended behavior. Surface material contradictions rather than inventing requirements.

## 🧠 Graphify Knowledge Graph

The repository has a generated Graphify context graph under `graphify-out/`. None of it is tracked in git: the post-commit, post-checkout and post-merge hooks rebuild `graph.json` and `GRAPH_REPORT.md` locally. In a fresh clone, run `graphify update .` once to build them.

Install the pinned developer tool with `uv tool install graphifyy==0.9.65`. Codex wiring is project-local; run `graphify install --project --platform codex` in each clone when the local `$graphify` skill is needed.

Use `graphify update .` after code changes for an incremental AST-only refresh. For a clean code-only rebuild without LLM calls, use `graphify extract . --code-only --no-cluster` followed by `graphify cluster-only . --no-viz --no-label`. Documentation and other non-code sources require the Graphify semantic workflow and should be reviewed for privacy before processing.

---

## 🧭 Navigation Index

### 1. Architecture & Technical Specifications (`Docs/architecture/`)

Technical specifications describing backend patterns, database models, API contracts, real-time infrastructure, and containerization:

| Document | Purpose & Scope |
| :--- | :--- |
| [Architecture.md](architecture/Architecture.md) | High-level system architecture, 5 operational modules, 3 canonical roles, inbound Service/Rental business flows, and platform services. |
| [modular-monolith.md](architecture/modular-monolith.md) | Architectural rules and boundaries for the Operations Monolith (`apps/operations`). |
| [modules.md](architecture/modules.md) | Comprehensive module catalog: controllers, actions, commands, services, and models across the 5 operational modules. |
| [database.md](architecture/database.md) | Relational database schema, table relationships, database connections, and multi-database isolation. |
| [API.md](architecture/API.md) | Complete REST API reference (v1 and v2) covering endpoints, parameters, error contracts, and responses. |
| [realtime-workspace-architecture.md](architecture/realtime-workspace-architecture.md) | WebSocket integration with Laravel Reverb and Laravel Echo for real-time workspace updates. |
| [authentication-and-recovery.md](architecture/authentication-and-recovery.md) | Authentication architecture, username-first normalization, Sanctum tokens, and password recovery. |
| [docker.md](architecture/docker.md) | **(Tracked in Git)** Production Docker Compose stack, worker topologies, volume persistence, and troubleshooting. |
| [deployment.md](architecture/deployment.md) | **(Tracked in Git)** HostForge Platform deployment architecture, domain mapping (`core-2.alibaton-ph.com`), and runtime environment. |
| [services.md](architecture/services.md) | The two services (Operations and Tracking): data ownership, worker isolation, and shared invariants. |
| [external-integrations.md](architecture/external-integrations.md) | Integration-ready HMAC-SHA256 transport (`CORE2-INT-V1`), per-peer config, rate limits, outbound SSRF guard, idempotency, and staging handshake runbook for Core 1/3/4/HR/WFM. |
| [hr-workforce-integration.md](architecture/hr-workforce-integration.md) | Boundary between enterprise Core HR / Workforce Management and Core-2 Operations. |
| [ADR-DISPATCH-BACKEND-V2-DOMAIN-CONTRACT.md](architecture/ADR-DISPATCH-BACKEND-V2-DOMAIN-CONTRACT.md) | Architectural Decision Record for Dispatch V2 domain commands, idempotency keys, and audit lineages. |

### 2. Software Requirements Specification (`Docs/srs/`) — start here

**The single source of truth for what Core-2 must do.** Every requirement and business rule is written once, with a stable ID and an Implemented / Partial / Planned status checked against the code. Other documents link to it instead of restating rules.

| Document | Purpose & Scope |
| :--- | :--- |
| [srs/README.md](srs/README.md) | How to read and change the SRS, ID scheme, status legend, contents. |
| [srs/overview.md](srs/overview.md) | Purpose, scope, the five modules, Core 1/3/4/HR/WFM boundaries, roles, constraints, glossary. |
| [srs/m1-dispatch.md](srs/m1-dispatch.md) … [srs/m5-fuel.md](srs/m5-fuel.md) | One file per module: Dispatch, Assignment (with HoS), Fleet (with DVIR), Crane & Equipment, Fuel. |
| [srs/shared-services.md](srs/shared-services.md) | Identity, tracking, SOS, AI, completion records, attachments, notifications, exports, audit, Rental flow. |
| [srs/interfaces.md](srs/interfaces.md) | Web, mobile API, Tracking service, upstream systems, third-party providers. |
| [srs/non-functional.md](srs/non-functional.md) | Security, rate limits, reliability, offline, performance, retention, accessibility. |
| [srs/open-issues.md](srs/open-issues.md) | Contradictions and unbuilt claims found during consolidation, awaiting decisions. |

The former `product/prd.md`, `requirements.md`, `features.md`, `business_rules.md`, `alibaton-business-scope.md`, `core-hr-workforce-boundary.md` and `userflow.md` were merged into the SRS on 2026-10-16 and removed from the repository.

### 2a. Screen Behaviour & User Flows (`Docs/product/`)

How the screens and journeys work. Rules come from the SRS; these documents describe the interface.

| Document | Purpose & Scope |
| :--- | :--- |
| [dispatch-workspace.md](product/dispatch-workspace.md) | Office dispatch desk behaviour: incoming work, schedule, in progress, history, AI advice, and preparation safeguards. |
| [dispatch-project-planning.md](product/dispatch-project-planning.md) | Operational resource coverage (`Assign → Coverage plans`), demo seeder, and local preview steps. |
| [operations-manager-web-user-flow.md](product/operations-manager-web-user-flow.md) | Operations Manager journey across the Web v3 workspace, with audit findings A1–A5. |
| [click-by-click-user-flows.md](product/click-by-click-user-flows.md) | Step-by-step clicks for the Operations Manager (Web v3) and Operator (mobile), using the app's button labels. |
| [web-sidebar-user-flows.md](product/web-sidebar-user-flows.md) | Whole routed Web v3 sidebar for System Administrator and Operations Manager, with cross-role audit findings. |

### 3. Native Field Mobile Client (`Docs/prds/`)

Specifications and testing guides for the React Native / Expo field client (`packages/field-mobile`):

| Document | Purpose & Scope |
| :--- | :--- |
| [mobile-lifecycle-v1.1.md](prds/mobile-prd/mobile-lifecycle-v1.1.md) | **Current.** Field asset tracking, HoS duty progression, offline SQLite outbox, and DVIR inspection workflows, with visual styling delegated to [mobile.md](design/mobile.md) and freshness thresholds aligned with the server. |

### 4. UI/UX Design & System Tokens (`Docs/design/`)

Design system tokens, color palettes, typography, and visual diagrams:

| Document | Purpose & Scope |
| :--- | :--- |
| [Design.md](design/Design.md) | Shared experience principles, color roles, required states, and the web visual system (gold palette, Instrument Sans). |
| [mobile.md](design/mobile.md) | Native Android field client design: source precedence, system typography, dp touch targets, color roles, home tiles, dark HUD mode, and Android accessibility. |
| [Office dispatch decision flow](design/dispatch-workspace/FLOW.md) | Dispatcher journey, screen decisions, data-confidence rules, and delivery order. |
| [Diagrams/README.md](design/Diagrams/README.md) | Index of system diagrams including BPA, DFD, ERD, and module boundary diagrams. |

Use the [simplified two-service ERD](design/Diagrams/core2-erd-simple.md) for the five modules, AI records, and separate Tracking database on one finalized landscape page. The [detailed ERD](design/Diagrams/capstone-erd.md) includes the broader table structure and schema notes. Both have printable PDFs and editable diagrams.net copies.

### 5. Operational Runbooks (`Docs/runbooks/`)

Procedures for emergency response and operational governance:

| Document | Purpose & Scope |
| :--- | :--- |
| [field-emergency-sos.md](runbooks/field-emergency-sos.md) | Field Emergency SOS responder workflows, 180s escalation timer, and enablement checklist. |
| [ci.md](runbooks/ci.md) | GitHub Actions lanes, the `ci-gate` required check, and matching local commands. |
| [local-state-backup.md](runbooks/local-state-backup.md) | Snapshots of gitignored local files (`.env`, uploads, agent docs), restore steps, and worktree link checks. |

### 6. External References (`Docs/references/`)

**(Tracked in Git)** Research into external systems and company resources:

| Document | Purpose & Scope |
| :--- | :--- |
| [alibaton-website.md](references/alibaton-website.md) | Alibaton Construction Inc. corporate website reference, crane categories, model specs, and brand identity. |
| [capstone-requirements-questionnaire.md](references/capstone-requirements-questionnaire.md) | BSIT capstone field survey of Alibaton operations staff, one section per module, with the original [PDF](references/capstone-requirements-questionnaire.pdf). Evidence for the SRS problem statement. |
| [enterprise-system-modules.md](references/enterprise-system-modules.md) | Full Alibaton Crane & Trucking Management System catalog of all 7 enterprise subsystems (HRMS/HCM, Financial Management, Facilities & Admin, Core Transactions 1–4) and their submodules, with the original [chart PNG](references/enterprise-system-modules.png). |

### 7. Plans & Roadmaps (`Docs/plans/`)

Strategic planning documents, feature roadmaps, and UX plans:

| Document | Status | Scope |
| :--- | :--- | :--- |
| [Roadmap.md](plans/Roadmap.md) | Active | Feature delivery sequence and outcome gates. |
| [long-term-plan.md](plans/long-term-plan.md) | Vision | Strategic product vision (workspace-local). |
