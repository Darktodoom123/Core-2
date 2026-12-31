import { expect, test } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

test('field tracking keeps filters usable across Map and List at 320px', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 740 });
    const fixtures = browserFixtures();
    await signIn(page, fixtures.users.manager, fixtures.password);

    // In v3, Today's Readiness card links to Fleet, and Map opens Live tracking.
    await page.getByRole('button', { name: 'Fleet →', exact: true }).click();
    await expect(page).toHaveURL(/view=assets/);
    await page
        .getByRole('group', { name: 'Fleet view' })
        .getByRole('button', { name: 'Map', exact: true })
        .click();
    await expect(page).toHaveURL(/asset_view=map/);

    const mapContainer = page.getByTestId('live-tracking-map');
    await expect(mapContainer).toBeVisible();

    const mapSearch = page.getByRole('searchbox', {
        name: 'Search fleet map',
    });
    await mapSearch.fill('unit-that-does-not-exist');
    await expect(mapSearch).toHaveValue('unit-that-does-not-exist');

    await page
        .getByRole('group', { name: 'Fleet map view' })
        .getByRole('button', { name: 'Units', exact: true })
        .click();
    await expect(mapSearch).toHaveValue('unit-that-does-not-exist');
    await expect(
        page.getByText(/No locations match “unit-that-does-not-exist”/),
    ).toBeVisible();

    await page
        .getByRole('group', { name: 'Fleet view' })
        .getByRole('button', { name: 'List', exact: true })
        .click();
    const listSearch = page.getByRole('searchbox', { name: 'Search assets' });
    await expect(listSearch).toBeVisible();
    await listSearch.fill('unit-that-does-not-exist');
    await expect(listSearch).toHaveValue('unit-that-does-not-exist');

    const assetFilter = page.getByRole('button', {
        name: /^Filter assets/,
    });
    await assetFilter.click();
    const menu = page.getByRole('group', { name: 'Fleet filters' });
    await expect(menu).toBeVisible();
    const menuBounds = await menu.boundingBox();
    expect(menuBounds).not.toBeNull();

    if (!menuBounds) {
        throw new Error('The asset filter menu has no visible bounds.');
    }

    expect(menuBounds.x).toBeGreaterThanOrEqual(0);
    expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(321);
    await page.keyboard.press('Escape');
    await expect(assetFilter).toBeFocused();
    await expect(menu).toBeHidden();

    // Clear search, apply a real asset category filter, and verify it persists to Map.
    await listSearch.fill('');
    // Hold the filter's answer back, so Map is pressed while it is loading.
    await page.route(/asset_category=mobile_cranes/, async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await route.continue().catch(() => undefined);
    });
    await assetFilter.click();
    await menu.getByRole('button', { name: /Mobile cranes/ }).click();
    await expect(
        page.getByRole('button', { name: 'Remove filter: Mobile cranes' }),
    ).toBeVisible();

    const filterAnswer = page.waitForResponse(/asset_category=mobile_cranes/);
    await page
        .getByRole('group', { name: 'Fleet view' })
        .getByRole('button', { name: 'Map', exact: true })
        .click();
    await expect(mapContainer).toBeVisible();
    await (await filterAnswer).finished();
    await expect(
        page.getByRole('button', { name: 'Remove filter: Mobile cranes' }),
    ).toBeHidden();
    await expect(page).toHaveURL(/asset_category=mobile_cranes/);
    await expect(page).toHaveURL(/asset_view=map/);
    await expect(mapContainer).toBeVisible();
    const bounds = await mapContainer.evaluate((element) => {
        const rect = element.getBoundingClientRect();

        return {
            left: rect.left,
            right: rect.right,
            contentWidth: element.scrollWidth,
            width: element.clientWidth,
        };
    });
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(320);
    expect(bounds.contentWidth).toBeLessThanOrEqual(bounds.width);

    await page
        .getByRole('group', { name: 'Fleet view' })
        .getByRole('button', { name: 'List', exact: true })
        .click();
    await expect(
        page.getByRole('button', { name: 'Remove filter: Mobile cranes' }),
    ).toBeVisible();
});
