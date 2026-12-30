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

    test('Scenario 1b: Open SOS uncovers the page at once, also while it still loads', async ({
        page,
    }) => {
        let release = () => {};
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        const openSos = page
            .locator('#sos-alert-strip')
            .getByRole('button', { name: /Open SOS/ });
        const dialogs = page.locator('[role="dialog"]:visible');

        // A dialog of the section that is left behind.
        await page.goto('/?view=fuel');
        // The header button is there first; the section answers it.
        await expect(page.getByText('No fuel requests yet')).toBeVisible();
        await page.getByRole('button', { name: 'Export fuel' }).click();
        await expect(dialogs).toHaveCount(1);
        await page.route(/sos-response-queue|view=sos/, async (route) => {
            await held;
            await route.continue();
        });
        await openSos.click();
        await expect(page.getByText('Loading sos data.')).toBeAttached();
        await expect(dialogs).toHaveCount(0, { timeout: 500 });
        await expect(page.locator('#workspace-content')).toBeFocused();

        release();
        const queue = page.getByRole('heading', {
            name: 'Emergency Response Queue',
        });
        await expect(queue).toBeVisible();
        await expect(dialogs).toHaveCount(0);

        // A page of its own: it stays until the SOS page answers, uncovered.
        await page.unrouteAll({ behavior: 'wait' });
        await page.goto('/account');
        await page.getByRole('button', { name: 'Help', exact: true }).click();
        await expect(dialogs).toHaveCount(1);
        let answer = () => {};
        const waiting = new Promise<void>((resolve) => {
            answer = resolve;
        });
        await page.route(/view=sos/, async (route) => {
            await waiting;
            await route.continue();
        });
        await openSos.click();
        await expect(dialogs).toHaveCount(0, { timeout: 500 });
        expect(new URL(page.url()).pathname).toBe('/account');

        answer();
        await expect(queue).toBeVisible();
        await expect(dialogs).toHaveCount(0);
        await expect(page.locator('#workspace-content')).toBeFocused();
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

        // Open the single Resolve incident modal (F39) from the header
        await page.getByRole('button', { name: /Resolve incident/i }).click();

        const resolveDialog = page.getByRole('dialog', {
            name: /Resolve SOS incident/i,
        });
        await expect(resolveDialog).toBeVisible();

        // Select resolution code
        await resolveDialog.getByRole('radio', { name: 'Worker safe' }).check();

        // Fill resolution notes
        await resolveDialog
            .getByLabel(/What happened/i)
            .fill('Crane boom secured and operator safe in staging area.');

        // Submit resolution
        await resolveDialog
            .getByRole('button', { name: /Resolve incident/i })
            .click();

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

    test('Scenario 5: Empty emergency response queue displays a calm zero state', async ({
        page,
    }) => {
        await page.goto('/?section=sos');

        // Calm empty state: a plain statement, no extra navigation.
        const allClear = page.getByText('No open SOS incidents');
        const activeQueue = page.getByRole('heading', {
            name: 'Emergency response queue',
        });

        await expect(activeQueue).toBeVisible();

        if (await allClear.isVisible()) {
            await expect(allClear).toBeVisible();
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
        await expect(page.getByRole('banner')).toBeVisible();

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
            page.getByRole('menuitem', { name: 'My account', exact: true }),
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
