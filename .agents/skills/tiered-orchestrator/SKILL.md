---
name: tiered-orchestrator
description: >-
  Orchestrate multi-agent swarm or subagent work in Core-2 or Penpot (Claude Code,
  Antigravity, Codex) — role-based routing, a threshold gate that keeps small tasks
  single-agent, self-contained briefs, verification gates, worktree safety. Use when
  planning or running parallel workers.
---

# Tiered Orchestrator (role-based, provider-neutral)

Run multi-agent work as a hub-and-spoke team: one planner/architect coordinates, builders own disjoint vertical slices, scouts keep noisy exploration out of the builders' context, and a verifier gates acceptance. Pick models by **role and risk**, not by a fixed percentage split.

Authorities (paths from the Core-2 repository root): `AGENTS.md` (execution workflow, engineering constraints, validation commands, worktree safety), `Docs/AGENTS.md` (documentation rules) and `Docs/design/Design.md` (web UI). If this skill disagrees with them, they win.

> **Lazy-load:** apply the Swarm Threshold Gate (section 1) first. Read [references/briefing-and-rubric.md](./references/briefing-and-rubric.md) only once you have decided to spawn workers.

---

## 1. Swarm Threshold Gate

Every spawned worker starts cold and reloads its system prompt, rules and board history, so coordination overhead usually beats parallel speed-up on small work.

- **Stay single-agent (no swarm, do not load the reference):**
  - Changes touching about 3 or fewer tightly coupled files, single-module bug fixes, sequential refactors, doc updates, read-only audits.
  - A handful of targeted lookups (`graphify query`, `rg`, reading a few files) — do them inline.
  - Live Penpot edits on one board or component tree (the document has one writer anyway).
- **Spawn workers only when:**
  - The work splits into **3+ genuinely independent vertical slices** with no overlapping files (for example backend action + web page + mobile screen), or
  - A broad, unfamiliar area (10+ files) needs mapping and a disposable scout would keep that noise out of your context, or
  - The user explicitly asks for a parallel build or a multi-perspective review.
- **Wave size:** usually 2–3 builders; 4 only for embarrassingly parallel mechanical slices. Bundle tiny changes into one mechanical builder instead of one worker each.

---

## 2. Roles

| Role | Responsibility | Model strength | Hard boundaries |
| :--- | :--- | :--- | :--- |
| **Planner / architect** (`coordinator`) | Scope the task, lock shared contracts (DTOs, types, API payloads, lock order), slice the work, write briefs, judge evidence, route escalations, land accepted work. | Strongest available for upfront planning and high-risk gates; a mid tier is enough for routine check-ins. Shift the same member's model in place rather than spawning a new one. | No bulk coding inline during a swarm; no vague briefs; never idle as a chatty message router. |
| **Builder** (`coder`, `coder-simple`) | Own one vertical slice: production files **and** their tests. Run targeted self-tests before reporting. | Strong tier for complex logic (locking, state machines, intricate React hooks, design ambiguity); mid tier for fully specified slices; light tier for deterministic mechanical edits (DTO/enum wiring, tokens, boilerplate, dead code). | Touch only owned files; stop after 2 failed fix attempts and escalate. |
| **Scout / explorer** (`scout`) | Read-only mapping: `rg`, `graphify query`, `Docs/srs/` lookups, read-only Penpot inspection. Returns a compact `file:line — summary` table (≤ 25 lines), then exits. | Lightest tier; a separate quota pool is ideal. | Strictly read-only tools. Skip it for a few quick lookups. |
| **Verifier / reviewer** (`verifier`) | One consolidated verification pass per wave, adversarial edge-case review, 100-point confidence score. | Strongest tier for auth, RBAC, migrations, locking, HoS/financial calculations or 3+ worker merges; mid tier otherwise. | Read-only on worker files. On 1–3 worker waves the coordinator usually verifies in place instead of spawning one. |

**Escalation (2-strike rescue)** is not a separate role: promote the stuck builder in place to the strongest tier so it keeps its warm context and sees both failed attempts. Spawn a fresh rescue builder (`bug-hunter`) only when the original context is badly polluted. Either way it must reproduce the bug (preferably with a failing test) before fixing.

