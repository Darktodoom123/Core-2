---
name: gauntlet-audit
description: Run the Multi-Agent Gauntlet Loop to audit the project for dead code, duplication, and security issues with consensus-driven removal. Use only for whole-project audits; routine dead-code cleanup in one area is refactor-clean.
---

# Gauntlet Loop Audit

Adversarial Multi-Agent Audit Loop for dead code removal, logic deduplication, and deep security auditing across Laravel, React/TypeScript, and React Native Field Mobile.

## Purpose

Run an automated 3-agent committee to audit the codebase:
1. **Agent Alpha (Hunter)**: Detects dead code, 0-reference exports, and code duplication (>80% similarity).
2. **Agent Beta (Defender)**: Evaluates dynamic container bindings, polymorphic maps, Inertia routes, event listeners, and mobile REST API contracts to prevent false-positive removals.
3. **Agent Gamma (Security Officer)**: Audits Sanctum token lifecycles, RBAC authorization gates, SQL parameterization, mass assignment, concurrency locks, and advisory GPT safety.

Code removal or consolidation ONLY proceeds when unanimous consensus is reached:
`Hunter = REMOVE` AND `Defender = CONFIRMED_DEAD` AND `Security Officer = SECURITY_SAFE`.

## Usage

```
/gauntlet-audit [scope | module | all]
```

## Workflow Steps

### Step 1: Run Automated Scanner
Execute the deterministic scanner to extract candidates:
```bash
npm run audit:gauntlet
```

### Step 2: Multi-Agent Committee Deliberation
For each candidate item:
- **Hunter**: Formulates removal proposal and lists static import evidence.
- **Defender**: Evaluates dynamic framework interactions (Laravel container, Inertia page mapping, Spatie permissions, polymorphic models, Mobile outbox payloads).
- **Security Officer**: Evaluates security impact (auth gates, RBAC, input sanitization, mass assignment, concurrency locks).

### Step 3: Surgical Remediation Loop
For all unanimous `PROCEED_WITH_REMOVAL` candidates, one candidate at a time:
1. Before editing, copy every file you will change or delete to a scratch
   folder outside the repository (for example the session scratchpad). These
   copies hold any uncommitted work that was already in the file.
2. Surgically remove dead code or consolidate duplicates.
3. Run test verification immediately.
4. If tests fail, roll back only your own change: copy the saved files back
   over the edited ones (and restore any file you deleted). Never use
   `git checkout`, `git restore`, `git reset`, or `git stash` for rollback;
   they discard unrelated uncommitted work in the same files.

### Step 4: Verification Suite (The Gauntlet Gate)
Run the full verification gauntlet:
- PHPStan: `composer types:check`
- TypeScript: `npm run types:check` & `npm run types:check:mobile`
- Lint: `composer lint:check` & `npm run lint:check`
- Pest: `composer test:operations` & `composer test:tracking` (or `composer test` for both)
- Mobile: `npm run test:mobile`

### Step 5: Persistence & Report
Emit comprehensive findings and AI Quality Gate verification to `.ai-reports/gauntlet-audit-report.md`.
