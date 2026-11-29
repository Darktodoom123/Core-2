import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

test.describe('UI-6 WCAG 2.2 AA Accessibility & Responsive Hardening', () => {
    test('unauthenticated operations access redirects to an accessible sign-in form', async ({
        page,
    }) => {
        await page.goto('/');
        await expect(page).toHaveURL(/\/login$/);
        await expect(
            page.getByRole('heading', { name: 'Sign in' }),
        ).toBeVisible();
        await expect(page.getByLabel('Username')).toBeFocused();
        await expect(
            page.getByRole('button', { name: 'Sign in' }),
        ).toBeEnabled();
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
    });

    test('password visibility control exposes and hides the password value', async ({
        page,
    }) => {
        await page.goto('/login');

        const password = page.getByRole('textbox', { name: 'Password' });

        await expect(password).toHaveAttribute('type', 'password');
        await password.fill('preview-secret');
        await page.getByRole('button', { name: 'Show password' }).click();
        await expect(password).toHaveAttribute('type', 'text');
        await expect(
            page.getByRole('button', { name: 'Hide password' }),
        ).toBeVisible();

        await page.getByRole('button', { name: 'Hide password' }).click();
        await expect(password).toHaveAttribute('type', 'password');
    });

    test('forgot password page passes axe accessibility audit and WCAG 2.2 AA contrast', async ({
        page,
    }) => {
        await page.goto('/forgot-password');
        await expect(
            page.getByRole('heading', { name: 'Reset your password' }),
        ).toBeVisible();
        await expect(page.getByLabel('Email')).toBeFocused();
        await expect(
            page.getByRole('button', { name: 'Send reset link' }),
        ).toBeEnabled();
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
    });

    test('mobile viewport 320px: sign-in form wraps cleanly with no horizontal overflow and zero axe violations', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/login');
        await expect(
            page.getByRole('heading', { name: 'Sign in' }),
        ).toBeVisible();
        const hasHorizontalScroll = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(hasHorizontalScroll).toBe(false);
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
    });

    test('mobile viewport 390px: sign-in form wraps cleanly and passes WCAG 2.2 AA', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto('/login');
        await expect(
            page.getByRole('heading', { name: 'Sign in' }),
        ).toBeVisible();
        const hasHorizontalScroll = await page.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth,
        );
        expect(hasHorizontalScroll).toBe(false);
        const results = await new AxeBuilder({ page }).analyze();
        expect(results.violations).toEqual([]);
    });

    test('authenticated operations workspace passes axe accessibility audit', async ({
        page,
    }) => {
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto('/');
        await expect(page.locator('#workspace-navigation')).toBeVisible();
        await expect(page.locator('#workspace-content')).toBeVisible();
        const results = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(results.violations).toEqual([]);
    });

    test('authenticated dispatch detail workspace passes axe accessibility audit', async ({
        page,
    }) => {
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);
        await page.goto('/operations/dispatch-jobs/' + fixtures.job_id);
        await expect(
            page.getByRole('region', { name: 'Readiness checks' }),
        ).toBeVisible();
        const overviewResults = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(overviewResults.violations).toEqual([]);

        await page
            .getByRole('button', { name: 'Assign crew & equipment' })
            .click();
        await expect(
            page.getByRole('region', { name: 'Assignment summary' }),
        ).toBeVisible();
        const results = await new AxeBuilder({ page })
            .disableRules(['color-contrast'])
            .analyze();
        expect(results.violations).toEqual([]);
    });

    test('dark mode keeps the workspace shell, emergency banner and tracking strip readable', async ({
        page,
    }) => {
        await page.addInitScript(() =>
            window.localStorage.setItem('core2-theme-preference', 'dark'),
        );
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);

        // Check dark-mode contrast on Fuel (full shell + active SOS banner) and
        // Live Tracking (where the tracking outage strip renders in v3).
        for (const width of [1366, 390]) {
            await page.setViewportSize({ width, height: 844 });
            await page.goto('/?view=fuel');
            await expect(page.locator('html')).toHaveClass(/dark/);
            await expect(
                page.getByRole('button', { name: /^SOS:.*Open SOS incident/ }),
            ).toBeVisible();
            const fuelResults = await new AxeBuilder({ page })
                .withRules(['color-contrast'])
                .analyze();
            expect(
                fuelResults.violations,
                `dark fuel contrast at ${width}px`,
            ).toEqual([]);

            await page.goto('/?view=assets&asset_view=map');
            await expect(page.locator('html')).toHaveClass(/dark/);
            await expect(
                page.getByRole('status').filter({ hasText: 'Live tracking' }),
            ).toBeVisible();
            const trackingResults = await new AxeBuilder({ page })
                .withRules(['color-contrast'])
                .analyze();
            expect(
                trackingResults.violations,
                `dark tracking contrast at ${width}px`,
            ).toEqual([]);
        }
    });

    test('assign tabs and scoped fleet/equipment views pass responsive (360x800 & 1280x800) and WCAG 2.2 AA Axe checks', async ({
        page,
    }) => {
        test.setTimeout(120_000);
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);

        const viewports = [
            { width: 360, height: 800 },
            { width: 1280, height: 800 },
        ] as const;

        for (const viewport of viewports) {
            await page.setViewportSize(viewport);

            // 1. Assign: Operators tab (v3 M15)
            await page.goto('/?view=assign');
            const peopleTab = page.getByRole('tab', {
                name: 'Operators',
            });
            await expect(peopleTab).toBeVisible({ timeout: 20_000 });
            await expect(peopleTab).toHaveAttribute('aria-selected', 'true');
            expect(
                await page.evaluate(
                    () =>
                        document.documentElement.scrollWidth -
                        window.innerWidth,
                ),
                `assign people overflow at ${viewport.width}px`,
            ).toBeLessThanOrEqual(0);
            const assignPeopleAxe = await new AxeBuilder({ page })
                .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
                .analyze();
            expect(
                assignPeopleAxe.violations,
                `assign people axe at ${viewport.width}px`,
            ).toEqual([]);

            // 2. Assign: Coverage plans tab
            const coverageTab = page.getByRole('tab', {
                name: 'Coverage plans',
            });
            await coverageTab.click();
            await expect(coverageTab).toHaveAttribute('aria-selected', 'true');
            await expect(page).toHaveURL(/assign_tab=coverage/);
            expect(
                await page.evaluate(
                    () =>
                        document.documentElement.scrollWidth -
                        window.innerWidth,
                ),
                `assign coverage overflow at ${viewport.width}px`,
            ).toBeLessThanOrEqual(0);
            const assignCoverageAxe = await new AxeBuilder({ page })
                .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
                .analyze();
            expect(
                assignCoverageAxe.violations,
                `assign coverage axe at ${viewport.width}px`,
            ).toEqual([]);

            // 3. Fleet scope (trucks & support vehicles)
            await page.goto('/?view=assets&asset_scope=fleet');
            await expect(
                page.getByRole('region', { name: 'assets section loading' }),
            ).toBeHidden({ timeout: 20_000 });
            await expect(
                page.getByRole('list', { name: 'Fleet assets' }),
            ).toBeVisible();
            expect(
                await page.evaluate(
                    () =>
                        document.documentElement.scrollWidth -
                        window.innerWidth,
                ),
                `fleet scope overflow at ${viewport.width}px`,
            ).toBeLessThanOrEqual(0);
            const fleetAxe = await new AxeBuilder({ page })
                .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
                .analyze();
            expect(
                fleetAxe.violations,
                `fleet scope axe at ${viewport.width}px`,
            ).toEqual([]);

            // 4. Equipment scope (cranes & lifting equipment)
            await page.goto('/?view=assets&asset_scope=equipment');
            await expect(
                page.getByRole('region', { name: 'assets section loading' }),
            ).toBeHidden({ timeout: 20_000 });
            await expect(
                page.getByRole('list', { name: 'Fleet assets' }),
            ).toBeVisible();
            expect(
                await page.evaluate(
                    () =>
                        document.documentElement.scrollWidth -
                        window.innerWidth,
                ),
                `equipment scope overflow at ${viewport.width}px`,
            ).toBeLessThanOrEqual(0);
            const equipmentAxe = await new AxeBuilder({ page })
                .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
                .analyze();
            expect(
                equipmentAxe.violations,
                `equipment scope axe at ${viewport.width}px`,
            ).toEqual([]);
        }
    });
});
