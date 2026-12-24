---
name: ui-catalogue
description: >-
  Search the local offline catalogue of real app screens and UI elements for
  layout, flow and interaction references when designing net-new web or mobile
  UI not in Docs/design/Design.md or mobile.md. Not for React/Tailwind
  component code (21st-design), backend, bug fixes or token tweaks.
---

# UI Catalogue Reference Workflow

Use the local sibling `ui-catalogue` mirror for concrete visual and flow references (real production app screens and UI elements) without loading raw JSONL dumps or multi-megabyte videos into context.

## Authority Hierarchy (Inspiration Only — Lowest Tier)

References in `ui-catalogue` **never** override Core-2 truth:

1. **Safety, regulatory, & server truth** (`AGENTS.md`, `Docs/srs/`, Laravel code & tests)
2. **Canonical design specs** — `Docs/design/Design.md` (light-first operations instrument, Penpot Web v3 Slices 0–10) and `Docs/design/mobile.md` (Android field client)
3. **Platform standards** — `modern-web-guidance` (mandatory for `apps/operations/resources/`) and Android Material 3 + `mobile.md` (`>=12sp`, `>=48dp`, Light/Dark HUD)
4. **Craft & audit** — `impeccable` (**Operate** mode) and `ui-ux-auditor`
5. **Reference catalogues (lowest)** — `ui-catalogue` (visual/flow reference) and `21st-design` (web React/Tailwind component structure)

## When to Consult vs. Skip

- **Skip entirely** for backend/PHP, migrations, infra, tests, bug fixes, data wiring, copy/a11y/token polish, or screens already specified in Penpot Web v3 (`Docs/design/Design.md`) or `Docs/design/mobile.md`.
- **Web (`apps/operations/`)**: Use `ui-catalogue` for net-new complex layouts/flows (tables, inspectors, filter bars, pickers, modals, empty states); pair with `21st-design` only when you also need React/Tailwind component structure not already in Core-2 primitives (do not add dependencies).
- **Mobile (`packages/field-mobile/`)**: Skip `21st-design`. Use `ui-catalogue` sparingly for mobile flow structure (`screens --platform mobile`, `UI Elements` sheets/lists/steppers), translating any iOS cues to Android Material 3 and `Docs/design/mobile.md`.

## Query Tool (Always Use This — Never Read Raw JSONL)

Run the bundled zero-dependency Node script using `<skill-base-dir>` (fallback: `.agents/skills/ui-catalogue`):

```powershell
# UI Elements & Apps & Screenshots (Core-2 default sections; poster-first, limit 6)
node <skill-base-dir>/scripts/query.mjs designs -q "table filter" --tag "Light mode"
node <skill-base-dir>/scripts/query.mjs designs --category "Modals and Dialogs" -q "confirm"

# Real web app screens (defaults to full-res position <= 20)
node <skill-base-dir>/scripts/query.mjs screens --platform web -q "filter table"

# Real mobile app screens (all positions; add --full-res for position <= 20 only)
node <skill-base-dir>/scripts/query.mjs screens --platform mobile -q "bottom sheet"

# Browse available apps, sections/categories, or top tags
node <skill-base-dir>/scripts/query.mjs apps --platform mobile -q "map"
node <skill-base-dir>/scripts/query.mjs taxonomy
node <skill-base-dir>/scripts/query.mjs tags -q "table"
```

### Key Flags & Safe Defaults

- **Core-2 defaults (active automatically):**
  - `designs` restricts to `UI Elements` + `Apps & Screenshots` (excludes marketing `Sites`, `Motion`, `Graphic`, `Ads`). Override explicitly with `--section "<name>"` or `--all-sections` only when specifically studying motion or landing/auth layout.
  - `screens --platform web` restricts to `position <= 20` (full-res `-lg-` captures; avoids blurry 480px desktop thumbnails). Override with `--include-low-res`.
  - `--limit` defaults to `6` (hard-clamped `1..25`); stdout is hard-capped at `16 KB`.
  - Poster-first: `designs` emits WebP/image paths only (never leaks `.mp4`/`.webm` unless `--include-video` is passed) and skips files missing on disk (safe for sparse no-video clones and missing screens).
  - Tags are matched **case-insensitively** (`--tag saas` matches `Saas`).
- **Path discovery:** `--root <path>` → `$env:UI_CATALOGUE_DIR` → sibling `../ui-catalogue` (including from linked git worktrees via `.git`/`commondir`) → `~/Desktop/ui-catalogue`.
- **Unavailable fallback (exit code `2`):** If the tool reports `UNAVAILABLE`, do not retry or clone anything—continue cleanly using `Docs/design/`, `impeccable`, and `21st-design`.

## Workflow

1. **Gate:** Confirm the surface is not already specified in `Docs/design/Design.md` or `Docs/design/mobile.md`.
2. **Search metadata first:** Run `query.mjs` with specific terms/categories (`--tag "Light mode"` when helpful). Never read `data/designs.jsonl` or `data/screens.jsonl` directly.
3. **Inspect 2–4 stills max:** Open only the top 2–4 `open:` WebP image paths via `read_file`. Never open `.mp4`/`.webm` videos unless explicitly validating a 150–250ms state transition.
4. **Extract structure, strip aesthetics:** Take layout hierarchy, interaction affordances, and edge-case handling. Strip dark-neon themes, blur scrims, purple gradients, decorative card grids, and ornamental motion banned by `Docs/design/Design.md`.
5. **Adapt & verify:** Implement in Core-2 tokens and existing primitives, apply `modern-web-guidance` (web), `impeccable` Operate mode, and `ui-ux-auditor`.
6. **Attribution:** When materially adapting a design, credit the `creator` and `source_url` (shown as `credit:` in CLI output; or the app maker for app screens) in PR or design notes—never credit `pixlpin` or `ui-catalogue`, and never put reference credits in UI code.
