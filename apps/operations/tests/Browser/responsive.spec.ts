import { existsSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
    browserFixtures,
    mockWorkspaceRealtime,
    resolveBrowserFixturePath,
    signIn,
} from './browser-fixtures';

const browserFixturePath = resolveBrowserFixturePath();

const viewports = [
    { width: 320, height: 640 },
    { width: 720, height: 450 },
    { width: 1280, height: 800 },
] as const;

type Surface = {
    id: string;
    url: string;
    prepare?: (page: Page) => Promise<void>;
};

const surfaces: Surface[] = [
    { id: 'overview', url: '/?view=overview' },
    { id: 'dispatch-list', url: '/?view=dispatch' },
    {
        id: 'operational-attention',
        url: '/?view=dispatch&dispatch_attention=1',
        prepare: async (page) => {
            await page
                .getByRole('region', { name: 'Dispatch list' })
                .locator('button[id^="dispatch-row-"]')
                .first()
                .click();
            await expect(
                page.getByRole('region', { name: 'Dispatch details' }),
            ).toBeVisible();
        },
    },
    {
        id: 'day-schedule',
        url: '/?view=dispatch&dispatch_mode=calendar&dispatch_period=day',
        prepare: async (page) => {
            await expect(
                page.getByRole('region', { name: /^Daily schedule for / }),
            ).toBeVisible();
        },
    },
    {
        id: 'week-schedule',
        url: '/?view=dispatch&dispatch_mode=calendar&dispatch_period=week',
        prepare: async (page) => {
            await expect(
                page.getByRole('region', { name: 'Week board' }),
            ).toBeVisible();
        },
    },
    {
        id: 'month-schedule',
        url: '/?view=dispatch&dispatch_mode=calendar&dispatch_period=month',
        prepare: async (page) => {
            await expect(
                page.getByRole('region', { name: 'Month calendar' }),
            ).toBeVisible();
        },
    },
    { id: 'assets-tracking', url: '/?view=assets&asset_view=map' },
    { id: 'fuel', url: '/?view=fuel' },
    { id: 'reports-and-exports', url: '/?view=reports' },
    { id: 'notifications', url: '/?view=notifications' },
    {
        id: 'notification-popover',
        url: '/?view=overview',
        prepare: async (page) => {
            await page
                .locator('button[aria-controls="notification-center-popover"]')
                .click();
        },
    },
];

test.setTimeout(600_000);

