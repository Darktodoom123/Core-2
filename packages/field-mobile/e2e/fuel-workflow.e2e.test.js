/* eslint-disable @typescript-eslint/no-require-imports */
'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { chromium } = require('playwright');
const { createDevClientLaunchOptions } = require('./dev-client.cjs');

const acceptanceEnabled = process.env.RUN_NATIVE_ACCEPTANCE === '1';
const repositoryRoot = path.resolve(__dirname, '../../..');
const otpHelper = path.join(
    repositoryRoot,
    'apps/operations/tests/Browser/otp-helper.php',
);

function runOtpHelper(action, username) {
    const result = spawnSync('php', [otpHelper, action, username], {
        cwd: repositoryRoot,
        env: {
            ...process.env,
            CORE2_E2E_DB_DATABASE: process.env.DB_DATABASE,
        },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
    });

    if (result.status !== 0) {
        throw new Error('The isolated fuel fixture OTP operation failed.');
    }

    return result.stdout.trim();
}

function readOtp(username) {
    const otp = JSON.parse(runOtpHelper('get', username));
    assert.match(otp.code, /^\d{6}$/);

    return otp.code;
}

function runFuelQuery(query, purpose = '') {
    const php = [
        '$pdo = new PDO("sqlite:".getenv("DB_DATABASE"));',
        '$statement = $pdo->prepare(getenv("FUEL_E2E_QUERY"));',
        '$statement->execute(json_decode(getenv("FUEL_E2E_PARAMETERS"), true, 512, JSON_THROW_ON_ERROR));',
        '$result = $statement->fetchColumn();',
        'echo is_string($result) ? $result : json_encode($result, JSON_THROW_ON_ERROR);',
    ].join('');
    const result = spawnSync('php', ['-r', php], {
        cwd: repositoryRoot,
        env: {
            ...process.env,
            FUEL_E2E_QUERY: query,
            FUEL_E2E_PARAMETERS: JSON.stringify(
                purpose
                    ? [process.env.FIELD_TEST_USERNAME, purpose]
                    : [process.env.FIELD_TEST_USERNAME],
            ),
        },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
    });

    if (result.status !== 0) {
        throw new Error('The isolated fuel fixture could not be inspected.');
    }

    return result.stdout.trim();
}

function fuelRequestCount() {
    return Number(
        runFuelQuery(
            'select count(*) from fuel_requests requests join users on users.id = requests.requester_id where users.username = ?',
        ),
    );
}

function fuelRequestSnapshot(purpose) {
    const result = runFuelQuery(
        "select json_object('id', requests.id, 'reference', requests.reference, 'status', requests.status, 'fuel_source', requests.fuel_source, 'quantity_litres', requests.quantity_litres, 'purpose', requests.purpose, 'log_count', count(logs.id), 'actual_litres', max(logs.quantity_litres)) from fuel_requests requests join users on users.id = requests.requester_id left join fuel_logs logs on logs.fuel_request_id = requests.id where users.username = ? and requests.purpose = ? group by requests.id order by requests.id desc limit 1",
        purpose,
    );

    return result ? JSON.parse(result) : null;
}

async function waitForFuelRequest(purpose, predicate, timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;

    while (Date.now() < deadline) {
        const record = fuelRequestSnapshot(purpose);

        if (record && predicate(record)) {
            return record;
        }

        await new Promise((resolve) => setTimeout(resolve, 400));
    }

    throw new Error('The fuel request did not reach the expected saved state.');
}

async function signInOnMobile(username, password) {
    runOtpHelper('reset-user', username);
    await device.launchApp(
        createDevClientLaunchOptions({ resetAppData: true }),
    );
    await waitFor(element(by.id('login-username-input')))
        .toBeVisible()
        .withTimeout(30000);
    await element(by.id('login-username-input')).replaceText(username);
    await element(by.id('login-password-input')).replaceText(password);
    await waitFor(element(by.id('login-submit-button')))
        .toBeVisible()
        .whileElement(by.id('login-screen'))
        .scroll(200, 'down');
    await element(by.id('login-submit-button')).tap();
    await waitFor(element(by.id('verification-challenge-form')))
        .toBeVisible()
        .withTimeout(30000);
    await element(by.id('verification-code-input')).replaceText(
        readOtp(username),
    );
    await device.pressBack();
    await waitFor(element(by.id('verify-code-button')))
        .toBeVisible()
        .withTimeout(5000);
    await element(by.id('verify-code-button')).tap();
    await waitFor(element(by.id('verification-challenge-form')))
        .not.toExist()
        .withTimeout(30000);
    await waitFor(element(by.id('industrial-tile-grid')))
        .toExist()
        .withTimeout(30000);
}

