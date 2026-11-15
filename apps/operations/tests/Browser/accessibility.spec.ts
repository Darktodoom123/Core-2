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
            page.getByRole('heading', { name: 'Welcome back.' }),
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
            page.getByRole('heading', { name: 'Welcome back.' }),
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
            page.getByRole('heading', { name: 'Welcome back.' }),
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

        // Fuel shows the full shell, the fixture's active SOS and the tracking
        // outage strip, with section content that already passes on its own.
        for (const width of [1366, 390]) {
            await page.setViewportSize({ width, height: 844 });
            await page.goto('/?view=fuel');
            await expect(page.locator('html')).toHaveClass(/dark/);
            await expect(
                page.getByRole('button', { name: /^SOS:.*Open incident/ }),
            ).toBeVisible();
            await expect(
                page.getByRole('status').filter({ hasText: 'Live tracking' }),
            ).toBeVisible();
            const results = await new AxeBuilder({ page })
                .withRules(['color-contrast'])
                .analyze();
            expect(results.violations, `dark contrast at ${width}px`).toEqual(
                [],
            );
        }
    });
});