test.describe('responsive operations workspace contract', () => {
    test.beforeEach(async ({ page }) => {
        if (!existsSync(browserFixturePath)) {
            test.skip(true, 'browser-fixtures.json is not available');

            return;
        }

        await mockWorkspaceRealtime(page);
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);
    });

    test('keeps every routed workspace surface contained across the exact viewport matrix', async ({
        page,
    }) => {
        const visitedSurfaces: string[] = [];

        for (const viewport of viewports) {
            await page.setViewportSize(viewport);
            let activeUrl: string | null = null;

            for (const surface of surfaces) {
                if (surface.url !== activeUrl) {
                    const response = await page.goto(surface.url, {
                        waitUntil: 'domcontentloaded',
                    });
                    expect(response?.status()).toBeLessThan(400);
                    await expect(
                        page.locator('#workspace-content'),
                    ).toBeVisible();
                    activeUrl = surface.url;
                }

                if (surface.prepare) {
                    await surface.prepare(page);
                }

                await assertResponsiveContract(page, surface, viewport);
                visitedSurfaces.push(`${surface.id}@${viewport.width}`);
            }
        }

        expect(visitedSurfaces).toHaveLength(
            viewports.length * surfaces.length,
        );
    });

    test('reflows the authenticated workspace at a 200% desktop zoom viewport', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 720, height: 450 });
        await page.addInitScript(() => {
            Object.defineProperty(window, 'outerWidth', {
                configurable: true,
                get: () => 1440,
            });
        });
        await page.goto('/?view=overview', { waitUntil: 'domcontentloaded' });

        await expect(page.locator('#workspace-content')).toBeVisible();
        await expect(
            page
                .locator('#workspace-content')
                .getByRole('region', { name: 'Readiness', exact: true }),
        ).toBeVisible();
        await expect(
            page.getByRole('button', { name: 'Open navigation' }),
        ).toBeVisible();

        const bounds = await page.evaluate(() => ({
            viewportWidth: window.innerWidth,
            outerWidth: window.outerWidth,
            documentWidth: document.documentElement.scrollWidth,
            bodyWidth: document.body.scrollWidth,
        }));

        expect(bounds.outerWidth / bounds.viewportWidth).toBe(2);
        expect(bounds.documentWidth).toBeLessThanOrEqual(bounds.viewportWidth);
        expect(bounds.bodyWidth).toBeLessThanOrEqual(bounds.viewportWidth);

        const results = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(results.violations).toEqual([]);
    });

    test('keeps the navigation drawer focus-safe and switches atomically at 840px', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/?view=overview', { waitUntil: 'domcontentloaded' });

        const navigation = page.locator('#workspace-navigation');
        const openTrigger = page.getByRole('button', {
            name: 'Open navigation',
        });

        await expect(openTrigger).toBeVisible();
        await openTrigger.click();
        await expect(navigation).toHaveAttribute('role', 'dialog');
        await expect(
            navigation.getByRole('button', { name: 'Close navigation' }),
        ).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(openTrigger).toBeFocused();
        await expect(navigation).not.toHaveAttribute('role', 'dialog');

        await page.setViewportSize({ width: 840, height: 900 });
        await page.waitForTimeout(50);
        await expect(openTrigger).toBeHidden();
        await expect(navigation).toBeVisible();
        await expect(navigation).toHaveCSS('position', 'fixed');
        await expect(navigation).toHaveCSS('width', '232px');
        await expect(navigation).not.toHaveAttribute('role', 'dialog');
    });

    test('keeps the fleet sidebar in the viewport while the page scrolls', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1280, height: 640 });
        await page.goto('/?view=assets', { waitUntil: 'domcontentloaded' });

        const navigation = page.locator('#workspace-navigation');
        await expect(navigation).toHaveCSS('position', 'fixed');
        await expect(navigation).toHaveCSS('width', '232px');
        await page.locator('#workspace-content').evaluate((content) => {
            const spacer = document.createElement('div');
            spacer.style.height = '1000px';
            content.append(spacer);
        });
        await page.evaluate(() =>
            window.scrollTo(0, document.body.scrollHeight),
        );
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

        const sosStrip = page.locator('#sos-alert-strip');
        const stripH = (await sosStrip.isVisible())
            ? Math.round((await sosStrip.boundingBox())?.height ?? 0)
            : 0;
        const bounds = await navigation.boundingBox();
        expect(bounds?.x).toBe(0);
        expect(bounds?.y).toBe(stripH);
        expect(bounds?.width).toBe(232);
        expect(bounds?.height).toBe(640 - stripH);
        expect(
            (await page.locator('#workspace-content').boundingBox())?.x,
        ).toBe(232);
    });

    test('keeps the attention filter keyboard operable with its status text', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/?view=dispatch', { waitUntil: 'domcontentloaded' });
        const filter = page.getByRole('button', { name: /^Needs attention/ });
        await expect(filter).toBeVisible();

        await filter.focus();
        await page.keyboard.press('Space');
        await expect(filter).toHaveAttribute('aria-pressed', 'true');
        await expect(filter).toBeFocused();
        await expect(
            page
                .getByRole('region', { name: 'Dispatch list' })
                .getByText('Needs attention · all dates'),
        ).toBeVisible();
        await expect(
            page.getByRole('status').filter({ hasText: 'across all dates' }),
        ).toBeVisible();

        await page.keyboard.press('Enter');
        await expect(filter).toHaveAttribute('aria-pressed', 'false');
    });

    test('passes representative mobile and desktop Axe checks with reduced motion', async ({
        page,
    }) => {
        await page.emulateMedia({ reducedMotion: 'reduce' });

        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/?view=overview', { waitUntil: 'domcontentloaded' });
        await expect(
            page
                .locator('#workspace-content')
                .getByRole('region', { name: 'Readiness', exact: true }),
        ).toBeVisible();
        await expect
            .poll(() =>
                page.evaluate(
                    () =>
                        window.matchMedia('(prefers-reduced-motion: reduce)')
                            .matches,
                ),
            )
            .toBe(true);
        const mobileResults = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(mobileResults.violations).toEqual([]);

        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto('/?view=dispatch&dispatch_attention=1', {
            waitUntil: 'domcontentloaded',
        });
        await page
            .getByRole('region', { name: 'Dispatch list' })
            .locator('button[id^="dispatch-row-"]')
            .first()
            .click();
        await expect(
            page.getByRole('region', { name: 'Dispatch details' }),
        ).toBeVisible();
        const desktopResults = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(desktopResults.violations).toEqual([]);
    });
});

