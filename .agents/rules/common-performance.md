# Performance Optimization (agent workflow)

## Model Selection

Pick models by role and risk, not by a fixed table: a strong model for planning, architecture, high-risk review and stubborn bugs; a mid model for routine implementation; a light model for read-only search and mechanical edits. For multi-agent work, follow the `tiered-orchestrator` skill (`.agents/skills/tiered-orchestrator/SKILL.md`), which keeps the only current model mapping.

## Context Window Management

Avoid starting these near the end of the context window:
- Large-scale refactoring
- Feature implementation spanning multiple files
- Debugging complex interactions

Lower context sensitivity tasks:
- Single-file edits
- Independent utility creation
- Documentation updates
- Simple bug fixes

Keep noisy exploration (broad searches, long logs) out of the main context: summarise results, or delegate a read-only scout when the host supports it.

## Deep Reasoning

For complex tasks:
1. Plan before editing (use the host's planning mode if it has one)
2. Critique the plan against `AGENTS.md` constraints before implementing
3. Use separate reviewer perspectives only when the risk justifies the cost

## Build Troubleshooting

If a build fails:
1. Read the full error output
2. Fix incrementally (the `build-fix` skill covers this)
3. Re-run the failing command after each fix
