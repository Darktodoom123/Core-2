---
name: refactor-clean
description: Remove dead code in Core-2 (web, mobile, PHP) one item at a time, running tests after each deletion and restoring only your own change on failure. Use for dead-code cleanup and merging duplicates; not build errors (build-fix), features, or whole-project multi-agent audits (gauntlet-audit).
---

# Refactor Clean

Safely identify and remove dead code with test verification at every step.

## Step 1: Detect Dead Code

Run analysis tools for the web and mobile TypeScript (only ESLint is a repo dependency; `npx` downloads the others, so ask before the first network run):

| Tool | What It Finds | Command |
|------|--------------|---------|
| knip | Unused exports, files, dependencies | `npx knip` |
| depcheck | Unused npm dependencies | `npx depcheck` |
| ts-prune | Unused TypeScript exports | `npx ts-prune` |
| ESLint | Unused `eslint-disable` directives | `npx eslint . --report-unused-disable-directives` |

For PHP (no dead-code tool is installed) and as a cross-check for every finding, use Grep and `graphify query` to find classes, methods, routes and exports with zero references. Also check `git log` for the file to understand why the code exists before calling it dead.

## Step 2: Categorize Findings

Sort findings into safety tiers:

| Tier | Examples | Action |
|------|----------|--------|
| **SAFE** | Unused utilities, test helpers, internal functions | Delete with confidence |
| **CAUTION** | Components, API routes, middleware | Verify no dynamic imports or external consumers |
| **DANGER** | Config files, entry points, type definitions | Investigate before touching |

## Step 3: Safe Deletion Loop

For each SAFE item:

1. **Run full test suite** — Establish baseline (all green)
2. **Save pre-change copies** — Copy each file you will edit or delete to a scratch folder outside the repository. The copy keeps any uncommitted work already in the file.
3. **Delete the dead code** — Use Edit tool for surgical removal
4. **Re-run test suite** — Verify nothing broke
5. **If tests fail** — Restore only your own change by copying the saved files back (and restoring any file you deleted), then skip this item. Never roll back with `git checkout`, `git restore`, `git reset`, or `git stash`: they discard unrelated uncommitted work.
6. **If tests pass** — Move to next item

In Core-2 the full suite is `composer test` (Operations and Tracking Pest), `npm run test:unit` (web), and `npm run test:mobile` (field client); use the narrower `composer test:operations` or `composer test:tracking` when only one app changed. Before deleting files, follow the root AGENTS.md "Worktree and Deletion Safety" rules.

## Step 4: Handle CAUTION Items

Before deleting CAUTION items:
- Search for dynamic imports: `import()`, `require()`, and Laravel string references (route actions, `config/*.php` class names, container bindings)
- Search for string references: route names, component names in configs
- Check if exported from a public package API
- Verify no external consumers (check dependents if published)

## Step 5: Consolidate Duplicates

After removing dead code, look for:
- Near-duplicate functions (>80% similar) — merge into one
- Redundant type definitions — consolidate
- Wrapper functions that add no value — inline them
- Re-exports that serve no purpose — remove indirection

## Step 6: Summary

Report results:

```
Dead Code Cleanup
──────────────────────────────
Deleted:   12 unused functions
           3 unused files
           5 unused dependencies
Skipped:   2 items (tests failed)
Saved:     ~450 lines removed
──────────────────────────────
All tests passing PASS:
```

## Rules

- **Never delete without running tests first**
- **One deletion at a time** — Atomic changes make rollback easy
- **Skip if uncertain** — Better to keep dead code than break production
- **Don't refactor while cleaning** — Separate concerns (clean first, refactor later)
- **No commits unless the user asks** — leave the cleanup as working-tree changes and report them

## When Not to Use

- During active feature development on the same code, or right before a deploy
- Without test coverage for the area
- On code you do not understand yet (trace it first)