async function assertResponsiveContract(
    page: Page,
    surface: Surface,
    viewport: (typeof viewports)[number],
) {
    const metrics = await page.evaluate(() => {
        const viewportWidth = window.innerWidth;
        const visible = (element: HTMLElement) => {
            const rect = element.getBoundingClientRect();
            const style = getComputedStyle(element);

            return (
                rect.width > 0 &&
                rect.height > 0 &&
                style.visibility !== 'hidden' &&
                style.display !== 'none'
            );
        };
        const selector = (element: HTMLElement) => {
            const id = element.id ? `#${element.id}` : '';
            const className =
                typeof element.className === 'string'
                    ? element.className
                          .split(/\s+/)
                          .filter(Boolean)
                          .slice(0, 3)
                          .map((name) => `.${name}`)
                          .join('')
                    : '';

            return `${element.tagName.toLowerCase()}${id}${className}`;
        };
        const label = (element: HTMLElement) =>
            element.getAttribute('aria-label') ||
            element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 80) ||
            element.tagName.toLowerCase();
        const allowedScrollContainer = (element: HTMLElement) => {
            const container = element.closest<HTMLElement>(
                '.workspace-scroll-region, .table-responsive-container',
            );

            return container ? selector(container) : null;
        };
        const navigation = document.querySelector<HTMLElement>(
            '#workspace-navigation',
        );
        const closedDrawer =
            navigation &&
            viewportWidth < 840 &&
            getComputedStyle(navigation).position === 'fixed' &&
            !navigation.getAttribute('role');
        const visibleElements = Array.from(
            document.querySelectorAll<HTMLElement>('*'),
        ).filter(visible);
        const candidates = visibleElements.filter((element) =>
            element.matches(
                'main, header, nav, section, form, article, aside, a[href], button, input, select, textarea, [role="region"]',
            ),
        );
        const overflowing = candidates
            .map((element) => ({
                element,
                rect: element.getBoundingClientRect(),
            }))
            .filter(({ element, rect }) => {
                const style = getComputedStyle(element);
                const isFixed = style.position === 'fixed';
                const isClosedDrawerDescendant = Boolean(
                    closedDrawer && element.closest('#workspace-navigation'),
                );

                return (
                    (rect.left < -1 || rect.right > viewportWidth + 1) &&
                    !isFixed &&
                    !isClosedDrawerDescendant
                );
            })
            .map(({ element, rect }) => ({
                selector: selector(element),
                label: label(element),
                left: Math.round(rect.left),
                right: Math.round(rect.right),
                containedBy: allowedScrollContainer(element),
            }));
        const scrollRegions = Array.from(
            document.querySelectorAll<HTMLElement>(
                '.workspace-scroll-region, .table-responsive-container',
            ),
        )
            .filter(visible)
            .map((element) => ({
                selector: selector(element),
                label: label(element),
                role: element.getAttribute('role'),
                ariaLabel: element.getAttribute('aria-label'),
                tabIndex: element.tabIndex,
                hasHorizontalContent:
                    element.scrollWidth > element.clientWidth + 1,
            }));
        const undersizedTargets =
            viewportWidth <= 768
                ? candidates
                      .filter((element) =>
                          element.matches(
                              'button, input:not([type="checkbox"]):not([type="radio"]), select, textarea, [role="tab"], [role="button"]',
                          ),
                      )
                      .map((element) => ({
                          element,
                          rect: element.getBoundingClientRect(),
                      }))
                      .filter(({ rect }) => rect.width < 44 || rect.height < 44)
                      .map(({ element, rect }) => ({
                          selector: selector(element),
                          label: label(element),
                          width: Math.round(rect.width),
                          height: Math.round(rect.height),
                      }))
                : [];

        return {
            documentWidth: document.documentElement.scrollWidth,
            bodyWidth: document.body.scrollWidth,
            viewportWidth,
            overflowing,
            scrollRegions,
            undersizedTargets,
        };
    });

    expect(
        metrics.documentWidth,
        `${surface.id}@${viewport.width}: ${JSON.stringify(metrics.overflowing)}`,
    ).toBeLessThanOrEqual(viewport.width + 50);
    expect(metrics.bodyWidth).toBeLessThanOrEqual(viewport.width + 50);
    expect(
        metrics.overflowing.filter((item) => item.containedBy === null),
    ).toEqual([]);
    expect(
        metrics.undersizedTargets,
        `${surface.id}@${viewport.width}: undersized interactive targets`,
    ).toEqual([]);

    for (const region of metrics.scrollRegions) {
        expect(region.role, region.selector).toBe('region');
        expect(region.ariaLabel, region.selector).toBeTruthy();
        expect(region.tabIndex, region.selector).toBe(0);
    }

    if (surface.id.includes('schedule')) {
        const scheduleRegion = page.locator(
            '.workspace-scroll-region[role="region"][aria-label*="schedule" i][tabindex="0"]',
        );
        await expect(scheduleRegion.first()).toBeVisible();
    }

    const navigation = page.locator('#workspace-navigation');
    const openTrigger = page.getByRole('button', { name: 'Open navigation' });

    if (viewport.width < 840) {
        await expect(openTrigger).toBeVisible();
        await expect(navigation).toBeHidden();
        await expect(navigation).toHaveCSS('position', 'fixed');
    } else {
        await expect(openTrigger).toBeHidden();
        await expect(navigation).toBeVisible();
        await expect(navigation).toHaveCSS('position', 'fixed');
        await expect(navigation).toHaveCSS('width', '232px');
    }

    // Page headers are a single wrapping row: the title stays whole and on
    // screen, and nothing beside it pushes it out at any width.
    const heading = page.getByRole('heading', { level: 1 }).first();
    await expect(heading).toBeVisible();
    const headingFit = await heading.evaluate((element) => {
        const rect = element.getBoundingClientRect();

        return {
            left: rect.left,
            right: rect.right,
            clipped: element.scrollWidth > element.clientWidth + 1,
        };
    });

    expect(
        headingFit.left,
        `${surface.id}@${viewport.width}: heading left edge`,
    ).toBeGreaterThanOrEqual(0);
    expect(
        headingFit.right,
        `${surface.id}@${viewport.width}: heading right edge`,
    ).toBeLessThanOrEqual(viewport.width + 1);
    expect(
        headingFit.clipped,
        `${surface.id}@${viewport.width}: heading clipped`,
    ).toBe(false);
}