**Monitor** (optional, host-specific): only for 3+ worker waves when the host offers stall detection (`swarm_monitor` in Antigravity). Lightest tier; never assign it work.

### Current mapping (example — update as models change)

Check the live catalogue and remaining quota before spawning; this table goes stale.

| Role | Claude Code (`model` alias) | Antigravity — Gemini pool | Antigravity — Claude pool |
| :--- | :--- | :--- | :--- |
| Planner / architect, verifier, rescue | `opus` | `gemini-4-neon-high` / `-xhigh` | `claude-opus-5-5-high` / `-medium` |
| Builder (complex / specified) | `sonnet` | `gemini-4-hydrogen-high` | `claude-sonnet-5-5-high` / `-medium` |
| Builder (mechanical) | `haiku` or `sonnet` | `gemini-4-hydrogen-medium` | `claude-sonnet-5-5-low` |
| Scout, monitor | `haiku` | `gemini-4-hydrogen-low` or `gemini-4-argon-low` | `claude-sonnet-5-5-low` |

Quota: models in one provider pool share one budget. Put scouts and monitors on a different pool when one is available, and if a pool is exhausted or returns `429`, switch the member's model in place (Antigravity: `swarm{action:"model", name, model}`, never `kill` + re-`add`) and tell the user.

---

## 3. Operating Rules

1. **Hub-and-spoke.** Workers report only to the coordinator (or the verifier at wave end). No peer-to-peer `@mentions` or horizontal contract negotiation; interface changes go through the coordinator.
2. **Parallelise reads, partition or serialise writes.** Scouts fan out read-only. Builders own disjoint vertical slices; never assign two workers to the same file or Penpot board. Serialise writes to shared files and live Penpot documents.
3. **Self-contained briefs.** Workers have no conversation history. Use the Worker Task Brief Template in the reference: objective and why, owned vs forbidden files, grounded context (paths, lines, symbols, SRS IDs, `#seq` board refs), locked contracts, Core-2 guardrails, definition of done, exact self-test commands, escalation trigger.
4. **Truly done.** A worker is done only after it has run its targeted tests and static checks after the final edit, audited its own diff, and posted the ≤ 25-line evidence packet with real commands, exit codes and counts. Unobserved claims score 0 on test evidence.
5. **2-strike rule.** After 2 focused failed attempts on a bug or test, the worker stops guessing and posts `[escalate]` with the exact error and both hypotheses. Escalate immediately (without waiting for 2 strikes) when the root cause is concurrency, pessimistic/optimistic locking, state-machine guards, cross-service HMAC/outbox contracts or a subtle framework defect.
6. **Scripts over agent trees for bulk work.** For repo-wide mechanical migrations, renames or audits, have one builder write and verify a deterministic script instead of spawning many open-ended workers.
7. **Cheap doorbells.** Every `@name` wakes that agent and costs a full turn: ping only the agent that must act next, reference earlier posts by `#seq`, kill finished workers immediately, and suggest compacting context between long waves.

### Core-2 safety (mandatory)

- **No commits unless asked.** Do not commit, push, open PRs, deploy or land commits onto the user's branch unless the user explicitly asked. Without that authorisation, run builders in the user's working tree (Antigravity `workspace:"inherit"`) with strictly disjoint file ownership so changes stay uncommitted; use isolated workspaces that need worker commits to land (`workspace:"share"`, git worktrees) only when commits are authorised. When asked to commit, follow AGENTS.md (`<type>: <user-visible outcome>`, no AI attribution).
- **Preserve user work.** Run `git status --short` before dispatch; never let a worker overwrite dirty files it does not own.
- **Worktree and deletion safety** (`AGENTS.md`, `.agents/rules/worktree-safety.md`):
  - Run `npm run local-state:backup` before any repo-editing swarm.
  - Never create junctions or symlinks into the main checkout (`mklink /J`, `New-Item -ItemType Junction`, `ln -s`); install dependencies in the worktree and copy `.env` files.
  - Before killing workers or deleting a worktree, run `npm run local-state:check` (`-- --fix` removes only the links).
  - Remove worktrees with `git worktree remove`; leftover folders with `cmd /c rmdir /s /q`. Never `rm -rf` or `Remove-Item -Recurse` a folder that may contain links.

