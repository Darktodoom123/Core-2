---
name: ui-ux-auditor
description: Audit a Core-2 screen, component, workflow or the uncommitted UI changes for usability, cognitive load, hierarchy, required states, WCAG 2.2 AA and tokens, against Docs/design/Design.md (web) or mobile.md (Android). Not for building UI (use impeccable, or expo-native-ui for Android screens).
argument-hint: [file-path | component-name | blank for uncommitted UI changes]
---

# UI/UX and Usability Audit

Evaluate an interface against the project's design authorities and general
usability heuristics, then report prioritised findings. This skill is a
procedure. It holds no token values, sizes, colours, or business rules: read
them from the authorities below every time.

## Authorities

| Surface | Code | Design authority |
| :--- | :--- | :--- |
| Web workspace | `apps/operations/resources/js/` (pages, components, hooks) and `apps/operations/resources/css/app.css` | [Docs/design/Design.md](../../../Docs/design/Design.md) |
| Native field client (Android only) | `packages/field-mobile/src/` | [Docs/design/mobile.md](../../../Docs/design/mobile.md), then Design.md for shared principles |

- Behaviour and business rules come only from [Docs/srs/](../../../Docs/srs/README.md).
  Screens and flows are described in `Docs/product/`. If the UI disagrees with
  the SRS, report it; do not decide which is right.
- `.ai-reports/` and `.impeccable/critique/` are not design authorities.
- If code contradicts a design doc, report the drift. Check the design doc's
  "Known implementation drift" or "Known deviations" section first so you do
  not re-report recorded debt as new.

## Step 1 — Pick the target

1. If an argument names a file or component, audit that file.
2. Otherwise list changed UI files, staged and unstaged:
   ```bash
   git diff --name-only HEAD -- 'apps/operations/resources/**/*.tsx' 'apps/operations/resources/**/*.ts' 'apps/operations/resources/**/*.css' 'packages/field-mobile/src/**/*.tsx'
   git ls-files --others --exclude-standard -- apps/operations/resources packages/field-mobile/src
   ```
3. If nothing changed and no argument was given, ask the caller which screen to
   audit rather than guessing.

## Step 2 — Gather context

1. Read the target in full, plus its parent layout and the shared primitives it
   uses (for web, `apps/operations/resources/js/components/ui/`; for mobile, the
   theme and `Icon.tsx` that mobile.md names).
2. Read the matching sections of the design authority: the surface section for
   that screen, required states, accessibility, and the design QA checklist.
3. Identify the role using the screen (see Design.md "Roles and client split"),
   their main goal on it, and the worst plausible human error (for example
   double-booking a unit or missing a safety block).
4. When a browser or device is available, exercise the primary journey on the
   running app; reading code alone misses layout and focus problems. Say which
   you did.

## Step 3 — Audit

Check each area. Cite the design-doc section that each finding breaks.

1. **Intent and mental model.** Is the next operational decision in view? Do
   labels use the operators' words, not database or engineering terms? Does
   the flow match the order of the real work?
2. **Hierarchy.** One clear primary action per section, as Design.md limits it.
   Secondary and fallback actions recede. Related data is grouped and
   scannable; no wall-of-text cards.
3. **Ergonomics and effort.** Minimal steps for the common path. Touch targets
   meet the minimum in the relevant design doc. Clickable things look
   clickable. Destructive actions are guarded.
4. **Forms.** Required and optional fields are clear. Validation is inline and
   says how to fix the problem. Defaults come from context where the SRS
   allows.
5. **Required states.** Every state listed in the design doc's required-states
   section is handled where relevant, including authorization denied, stale or
   concurrent update, disabled or safety blocked, and offline/sync states.
   Try edge data: long names, missing optional fields, zero and one item.
6. **Accessibility.** Apply the design doc's accessibility section: contrast,
   keyboard flow and visible focus (web), accessible names, announced async
   results, reduced motion, never colour alone for status, focus restored after
   overlays. On Android also check font scaling and system back behaviour.
7. **Design-system integrity.** Only the tokens, type scale, radii, spacing,
   icons, and primitives the design doc defines. Flag raw hex, arbitrary
   Tailwind values, and icon imports outside the sanctioned wrapper. Do not
   prescribe token names or values from memory; quote them from the doc.
8. **Safety surfaces.** SOS, safety blocks, and lockouts are unmistakable and
   never covered by overlays, per the overlay rules in the design docs.

For web code, also follow the `modern-web-guidance` workflow that AGENTS.md
makes mandatory before recommending HTML, CSS, or client-side changes.

## Anti-patterns to flag

| Anti-pattern | Why it hurts |
| :--- | :--- |
| Competing primary actions | The user cannot tell what to do first |
| Critical action hidden in a menu or on hover | Slows or blocks the main task |
| Status shown by colour alone | Fails colour-blind users and bright-sunlight use |
| Empty state with no reason or next step | Leaves the user stuck |
| Focus indicator removed without a replacement | Keyboard users lose their place |
| UI hiding a control as the only protection | UI visibility is not an authorization boundary (AGENTS.md) |

## Report

```markdown
# UI/UX Audit: <screen or component>

Surface: web | native Android. Authority sections read: <list>.
Verified by: code reading | browser | device.

## Findings
### <CRITICAL|HIGH|MEDIUM|LOW> — <title>
- Rule broken: <design-doc section, WCAG criterion, or heuristic>
- Observed: <what the code or screen does, with file:line>
- Impact: <the friction or error risk for the user>
- Fix: <specific change, using tokens and primitives named in the doc>

## Scorecard
| Area | 1–10 | Note |
| :--- | :--- | :--- |
(one row per Step 3 area)

## Next actions
1. Blockers  2. Should fix  3. Nice to have
```

Severity follows the repo's code-review levels: CRITICAL for safety, data
loss, or an authorization gap; HIGH for a broken flow or an accessibility
failure; MEDIUM for maintainability or drift; LOW for polish. Report only what
you saw; mark anything inferred from code alone as unverified.
