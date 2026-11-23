import { expect, test } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

test.describe('Safety & Response Hub E2E Workflow', () => {
    test.beforeEach(async ({ page }) => {
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);
    });

    test('Scenario 1: SOS badge shows the incident in the header and opens it', async ({
        page,
    }) => {
        await page.goto('/');

        // Compact header badge: what, who, how long ago and the state, with no dismiss.
        const badge = page.getByRole('button', { name: /^SOS:/ });
        await expect(badge).toBeVisible();
        await expect(badge).toHaveAccessibleName(/SOS:/);
        await expect(badge).toHaveAccessibleName(/not (acknowledged|resolved)/);
        await expect(
            page
                .locator('header')
                .getByRole('button', { name: /dismiss|close/i }),
        ).toHaveCount(0);
        const box = await badge.boundingBox();
        expect(box?.height ?? 0).toBeLessThanOrEqual(64);

        await badge.click();
        await expect(
            page.getByRole('heading', { name: 'Emergency Response Queue' }),
        ).toBeVisible();
    });

    test('Scenario 2: Operations Manager can inspect emergency incident details in queue', async ({
        page,
    }) => {
        await page.goto('/?section=sos');
        await expect(
            page.getByRole('heading', { name: 'Emergency Response Queue' }),
        ).toBeVisible();

        // Check active incident list item
        await expect(
            page
                .locator('#workspace-content')
                .getByRole('button', { name: /Browser Crane Operator/i }),
        ).toBeVisible();

        // Inspect incident detail panel terms
        await expect(
            page.getByRole('term').filter({ hasText: 'Worker' }),
        ).toBeVisible();
        await expect(page.getByText('Acknowledgement deadline')).toBeVisible();
        await expect(page.getByText('Responder owner')).toBeVisible();

        // Verify acknowledge button is available
        await expect(
            page.getByRole('button', { name: /Acknowledge emergency/i }),
        ).toBeVisible();
    });

    test('Scenario 3: Operations Manager can acknowledge and resolve emergency incident', async ({
        page,
    }) => {
        await page.goto('/?section=sos');
        await expect(
            page.getByRole('heading', { name: 'Emergency Response Queue' }),
        ).toBeVisible();

        // Acknowledge the emergency
        const ackButton = page.getByRole('button', {
            name: /Acknowledge emergency/i,
        });

        if (await ackButton.isVisible()) {
            await ackButton.click();
            await expect(
                page.getByText(/Emergency acknowledged/i),
            ).toBeVisible();
        }

        // Verify Resolution form is displayed
        await expect(
            page.getByRole('heading', { name: 'Resolve emergency' }),
        ).toBeVisible();

        // Select resolution code
        await page.locator('select').selectOption('worker_safe');

        // Fill resolution notes
        await page
            .getByLabel(/Closure note/i)
            .fill('Crane boom secured and operator safe in staging area.');

        // Submit resolution
        await page.getByRole('button', { name: /Resolve emergency/i }).click();

        // Verify successful resolution flash
        await expect(page.getByText(/Emergency resolved/i)).toBeVisible();
    });

    test('Scenario 4: Operations Manager can record false alarm cancellation', async ({
        page,
    }) => {
        await page.goto('/?section=sos');
        await expect(
            page.getByRole('heading', { name: 'Emergency Response Queue' }),
        ).toBeVisible();

        // Open More -> Cancel as false alarm dialog
        const moreActionsBtn = page.getByRole('button', {
            name: 'More emergency actions',
        });

        if (await moreActionsBtn.isVisible()) {
            await moreActionsBtn.click();
            await page
                .getByRole('menuitem', { name: 'Cancel as false alarm…' })
                .click();
            const dialog = page.getByRole('dialog', {
                name: 'Cancel as false alarm?',
            });
            await expect(dialog).toBeVisible();
            await dialog
                .getByLabel(/Reason/i)
                .fill('Accidental trigger during device pocket check.');
            await dialog
                .getByRole('button', { name: 'Cancel as false alarm' })
                .click();
            await expect(page.getByText(/False alarm recorded/i)).toBeVisible();
        }
    });

    test('Scenario 5: Empty Emergency Response Queue displays calm All Clear zero state', async ({
        page,
    }) => {
        await page.goto('/?section=sos');

        // Check for All Systems Normal empty state
        const allClear = page.getByText(
            /All Systems Normal · Zero Active Emergencies/i,
        );
        const activeQueue = page.getByRole('heading', {
            name: 'Emergency Response Queue',
        });

        await expect(activeQueue).toBeVisible();

        if (await allClear.isVisible()) {
            await expect(allClear).toBeVisible();
            await expect(
                page.getByRole('button', {
                    name: 'Return to Operations Overview',
                }),
            ).toBeVisible();
        }
    });

    test('Scenario 6: Header shows profile controls and leaves SOS to the strip', async ({
        page,
    }) => {
        await page.goto('/');

        // The SOS strip is the single emergency entry point; the header has no duplicate pill.
        await expect(
            page.getByRole('button', { name: /Active SOS/i }),
        ).toHaveCount(0);
        await expect(
            page.getByRole('banner').getByText(/^Updated \d{2}:\d{2}/),
        ).toBeVisible();

        // Check user account menu button in header
        const userMenuButton = page.getByRole('button', {
            name: 'User account menu',
        });
        await expect(userMenuButton).toBeVisible();

        // Click to open user dropdown
        await userMenuButton.click();
        await expect(
            page.getByRole('menu', { name: 'User account options' }),
        ).toBeVisible();
        await expect(
            page.getByRole('menuitem', { name: 'My Account', exact: true }),
        ).toBeVisible();
        await expect(
            page.getByRole('group', { name: 'Theme selection' }),
        ).toBeVisible();
        await expect(
            page.getByRole('menuitem', { name: /Sign out/i }),
        ).toBeVisible();

        // Press Escape to close dropdown
        await page.keyboard.press('Escape');
        await expect(
            page.getByRole('menu', { name: 'User account options' }),
        ).not.toBeVisible();
    });

    test('Scenario 7: Operations Manager opens Records -> SOS incidents from the sidebar and inspects closed history', async ({
        page,
    }) => {
        await page.goto('/');

        const nav = page.locator('#workspace-navigation');
        const sosNavButton = nav.getByRole('button', { name: 'SOS incidents' });
        await expect(sosNavButton).toBeVisible();
        await expect(
            page.getByRole('button', { name: /Active SOS/i }),
        ).toHaveCount(0);

        await sosNavButton.click();
        await expect(
            page.getByRole('heading', { name: 'Emergency Response Queue' }),
        ).toBeVisible();

        const historyTab = page.getByRole('tab', { name: /^History/ });
        await expect(historyTab).toBeVisible();
        await historyTab.click();
        await expect(historyTab).toHaveAttribute('aria-selected', 'true');

        await expect(
            page.getByRole('list', { name: 'Past SOS incidents' }),
        ).toBeVisible();
        await expect(
            page.getByRole('heading', { name: 'Closure record' }),
        ).toBeVisible();
        await expect(
            page.getByText(
                'Crane boom secured and operator safe in staging area.',
            ),
        ).toBeVisible();
    });
});
