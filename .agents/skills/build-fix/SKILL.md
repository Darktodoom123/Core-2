---
name: build-fix
description: Get a failing Core-2 build, type check or static analysis green with minimal diffs — Vite build, tsc (web and mobile), ESLint, Prettier, PHPStan, Pint, expo-doctor. Fixes errors only; no refactors or architecture changes. For failing tests use laravel-tdd; for dead code use refactor-clean.
---

# Build and Fix

Get the failing check green with the smallest correct change: no refactoring, no architecture changes, no improvements.

## Step 1: Run the Failing Check

Run from the repository root. Confirm a script still exists in the root `package.json` or `composer.json` before running it; never invent one.

| Area | Command | Notes |
| :--- | :--- | :--- |
| Web build | `npm run build` | Vite build of the `@core-2/operations` workspace (`apps/operations/vite.config.ts`) |
| Web types | `npm run types:check` | `tsc --noEmit` against the root `tsconfig.json` |
| Web/mobile lint | `npm run lint:check` | ESLint across web and mobile source |
| Format | `npm run format:check` | Prettier; `npm run format` rewrites files |
| Mobile types | `npm run types:check:mobile` | `tsc` for `packages/field-mobile` |
| Mobile health | `npm run mobile:doctor` | `expo-doctor` for dependency and config mismatches |
| PHP types | `composer types:check` | PHPStan for Operations and Tracking |
| PHP style | `composer lint:check` | Pint check; `composer lint` rewrites files |
| Full gate | `composer ci:check` | Everything above plus the test suites |

For more output on TypeScript errors, add `--pretty` to the `tsc` call in a one-off run; do not change the scripts.

## Step 2: Collect and Group Errors

1. **Inspect first.** Run `git status` and note unrelated changes. Do not touch them.
2. Capture the full output of the failing command.
3. Group errors by cause: types, imports and module resolution, generated code, config, dependencies, PHP static analysis, formatting.
4. Count them for progress tracking. One wrong type or missing import often causes many errors, so fix root causes and build-blocking errors before warnings.

## Step 3: Fix Loop

For each error (or root cause):

1. Read the file around the error; compare expected versus actual.
2. Make the smallest change that resolves it.
3. Rerun the same command; confirm the error is gone and nothing new appeared.

When the failing check passes, run the neighbouring checks for the area you touched (for example `npm run types:check` after a build fix, or `composer types:check` and `composer lint:check` after a PHP fix).

## Common Causes in This Stack

| Symptom | Likely fix |
| :--- | :--- |
| `Cannot find module '@/…'` or a route helper import | Check the path alias in the root `tsconfig.json` and Vite config; check that generated Wayfinder files under `apps/operations/resources/js/` are current rather than hand-editing them |
| `Object is possibly 'undefined'` | Narrow with a guard or optional chaining; do not add a non-null `!` to hide a real gap |
| `implicitly has an 'any' type` | Add the real type, often from `apps/operations/resources/js/types/` |
| Inertia page props mismatch | Align the TypeScript prop type with what the controller actually sends |
| PHPStan level error | Add the correct type, generic, or null check; add an ignore only when the error is a proven false positive, and say so in the report |
| Pint failure | Run `composer lint`, then review the diff so only files you touched changed |
| Expo or React Native version mismatch | Read `npm run mobile:doctor` output; align versions with `npx expo install <pkg>` inside `packages/field-mobile` |
| Lockfile or workspace drift | Run `npm install` at the root so the workspace lockfile stays consistent |

## Cache and Dependency Trouble

Prefer non-destructive fixes: rerun `npm install` at the root, or clear a tool's own cache through its CLI (for example `npx expo start --clear` for Metro).

If a folder really must be removed (a stale `node_modules`, a build output), follow the root `AGENTS.md` "Worktree and Deletion Safety" rules: check for links first with `npm run local-state:check`, remove the folder with `cmd /c rmdir /s /q <path>`, and never recursively delete a folder that may contain junctions or symlinks. Never delete `package-lock.json` or `composer.lock` to make an install pass; resolve the conflict instead.

## Guardrails

**DO:** add missing types and null checks, fix imports and exports, add a missing dependency with the right workspace flag, fix config that is actually wrong.

**DON'T:** refactor unrelated code, change architecture, rename things that are not causing the error, change behaviour, weaken a type to `any`, disable a lint rule, or edit tests to make them pass.

Stop and ask the user if:
- a fix introduces more errors than it resolves;
- the same error persists after 3 attempts (likely a deeper issue);
- the fix needs an architectural change;
- the error comes from a missing or conflicting dependency that needs a decision.

## Summary

Report:
- the originally failing command, now exiting 0, with its output shown;
- errors fixed (with file paths) and any remaining;
- neighbouring checks run and their results;
- confirmation that no unrelated files changed.

## When Not to Use

- Failing tests rather than build errors → `laravel-tdd` (PHP) or the relevant test command in `AGENTS.md`
- Refactoring or dead code → `refactor-clean`
- Architecture changes → `ecc-plan`
- Security issues → `security-review`
