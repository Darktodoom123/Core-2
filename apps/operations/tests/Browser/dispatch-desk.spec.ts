import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

const reviewDirectory = resolve('.impeccable/review');
mkdirSync(reviewDirectory, { recursive: true });

test('dispatcher opens the office desk, also from an old classic link', async ({
    page,
}) => {
    const fixtures = browserFixtures();
    await signIn(page, fixtures.users.dispatcher);
    await page.goto('/?view=dispatch');
    await expect(
        page.getByRole('heading', { name: 'Dispatch desk', exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole('navigation', { name: 'Dispatch work views' }),
    ).toBeVisible();

    await page.goto('/?view=dispatch&dispatch_workspace=classic');
    await expect(
        page.getByRole('heading', { name: 'Dispatch desk', exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole('navigation', { name: 'Dispatch work views' }),
    ).toBeVisible();
});

test('office dispatch desk preserves schedule context and separates operational views', async ({
    page,
}) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page);
    await page.goto('/?view=dispatch');
    const views = page.getByRole('navigation', { name: 'Dispatch work views' });
    await expect(
        views.getByRole('button', { name: /^Schedule/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(views.getByRole('button')).toHaveCount(4);

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const date = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, '0')}-${String(tomorrow.getDate()).padStart(2, '0')}`;
    await page.getByLabel('Selected schedule date').fill(date);
    await page.getByLabel('Search dispatches').fill('R6-BROWSER-001');
    await page
        .getByRole('region', { name: 'Dispatch list' })
        .getByRole('button', { name: /R6-BROWSER-001/ })
        .click();
    const details = page.getByRole('region', { name: 'Dispatch details' });
    const assignAction = details.getByRole('button', {
        name: 'Assign crew & equipment',
        exact: true,
    });
    await expect(assignAction).toBeVisible();
    await assignAction.click();
    await expect(page).toHaveURL(/\/operations\/dispatch-jobs\/\d+/);
    const target = new URL(page.url());
    const returnTo = new URL(
        target.searchParams.get('return_to')!,
        'http://localhost',
    );
    expect(returnTo.searchParams.get('dispatch_date')).toBe(date);
    expect(returnTo.searchParams.get('dispatch_q')).toBe('R6-BROWSER-001');
    expect(returnTo.searchParams.get('dispatch_job')).toBe(
        String(browserFixtures().job_id),
    );
    await expect(
        page.getByRole('heading', {
            level: 1,
            name: 'Assign crew & equipment',
        }),
    ).toBeVisible();
    await expect(
        page
            .getByRole('navigation', { name: 'Breadcrumb' })
            .getByRole('link', { name: 'R6-BROWSER-001', exact: true }),
    ).toBeVisible();
    await expect(
        page.getByRole('heading', { name: 'People', exact: true }),
    ).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({
        path: resolve(reviewDirectory, 'dispatch-preparation-desktop.png'),
        fullPage: true,
        animations: 'disabled',
    });
    await page
        .locator('input[type="checkbox"]:enabled[aria-describedby]')
        .first()
        .check();
    await page
        .getByRole('region', { name: 'Assignment summary' })
        .getByRole('button', { name: 'Save assignment' })
        .click();
    await expect(
        page.getByText(/Resources were assigned to|Assignments were updated/i),
    ).toBeVisible();
    await page
        .getByRole('navigation', { name: 'Breadcrumb' })
        .getByRole('link', { name: 'Dispatch' })
        .click();
    await expect(page.getByLabel('Search dispatches')).toHaveValue(
        'R6-BROWSER-001',
    );
    await expect(page.getByLabel('Selected schedule date')).toHaveValue(date);

    const directory = resolve('.impeccable/review');
    mkdirSync(directory, { recursive: true });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({
        path: resolve(directory, 'dispatch-desk-desktop.png'),
        fullPage: true,
        animations: 'disabled',
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
        page.getByRole('heading', { name: 'Dispatch desk', exact: true }),
    ).toBeVisible();
    const overflow = await page
        .getByRole('navigation', { name: 'Dispatch work views' })
        .evaluate(
            (element) =>
                element.closest('.workspace-width-contained')!.scrollWidth >
                element.closest('.workspace-width-contained')!.clientWidth + 1,
        );
    expect(overflow, 'dispatch content fits the phone viewport').toBe(false);
    await page.screenshot({
        path: resolve(directory, 'dispatch-desk-mobile.png'),
        fullPage: true,
        animations: 'disabled',
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.screenshot({
        path: resolve(directory, 'dispatch-desk-user-1280.png'),
        fullPage: true,
        animations: 'disabled',
    });
    await page.setViewportSize({ width: 1440, height: 1000 });

    await page
        .getByRole('button', { name: 'Clear filters', exact: true })
        .click();
    // List, Day, Week and Month share one control in v2/v3.
    const periods = page.getByRole('group', { name: 'Schedule display' });

    for (const period of ['Week', 'Month', 'Day', 'List']) {
        const button = periods.getByRole('button', {
            name: period,
            exact: true,
        });
        await button.click();
        await expect(button).toHaveAttribute('aria-pressed', 'true');
    }

    await views.getByRole('button', { name: /^In progress/ }).click();
    await expect(
        page
            .getByRole('region', { name: 'Dispatch list' })
            .getByText('R6-BROWSER-002'),
    ).toBeVisible();
    await views.getByRole('button', { name: /^History/ }).click();
    await expect(
        views.getByRole('button', { name: /^History/ }),
    ).toHaveAttribute('aria-pressed', 'true');
    await views.getByRole('button', { name: /^Incoming/ }).click();
    await expect(
        page.getByRole('heading', { name: 'Incoming work', exact: true }),
    ).toBeVisible();
    const accessibility = await new AxeBuilder({ page })
        .include('.workspace-width-contained')
        .analyze();
    expect(accessibility.violations).toEqual([]);
    expect(errors).toEqual([]);
});

test('legacy coverage links open operational coverage and restore the selected shift context', async ({
    page,
}) => {
    test.setTimeout(120_000);

    await signIn(page);
    await page.goto('/?view=dispatch&dispatch_tab=project-plans');
    await expect(
        page.getByRole('heading', { name: 'Resource coverage', exact: true }),
    ).toBeVisible();
    await page.screenshot({
        path: resolve(
            reviewDirectory,
            'dispatch-resource-coverage-desktop.png',
        ),
        fullPage: true,
        animations: 'disabled',
    });
    await expect(
        page.getByRole('button', { name: 'New project plan', exact: true }),
    ).toHaveCount(0);
    await page
        .getByRole('button', { name: /Bridge lifting operations/ })
        .first()
        .click();
    const panel = page.getByRole('dialog');
    await expect(
        panel.getByText('Shift coverage', { exact: true }),
    ).toBeVisible();
    // The manager confirmed the seeded baseline; no second approver exists.
    await expect(panel.getByText('Confirmed', { exact: true })).toBeVisible();
    await expect(panel.getByText(/approv/i)).toHaveCount(0);
    const open = panel
        .getByRole('link', { name: 'Open dispatch', exact: true })
        .first();
    await expect(open).toBeVisible();
    const href = new URL(
        (await open.getAttribute('href'))!,
        'http://localhost',
    );
    const returnTo = href.searchParams.get('return_to')!;
    const coverageDate = await panel
        .getByLabel('Crew week starts')
        .inputValue();
    expect(
        new URL(returnTo, 'http://localhost').searchParams.get('phase'),
    ).toBeTruthy();
    await open.click();
    await expect(
        page.getByRole('link', {
            name: 'Return to resource coverage',
            exact: true,
        }),
    ).toBeVisible();
    await expect(page.locator('main').getByText(/approv/i)).toHaveCount(0);
    await page
        .getByRole('link', { name: 'Return to resource coverage', exact: true })
        .click();
    await expect(
        page.getByRole('dialog').getByText('Shift coverage', { exact: true }),
    ).toBeVisible();

    // A shift opened from the ordinary desk still needs a distinct coverage route.
    const jobId = href.pathname.split('/').at(-1)!;
    await page.goto(
        `/?view=dispatch&dispatch_view=schedule&dispatch_mode=list&dispatch_date=${coverageDate}&dispatch_job=${jobId}`,
    );
    const deskDetails = page.getByRole('region', { name: 'Dispatch details' });
    await expect(deskDetails).toBeVisible();
    await deskDetails
        .getByRole('button', { name: /^More actions for/ })
        .click();
    await page
        .getByRole('menuitem', { name: 'Open dispatch', exact: true })
        .click();
    const coverageLink = page
        .getByRole('link', {
            name: 'Return to resource coverage',
            exact: true,
        })
        .first();
    const coverageTarget = new URL(
        (await coverageLink.getAttribute('href'))!,
        'http://localhost',
    );
    expect(coverageTarget.searchParams.get('view')).toBe('assign');
    expect(coverageTarget.searchParams.get('assign_tab')).toBe('coverage');
    await coverageLink.click();
    await expect(
        page.getByRole('dialog').getByText('Shift coverage', { exact: true }),
    ).toBeVisible();
});

test('operators are refused at web sign-in and pointed to the field app', async ({
    page,
}) => {
    const fixtures = browserFixtures();
    await page.goto('/login');
    await page.getByLabel('Username').fill(fixtures.users.operator!);
    await page
        .getByRole('textbox', { name: 'Password' })
        .fill(fixtures.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/login$/);
    await expect(
        page.getByText(/Operators sign in with the Core 2 field app/),
    ).toBeVisible();
});
