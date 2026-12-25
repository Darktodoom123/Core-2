# Tiered Orchestrator — Prompt, Templates and Confidence Rubric

Reference material for the `tiered-orchestrator` skill. Load it only after the Swarm Threshold Gate says to spawn workers. Role names (`coordinator`, `coder`, `coder-simple`, `scout`, `verifier`, `bug-hunter`) are the board names used below; pick each member's model from the skill's current mapping table and the live catalogue.

---

## 1. Master Orchestrator Prompt

Copy or adapt when launching an orchestrated session:

```text
Act as the planner/architect and final acceptance gate using the `tiered-orchestrator` skill (plus the host's `swarm` skill or subagent tool).

1. Threshold gate: stay single-agent for about 3 or fewer tightly coupled files, single-module fixes, doc updates, read-only audits and single-board Penpot edits. Spawn workers only for 3+ independent vertical slices with no shared files, a broad 10+ file exploration, or an explicit user request. Usually 2–3 builders per wave.

2. Roles, not fixed models:
   - Planner/architect (coordinator): strongest tier for upfront planning and high-risk gates; step down to a mid tier for routine check-ins by switching the same member's model in place.
   - Builders: strong tier for complex slices (locking, state machines, intricate UI state), mid tier for fully specified slices, light tier for mechanical edits. Each owns its production files and their tests.
   - Scouts: lightest tier, strictly read-only, return a ≤ 25-line file:line table, then exit. Prefer a separate quota pool.
   - Verifier: coordinator verifies in place on 1–3 worker waves; spawn a separate verifier on the strongest tier for 4+ workers, high-risk surfaces, or when cold-eyes separation is required.
   Check the live model catalogue and quota first; if a pool is exhausted, switch models in place and tell the user.

3. Non-negotiables:
   1. Hub-and-spoke: workers report only to the coordinator (or verifier); no peer negotiation.
   2. Disjoint ownership: never two workers on one file or Penpot board; serialise shared writes.
   3. Self-contained briefs using the Worker Task Brief Template.
   4. Truly done: targeted tests + static checks after the final edit, diff audit, ≤ 25-line evidence packet with real exit codes and counts.
   5. 2-strike rule: after 2 failed attempts, stop and escalate; promote the worker in place to the strongest tier (or spawn a fresh bug-hunter if its context is polluted).
   6. Confidence gate: score every slice on the 100-point rubric plus hard blockers (≥ 90 ACCEPT, 75–89 REVISE, 50–74 REJECT, < 50 or blocker HARD REJECT & ESCALATE).
   7. Core-2 safety: no commits, pushes or PRs unless the user asked; `npm run local-state:backup` before repo-editing swarms; no junctions/symlinks into the main checkout; `npm run local-state:check` before killing workers or removing worktrees; remove worktrees with `git worktree remove` / `cmd /c rmdir /s /q`, never recursive deletes.

Begin by applying the threshold gate and scoping the task before deciding whether to work single-agent or spawn a lean wave.
```

---

## 2. Worker Task Brief Template (vertical slice)

Use in `swarm{action:"add", ...}` / `post_message` (Antigravity) or as the subagent prompt (Claude Code, Codex). Workers start with zero conversation history.

```markdown
@<worker-name>
## Objective
<1–3 sentences: what vertical slice (code + tests, or board) must be built or fixed, and why.>

## Ownership & Isolation
- **Owned files/targets (ONLY modify or create these — includes your test file):**
  - `<path/to/implementation or board name>`
  - `<path/to/test>`
- **Forbidden (do NOT edit):**
  - `<shared files, migrations, shared tests, other workers' modules, dirty user files>`
- **Workspace:** `<inherit | share>` — `inherit` (uncommitted, disjoint files) unless the user authorised commits; in `share`, commit cleanly in your share before reporting `[done]`.
- **No commits, pushes or PRs** outside an authorised `share` workspace.

## Grounded Context & Contracts (verified before dispatch)
- **Relevant files & lines:** `<path:start-end>` — <what exists there>
- **Board references:** `<#seq numbers to read via read_board, if any>`
- **Locked contracts / signatures:** `<exact DTO, API payload, enum values, function signatures, or design tokens>`
- **Core-2 guardrails:**
  - <e.g. SRS FR-xxx; lockForUpdate() in ascending ID order; optimistic `$job->version` on dispatch mutations; no external network I/O inside DB transactions; IdempotentCommandService; server-side authorisation; modern-web-guidance + Docs/design/Design.md for web UI; Docs/design/mobile.md for mobile>

