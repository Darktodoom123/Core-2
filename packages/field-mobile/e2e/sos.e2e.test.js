/* eslint-disable @typescript-eslint/no-require-imports */
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { createDevClientLaunchOptions } = require('./dev-client.cjs');

const acceptanceEnabled = process.env.RUN_NATIVE_ACCEPTANCE === '1';
const fieldUsername = process.env.FIELD_TEST_USERNAME;
const fieldPassword = process.env.FIELD_TEST_PASSWORD;
const repositoryRoot = path.resolve(__dirname, '../../..');

// Longer than the app's two-second hold, so a slow emulator still completes it.
const FULL_HOLD_MS = 3000;
const SHORT_HOLD_MS = 800;

function runChecked(command, args, failureMessage, env = process.env) {
    const result = spawnSync(command, args, {
        cwd: repositoryRoot,
        env,
        encoding: 'utf8',
    });

    if (result.status !== 0) {
        throw new Error(failureMessage);
    }

    return result.stdout.trim();
}

function queryFixture(sql, params = []) {
    const database = process.env.DB_DATABASE;

    if (!database || path.basename(database) !== 'session1-native.sqlite') {
        throw new Error(
            'SOS assertions require the dedicated session1-native.sqlite database.',
        );
    }

    const php = [
        '$pdo = new PDO("sqlite:".getenv("DB_DATABASE"));',
        '$pdo->setAttribute(PDO::ATTR_TIMEOUT, 10);',
        '$statement = $pdo->prepare(getenv("SOS_FIXTURE_SQL"));',
        '$statement->execute(json_decode(getenv("SOS_FIXTURE_PARAMS"), true));',
        'echo json_encode($statement->fetchAll(PDO::FETCH_ASSOC));',
    ].join('');

    return JSON.parse(
        runChecked(
            'php',
            ['-r', php],
            'The isolated SOS fixture query failed.',
            {
                ...process.env,
                SOS_FIXTURE_SQL: sql,
                SOS_FIXTURE_PARAMS: JSON.stringify(params),
            },
        ),
    );
}

function incidents() {
    return queryFixture(
        `select sos_incidents.status, dispatch_jobs.reference as job
         from sos_incidents
         left join dispatch_jobs on dispatch_jobs.id = sos_incidents.dispatch_job_id
         join users on users.id = sos_incidents.reporter_id
         where users.username = ?`,
        [fieldUsername],
    );
}

function clearIncidents() {
    queryFixture('delete from sos_incident_recipients');
    queryFixture('delete from sos_incidents');
}

async function waitForIncidents(predicate, description, timeoutMs = 30000) {
    const deadline = Date.now() + timeoutMs;
    let rows = incidents();

    while (!predicate(rows)) {
        if (Date.now() >= deadline) {
            throw new Error(
                `Expected ${description}, found ${JSON.stringify(rows)}.`,
            );
        }

        await new Promise((resolve) => setTimeout(resolve, 500));
        rows = incidents();
    }
}

function setAirplaneMode(enabled) {
    const androidHome =
        process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;

    if (!androidHome) {
        throw new Error('Android SDK environment is required.');
    }

    runChecked(
        path.join(androidHome, 'platform-tools', 'adb.exe'),
        [
            '-s',
            process.env.ANDROID_SERIAL ?? 'emulator-5554',
            'shell',
            'cmd',
            'connectivity',
            'airplane-mode',
            enabled ? 'enable' : 'disable',
        ],
        'Failed to update Android airplane-mode state.',
    );
}

function runOtpHelper(action) {
    return runChecked(
        'php',
        [
            path.join(
                repositoryRoot,
                'apps/operations/tests/Browser/otp-helper.php',
            ),
            action,
            fieldUsername,
        ],
        'The isolated native fixture OTP state could not be prepared.',
        {
            ...process.env,
            CORE2_E2E_DB_DATABASE: process.env.DB_DATABASE,
        },
    );
}

async function launchSignedIn() {
    await device.launchApp(
        createDevClientLaunchOptions({ resetAppData: true }),
    );
    await waitFor(element(by.id('login-username-input')))
        .toExist()
        .withTimeout(30000);
    runOtpHelper('reset-user');
    await element(by.id('login-username-input')).replaceText(fieldUsername);
    await element(by.id('login-password-input')).replaceText(fieldPassword);
    await waitFor(element(by.id('login-submit-button')))
        .toBeVisible()
        .whileElement(by.id('login-screen'))
        .scroll(200, 'down');
    await element(by.id('login-submit-button')).tap();
    await waitFor(element(by.id('verification-challenge-form')))
        .toBeVisible()
        .withTimeout(30000);
    await element(by.id('verification-code-input')).replaceText(
        JSON.parse(runOtpHelper('get')).code,
    );
    await device.pressBack();
    await waitFor(element(by.id('verify-code-button')))
        .toBeVisible()
        .withTimeout(5000);
    await element(by.id('verify-code-button')).tap();
    await waitFor(element(by.id('industrial-tile-grid')))
        .toExist()
        .withTimeout(30000);
}