async function revealAboveBottomNav(targetId, containerId) {
    const target = element(by.id(targetId));
    const scrollView = element(by.id(containerId));
    const bottomNav = element(by.id('bottom-nav-bar'));

    for (let attempt = 0; attempt < 6; attempt += 1) {
        const targetAttributes = await target.getAttributes();
        const navAttributes = await bottomNav.getAttributes();
        const targetFrame = targetAttributes.frame;
        const navFrame = navAttributes.frame;

        if (!targetFrame || !navFrame) {
            return;
        }

        if (targetFrame.y + targetFrame.height <= navFrame.y - 8) {
            return;
        }

        await scrollView.swipe('up', 'slow', 0.12, 0.5, 0.8);
    }
}

async function openFuelManagement() {
    const tile = element(by.id('tile-fuel'));
    await waitFor(tile)
        .toBeVisible()
        // The tile grid wraps; scroll the home screen, not the grid.
        .whileElement(by.id('refresh-control'))
        .scroll(300, 'down');
    await revealAboveBottomNav('tile-fuel', 'refresh-control');
    await tile.tap();
    await waitFor(element(by.id('fuel-management-screen')))
        .toBeVisible()
        .withTimeout(30000);
}

async function signInOnWeb(page, username, password) {
    runOtpHelper('reset-user', username);
    await page.goto(new URL('/login', process.env.APP_URL).toString());
    await page.getByLabel('Username').fill(username);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.waitForURL(
        (url) => url.pathname === '/login/challenge' || url.pathname === '/',
        { timeout: 30000 },
    );

    if (new URL(page.url()).pathname === '/login/challenge') {
        const trustDevice = page.getByLabel(/Trust this device for 30 days/i);

        if (await trustDevice.isVisible()) {
            await trustDevice.check();
        }

        await page.getByPlaceholder('000000').fill(readOtp(username));
        await page.getByRole('button', { name: 'Verify and sign in' }).click();
        await page.waitForURL((url) => url.pathname === '/', {
            timeout: 30000,
        });
    }
}

async function advanceFuelRequestOnWeb(page, request) {
    await page.goto(new URL('/?view=fuel', process.env.APP_URL).toString());
    await page
        .getByRole('heading', { name: /^Fuel$/i })
        .waitFor({ state: 'visible', timeout: 30000 });
    const rowButton = page.locator(`#fuel-row-${request.id}`);
    await rowButton.waitFor({ state: 'visible', timeout: 30000 });
    await rowButton.click();

    const approveTrigger = page.getByRole('button', {
        name: /Approve & release|Approve request/i,
    });
    await approveTrigger.waitFor({ state: 'visible', timeout: 30000 });
    await approveTrigger.click();

    const dialog = page.getByRole('dialog');
    await dialog.waitFor({ state: 'visible', timeout: 30000 });
    await dialog
        .getByRole('button', {
            name: /Approve & (issue PO|release)|Approve request/i,
        })
        .click();
    await dialog.waitFor({ state: 'hidden', timeout: 30000 });

    const verifyButton = page.getByRole('button', {
        name: 'Verify allocation',
    });
    const needsVerify = await verifyButton
        .waitFor({ state: 'visible', timeout: 2000 })
        .then(() => true)
        .catch(() => false);

    if (needsVerify) {
        await verifyButton.click();
    }
}

async function scrollFuelFormTo(matcher) {
    await waitFor(element(matcher))
        .toBeVisible()
        .whileElement(by.id('fuel-scroll-view'))
        .scroll(250, 'down');
}

