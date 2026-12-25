---
name: update-docs
description: Keep Core-2 docs true to the code — update the owning doc under Docs/ (requirements only in the SRS, no archive, verified commands only) when code changes requirements, screens, architecture, commands or runbooks, then refresh graphify. Use for any docs update or docs-versus-code check.
---

# Documentation Maintainer

Keep Core-2 documentation true to the code. Follow [Docs/AGENTS.md](../../../Docs/AGENTS.md) for every file under `Docs/`, and the root `AGENTS.md` for everything else. If this file and those disagree, they win.

`AGENTS.md` routes "Documentation Maintenance" to `.agents/skills/doc-updater.md`; that file points here, so this skill is the single source for the workflow.

## Where things live

`Docs/README.md` is the table of contents. Use the folder that owns the content; never duplicate it elsewhere.

| Content | Home |
| :--- | :--- |
| Requirements and business rules (with ID and status) | `Docs/srs/` only |
| Doc-versus-code contradictions | `Docs/srs/open-issues.md` |
| Screens and user flows (no rules) | `Docs/product/` |
| Technical structure, services, APIs, data, deployment | `Docs/architecture/` |
| Native field-mobile specifications | `Docs/prds/` |
| Web and mobile design tokens and UI rules | `Docs/design/Design.md`, `Docs/design/mobile.md` |
| Procedures | `Docs/runbooks/` |
| Roadmap and long-term vision only | `Docs/plans/` |
| External research | `Docs/references/` |

Code maps are not written as docs: the graphify knowledge graph (`graphify-out/`) covers them.

## Rules

1. **Code and tests win.** Implementation, manifests, lockfiles, migrations, and passing tests show actual behaviour. When a doc disagrees, fix the doc or log the contradiction in `Docs/srs/open-issues.md`. Never invent a requirement to match prose.
2. **Write each rule once.** A rule lives in the SRS with its ID. Other docs, skills, and READMEs link to the ID instead of restating the rule or its numbers.
3. **No archive.** Delete superseded documents and finished feature plans; git history keeps them. Move their lasting outcome into the SRS, product, or architecture docs first.
4. **Verify every reference.** Check each file path, command, flag, and version against the code. Document only scripts that exist in `package.json`, `composer.json`, or the Artisan console. Never invent a command.
5. **Timestamps.** Update `Last updated:` or `Last reviewed:` only on documents you actually audited.
6. **No secrets or PII.** Use placeholders such as `<production-db-password>`.
7. **Links.** When you move, rename, or delete a file, update every Markdown link to it and the `Docs/README.md` table of contents.
8. **Don't create docs unprompted.** Only add a new document when the change needs one and it has a clear home in the table above.

## Workflow

1. **Inspect.** Run `git status` and `git diff` to see what changed; preserve unrelated work. For the code areas involved, run `graphify query "<question>"` (when `graphify-out/graph.json` exists) to find the related files and docs.
2. **Find affected docs.** Grep `Docs/`, `AGENTS.md` files, and READMEs for the changed paths, routes, commands, and requirement IDs.
3. **Update.** Change the owning document only. Add or update SRS entries with the existing ID format and status values described in `Docs/srs/README.md`.
4. **Validate.**
   - Every path you mention exists (`ls` or Glob).
   - Every command you mention is a real script.
   - Relative links resolve.
   - No rule is restated outside the SRS.
5. **Refresh the graph.** After changing code or docs, run `graphify update .` from the repository root (AST-only, no API cost). Dirty `graphify-out/` files are expected.
6. **Report.** List each document changed or deleted, what you verified and how, and any contradiction you logged instead of resolving.

## When to update

**Always:** new or changed behaviour, API routes, permissions, data models, commands or scripts, setup steps, or architecture.

**Usually not:** internal refactors with no behaviour, path, or command change.