async function openSosSheet() {
    // The live alert pulses without end, which Detox would wait on forever.
    await device.disableSynchronization();
    // The button rises out of the bottom bar, and Android counts only the part
    // inside the bar as visible. Tap the raised part: it must open SOS too.
    await waitFor(element(by.id('open-emergency-sos')))
        .toBeVisible(50)
        .withTimeout(15000);
    await element(by.id('open-emergency-sos')).tap({ x: 28, y: 8 });

    try {
        await waitFor(element(by.id('activate-emergency-sos')))
            .toBeVisible()
            .withTimeout(15000);
    } catch (error) {
        // Shows whatever covers the screen, including another app's dialog.
        await device.takeScreenshot('sos-did-not-open');

        throw error;
    }
}

describe('Emergency SOS native acceptance', () => {
    beforeAll(() => {
        if (!acceptanceEnabled) {
            return;
        }

        if (!fieldUsername || !fieldPassword) {
            throw new Error(
                'RUN_NATIVE_ACCEPTANCE=1 requires the SOS fixture environment variables.',
            );
        }
    });

    beforeEach(() => {
        if (acceptanceEnabled) {
            setAirplaneMode(false);
            clearIncidents();
        }
    });

    afterEach(async () => {
        if (acceptanceEnabled) {
            setAirplaneMode(false);
            await device.enableSynchronization();
        }
    });

    afterAll(() => {
        if (acceptanceEnabled) {
            clearIncidents();
        }
    });

    (acceptanceEnabled ? it : it.skip)(
        'ignores a short press and sends one alert after the full hold',
        async () => {
            await launchSignedIn();
            await openSosSheet();
            // An alert names the job only once the phone has loaded it.
            await waitFor(element(by.id('sos-pill-job')))
                .toExist()
                .withTimeout(30000);

            await element(by.id('activate-emergency-sos')).longPress(
                SHORT_HOLD_MS,
            );
            await new Promise((resolve) => setTimeout(resolve, 3000));

            if (incidents().length !== 0) {
                throw new Error('A short press must not send an SOS alert.');
            }

            await element(by.id('activate-emergency-sos')).longPress(
                FULL_HOLD_MS,
            );
            await waitFor(element(by.text('Alert sent')))
                .toBeVisible()
                .withTimeout(30000);
            await waitForIncidents(
                (rows) =>
                    rows.length === 1 &&
                    rows[0].status === 'active' &&
                    rows[0].job !== null,
                'one active alert that names a job',
            );
            await device.takeScreenshot('sos-alert-sent');
        },
        240000,
    );

    (acceptanceEnabled ? it : it.skip)(
        'cancels a false alarm inside the cancel window',
        async () => {
            await launchSignedIn();
            await openSosSheet();
            await element(by.id('activate-emergency-sos')).longPress(
                FULL_HOLD_MS,
            );
            // Cancel only after the server has it, to cover calling it back.
            await waitForIncidents(
                (rows) => rows.length === 1,
                'the alert on the server within the cancel window',
                4000,
            );
            await element(by.id('sos-cancel-alert-btn')).tap();
            await waitForIncidents(
                (rows) => rows.length === 1 && rows[0].status === 'cancelled',
                'one cancelled alert',
            );
        },
        240000,
    );

    (acceptanceEnabled ? it : it.skip)(
        'keeps an offline alert through process death and sends it once',
        async () => {
            await launchSignedIn();
            setAirplaneMode(true);
            await waitFor(element(by.text('Offline')))
                .toBeVisible()
                .withTimeout(30000);
            await openSosSheet();
            await element(by.id('activate-emergency-sos')).longPress(
                FULL_HOLD_MS,
            );
            await waitFor(element(by.text('Alert saved on this phone')))
                .toBeVisible()
                .withTimeout(30000);
            await device.takeScreenshot('sos-saved-offline');
            await waitForIncidents(
                (rows) => rows.length === 0,
                'no alert on the server while offline',
            );

            await device.terminateApp();
            await device.launchApp(createDevClientLaunchOptions());
            await waitFor(element(by.id('industrial-tile-grid')))
                .toExist()
                .withTimeout(60000);
            setAirplaneMode(false);

            await waitForIncidents(
                (rows) => rows.length === 1,
                'one alert after reconnecting',
                60000,
            );
            // Leave room for a second send before checking there was only one.
            await new Promise((resolve) => setTimeout(resolve, 8000));
            await waitForIncidents(
                (rows) => rows.length === 1 && rows[0].status === 'active',
                'exactly one active alert',
                1000,
            );
        },
        300000,
    );
});
