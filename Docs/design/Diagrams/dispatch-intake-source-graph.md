# Dispatch intake source graph

**Last updated:** 2026-12-09

This graph defines the decision path behind Core 2's dispatch intake (**Dispatch → Incoming** for Core 1 handoffs and **New direct dispatch** for manual work). Core 1 identifies the source; Core 2 routes the handoff into the correct workflow. Direct manual dispatch (`source_type = manual`, `FR-DSP-003`) remains an explicit fallback when no upstream handoff exists.

```mermaid
flowchart TD
    NEW["Dispatch intake"] --> INBOX{"Incoming work or direct fallback"}
    INBOX -->|Core 1 handoff| ROUTE{"Read source type"}
    INBOX -->|No upstream handoff| MANUAL["Direct operational dispatch (source_type = manual)"]

    ROUTE --> SERVICE["Service request (source_type = service_request)"]
    ROUTE --> RENTAL["Rental delivery (source_type = rental_reservation)"]

    MANUAL --> M1["Gate M1: required operational draft fields & typed plan"]
    SERVICE --> S1["Gate S1: active request & read-only source fields"]
    RENTAL --> R1["Gate R1: reserved handoff & no existing dispatch link"]

    S1 --> R2["Gate R2: manual human duplicate check against Schedule (FR-DSP-001)"]
    R1 --> R2
    M1 --> G2["Gate 2: source-link & idempotency check"]
    R2 --> G2

    G2 --> G3["Gate 3: schedule & collision review"]
    G3 --> G4["Gate 4: readiness & safety prerequisites"]
    G4 --> DRAFT["Create or convert linked draft (status: draft, v1)"]
    DRAFT --> AUDIT["Gate 5: provenance, source link & audit event"]
    AUDIT --> NEXT["Assignment, direct activation & closeout gates"]
```

## Gate contract

| Gate | Applies to | User-facing rule | Enforcement boundary |
| --- | --- | --- | --- |
| 0. Authorization | Every branch | Only users with `dispatch.create` (plus `rental.view` for rental delivery) can create or convert a dispatch. | Capability view model, route middleware, policies |
| 1. Source eligibility (`M1`/`S1`/`R1`) | Every branch | The source must be in an allowed lifecycle state and visible to the current user. Service request fields (`client`, `title`, `site`, `notes`, `priority`, `requirements`) are copied read-only (`BR-DSP-001`). | Server-side Form Request validation and source-specific action |
| R2. Manual duplicate check | Service, rental | Core-2 does **not** automatically guess whether an incoming Core 1 order duplicates an existing manual draft; the Operations Manager compares it against Schedule before creating a draft (`FR-DSP-001`). | Incoming order confirmation UI notice and manager review |
| 2. Source-link & idempotency | Every branch | Do not create a duplicate delivery dispatch for an already-linked rental, and deduplicate retried mutations via command IDs. | Source link checks and `IdempotentCommandService` |
| 3. Schedule & collision | Every dispatch with a window | A draft can be created, but assignment and activation surface temporal and resource overlaps under asset row locks. | Dispatch command layer and conflict queries |
| 4. Readiness & safety | Every dispatch before activation | Typed resource plan counts, personnel credentials, valid permits, passing workshop inspection, no blocking maintenance, and no overdue PM must hold at activation (`BR-DSP-030`). | Readiness query and `ActivateDispatchJob` |
| 5. Provenance & audit | Every successful branch | Preserve canonical `source_type` (`manual`, `service_request`, or `rental_reservation`, `BR-DSP-003`), source identifier, and server-generated reference (`BR-DSP-002`). | Transactional write and `RecordAuditEvent` |
| 6. Assignment & closeout | Downstream lifecycle | Assignment, direct activation (all priorities, `BR-DSP-032`), field milestones, completion record, and closeout remain separate authorized transitions. | Dispatch workflow and audit trail |

## Branch semantics

- **Direct operational dispatch** creates a direct Core 2 operational draft with canonical `source_type = manual` (`FR-DSP-003`, `BR-DSP-003`). It records client as free text and does not create a commercial Core 1 client or order record.
- **Service request** preserves the Core 1 service request link (`source_type = service_request`). One request may produce multiple linked draft dispatches when the work is staged, retried, or rescheduled (`FR-DSP-004`).
- **Rental delivery** converts only an eligible reserved rental handoff (`source_type = rental_reservation`) and keeps the reservation as the source record.
- **Manual duplicate review (`Gate R2`)**: Core-2 intentionally displays a reminder on Incoming work orders rather than running automatic duplicate heuristics (`FR-DSP-001`).

The UI may hide unavailable incoming work, but it must never infer authorization from the presence of a card. Every conversion remains server-authoritative and must fail safely when the source becomes stale between render and submit. Intake creates a `draft` dispatch only; it never assigns resources or activates work without the downstream gates.
