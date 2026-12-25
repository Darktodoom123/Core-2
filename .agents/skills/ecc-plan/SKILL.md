---
name: ecc-plan
description: Plan a complex Core-2 change before coding — restate requirements from Docs/srs, map affected files, risks and tests, then WAIT for the user's confirmation. Use for multi-file features, migrations, auth, API contracts, state machines or large refactors; skip for straightforward edits.
---

# Plan Before Coding

Create an implementation plan inline (no subagent needed) and stop for approval. Do not edit code until the user confirms.

The root `AGENTS.md` Execution Workflow is the authority: plan proportionately. A one-file fix needs no plan; use this skill when the change spans files, modules or contracts, or the requirement is unclear.

## Process

1. **Restate the requirement.** Read the relevant module in `Docs/srs/` (requirements and business rules live only there) and cite requirement IDs. If the request contradicts the SRS or the code, say so instead of inventing a requirement.
2. **Map the code.** Run `graphify query "<question>"` when `graphify-out/graph.json` exists, then read the affected controllers, actions/services, models, migrations, Inertia pages, mobile screens and their tests. Prefer extending existing patterns over new abstractions.
3. **Check the guardrails** in `AGENTS.md` Engineering Constraints that apply: server-side authorization, `lockForUpdate()` in ascending ID order, optimistic `$job->version`, transactions without remote I/O inside, idempotent mutating endpoints, the regulatory and safety rules.
4. **Break the work into phases** that can each be verified (and merged) on their own: smallest valuable slice first, then the full happy path, then edge cases and polish.
5. **Plan the tests** per phase: Pest feature/unit tests (`laravel-tdd`), Vitest (`npm run test:unit`), mobile (`npm run test:mobile`), Playwright (`npm run test:e2e`) only for critical flows. Name the validation commands from the `AGENTS.md` table that will prove each phase.
6. **Present the plan and wait** for "yes", "proceed" or a modification.

## Plan Format

```markdown
# Implementation Plan: <feature>

## Requirement
<restatement> (SRS: <IDs>, Docs/srs/<module>.md)

## Affected Files
- <path> — <change>

## Phases
### Phase 1: <name>
1. <step> (File: <path>) — why; depends on; risk Low/Medium/High

## Tests and Checks
- <test files to add or change>
- <commands from AGENTS.md Validation Commands>

## Risks and Mitigations
- <risk> → <mitigation>

## Open Questions
- <anything the user must decide>

**WAITING FOR CONFIRMATION**: proceed with this plan? (yes / no / modify)
```

## Red Flags in a Plan

- Steps without file paths, or phases that cannot be verified independently
- No testing strategy, or tests that only cover the happy path
- Authorization enforced only in the UI
- External I/O (R2/S3 uploads, HTTP calls) inside a database transaction
- New dependencies or planning documents the change does not need (`Docs/plans/` holds only the roadmap)

## After Approval

- Implement phase by phase, verifying each with the commands in the plan.
- Build or type errors: `build-fix`. Review the result: `code-review`. Security-sensitive change: `security-review`.
- For major features, migrations, auth, API contracts or state machines, answer the `AGENTS.md` Quality Gate questions in `.ai-reports/ai-verification-questions.md`.