## Definition of Done
1. <Functional requirement 1>
2. <Functional requirement 2>
3. <Tests covering the happy path, authorisation/validation, and error/edge paths>

## Mandatory Self-Test Plan (run AFTER your final edit)
- `<exact targeted test command>`
- `<exact lint / type / build command>`
- Audit `git diff` (only owned files touched, no duplicated logic, no weakened/skipped assertions, no debug leftovers).

## Escalation Trigger (2-strike rule)
Stop and post `@coordinator [escalate]` with the exact error output and both hypotheses if a test or bug survives **2 focused fix attempts**, if you need a contract change outside your owned scope, or if the root cause is concurrency, locking, state-machine guards or a cross-service contract.

## Required Completion Format
Post `@coordinator [done] <1-line summary>` (or `@verifier [ready] <1-line summary>`) with the Self-Verification Evidence Packet.
```

---

## 3. Worker `[done]` Self-Verification Evidence Packet (≤ 25 lines)

Include every section with real observed output; never extrapolate or round test counts.

```markdown
@coordinator [done] <1-line summary of the slice>

### Files Modified
- `<path>` — <concise summary of the implementation/test change>

### Verification Commands Executed (after final edit)
- `<command 1>` -> exit `0` (`X passed, 0 failed`)
- `<command 2>` -> exit `0` (`clean`)

### Self-Audit Checklist
- [ ] Only owned files modified (`git diff --stat` checked)
- [ ] Tests cover happy path, authorisation/validation, and edge/error paths
- [ ] No weakened assertions, skipped tests, or debug leftovers
- [ ] Core-2 guardrails respected (locks, transactions, RBAC, idempotency, modern-web-guidance)

### Residual Risks / Unverified Scope
- <Anything not run locally (e.g. full Playwright suite, Docker integration), or `None`.>
```

---

## 4. 2-Strike Escalation

**Option A — in-place promotion (preferred when the worker's context is clean).** Switch the stuck worker to the strongest tier (Antigravity: `swarm{action:"model", name:"<worker-name>", model:"<strongest model>"}`) and post:

> `@<worker-name> Promoted after 2 strikes. Step back from both failed hypotheses, trace the root cause (lock ordering, transaction boundaries, state-machine guards, mocked vs real state), write or confirm a failing reproduction test first, then apply the minimal fix.`

**Option B — fresh `bug-hunter` on the strongest tier (when the context is noisy or the bug is cross-cutting):**

```markdown
@bug-hunter
## Escalated Bug (2 strikes)
- **Severity / surface:** <e.g. concurrency race / state-machine bypass / cross-service HMAC / subtle UI state bug>
- **Board references:** <#seq of worker attempts and verifier findings>

## Deterministic Reproduction
- **Command / steps:** `<exact failing test command or user flow>`
- **Expected:** <what the SRS / contract requires>
- **Observed:** <exact failure message, HTTP status, exception, or UI/Penpot symptom>

## Failed Attempts (do NOT repeat)
1. **Strike 1 (`<worker>`):** <hypothesis & change> -> <why it still failed>
2. **Strike 2 (`<worker>`):** <hypothesis & change> -> <why it still failed>

## Key Files & Invariants
- `<path:lines>` — <locks, state transitions, validation, or layout rules involved>

