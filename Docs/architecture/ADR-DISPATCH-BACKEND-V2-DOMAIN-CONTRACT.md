# ADR: Dispatch Backend V2 Domain Contract

- Status: Implemented backend domain contract and persistence foundation (`/api/v2`)
- Date: 2026-08-14 (Updated: 2026-10-07: plan approval retired; submitting confirms a plan; emergency override granted in one call)
- Decision scope: Dispatch Backend V2 Phases 0–6
- Implementation reference: `app/Modules/Dispatch/Commands/DispatchV2Commands.php`, `app/Modules/Dispatch/Http/Controllers/Api/V2/`, `app/Modules/Assignment/Http/Controllers/Api/V2/`

## Context

The modular monolith implements the unified Dispatch Backend V2 execution state machine, assignment offer lifecycle, and plan versioning. The backend persistence foundation, REST API v2 (`/api/v2`), readiness projection evaluator (`DispatchActivationReadinessQuery`), and transactional outbox messaging are fully implemented in the codebase. Existing v1 endpoints and web workflows operate with backward compatibility.

## Decision summary

1. A dispatch attempt has the execution lifecycle `draft -> dispatched -> en_route -> arrived -> working -> completed`, plus `cancelled`.
2. `accepted` describes an assignment offer only. A job/dispatch attempt is never accepted.
3. `scheduled` and `ready` are derived conditions from plan facts, not execution lifecycle states. Since 2026-10-07 a plan needs no approval: submitting it confirms it.
4. Every dispatch attempt has exactly one designated accepted lead. Only that lead or an explicitly authorized override can progress global execution.
5. Every mandatory assignment offer must be accepted before dispatch, except for an explicitly granted emergency override. An emergency override never removes the designated accepted-lead requirement.
6. Archive is orthogonal to execution and can apply only to terminal records. Archiving never resumes, cancels, or otherwise changes execution.
7. One dispatch is one scheduled execution attempt linked to one canonical operational handoff. A handoff may have multiple attempts when replacement/retry business rules permit it.
8. Web and mobile adapters invoke the same domain commands. A breaking mobile change uses `/api/v2` and a temporary tested `/api/v1` compatibility path.
9. State changes and audit records are atomic. Notifications, broadcasts, and other slow side effects happen after commit.
10. An `on_hold` state is explicitly deferred until stakeholders define its semantics and operational consequences.

## Actor and capability matrix

Capabilities are domain capabilities, not a promise that the current permission catalog already exposes these exact names. Each command must authorize the actor and record the actor, capability, reason, and version used.

| Actor | Read scope | May prepare/assign | May accept an offer | May dispatch | May progress global execution | May override | May cancel/reopen/archive | Audit/recovery |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Operations Coordinator | All dispatches allowed by tenant/workspace policy | Create or edit a draft plan; create offers; propose the lead | Own offer only | Dispatch when readiness passes | No, unless separately granted an override capability | No | Cancel only where policy grants it; no unilateral reopen/archive | Read audit |
| Operations manager | All operational dispatches | Submit (confirm) plans; designate or replace lead before execution | Own offer if also assigned | Dispatch or grant an emergency override | Yes, with reason, scope, expiry, and audit | Approve cancellation, reopen as a new attempt, archive terminal records | Full audit and exception review |
| Assigned field worker | Assigned offers and attempts only | No | Accept or reject own offer | No | No | No | Read own audit/evidence |
| Designated accepted lead | Assigned attempt and required operational context | No plan mutation by virtue of lead status | Own offer already accepted | No | Progress `dispatched -> en_route -> arrived -> working -> completed` for the designated attempt | No, unless separately granted | No | Add operational evidence/report entries |
| System administrator | Tenant-wide, subject to break-glass controls | Administrative recovery only | No implicit acceptance | Only through explicit audited recovery capability | Only through explicit audited recovery capability | Yes, with break-glass reason and review | Yes, with review; cannot silently rewrite history | Full audit and reconciliation |
| Rental/Service source adapter | Its canonical handoff and linked attempts | Create/update source handoff and request an attempt | No | No | No | No | Request cancellation/replacement through domain command | Correlation/audit metadata only |

The actor who creates an offer is not automatically the accepting actor. An operations coordinator or manager may record a decision for another actor only through an explicit override/approval capability; ordinary assignment acceptance remains the assignee's action.

