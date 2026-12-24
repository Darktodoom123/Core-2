# Rules

Agent rules for Core-2, read by hosts that load `.agents/rules/` (Antigravity, Codex). The root `AGENTS.md`, `Docs/AGENTS.md` and `Docs/design/Design.md` are the authorities; when a rule here disagrees with them, they win.

## Structure

The folder is flat. A filename prefix gives the layer:

```
rules/
├── common-*.md        # Language-agnostic principles
│   ├── common-agents.md
│   ├── common-code-review.md
│   ├── common-coding-style.md
│   ├── common-development-workflow.md
│   ├── common-git-workflow.md
│   ├── common-hooks.md
│   ├── common-patterns.md
│   ├── common-performance.md
│   ├── common-security.md
│   ├── common-solid-principles.md
│   └── common-testing.md
├── php-*.md           # PHP / Laravel (apps/operations, apps/tracking)
├── typescript-*.md    # TypeScript / React / React Native
├── web-*.md           # Web frontend (apps/operations/resources)
├── graphify.md            # Always-on: knowledge-graph usage
├── modern-web-guidance.md # Always-on: load modern-web-guidance before web UI work
└── worktree-safety.md     # Always-on: worktree and deletion safety
```

- **common-*** files hold universal principles, with no language-specific code examples.
- **Language and domain files** (`php-`, `typescript-`, `web-`) extend a common file with framework-specific patterns, tools and examples. Each starts with a line linking its common counterpart, for example `> This file extends [common-testing.md](./common-testing.md) with ...`.

## Rules vs Skills

- **Rules** define standards, conventions and checklists that apply broadly (e.g. "no hardcoded secrets").
- **Skills** (`.agents/skills/`) provide deep, task-specific reference material (e.g. `laravel-patterns`, `laravel-tdd`, `laravel-security`, `security-review`, `tiered-orchestrator`). `AGENTS.md` (Specialist Skills & Routing) says which skill to load for which task.

Rule files reference existing skills where appropriate. Rules tell you *what* to do; skills tell you *how* to do it.

## Adding a Rule Set

To add a language or domain (e.g. `rust`):

1. Create flat files with the prefix: `rust-coding-style.md`, `rust-testing.md`, `rust-patterns.md`, `rust-hooks.md`, `rust-security.md`
2. Start each file with:
   ```
   > This file extends [common-xxx.md](./common-xxx.md) with <Language> specific content.
   ```
3. Reference only skills that exist in `.agents/skills/`.

## Rule Priority

When language-specific rules and common rules conflict, **language-specific rules take precedence** (specific overrides general). `AGENTS.md` overrides both.

### Example

[common-coding-style.md](./common-coding-style.md) recommends immutability as a default principle. [php-coding-style.md](./php-coding-style.md) narrows it to DTOs and value objects, and Eloquent models are mutated idiomatically.

### Common rules with override notes

Rules in `common-*` files that language-specific files may override are marked with:

> **Language note**: This rule may be overridden by language-specific rules for languages where this pattern is not idiomatic.
