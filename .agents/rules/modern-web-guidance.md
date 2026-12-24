---
trigger: always_on
description: Load the modern-web-guidance skill before writing or changing any web HTML, CSS, or client-side JS in apps/operations.
---

## modern-web-guidance (mandatory for web UI)

Before writing or changing HTML, CSS, Tailwind classes, or client-side JS/TSX in `apps/operations/resources/` (pages, components, styles, hooks touching the DOM), load the `modern-web-guidance` skill (installed from the GoogleChrome/modern-web-guidance plugin) at the start of the task, not after the code is written, and follow its workflow:

1. Search with a 2–5 word query per UI capability (split compound tasks), using the exact command in the skill's `SKILL.md`. On Windows use `npx.cmd`; request network approval before the first run.
2. Retrieve the matching guide(s) plus any broad discipline guide that applies (`css`, `forms`, `accessibility`, `performance`, `security`).
3. Apply the guide inside the existing stack (React 19, Inertia, Tailwind v4, existing components); do not add dependencies the guide does not require.
4. End the reply with a short `### Modern Web Guidance` section naming the guide ids used, or the topics checked when none applied.

Skip it for PHP/Laravel backend, migrations, infra, CI, tooling config, tests-only changes, docs, and the React Native app in `packages/field-mobile/`.
