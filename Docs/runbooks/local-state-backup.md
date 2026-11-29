# Local State Backup and Worktree Safety

Last reviewed: 2026-11-17.

Git cannot restore files it ignores: `.env` files, uploads under `apps/operations/storage/app`, local agent docs (`AGENTS.md`, `PRODUCT.md`, `.agents/`, `.impeccable/`), `.ai-reports/` and `scratch/`. On 2026-09-30, 2026-11-15 and 2026-11-17, removing agent worktrees on Windows followed NTFS junctions back into the main checkout and erased them. This runbook covers the snapshot tool in [`scripts/local-state/`](../../scripts/local-state/cli.cjs) that guards against it.

## How it works

- `npm run local-state:backup` copies every gitignored file that a reinstall or build cannot recreate into `~/.core2-local-state` (override with `CORE2_LOCAL_STATE_DIR`). The folder is outside the repository, so deleting the checkout or a worktree cannot reach it.
- Skipped as regenerable: `node_modules`, `vendor`, build output, caches, logs, Laravel `storage/framework`, Wayfinder output, native `android`/`ios` folders, and other checkouts under `.claude/worktrees/`. Files over 25 MB and links are skipped and listed in the snapshot manifest.
- Content is stored once per SHA-256 hash, and unchanged files are not re-read, so repeat snapshots take about a second. A run that finds no changes creates no snapshot.
- The newest 50 snapshots are kept, plus the newest snapshot that still holds each file ever saved, so a file lost long ago stays restorable. When five or more files disappear between snapshots, the backup prints a warning.
- `npm run local-state:install-hook` adds a snapshot step to the top of `.git/hooks/post-checkout` (sh or bash hooks only; the previous hook is kept as `post-checkout.before-local-state.bak`). Git runs it on every branch checkout and every `git worktree add`, including worktrees created by agent swarms, so a fresh snapshot exists before any agent works in a new worktree. Hooks are not tracked by git; run the install command once per clone.

Snapshots contain secrets from `.env` files. They stay in your user profile, like the originals; do not copy the folder anywhere shared.

## Commands

| Command | Purpose |
| :--- | :--- |
| `npm run local-state:backup` | Take a snapshot now (add `-- --reason "<text>"` to label it). |
| `npm run local-state:list` | List snapshots with file counts and reasons. |
| `npm run local-state:restore` | Dry run: compare the newest saved version of every file (across all snapshots) with the checkout and list missing or different files. This still finds files lost before the most recent snapshot. |
| `npm run local-state:restore -- --apply` | Restore missing files only. Existing files are never touched. |
| `npm run local-state:restore -- --apply --overwrite` | Also replace files whose content differs; a snapshot of the current state is taken first. |
| `npm run local-state:restore -- --snapshot <id> --only apps/operations/` | Use an older snapshot and limit the restore to a path prefix. |
| `npm run local-state:check` | List links inside other worktrees (git worktrees and `~/.gemini/antigravity/worktrees`) that point into the main checkout or a folder containing it. Exits with status 1 when any exist. |
| `npm run local-state:check -- --fix` | Remove only those links; the folders they point to are left alone. |
| `npm run test:local-state` | Run the tool's tests. |

Restores refuse paths that leave the checkout or touch `.git`, and refuse to write through a symlink or junction (including the file itself), so a restore cannot be redirected outside the checkout. Snapshot manifests with such paths are ignored.

## Before a swarm or worktree cleanup

1. Run `npm run local-state:backup`.
2. Tell agents to install dependencies inside their worktree and to copy, not link, `.env` files. The always-on rule [`.agents/rules/worktree-safety.md`](../../.agents/rules/worktree-safety.md) says the same for Antigravity.
3. Before killing workers or deleting worktrees, run `npm run local-state:check`, and `-- --fix` if it lists links.
4. Remove worktrees with `git worktree remove <path>`; remove leftover folders with `cmd /c rmdir /s /q <path>`.

## T3 Code worktrees

[`t3.json`](../../t3.json) gives T3 Code a "Setup worktree" script ([`scripts/t3-setup-worktree.cjs`](../../scripts/t3-setup-worktree.cjs)) that runs whenever T3 creates a worktree for a new thread. The thread's agent waits until it finishes (about 2–3 minutes).

- It copies `.env`, `.env.docker.local`, `apps/operations/.env`, `apps/tracking/.env`, and `packages/field-mobile/.env.local` from the main checkout as real files. A link in their place is replaced by a copy; an existing real file is kept.
- It runs `composer install` in both PHP apps and `npm ci` at the root, then fails if the worktree has any link into the main checkout.
- It does not run migrations: every worktree uses the same local database, so run migration or database-heavy threads one at a time.
- `node scripts/t3-setup-worktree.cjs --env-only` copies env files without installing. Tests: `npm run test:t3-setup`.

## After files go missing

1. Do not rebuild `.env` files from `.env.example`; that loses real values.
2. Run `npm run local-state:restore` and review the list.
3. Run `npm run local-state:restore -- --apply`, then `npm install` / `composer install` for dependencies.
