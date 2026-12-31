import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { signIn } from './browser-fixtures';

test('office users inspect people and assets and cannot review stale AI advice', async ({
    page,
}) => {
    const directory = resolve('.impeccable/review');
    mkdirSync(directory, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await signIn(page);
    const date = new Date();
    date.setDate(date.getDate() + 2);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    await page.goto(
        `/?view=dispatch&dispatch_date=${key}&dispatch_q=R6-BROWSER-006`,
    );
    // The detail panel opens only for a selected dispatch.
    await expect(
        page.getByRole('region', { name: 'Dispatch details' }),
    ).toHaveCount(0);
    await page
        .getByRole('region', { name: 'Dispatch list' })
        .getByRole('button', { name: /R6-BROWSER-006/ })
        .click({ timeout: 20_000 });
    const details = page.getByRole('region', { name: 'Dispatch details' });
    await expect(details).toBeVisible();
    // This fixture job has nothing saved yet; readiness shows what is missing and
    // offers Assign crew & equipment.
    await expect(
        details.getByText('Needs at least one field worker'),
    ).toBeVisible();
    await expect(
        details.getByRole('button', { name: 'Assign crew & equipment' }),
    ).toBeVisible();
    await details.getByRole('button', { name: 'Review →' }).click();
    const advisory = page.locator('#dispatch-ai-assistance');
    await expect(advisory).toBeVisible();
    await expect(advisory.getByText('Refresh before applying')).toBeVisible();
    await expect(
        advisory.getByRole('button', { name: 'Review details' }),
    ).toHaveCount(0);
    await expect(
        advisory.getByRole('button', { name: 'Refresh suggestions' }),
    ).toBeVisible();
    await page.screenshot({
        path: resolve(directory, 'dispatch-ai-desktop.png'),
        fullPage: true,
        animations: 'disabled',
    });
    expect(
        (
            await new AxeBuilder({ page })
                .include('#dispatch-ai-assistance')
                .analyze()
        ).violations,
    ).toEqual([]);

    // In v3, operators and fleet readiness live in Assign (M15) and Fleet (M05).
    await page.goto('/?view=assign');
    const operators = page.getByRole('region', { name: 'Operators' });
    // Blocked people are listed and opened first; picking someone else shows them.
    await expect(
        operators.getByRole('heading', { name: 'Browser Crane Operator' }),
    ).toBeVisible();
    await operators.getByRole('button', { name: /Alex Reyes/ }).click();
    await expect(
        operators.getByRole('heading', { name: 'Alex Reyes' }),
    ).toBeVisible();
    await page.screenshot({
        path: resolve(directory, 'dispatch-people-desktop.png'),
        fullPage: true,
        animations: 'disabled',
    });
    await page.setViewportSize({ width: 390, height: 844 });
    const sizes = await page.evaluate(() => ({
        width: window.innerWidth,
        scroll: document.documentElement.scrollWidth,
    }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.width + 1);
    await page.screenshot({
        path: resolve(directory, 'dispatch-resources-mobile.png'),
        fullPage: true,
        animations: 'disabled',
    });

    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto('/?view=assets');
    const fleetMain = page.locator('main');
    await expect(fleetMain.getByText('CRN-01').first()).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search assets' }).fill('TRK-01');
    await expect(fleetMain.getByText('TRK-01').first()).toBeVisible();
    await page.getByRole('searchbox', { name: 'Search assets' }).fill('CRN-01');
    await expect(fleetMain.getByText('CRN-01').first()).toBeVisible();
    await page.screenshot({
        path: resolve(directory, 'dispatch-assets-desktop.png'),
        fullPage: true,
        animations: 'disabled',
    });
});