## Three separated state machines

### 1. Dispatch execution lifecycle

This is the only job/attempt lifecycle. `accepted` is intentionally absent.

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Dispatched: dispatch when ready
    Dispatched --> EnRoute: lead or authorized override
    EnRoute --> Arrived: lead or authorized override
    Arrived --> Working: lead or authorized override
    Working --> Completed: lead or authorized override
    Draft --> Cancelled: authorized cancellation
    Dispatched --> Cancelled: authorized cancellation
    EnRoute --> Cancelled: approved cancellation
    Arrived --> Cancelled: approved cancellation
    Working --> Cancelled: exceptional approved cancellation
    Completed --> [*]
    Cancelled --> [*]
```

Rules:

- A transition requires the expected current version and is recorded atomically with its audit event.
- The transition to `dispatched` is blocked until the readiness contract passes, including mandatory offer acceptance and a designated accepted lead, unless the emergency override policy applies.
- A cancelled attempt is terminal. Reopen creates a new draft replacement attempt linked to the same handoff; it does not mutate the cancelled attempt back to an active state.
- Completion is terminal for execution. Post-completion changes are closeout/audit corrections, not lifecycle transitions.

### 2. Assignment offer lifecycle

This is the only state machine that uses `accepted`.

```mermaid
stateDiagram-v2
    [*] --> Proposed
    Proposed --> Offered: send offer
    Offered --> Accepted: assignee accepts
    Offered --> Rejected: assignee rejects
    Offered --> Withdrawn: plan changes or cancellation
    Offered --> Expired: response deadline passes
    Accepted --> Withdrawn: replacement/cancellation policy
    Rejected --> [*]
    Withdrawn --> [*]
    Expired --> [*]
```

Rules:

- A mandatory offer is blocking until `Accepted`, unless an authorized emergency override records the waived offer and its scope.
- Offers are scoped to an execution attempt and plan version. Replanning supersedes offers tied to an older version.
- Exactly one active accepted personnel offer is marked as the designated lead for an attempt. The uniqueness rule is enforced in the domain transaction and at the persistence boundary where supported.
- Asset assignments use their own eligibility/safety/readiness facts; they do not become personnel acceptance records.

### 3. Dispatch plan lifecycle

Planning is separate from execution and assignment state. The plan approval step was retired on 2026-10-07: submitting a plan seals and confirms it in one step. The stored status of a confirmed plan stays `approved`, so existing data and the enum stay valid.

```mermaid
stateDiagram-v2
    [*] --> DraftPlan
    DraftPlan --> Approved: submit (confirms the version)
    Approved --> Superseded: material change submitted
    Superseded --> [*]
    Approved --> [*]