describe('mobile Fuel Management to Operations workflow', () => {
    beforeAll(() => {
        if (!acceptanceEnabled) {
            return;
        }

        if (
            !process.env.FIELD_TEST_USERNAME ||
            !process.env.NON_FIELD_TEST_USERNAME ||
            !process.env.FIELD_TEST_PASSWORD ||
            !process.env.DB_DATABASE ||
            !process.env.APP_URL
        ) {
            throw new Error(
                'The isolated native runner did not provide the fuel workflow fixture settings.',
            );
        }
    });

    (acceptanceEnabled ? it : it.skip)(
        'submits on mobile, completes office approval, and records one shared fuel log',
        async () => {
            const fieldUsername = process.env.FIELD_TEST_USERNAME;
            const managerUsername = process.env.NON_FIELD_TEST_USERNAME;
            const password = process.env.FIELD_TEST_PASSWORD;
            const purpose = `Native fuel E2E ${Date.now()}`;
            const countBefore = fuelRequestCount();
            const browser = await chromium.launch({ headless: true });

            try {
                await signInOnMobile(fieldUsername, password);
                await openFuelManagement();
                await waitFor(element(by.id('fuel-loading')))
                    .not.toExist()
                    .withTimeout(30000);
                const requestFuelButton = element(
                    by.id('fuel-new-request-button'),
                );
                await waitFor(requestFuelButton)
                    .toBeVisible()
                    .withTimeout(30000);
                await requestFuelButton.tap();
                await element(by.id('fuel-quantity-input')).replaceText('42.5');
                await scrollFuelFormTo(by.id('fuel-purpose-input'));
                await element(by.id('fuel-purpose-input')).replaceText(purpose);
                await scrollFuelFormTo(by.id('fuel-submit-request-button'));
                await element(by.id('fuel-submit-request-button')).tap();
                await waitFor(element(by.id('fuel-notice')))
                    .toExist()
                    .withTimeout(30000);
                await element(by.id('fuel-scroll-view')).scrollTo('top');
                await waitFor(element(by.id('fuel-notice')))
                    .toBeVisible()
                    .withTimeout(10000);

                let request = await waitForFuelRequest(
                    purpose,
                    (record) => record.status === 'submitted',
                );
                assert.equal(fuelRequestCount(), countBefore + 1);

                const page = await browser.newPage();
                await signInOnWeb(page, managerUsername, password);
                await advanceFuelRequestOnWeb(page, request);
                request = await waitForFuelRequest(
                    purpose,
                    (record) => record.status === 'verified',
                );

                await scrollFuelFormTo(by.id('fuel-back-to-requests-button'));
                await element(by.id('fuel-back-to-requests-button')).tap();
                await waitFor(element(by.id('fuel-scroll-view')))
                    .toBeVisible()
                    .withTimeout(30000);
                await element(by.id('fuel-scroll-view')).scrollTo('top');
                await element(by.id('fuel-scroll-view')).swipe(
                    'down',
                    'slow',
                    0.6,
                );
                await waitFor(element(by.id(`fuel-view-request-${request.id}`)))
                    .toBeVisible()
                    .whileElement(by.id('fuel-scroll-view'))
                    .scroll(250, 'down');
                await element(by.id(`fuel-view-request-${request.id}`)).tap();
                await scrollFuelFormTo(by.id('fuel-record-refueling-button'));
                await element(by.id('fuel-record-refueling-button')).tap();
                await waitFor(element(by.id('fuel-log-form')))
                    .toBeVisible()
                    .withTimeout(30000);
                await element(by.id('fuel-actual-quantity-input')).replaceText(
                    '40',
                );

                try {
                    await scrollFuelFormTo(by.id('fuel-meter-input'));
                    await element(by.id('fuel-meter-input')).replaceText(
                        '1425',
                    );
                } catch {
                    // Asset may not have a meter.
                }

                let filledCost = false;

                try {
                    await scrollFuelFormTo(by.id('fuel-cost-input'));
                    await element(by.id('fuel-cost-input')).replaceText('2750');
                    filledCost = true;
                } catch {
                    // Bowser requests put total cost inside More details.
                }

                if (request.fuel_source !== 'on_site_bowser') {
                    await scrollFuelFormTo(by.id('fuel-no-receipt-toggle'));
                    await element(by.id('fuel-no-receipt-toggle')).tap();
                    await waitFor(
                        element(by.id('fuel-no-receipt-vendor_no_receipt')),
                    )
                        .toBeVisible()
                        .withTimeout(10000);
                    await element(
                        by.id('fuel-no-receipt-vendor_no_receipt'),
                    ).tap();
                }

                try {
                    await scrollFuelFormTo(by.id('fuel-log-more-details'));
                    await element(by.id('fuel-log-more-details')).tap();
                } catch {
                    // Continue if optional details toggle is unavailable.
                }

                if (!filledCost) {
                    try {
                        await scrollFuelFormTo(by.id('fuel-cost-input'));
                        await element(by.id('fuel-cost-input')).replaceText(
                            '2750',
                        );
                    } catch {
                        // Optional field.
                    }
                }

                for (const matcher of [
                    by.id('fuel-station-inline-input'),
                    by.id('fuel-station-more-input'),
                ]) {
                    try {
                        await scrollFuelFormTo(matcher);
                        await element(matcher).replaceText(
                            'Native E2E station',
                        );
                        break;
                    } catch {
                        // Try the alternate station input.
                    }
                }

                await scrollFuelFormTo(by.id('fuel-save-log-button'));
                await element(by.id('fuel-save-log-button')).tap();
                await waitFor(
                    element(by.text('Refueling saved to Fuel Management.')),
                )
                    .toExist()
                    .withTimeout(30000);
                await element(by.id('fuel-scroll-view')).scrollTo('top');
                await waitFor(
                    element(by.text('Refueling saved to Fuel Management.')),
                )
                    .toBeVisible()
                    .withTimeout(10000);

                request = await waitForFuelRequest(
                    purpose,
                    (record) =>
                        record.status === 'logged' &&
                        Number(record.log_count) === 1,
                );
                assert.equal(Number(request.actual_litres), 40);
                assert.equal(fuelRequestCount(), countBefore + 1);

                await page.goto(
                    new URL('/?view=fuel', process.env.APP_URL).toString(),
                );
                await page.getByRole('tab', { name: /Fuel logs/i }).click();
                const logRecords = page.getByRole('region', {
                    name: 'Fuel logs',
                });
                await logRecords.getByText(request.reference).waitFor({
                    state: 'visible',
                    timeout: 30000,
                });
                await logRecords.getByText(request.reference).click();
                await page
                    .getByText('Native E2E station', { exact: true })
                    .waitFor({ state: 'visible', timeout: 30000 });
            } finally {
                await browser.close();
            }
        },
        300000,
    );
});
