---
trigger: always_on
description: Never link agent worktrees into the main checkout and never delete worktrees recursively; this has wiped Core-2's .env files and uploads three times.
---

## Worktree and deletion safety (mandatory)

On 2026-09-30, 2026-11-15 and 2026-11-17, deleting agent worktrees on Windows followed NTFS junctions back into `C:\Users\User\Desktop\Core-2` and erased files git cannot restore: `apps/operations/.env`, `packages/field-mobile/.env.local`, uploads in `apps/operations/storage/app`, local `AGENTS.md`/`DESIGN.md`/`PRODUCT.md`, plus every `node_modules` and `vendor`.

1. **No links into the main checkout.** In a worktree or swarm workspace, never run `mklink /J`, `mklink /D`, `New-Item -ItemType Junction|SymbolicLink`, or `ln -s` that points into the main checkout. Install dependencies inside the worktree (`npm install`, `composer install`) and copy `.env` files instead of linking them.
2. **No recursive deletes of worktrees.** Remove a worktree with `git worktree remove <path>`. For a leftover folder use `cmd /c rmdir /s /q <path>`, which removes junctions without entering them. Never use `rm -rf`, `Remove-Item -Recurse`, or `fs.rm(..., { recursive: true })` on a folder that may contain links.
3. **Check before cleanup.** Before killing swarm workers or deleting any worktree, run `npm run local-state:check`. If it lists links, run `npm run local-state:check -- --fix` (removes only the links), then clean up.
4. **Snapshot before risky work.** Run `npm run local-state:backup` before starting a swarm or bulk file operation. If ignored files go missing, run `npm run local-state:restore` (dry run) and then `npm run local-state:restore -- --apply`. Do not rebuild `.env` files from `.env.example` while a snapshot exists.

See `Docs/runbooks/local-state-backup.md`.
