import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
    browserFixtures,
    mockWorkspaceRealtime,
    signIn,
} from './browser-fixtures';

const widths = [320, 768, 1024, 1280, 1440] as const;
const PHONE_WIDTH = 320;

// The title proves each address really opened that page for the signed-in role.
const managerPages = [
    { id: 'assign', url: '/?view=assign', title: 'Assign' },
    { id: 'fuel', url: '/?view=fuel', title: 'Fuel' },
    { id: 'reports', url: '/?view=reports', title: 'Reports' },
    { id: 'account', url: '/account', title: /account/i },
];

const adminPages = [
    { id: 'archive', url: '/?view=archive', title: 'Archived dispatches' },
    { id: 'users', url: '/?view=users', title: 'Users & access' },
    { id: 'audit', url: '/?view=audit', title: 'Audit trail' },
    {
        id: 'ai-advice',
        url: '/?view=gpt-recommendations',
        title: 'AI advice',
    },
];

/** What a person would notice: sideways scroll, unnamed tables, small targets. */
function measure(page: Page, isPhone: boolean) {
    return page.evaluate((checkTargets) => {
        const isShown = (element: Element) => {
            const rect = element.getBoundingClientRect();

            const style = getComputedStyle(element);

            // Screen-reader-only controls, such as skip links, take no touch.
            return (
                rect.width > 1 &&
                rect.height > 1 &&
                style.visibility !== 'hidden' &&
                style.clipPath !== 'inset(50%)'
            );
        };
        const describe = (element: Element) =>
            element.getAttribute('aria-label') ||
            element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 60) ||
            element.outerHTML.slice(0, 80);
        const unnamedTables = Array.from(document.querySelectorAll('table'))
            .filter(
                (table) =>
                    isShown(table) &&
                    !table.getAttribute('aria-label') &&
                    !table.getAttribute('aria-labelledby') &&
                    !table.querySelector(':scope > caption'),
            )
            .map(describe);
        const smallTargets = checkTargets
            ? Array.from(
                  document.querySelectorAll(
                      'a[href], button, summary, input:not([type="hidden"]), select, textarea, [role="tab"], [role="button"], [role="switch"]',
                  ),
              )
                  .filter((element) => {
                      // A link inside a sentence is as tall as its line.
                      const isInlineLink =
                          element.tagName === 'A' &&
                          getComputedStyle(element).display === 'inline';

                      return !isInlineLink && isShown(element);
                  })
                  .map((element) => {
                      // Tick boxes and date fields are pressed through the label.
                      const target = element.matches(
                          'input[type="checkbox"], input[type="radio"], input[type="date"]',
                      )
                          ? (element.closest('label') ?? element)
                          : element;
                      const { width, height } = target.getBoundingClientRect();

                      return {
                          name: describe(element),
                          width: Math.round(width),
                          height: Math.round(height),
                      };
                  })
                  .filter(({ width, height }) => width < 44 || height < 44)
                  .map((size) => `${size.name} ${size.width}x${size.height}`)
            : [];

        return {
            sideways: document.documentElement.scrollWidth - window.innerWidth,
            unnamedTables,
            smallTargets,
        };
    }, isPhone);
}

async function findProblems(page: Page, pages: typeof managerPages) {
    const problems: string[] = [];
    const device = await page.context().newCDPSession(page);
    // A phone has a finger, not a mouse: its larger touch styles must apply.
    const setTouch = (enabled: boolean) =>
        device.send('Emulation.setTouchEmulationEnabled', { enabled });

    for (const { id, url, title } of pages) {
        await page.setViewportSize({ width: widths[0], height: 800 });
        await page.goto(url, { waitUntil: 'networkidle' });
        await expect(
            page.getByRole('heading', { level: 1 }).first(),
        ).toHaveText(title);

        for (const width of widths) {
            await page.setViewportSize({ width, height: 800 });
            await setTouch(width === PHONE_WIDTH);
            await page.waitForLoadState('networkidle');
            expect(
                await page.evaluate(
                    () => window.matchMedia('(pointer: coarse)').matches,
                ),
            ).toBe(width === PHONE_WIDTH);
            const where = `${id}@${width}`;
            const metrics = await measure(page, width === PHONE_WIDTH);

            if (metrics.sideways > 0) {
                problems.push(
                    `${where} scrolls sideways ${metrics.sideways}px`,
                );
            }

            problems.push(
                ...metrics.unnamedTables.map(
                    (name) => `${where} table without a name: ${name}`,
                ),
                ...metrics.smallTargets.map(
                    (target) => `${where} small target: ${target}`,
                ),
            );
            const { violations } = await new AxeBuilder({ page }).analyze();
            problems.push(
                ...violations.flatMap((violation) =>
                    violation.nodes.map(
                        (node) =>
                            `${where} ${violation.id}: ${node.target.join(' ')} ${node.any[0]?.message ?? ''}`,
                    ),
                ),
            );
        }
    }

    return problems;
}

test.describe('accessibility and fit across widths', () => {
    test.use({ contextOptions: { reducedMotion: 'reduce' } });
    test.setTimeout(600_000);

    test.beforeEach(async ({ page }) => {
        await mockWorkspaceRealtime(page);
    });

    test('manager pages have no violations and no sideways scroll', async ({
        page,
    }) => {
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);

        expect(await findProblems(page, managerPages)).toEqual([]);
    });

    test('administrator pages have no violations and no sideways scroll', async ({
        page,
    }) => {
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.admin!, fixtures.password);

        expect(await findProblems(page, adminPages)).toEqual([]);
    });
});
