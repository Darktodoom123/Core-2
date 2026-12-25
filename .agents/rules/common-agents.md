# Agent Orchestration

## Where Agents and Skills Live

Core-2's project skills live in `.agents/skills/<name>/SKILL.md`; hosts that read this folder (Antigravity, Codex) load them as skills. Loose `.agents/skills/<name>.md` files are agent definitions used only by the skill that dispatches them. Claude Code uses its own copies under `~/.claude/`. `AGENTS.md` (Specialist Skills & Routing) says which skill fits which task.

One owner skill per job:

| Job | Skill (`.agents/skills/`) |
|-----|-------|
| Plan a complex change | `ecc-plan` |
| PHP test-first development | `laravel-tdd` |
| Review a diff or one PR | `code-review` |
| Deep multi-agent PR review | `review-pr` (dispatches `code-reviewer`, `comment-analyzer`, `pr-test-analyzer`, `silent-failure-hunter`, `type-design-analyzer`, `code-simplifier`) |
| Review `packages/field-mobile/` changes | `react-native-review` |
| Security review | `security-review` (with `laravel-security` for PHP) |
| Fix build, type or static-analysis errors | `build-fix` |
| Dead-code cleanup | `refactor-clean` |
| Documentation | `update-docs` (`AGENTS.md` routes to `doc-updater.md`, which points to it) |
| Accessibility and UX audits | `ui-ux-auditor`, `impeccable`; checks with `npm run test:a11y` |
| E2E flows | `npm run test:e2e` (web, Playwright); `mobile-lifecycle-e2e` (field mobile) |
| Iterative build loop | `gan-build` (dispatches `gan-planner`, `gan-generator`, `gan-evaluator`) |
| Multi-agent or swarm work | `tiered-orchestrator` |
| Save a session learning | `learn-eval` |
| Commit or open a PR (only when the user asks) | `prp-commit`, `prp-pr` |

For Laravel work use the `laravel-patterns`, `laravel-tdd`, `laravel-security` and `laravel-verification` skills.

## When to Use an Agent

Follow the `AGENTS.md` Execution Workflow: inspect first, plan proportionately, make the smallest cohesive change, verify with tests, report truthfully. Agents are a tool for that, not a mandate:

- Straightforward tasks: work directly; no planning or review skill needed.
- Complex multi-file changes, migrations, auth, API contracts or state machines: a planning pass and an independent review are worth their cost.
- Security-sensitive changes: run a security review before reporting done.

## Parallel Work

Run independent, read-only operations (searches, reviews of separate modules) in parallel when the host supports it. Parallel *edits* need disjoint file ownership; for any multi-agent or swarm work follow the `tiered-orchestrator` skill (swarm-threshold gate, briefs, verification gates, worktree safety).

## Multi-Perspective Review

For high-risk changes, reviewing from separate angles helps (correctness, security, consistency with `Docs/srs/`, redundancy). Use it when the risk justifies it, not by default.