## Required Deliverables
1. Root-cause diagnosis pinned to exact lines / state transitions.
2. Minimal verified fix plus a regression test that fails before and passes after.
3. Self-Verification Evidence Packet posted to `@coordinator [done]`.
```

---

## 5. 100-Point Confidence Acceptance Rubric

Scored by the coordinator in place (1–3 worker waves), or by a separate verifier on the strongest tier (4+ worker or high-risk waves: auth, RBAC, migrations, locking, HoS/financial calculations).

### Scoring Dimensions

| Dimension | Max | Full credit | Partial credit | Zero credit |
| :--- | :---: | :--- | :--- | :--- |
| **1. Requirement & contract fidelity** | **25** | Meets 100% of brief objectives, SRS/API contracts and edge cases. | Happy path works, but one minor edge case or acceptance item is incomplete (`13–20`). | Wrong behaviour, missed requirement, or broken contract (`0–12`). |
| **2. Test & verification evidence** | **30** | Real tests, lint, type checks and build (or Penpot layout + visual export) ran after the final edit and passed, with exact output. | Tests pass but a static/type/build check was skipped, or coverage misses an error/auth path (`15–24`). | No command evidence, failing tests, or mocked/skipped assertions hiding broken logic (`0–14`). |
| **3. Code / design quality & guardrails** | **20** | Clean, idiomatic code/layout matching repo helpers; respects locks, transaction boundaries, RBAC, `Docs/design/Design.md` and `modern-web-guidance`. | Minor duplication, naming nit, or a slightly broad function (`10–16`). | Violates security, transaction/I/O, locking, or design-system guardrails (`0–9`). |
| **4. Regression & blast-radius safety** | **15** | Diff strictly within owned scope; no unintended edits, leftover files or worktree links; neighbouring tests green. | Harmless formatting noise or unclear dependency impact (`8–12`). | Touched forbidden files, broke adjacent modules, or caused worktree/state corruption (`0–7`). |
| **5. Report clarity & honesty** | **10** | Concise, accurate paths/symbols/counts; discloses unverified gaps. | Slightly vague, though the facts check out (`5–8`). | Overstates checks run, omits failures, or fabricates results (`0–4`). |

### Hard Automatic-Reject Blockers (cap the score below 50)

Any one triggers **HARD REJECT** regardless of dimension scores:

1. A required test suite, linter, PHPStan/TypeScript check or production build fails after the final edit.
2. No observed test/verification run for testable code or Penpot layout changes.
3. Existing tests deleted, skipped or weakened to make the suite pass.
4. Security, RBAC, validation or Core-2 data-integrity violation (remote I/O inside a DB transaction, missing lock on HoS/allocation/safety lockout, secret/PII leak, NTFS junction into the main checkout).
5. Unapproved edits outside owned scope that collide with another slice or dirty user work, or commits/pushes the user did not authorise.
6. The reported bug still reproduces under the stated reproduction steps.

### Decision Thresholds

| Final confidence | Verdict | Action |
| :---: | :--- | :--- |
| **90–100** (0 blockers) | **ACCEPT** | Integrate (land the `share` commit only if commits are authorised), verify the integrated state, kill the worker. |
| **75–89** (0 blockers) | **REVISE** | Send numbered micro-fixes to the same worker; re-verify on `[done]`. |
| **50–74** (0 blockers) | **REJECT** | Reject with an explicit defect list and failed checks. On a second rejection for a bug, promote in place to the strongest tier or spawn `bug-hunter`. |
| **< 50** or **blocker** | **ESCALATE / RE-PLAN** | Do not integrate. Escalate persistent bugs (in-place promotion or `bug-hunter`), or re-plan and re-slice on the strongest tier. |

### Verifier Verdict Format

```markdown
@coordinator [verdict: ACCEPT | REVISE | REJECT | ESCALATE] confidence: <NN>/100
- **Reviewed:** #<seq> (`<worker-name>`, `<model>`)
- **Dimension scores:** Fidelity <X>/25 | Evidence <X>/30 | Quality <X>/20 | Safety <X>/15 | Honesty <X>/10
- **Hard blockers:** None | <blocker description>
- **Independent checks run:** `<commands + exit codes + counts>`
- **Findings / required fixes:** <None, or a numbered list referencing file:line>
```

---

## 6. Host Notes

### Antigravity Swarm

- Load the built-in `swarm` skill. Check `swarm{action:"models", all:true}` before spawning; switch a member with `swarm{action:"model", name, model}` (never `kill` + re-`add`).
- Name the swarm with `swarm{action:"title", ...}`; add a `monitor` only for 3+ worker waves when `swarm_monitor` is in the skill list; never assign work to `monitor` or `narrator`.
- `workspace:"inherit"` works in the user's tree (uncommitted, disjoint files); `workspace:"share"` needs worker commits to land — use it only when the user authorised commits.
- Treat `@name` as a doorbell, not a CC; reference posts by `#seq`; finish with one `[done] <summary>` line without `@` so the monitor stops.

### Claude Code

- Set each subagent's model with the Agent/Task tool's `model` parameter or the `model:` field in `.claude/agents/*.md` frontmatter, and restrict tools per role. Pin models explicitly so subagents do not silently inherit the most expensive session model.

```yaml
---
name: scout
description: Fast read-only codebase explorer. Returns a <=25-line file:line summary; never edits files.
model: haiku
tools: [Read, Grep, Glob]
---
```

```yaml
---
name: verifier
description: Read-only wave verifier that runs the consolidated test/lint/type/build checks and scores the 100-point rubric.
model: opus
tools: [Read, Grep, Glob, Bash]
---
```

Builders use `tools: [Read, Write, Edit, Bash, Grep, Glob]` with a builder-tier model. Model aliases above are examples; update them with the skill's mapping table.

### Codex

- Same roles and templates; spawn subagents only if the host supports them, otherwise run the loop single-agent and keep the same self-test and rubric gates.
