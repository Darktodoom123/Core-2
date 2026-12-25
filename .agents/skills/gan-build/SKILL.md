---
name: gan-build
description: Bounded planner → generator → evaluator loop that builds a Core-2 feature (web, mobile or backend), scores each iteration against a rubric and stops on pass or plateau. Use only when the user asks for an iterative or autonomous build loop, not for ordinary implementation.
---

Parse the following from $ARGUMENTS:
1. `brief` — the user's one-line description of what to build
2. `--max-iterations N` — (optional, default 15) maximum generator-evaluator cycles
3. `--pass-threshold N` — (optional, default 7.0) weighted score to pass
4. `--skip-planner` — (optional) skip planner, assume spec.md already exists
5. `--eval-mode MODE` — (optional, default "playwright") one of: playwright, screenshot, code-only (use code-only for backend or API work)

## GAN-Style Harness Build

A three-role build loop (planner, generator, evaluator) inspired by Anthropic's harness design paper. The roles are defined in `.agents/skills/gan-planner.md`, `gan-generator.md` and `gan-evaluator.md`. Dispatch each as a subagent when the host supports it; otherwise run the roles yourself in sequence, re-reading the spec and rubric fresh for each role so the evaluator judges independently of the generator.

### Core-2 Constraints (override anything in the role files)

- **Work inside the existing apps** (`apps/operations`, `apps/tracking`, `packages/field-mobile`). No new project scaffolding, frameworks or databases.
- **Requirements** come from the relevant `Docs/srs/` module; cite requirement IDs in the spec. Do not invent features beyond the brief.
- **Design** comes from `Docs/design/Design.md` (web) or `Docs/design/mobile.md` (mobile) and `.agents/rules/web-design-quality.md`. Do not invent palettes, fonts, app names or "creative leaps"; banned patterns there are scored as failures.
- **No commits, pushes or `git init`.** Leave changes in the working tree; the evaluator reads `git diff`. Preserve unrelated work.
- **Verification** uses the root `AGENTS.md` Validation Commands for the touched area, run every iteration.
- **Harness files** go in `.ai-reports/gan-harness/` (gitignored), never the project root.

### Phase 0: Setup
1. Create `.ai-reports/gan-harness/` with `feedback/` and `screenshots/` subfolders
2. Note `git status` so unrelated changes can be told apart from the loop's work
3. For playwright/screenshot mode, confirm a local Operations server is running (for example `composer run dev`) and record its URL as the app URL in the spec
4. Log start time and configuration

### Phase 1: Planning (Planner)
Unless `--skip-planner` is set:
1. Run the `gan-planner` role with the user's brief
2. Wait for it to produce `.ai-reports/gan-harness/spec.md` and `.ai-reports/gan-harness/eval-rubric.md`
3. Display the spec summary to the user
4. Proceed to Phase 2

### Phase 2: Generator-Evaluator Loop
`NNN` is the iteration number padded to three digits (`001`, `002`, ...).

```
iteration = 1
while iteration <= max_iterations:

    # GENERATE
    Run the gan-generator role:
    - Read spec.md
    - If iteration > 1: read the previous feedback/feedback-NNN.md
    - Build/improve the feature in the existing codebase
    - Run the relevant validation commands
    - Update generator-state.md (no commit)

    # EVALUATE
    Run the gan-evaluator role:
    - Read eval-rubric.md and spec.md
    - Test the change (mode: playwright/screenshot/code-only)
    - Score against rubric
    - Write feedback to feedback/feedback-NNN.md

    # CHECK SCORE
    Read feedback/feedback-NNN.md
    Extract weighted total score

    if score >= pass_threshold and validation commands pass:
        Log "PASSED at iteration {iteration} with score {score}"
        Break

    if iteration >= 3 and score has not improved in last 2 iterations:
        Log "PLATEAU detected — stopping early"
        Break

    iteration += 1
```

### Default Rubric

The planner tailors `eval-rubric.md` to the task; these are the default criteria and weights (the evaluator uses whatever the rubric file says):

| Criterion | Weight | What it means |
|---|---|---|
| Functionality | 0.35 | Spec and SRS acceptance criteria met, including error, empty and permission-denied paths |
| Design-system fidelity | 0.25 | Matches `Design.md` / `mobile.md` tokens and `web-design-quality.md`; no banned patterns |
| Craft | 0.25 | States, responsiveness, light/dark, focus/hover, code quality, tests added |
| Accessibility | 0.15 | WCAG 2.2 AA, keyboard paths, touch targets |

For code-only (backend) work, use these weights instead (they sum to 1.00): Functionality 0.30, Correctness under concurrency/authorization 0.30, Test coverage of the change 0.25, Craft (code quality) 0.15.

### Phase 3: Summary
1. Read all feedback files
2. Display final scores and iteration history
3. Show score progression: `iteration 1: 4.2 → iteration 2: 5.8 → ... → iteration N: 7.5`
4. List any remaining issues from the final evaluation
5. Report total time and the validation commands run, with results

### Output

```markdown
## GAN Harness Build Report

**Brief:** [original prompt]
**Result:** PASS/FAIL
**Iterations:** N / max
**Final Score:** X.X / 10

### Score Progression
| Iter | Functionality | Design fidelity | Craft | Accessibility | Total |
|------|---------------|-----------------|-------|---------------|-------|
| 1 | ... | ... | ... | ... | X.X |
| N | ... | ... | ... | ... | X.X |

### Validation
- [command]: pass/fail

### Remaining Issues
- [Any issues from final evaluation]

### Files Changed
- [git diff --stat of the loop's changes]
```

Write the full report to `.ai-reports/gan-harness/build-report.md`.
