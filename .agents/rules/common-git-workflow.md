# Git Workflow

Do not commit, push, open PRs, deploy or run destructive data operations unless the user explicitly asks (`AGENTS.md`). The rest of this file applies once they have.

## Commit Message Format
```
<type>: <user-visible outcome>

<optional body>
```

Types: feat, fix, refactor, docs, test, chore, perf, ci

Do not include a Co-Authored-By line or any AI attribution in commit messages.

## Pull Request Workflow

When asked to create a PR:
1. Analyze full commit history (not just latest commit)
2. Use `git diff [base-branch]...HEAD` to see all changes
3. Draft comprehensive PR summary
4. Include test plan with TODOs
5. Push with `-u` flag if new branch

> For the development process (inspection, planning, tests, review) before git operations,
> see [common-development-workflow.md](./common-development-workflow.md).