```

Rules:

- Each plan version is immutable after submission. A material change creates a new version and supersedes the previous one.
- Submitting needs the edit permission (`dispatch.update` or `dispatch.create`) and one of the permissions that used to approve a plan (`dispatch.approve_priority`, `dispatch.approve_change` or `assignments.approve`), so no one gains a power they did not have.
- `submitted` and `rejected` remain in the enum for history only. The migration `2026_10_07_120000_confirm_submitted_dispatch_plans` confirmed plans left at `submitted`; resubmitting an unchanged `rejected` plan confirms it.
- `dispatch_plan_approvals` is kept read-only for history. No command creates rows in it.

## Readiness blocker contract

Readiness is a deterministic projection over the current attempt, plan version, offers, eligibility, assets, schedule, and source handoff. It is not a stored lifecycle state.

The evaluator returns a stable, sorted list of typed blockers. Every blocker includes `code`, `severity` (`blocking` or `warning`), `message_key`, `evidence`, and the relevant `plan_version`/`attempt_version`. `ready` is true only when no `blocking` blocker exists.

The initial blocking vocabulary is:

| Code | Meaning |
| --- | --- |
| `missing_schedule` | Required execution window is absent or invalid |
| `missing_mandatory_assignment` | A mandatory role/resource has no current offer |
| `pending_mandatory_acceptance` | A mandatory offer is not accepted |
| `no_designated_lead` | No single designated lead exists |
| `lead_not_accepted` | The designated lead offer is not accepted |
| `plan_not_submitted` | There is no current plan, or it has not been submitted (confirmed) |
| `stale_plan` | The current plan version has been superseded |
| `asset_unavailable` | Required asset is unavailable or already committed |
| `asset_unsafe` | Required asset fails inspection/maintenance/safety checks |
| `source_not_ready` | Canonical source handoff has not reached its dispatch-ready condition |
| `archived_record` | Terminal record is archived and cannot be dispatched |
| `concurrency_conflict` | The command's expected version is stale |

Warnings may explain non-blocking risks but must never be silently treated as acceptance, approval, or readiness. The evaluator is reused by web, mobile, API, and background reconciliation paths.

## Designated lead and mandatory acceptance policy

- The designated lead is a personnel assignment on the specific attempt, not a role inferred from the job title or the first person to accept.
- The lead must be qualified, eligible, active for the attempt, and in `Accepted` offer state.
- Designation, replacement, and removal are explicit commands requiring the assignment capability and optimistic version checks.
- Dispatch requires all mandatory offers accepted and exactly one accepted lead. A manager-granted emergency override may waive named mandatory offers only (`missing_mandatory_assignment`, `pending_mandatory_acceptance`); it must record the granting manager, reason, scope, an expiry within 24 hours, and an audit event, and dispatch uses it once. Since 2026-10-07 one call grants it (`POST /api/v2/dispatch-jobs/{dispatchJob}/emergency-override`), with the granting manager recorded as both requester and decider. Granting needs what the old propose and decide steps both needed, so no one gains a power. Overrides left at `proposed` were expired by `2026_10_07_130000_expire_proposed_emergency_overrides`; `proposed` and `rejected` stay in the enum for history.
- An emergency override does not turn a job into `accepted`, does not auto-accept an offer, and does not bypass asset safety or the lead requirement.

## Plan-version supersession policy

Plan versions are monotonic per handoff/attempt and are never reused. A material change to schedule, required assignments, lead, assets, source payload, or safety/eligibility facts creates a new version. Confirmation belongs to the exact version, not a boolean on the job. When a new version is submitted, the prior version is superseded. Dispatch commands must re-evaluate the current version inside the same transaction that records the transition.

## Cancellation, reopen, and archive policy

- Cancellation is an explicit authorized command with a reason and audit record. It withdraws outstanding offers according to policy and prevents further execution transitions on that attempt.
- A cancelled attempt remains immutable as an historical attempt. Reopen means “request a new execution attempt” and creates a new draft attempt linked to the same canonical handoff; it never resets the cancelled attempt.
- Archive is orthogonal metadata on a terminal record (`completed` or `cancelled`). It changes visibility/retention only and cannot be used to dispatch, progress, or rewrite the lifecycle.
- Unarchive, if required by retention policy, restores visibility only; it does not make the record executable.
- No delete operation may remove the audit trail or source/attempt lineage.

## Source retry and replacement-attempt policy

- A rental or service handoff (or a direct/manual dispatch) is the canonical operational source. Sales handoffs are no longer supported; existing sale-sourced handoffs were converted to manual. A dispatch attempt references exactly one handoff and records a stable correlation/idempotency key.
- Retrying a failed command or post-commit side effect reuses the same attempt and idempotency key when no new execution attempt is intended.
- A replacement attempt is a new record with a monotonic sequence and a `replaces_attempt_id`/lineage relation when business rules permit it. The previous attempt must be terminal and remains queryable.
- Source updates never silently mutate a dispatched or completed attempt. They create a new plan version or replacement attempt according to the command policy.
- Source adapters do not directly write execution status; they invoke the shared domain commands and receive the same conflict, readiness, audit, and idempotency semantics as web/mobile callers.

## Deferred `on_hold` state

No `on_hold` execution state is introduced in V2 until stakeholders define its owner, entry/exit authority, timer behavior, billing implications, asset reservation behavior, safety semantics, notifications, and audit requirements. A blocked or paused business process must use a typed readiness blocker, pending approval, cancellation, or a new replacement attempt as appropriate. Future work must not add an `on_hold` enum value, route, or UI label as a convenience placeholder.

## Current implementation boundary

At Phase 0, the existing runtime still contains legacy values such as job-level `accepted`, `pending_approval`, and `scheduled`; existing tests and compatibility behavior may still reference them. No V2 runtime behavior is claimed here. Later phases must add characterization/compatibility tests before changing legacy data and must prevent new domain commands from assigning the duplicate job-level `accepted` meaning. The target contract above is the source of truth for new V2 design decisions.
