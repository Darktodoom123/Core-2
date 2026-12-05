import { expect, test } from '@playwright/test';

test.describe('Core 2 login responsive and keyboard behavior', () => {
    test('desktop login remains centered inside the viewport without vertical overflow', async ({
        page,
    }) => {
        for (const viewport of [
            { width: 1440, height: 900 },
            { width: 1920, height: 1080 },
        ]) {
            await page.setViewportSize(viewport);
            await page.goto('/login');

            const bounds = await page.evaluate(() => {
                const main = document.querySelector('main');
                const columns = main?.firstElementChild;
                const loginPanel = main?.querySelector(
                    'section[aria-labelledby="auth-title"]',
                );
                const formContainer = loginPanel?.firstElementChild;
                const formRect = formContainer?.getBoundingClientRect();

                return {
                    viewportWidth: window.innerWidth,
                    viewportHeight: window.innerHeight,
                    documentWidth: document.documentElement.scrollWidth,
                    documentHeight: document.documentElement.scrollHeight,
                    gridWidth: columns?.getBoundingClientRect().width ?? 0,
                    loginPanelWidth:
                        loginPanel?.getBoundingClientRect().width ?? 0,
                    formTop: formRect?.top ?? 0,
                    formBottom: formRect?.bottom ?? 0,
                };
            });

            expect(bounds.documentWidth).toBeLessThanOrEqual(
                bounds.viewportWidth,
            );
            expect(bounds.documentHeight).toBeLessThanOrEqual(
                bounds.viewportHeight,
            );
            expect(bounds.gridWidth).toBeLessThanOrEqual(bounds.viewportWidth);
            expect(bounds.loginPanelWidth).toBeGreaterThanOrEqual(352);
            expect(bounds.formTop).toBeGreaterThan(0);
            expect(bounds.formBottom).toBeLessThan(bounds.viewportHeight);
            expect(
                Math.abs(
                    bounds.formTop -
                        (bounds.viewportHeight - bounds.formBottom),
                ),
            ).toBeLessThanOrEqual(4);
            await expect(
                page.getByRole('heading', { name: 'Sign in' }),
            ).toBeVisible();
            await expect(
                page.getByRole('button', { name: 'Sign in' }),
            ).toBeVisible();
        }
    });

    test('a 200% desktop zoom viewport reflows without horizontal overflow', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 720, height: 450 });
        await page.addInitScript(() => {
            Object.defineProperty(window, 'outerWidth', {
                configurable: true,
                get: () => 1440,
            });
        });
        await page.goto('/login');

        const bounds = await page.evaluate(() => ({
            viewportWidth: window.innerWidth,
            outerWidth: window.outerWidth,
            documentWidth: document.documentElement.scrollWidth,
            gridWidth:
                document.querySelector('main > div')?.getBoundingClientRect()
                    .width ?? 0,
        }));

        expect(bounds.outerWidth / bounds.viewportWidth).toBe(2);
        expect(bounds.documentWidth).toBeLessThanOrEqual(bounds.viewportWidth);
        expect(bounds.gridWidth).toBeLessThanOrEqual(bounds.viewportWidth);
        await expect(page.getByLabel('Username')).toBeVisible();
        await expect(
            page.getByRole('button', { name: 'Sign in' }),
        ).toBeVisible();
    });

    test('keyboard focus follows the form order and stays visible', async ({
        page,
    }) => {
        await page.goto('/login');

        await expect(page.getByLabel('Username')).toBeFocused();
        const expectedFocusOrder = [
            page.getByRole('link', { name: 'Forgot?' }),
            page.getByRole('textbox', { name: 'Password' }),
            page.getByRole('button', { name: 'Show password' }),
            page.getByRole('button', { name: 'Sign in' }),
        ];

        for (const control of expectedFocusOrder) {
            await page.keyboard.press('Tab');
            await expect(control).toBeFocused();

            const hasVisibleKeyboardFocus = await page.evaluate(() => {
                const active = document.activeElement;

                return Boolean(
                    active &&
                    active.matches(':focus-visible') &&
                    getComputedStyle(active).outlineStyle !== 'none',
                );
            });

            expect(hasVisibleKeyboardFocus).toBe(true);
        }
    });

    test('login uses the built Vite assets served by the browser fixture', async ({
        page,
    }) => {
        const response = await page.goto('/login');

        expect(response?.ok()).toBe(true);

        const assets = await page
            .locator('script[src], link[rel~="stylesheet"][href]')
            .evaluateAll((elements) =>
                elements.map(
                    (element) =>
                        new URL(
                            element instanceof HTMLScriptElement
                                ? element.src
                                : (element as HTMLLinkElement).href,
                            window.location.href,
                        ).pathname,
                ),
            );

        const viteAssets = assets.filter(
            (asset) => asset !== '/js/theme-init.js',
        );

        expect(assets).toContain('/js/theme-init.js');
        expect(viteAssets.length).toBeGreaterThan(0);
        expect(
            viteAssets.every((asset) => asset.startsWith('/build/assets/')),
        ).toBe(true);
    });
});
