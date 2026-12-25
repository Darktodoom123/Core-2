> This file extends [common-testing.md](./common-testing.md) with web-specific testing content for `apps/operations/resources/`.

# Web Testing Rules

## Commands (repository root)

| Purpose | Command |
| :--- | :--- |
| Unit tests (Vitest) | `npm run test:unit` |
| Browser E2E (Playwright, `apps/operations/tests/Browser/`) | `npm run test:e2e` |
| Accessibility (Playwright + axe) | `npm run test:a11y` |
| Lighthouse audits | `npm run audit:lighthouse` (`:all`, `:mobile`, `:desktop` variants) |
| Lint / format / build | `npm run lint:check`, `npm run format:check`, `npm run build` |

## Priority Order

### 1. Workflow and State Coverage

- Cover the real operational screens and their states: loading, empty, error, success, permission-denied
- Include safety-critical layering: `SosTopStrip` stays visible and interactive above `<Drawer>`/`<Modal>` overlays (`Docs/design/Design.md`)
- If both themes exist, check both (light and dark)

### 2. Accessibility

- Run `npm run test:a11y` for automated checks
- Test keyboard navigation and focus order
- Verify reduced-motion behavior
- Verify color contrast (WCAG 2.2 AA)

### 3. Performance

- Run `npm run audit:lighthouse` against meaningful pages
- Keep CWV targets from [web-performance.md](./web-performance.md)

### 4. Responsive

- Test 320, 375, 768, 1024, 1440, 1920
- Verify no overflow and `>= 44px` touch targets below 768px and on coarse pointers
- Verify touch interactions

### 5. Cross-Browser

- The Playwright config runs Chromium only; check other browsers manually when a change relies on newer CSS or browser APIs

## E2E Shape

```ts
import { test, expect } from '@playwright/test';

test('dispatch desk opens for a signed-in manager', async ({ page }) => {
  // sign in first with the helpers in apps/operations/tests/Browser/
  await page.goto('/?view=dispatch');
  await expect(page.getByRole('heading', { name: 'Dispatch desk', exact: true })).toBeVisible();
});
```

- Follow the fixtures and sign-in helpers already in `apps/operations/tests/Browser/`
- Avoid flaky timeout-based assertions
- Prefer deterministic waits (`expect(...).toBeVisible()`, network/response waits)

## Unit Tests

- Test utilities, data transforms, and custom hooks
- For highly visual components, browser checks often carry more signal than brittle markup assertions; they supplement unit coverage, not replace it
