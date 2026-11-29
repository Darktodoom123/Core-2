import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { signIn } from './browser-fixtures';

const STADIA_STYLE = JSON.stringify({
    version: 8,
    sources: {
        fixture: {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
            attribution:
                '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        },
    },
    layers: [
        {
            id: 'fixture-points',
            type: 'circle',
            source: 'fixture',
            paint: { 'circle-color': '#cbd5e1' },
        },
    ],
});

const trackingOutage = process.env.CORE2_TRACKING_OUTAGE === 'true';
const trackingRecovered = process.env.CORE2_TRACKING_RECOVERED === 'true';

async function stubMapProvider(page: Page): Promise<void> {
    await page.route('https://tiles.stadiamaps.com/data/**', (route) =>
        route.abort(),
    );
    await page.route('https://tiles.stadiamaps.com/styles/**', (route) =>
        route.fulfill({
            contentType: 'application/json',
            body: STADIA_STYLE,
        }),
    );
}

async function signInAsBrowserManager(page: Page): Promise<void> {
    await signIn(page, 'browser.manager', 'password');
}

async function openTelemetryWorkspace(page: Page): Promise<void> {
    await stubMapProvider(page);
    await signInAsBrowserManager(page);
    await page.goto('/?view=assets&asset_view=map');

    await expect(
        page.getByRole('heading', {
            name: 'All assets',
            exact: true,
        }),
    ).toBeVisible({ timeout: 30_000 });

    await expect(page.getByTestId('live-tracking-map')).toBeVisible({
        timeout: 30_000,
    });
    // The count depends on every seeded asset and on Tracking state, so only
    // the presence of the missing-location summary is part of the contract.
    await expect(page.getByText(/\d+ without coordinates/).first()).toBeVisible(
        {
            timeout: 30_000,
        },
    );
    await expect(page.getByText('CRN-01', { exact: true }).first()).toBeVisible(
        {
            timeout: 30_000,
        },
    );
}

test('manager sees a clear no-GPS state when Tracking has no location samples', async ({
    page,
}) => {
    test.skip(
        trackingOutage || trackingRecovered,
        'active service check is run before the outage check',
    );
    await openTelemetryWorkspace(page);
    const craneCard = page
        .getByRole('complementary', {
            name: 'Synchronized mapped location list',
        })
        .getByRole('button', { name: /^CRN-01 / });

    // With no sample the fleet card reads "No GPS report" when the tracking
    // layer reports a freshness label, or "Location not recorded" without one.
    await expect(
        craneCard.getByText(/No GPS report|Location not recorded/).first(),
    ).toBeVisible({
        timeout: 30_000,
    });
    await expect(craneCard.getByText('Fresh location')).toHaveCount(0);
});

test('manager can use the telemetry workspace during a Tracking outage', async ({
    page,
}) => {
    test.skip(
        !trackingOutage,
        'outage service check is run after stopping Tracking',
    );
    await openTelemetryWorkspace(page);
    const craneCard = page
        .getByRole('complementary', {
            name: 'Synchronized mapped location list',
        })
        .getByRole('button', { name: /^CRN-01 / });

    await expect(craneCard.getByText('No GPS report')).toBeVisible({
        timeout: 30_000,
    });
    await expect(
        page.getByRole('heading', { name: 'All assets' }).first(),
    ).toBeVisible({ timeout: 30_000 });

    // One amber line states the consequence and offers Retry.
    const trackingStrip = page
        .getByRole('status')
        .filter({ hasText: 'Live tracking is offline.' });
    await expect(trackingStrip).toBeVisible();
    await expect(trackingStrip).toContainText('positions are hidden');
    await expect(
        trackingStrip.getByRole('button', { name: 'Retry' }),
    ).toBeEnabled();
});

test('manager sees the real GPS location after Tracking recovers', async ({
    page,
}) => {
    test.skip(
        !trackingRecovered,
        'recovery check runs after samples are ingested',
    );
    const assetCode = process.env.CORE2_TRACKED_ASSET_CODE;
    expect(assetCode).toBeTruthy();
    await openTelemetryWorkspace(page);
    const location = page
        .getByRole('complementary', {
            name: 'Synchronized mapped location list',
        })
        .getByRole('button')
        .filter({ has: page.getByText(assetCode!, { exact: true }) });
    await expect(location.getByText('Fresh location')).toBeVisible({
        timeout: 30_000,
    });
    await expect(location.getByText('No GPS report')).toHaveCount(0);
    await expect(
        page
            .getByRole('status')
            .filter({ hasText: 'Live tracking is offline.' }),
    ).toHaveCount(0);
});
