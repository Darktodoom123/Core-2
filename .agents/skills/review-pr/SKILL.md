---
name: review-pr
description: Deep multi-agent review of one GitHub PR — six specialist reviewers (code, comments, tests, silent failures, type design, simplification), findings merged. Use only when asked for a thorough or multi-perspective PR review; a normal diff or PR review uses code-review.
---

Run a comprehensive multi-perspective review of a pull request.

When to use which: `code-review` is the default single-pass review (local diff or one PR, with validation commands). This skill is the heavier option: it fans out to specialist reviewers and is worth its cost for large or high-risk PRs.

## Usage

`/review-pr [PR-number-or-URL] [--focus=comments|tests|errors|types|code|simplify]`

If no PR is specified, review the current branch's PR. If no focus is specified, run the full review stack.

## Steps

1. Identify the PR:
   - use `gh pr view` to get PR details, changed files, and diff
2. Find project guidance:
   - read the root `AGENTS.md`, the nested `AGENTS.md` of touched areas, the relevant `Docs/srs/` module, lint and TypeScript config
3. Run the specialist reviewers. Each is defined in `.agents/skills/<name>.md`:

   | Reviewer | Focus flag |
   |---|---|
   | `code-reviewer` | `code` |
   | `comment-analyzer` | `comments` |
   | `pr-test-analyzer` | `tests` |
   | `silent-failure-hunter` | `errors` |
   | `type-design-analyzer` | `types` |
   | `code-simplifier` (report only; do not apply edits during review) | `simplify` |

   Dispatch them as parallel read-only subagents when the host supports it. If it cannot dispatch these definitions as subagents, read each file and apply its checklist yourself, one reviewer at a time.
4. Aggregate results:
   - dedupe overlapping findings
   - rank by severity
5. Report findings grouped by severity. Post to GitHub only if the user asked for it.

## Confidence Rule

Only report issues with confidence >= 80:

- Critical: bugs, security, data loss
- Important: missing tests, quality problems, style violations
- Advisory: suggestions only when explicitly requested