---

## 4. Execution Loop

1. **Gate and pre-flight.** Apply section 1. If spawning: read the reference, check the live model catalogue and quota, run `git status --short` and `npm run local-state:backup`, name the swarm.
2. **Explore.** Do a few lookups inline. Spawn 1–2 scouts only for broad unfamiliar territory; require the compact `file:line` table and kill them afterwards.
3. **Plan and slice (planner/architect).** Read the relevant `Docs/srs/` module first. Lock shared contracts before any builder writes code. Cut 2–3 vertical slices with disjoint files (feature + its tests together), pick a builder tier per slice, and give each slice targeted self-test commands. Reserve full-suite runs for the wave gate. Then step the coordinator down to a mid tier for check-ins.
4. **Dispatch.** One complete brief per builder (template in the reference).
5. **Self-test and escalate.** Builders run their targeted checks, audit `git diff`, post the evidence packet. Apply the 2-strike rule on repeated failure.
6. **Verify and gate.** One consolidated integration pass per wave: inspect the combined diff, run the wave gate from section 5, score each slice with the 100-point rubric. On high-risk waves promote the coordinator in place (or spawn a verifier for 4+ workers or when cold-eyes separation is required).
7. **Close.** Integrate accepted work, run `npm run local-state:check`, run `graphify update .` after code changes, update affected docs per `Docs/AGENTS.md`, and for major features, migrations, auth, API contracts or state machines answer the four questions in `.ai-reports/ai-verification-questions.md` (AGENTS.md Quality Gate). Kill finished workers and post one closing `[done] <summary>` line (no `@`). Report truthfully what changed, what was verified with real output, and what remains unverified.

| Score | Verdict | Coordinator action |
| :--- | :--- | :--- |
| **90–100** (no hard blocker) | **ACCEPT** | Integrate, verify the integrated state, kill the worker. |
| **75–89** (no hard blocker) | **REVISE** | Return numbered micro-fixes to the same worker; re-verify. |
| **50–74** | **REJECT & REWORK** | Return a numbered defect list. On a second failure, promote the worker in place to the strongest tier. |
| **< 50** or any hard blocker | **HARD REJECT & ESCALATE** | Do not integrate. Escalate (in-place promotion or fresh rescue builder) or re-plan and re-slice on the strongest tier. |

---

## 5. Surface Verification Gates (Core-2 & Penpot)

Commands come from the AGENTS.md Validation Commands table; run them from the repository root.

| Touched surface | Worker self-test | Wave gate |
| :--- | :--- | :--- |
| `apps/operations/` (PHP) | Targeted Pest test(s) + `composer run lint:check` + `composer run types:check` | `composer test:operations` + `composer run lint:check` + `composer run types:check` |
| `apps/tracking/` (PHP) | Targeted Pest test(s) + `composer run lint:check` + `composer run types:check` (follow `apps/tracking/AGENTS.md`) | `composer test:tracking` + `composer run lint:check` + `composer run types:check` |
| `apps/operations/resources/` (web UI) | Load `modern-web-guidance` first and follow `Docs/design/Design.md`; `npm run lint:check` + `npm run test:unit` + `npm run build` | `npm run lint:check` + `npm run format:check` + `npm run test:unit` + `npm run build` (+ `npm run test:e2e` if a UI flow changed) |
| `packages/field-mobile/` (Expo/RN) | Follow `Docs/design/mobile.md`; `npm run types:check:mobile` + targeted Jest/TSX tests | `npm run types:check:mobile` + `npm run test:mobile` + `npm run lint:check` |
| `Docs/` | Verify every path, command and link against the code (Docs/AGENTS.md) | Re-check links and that rules live only in `Docs/srs/` |
| Penpot MCP designs | `await penpot.waitForLayoutUpdate()`; verify bounds/layout/tokens via `execute_code`; inspect the `export_shape` PNG | Re-verify board hierarchy, token/colour/typography parity and no overlapping or clipped frames via `execute_code` + `export_shape` |

For a full pre-merge check use `composer run ci:check`.
