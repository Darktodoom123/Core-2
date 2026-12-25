---
name: 21st-design
description: Use when building or substantially redesigning a web page or UI section; find a small number of relevant 21st.dev component and interaction references, then adapt them to the product's existing design system. For screenshots of real app layouts and flows, use ui-catalogue.
---

# 21st Design

Use 21st.dev as a reference catalog for strong page sections and interaction patterns. The goal is a distinctive, usable page that fits its product, not a pasted template or a new visual direction for its own sake.

## Workflow

1. **Understand the page first.** Inspect the target, its existing behavior, design tokens, component library, and relevant product requirements. Decide what the page needs users to understand or do. If the current design already fits the product and works well, preserve it and focus only on concrete gaps.
2. **Find focused references.** Identify the one or two sections that carry the experience, such as a hero, product showcase, pricing group, navigation, or task form. Search [21st.dev](https://21st.dev) for matching component and interaction examples. Review only a few candidates and prefer examples whose structure and behavior solve the actual page problem. If the catalog has no relevant example or is unavailable, continue using the project's patterns.
3. **Adapt to the project.** Follow `.agents/skills/impeccable/SKILL.md` for design direction and the project's committed visual system. Treat catalog examples as references: keep the useful layout or interaction idea, then fit typography, color, spacing, content, responsive behavior, accessibility, and framework conventions to this product. Reuse existing primitives where practical. Do not add a dependency or replace working components just because a reference uses a different stack.
4. **Build the whole interaction.** Preserve existing product behavior and make the visible controls work. Include appropriate loading, empty, error, and success feedback for the implemented journey. Balance user experience, developer experience, and accessibility so the result is usable and maintainable by the next person.
5. **Exercise the page.** When a browser is available, open the actual page and complete its main user journey. Click the primary and secondary actions, submit relevant forms with invalid and valid data, check keyboard focus, and inspect a narrow/mobile viewport. Record concrete reproduction steps and fixes for any failures. If the app or browser cannot be run, state what could not be exercised; do not claim visual or interaction verification that did not happen. Load `.agents/skills/ui-ux-auditor/SKILL.md` when evaluating a workflow or reporting usability findings.

Keep scope proportional to the request. Improve the page's highest-impact issue first; do not redesign sections that already serve users well. Never let a visual reference override product truth, existing functionality, accessibility, or the user's explicit direction.
