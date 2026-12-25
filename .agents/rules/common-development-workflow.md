# Development Workflow

> This file extends [common-git-workflow.md](./common-git-workflow.md) with the development process that happens before any git operation. The `AGENTS.md` Execution Workflow is the authority; this file only expands it.

## Feature Implementation Workflow

0. **Inspect and research (proportionate)**
   - Check `git status`, the affected code, tests and configuration first. Preserve unrelated changes.
   - Read the relevant `Docs/srs/` module before changing behaviour; requirements live only there.
   - For codebase questions, start with `graphify query` when `graphify-out/graph.json` exists.
   - Reuse existing repo helpers, actions, services and components before writing new ones.
   - Use Context7 (or primary vendor docs) to confirm library APIs and version-specific behaviour.
   - Look outside the repo (GitHub, package registries, web search) only when the task needs it, such as choosing a new dependency. Do not add dependencies the change does not need.

1. **Plan proportionately**
   - Straightforward task: proceed directly.
   - Complex multi-file change: outline a short plan (affected files, risks, test plan) in the conversation; use the `ecc-plan` skill when the user should confirm the plan before edits.
   - Do not create planning documents in `Docs/`: `Docs/plans/` holds only the roadmap, and documentation changes follow `Docs/AGENTS.md`.

2. **Test-first where it fits**
   - Add or update tests covering state changes, authorisation, validation and error paths (`laravel-tdd` for PHP).
   - Write the failing test first for bug fixes when practical. Never weaken tests to pass.

3. **Review**
   - Self-review the final diff. For major features, migrations, auth, API contracts or state machines, get an independent review and answer the questions in `.ai-reports/ai-verification-questions.md` (AGENTS.md Quality Gate).
   - Fix CRITICAL and HIGH findings; fix MEDIUM when cheap.

4. **Verify**
   - Run the repository's existing checks for the affected area (AGENTS.md Validation Commands table). Report what actually ran, with real output.
   - After code changes, run `graphify update .`.

5. **Commit, push, PR — only when asked**
   - Do not commit, push, open PRs or deploy unless the user explicitly asks. When asked, follow [common-git-workflow.md](./common-git-workflow.md).
