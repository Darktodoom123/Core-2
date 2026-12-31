import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page, Route } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

/** The check runs every 15 s; leave it room on a slow server. */
const NEXT_CHECK_MS = 40_000;
const FAILURES = [500, 429, 403, 404, 'no connection'] as const;

function scenario(action: 'sos' | 'sos-clear', ...rest: string[]) {
    const root = resolve(import.meta.dirname, '../..');
    const database =
        process.env.CORE2_E2E_DB_DATABASE ??
        resolve(
            root,
            'storage/framework/testing',
            process.env.BROWSER_DATABASE_NAME ?? 'browser.sqlite',
        );

    execFileSync(
        'php',
        [resolve(import.meta.dirname, 'scenario-trigger.php'), action, ...rest],
        { env: { ...process.env, CORE2_E2E_DB_DATABASE: database } },
    );
}

/** Fails the SOS check alone (on workspace pages it is part of their refresh). */
async function failSosChecks(page: Page) {
    const state = {
        failure: null as (typeof FAILURES)[number] | null,
        hits: 0,
    };

    await page.route('**/*', async (route: Route) => {
        const asked = route.request().headers()['x-inertia-partial-data'] ?? '';

        if (
            state.failure === null ||
            !/sos_strip|activeSosIncidents/.test(asked)
        ) {
            return route.fallback();
        }

        state.hits += 1;

        return state.failure === 'no connection'
            ? route.abort('internetdisconnected')
            : route.fulfill({
                  status: state.failure,
                  contentType: 'text/html',
                  body: '<h1>Something went wrong</h1>',
              });
    });

    return state;
}

/** A tab that is shown again checks at once, which spares the 15 s wait. */
async function failedCheck(
    page: Page,
    state: Awaited<ReturnType<typeof failSosChecks>>,
    failure: (typeof FAILURES)[number],
) {
    state.failure = failure;
    const before = state.hits;
    await page.evaluate(() =>
        document.dispatchEvent(new Event('visibilitychange')),
    );
    await expect
        .poll(() => state.hits, { timeout: NEXT_CHECK_MS })
        .toBeGreaterThan(before);
}

/** Neither in the page nor in the frame Inertia can lay over it. */
async function expectNoErrorOverPage(page: Page) {
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);
}

test.describe('A failing SOS check', () => {
    test.beforeEach(async ({ page }) => {
        test.setTimeout(300_000);
        scenario('sos-clear');
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);
    });
    test.afterEach(() => scenario('sos-clear'));

    test('leaves a job page and its unsaved text alone, and shows the SOS once it works again', async ({
        page,
    }) => {
        const url = `/operations/dispatch-jobs/${browserFixtures().job_id}`;
        const strip = page.locator('#sos-alert-strip');
        const note = page.getByRole('dialog').getByLabel(/Additional note/i);
        const typed = 'Client called, wait for their answer';

        await page.goto(url);
        await expect(strip.getByRole('button')).toHaveCount(0);
        await page
            .getByRole('button', { name: 'More dispatch actions' })
            .click();
        await page.getByRole('menuitem', { name: 'Cancel dispatch…' }).click();
        await note.fill(typed);

        const checks = await failSosChecks(page);

        for (const failure of FAILURES) {
            await failedCheck(page, checks, failure);
            await expect(note, String(failure)).toHaveValue(typed);
            await expectNoErrorOverPage(page);
            expect(new URL(page.url()).pathname).toBe(url);
        }

        scenario('sos', 'browser.operator');
        checks.failure = null;
        await expect(strip.getByRole('button').first()).toBeVisible({
            timeout: NEXT_CHECK_MS,
        });
        await expect(note).toHaveValue(typed);

        scenario('sos', 'browser.operator');
        await expect(strip.getByText(/pressed again/i).first()).toBeVisible({
            timeout: NEXT_CHECK_MS,
        });
        await expect(note).toHaveValue(typed);
    });

    test('leaves Today alone, and shows the SOS once it works again', async ({
        page,
    }) => {
        const strip = page.locator('#sos-alert-strip');
        const heading = page.getByRole('heading', { level: 1 });

        await page.goto('/');
        const title = (await heading.first().textContent()) ?? '';
        const checks = await failSosChecks(page);

        for (const failure of FAILURES) {
            await failedCheck(page, checks, failure);
            await expect(heading.first(), String(failure)).toHaveText(title);
            await expectNoErrorOverPage(page);
        }

        scenario('sos', 'browser.operator');
        checks.failure = null;
        await expect(strip.getByRole('button').first()).toBeVisible({
            timeout: NEXT_CHECK_MS,
        });
    });
});
