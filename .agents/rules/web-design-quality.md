# Core-2 Web Design Quality Standards

Canonical design authorities are **strictly**:
- Web workspace (`apps/operations/`): `Docs/design/Design.md` (Web v3 — Penpot `v3 · All screens — prototype`, light-first operations instrument).
- Native Android field client (`packages/field-mobile/`): `Docs/design/mobile.md`.
- `.ai-reports/` and `.impeccable/critique/` are historical artifacts, **never** design specifications.

## Non-Negotiable Web Rules

- **Typography & copy**: Instrument Sans (`--font-sans`) with `tabular-nums`, system monospace for IDs/codes, and sentence-case labels across navigation, headings, buttons, and badges.
- **Surfaces & color**: `#EDF0F4` open canvas with `#FFFFFF` sheets in light mode, mapped to full WCAG 2.2 AA dark-mode parity. Pair every semantic color with text and an icon or shape.
- **Hierarchy & emphasis**: At most one `#FFBF00` gold primary CTA per screen. Use neutral `--color-focus-ring` (`#0F172A` light / `#F8FAFC` dark). Zero left accent bars on rows.
- **Overlays & safety layering**: Use `<Drawer>` and `<Modal>` with zero-blur scrims — never native `dialog.showModal()` — so `SosTopStrip` (`--z-sos: 60`) stays visible and interactive during emergencies.
- **Touch & interaction**: Keep web interactive targets `>= 44px` on `<768px` viewports and coarse pointers, with clear hover, focus, active, empty, and error states.

## Banned Patterns

- Decorative dashboard card grids, bento layouts, stock hero sections, or scrollytelling
- Frosted chrome, glassmorphism/blur scrims, or backdrop-filter overlays
- Trend aesthetics: neo-brutalism, retro-futurism, 3D gimmicks, purple gradients, or sci-fi/neon themes
- Sparkle/AI branding or copy implying GPT automatically executed a decision
- Ornamental motion that slows operational workflows or obscures state changes

## Pre-Ship Checklist

- [ ] Matches `Docs/design/Design.md` tokens (`apps/operations/resources/css/app.css`) and Penpot Web v3 layout patterns
- [ ] At most one `#FFBF00` primary CTA, neutral focus rings, zero left accent bars, zero-blur scrims, sentence-case labels
- [ ] Overlays use `<Drawer>`/`<Modal>` below `SosTopStrip` (`--z-sos: 60`) — never `dialog.showModal()`
- [ ] Verified in both light and dark modes (WCAG 2.2 AA) with `>= 44px` touch targets on `<768px` / coarse pointers
