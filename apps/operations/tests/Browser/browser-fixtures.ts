import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import type { Page } from '@playwright/test';

export type BrowserFixtures = {
    users: {
        admin?: string;
        manager: string;
        operator?: string;
        dispatcher?: string;
        driver?: string;
        safety_officer?: string;
        foreman?: string;
    };
    user_ids: {
        admin: number;
        manager: number;
    };
    password: string;
    job_id: number;
    gpt_job_id: number;
    assignment_review_job_id: number;
    advisory_job_id: number;
    assigned_job_id: number;
    lifecycle_job_id?: number;
    truck_id?: number;
    crane_id?: number;
    report_id: number;
    attachment_id: number;
    restricted_export_url: string;
    export_ids: string[];
    recommendations: Record<string, number>;
    sos_incident_id?: string;
    tbm_id?: number;
    hazard_id?: number;
};

export function resolveBrowserFixturePath(): string {
    // One file per browser database, so two runs can work side by side.
    const databaseName = basename(
        process.env.BROWSER_DATABASE_NAME ?? 'browser.sqlite',
        '.sqlite',
    );

    return resolve(
        import.meta.dirname,
        `../../storage/framework/testing/${databaseName}-fixtures.json`,
    );
}

export function browserFixtures(): BrowserFixtures {
    const path = resolveBrowserFixturePath();

    return JSON.parse(readFileSync(path, 'utf8')) as BrowserFixtures;
}

export interface ActiveOtpDetails {
    code: string;
    challenge_id: string;
    attempts: number;
    resend_count: number;
    expires_at: string;
}

export function getLatestOtp(identifier = 'browser.manager'): ActiveOtpDetails {
    // A runner driving another stack (the Docker service integration) supplies
    // a JSON command array that prints the same JSON for the given user.
    const stackCommand = process.env.CORE2_E2E_OTP_COMMAND;

    if (stackCommand) {
        const [command, ...args] = JSON.parse(stackCommand) as string[];
        const stackOutput = execFileSync(command, [...args, identifier], {
            encoding: 'utf8',
        });

        return JSON.parse(stackOutput.trim()) as ActiveOtpDetails;
    }

    const helperScript = resolve(import.meta.dirname, 'otp-helper.php');
    const output = execFileSync('php', [helperScript, 'get', identifier], {
        encoding: 'utf8',
    });

    return JSON.parse(output.trim()) as ActiveOtpDetails;
}

export function clearOtpCooldown(identifier = 'browser.manager'): void {
    const helperScript = resolve(import.meta.dirname, 'otp-helper.php');
    execFileSync('php', [helperScript, 'clear-cooldown', identifier], {
        encoding: 'utf8',
    });
}

export function resetTestUser(identifier = 'browser.manager'): void {
    const helperScript = resolve(import.meta.dirname, 'otp-helper.php');
    execFileSync('php', [helperScript, 'reset-user', identifier], {
        encoding: 'utf8',
    });
}

export function countTrustedDevices(identifier = 'browser.manager'): number {
    const helperScript = resolve(import.meta.dirname, 'otp-helper.php');
    const output = execFileSync(
        'php',
        [helperScript, 'count-trusted-devices', identifier],
        {
            encoding: 'utf8',
        },
    );
    const parsed = JSON.parse(output.trim()) as { count: number };

    return parsed.count;
}

export async function signIn(page: Page, username?: string, password?: string) {
    // Only read the fixture file when a default is needed; stacks without it
    // (the Docker service integration) pass explicit credentials.
    const fixtures = username && password ? null : browserFixtures();
    const resolvedUser =
        username ||
        fixtures?.users.manager ||
        fixtures?.users.dispatcher ||
        'manager';
    const resolvedPass = password || fixtures?.password || 'password';

    await page.goto('/login');
    await page.getByLabel('Username').fill(resolvedUser);
    await page.getByRole('textbox', { name: 'Password' }).fill(resolvedPass);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await page.waitForURL(
        (url) => url.pathname === '/' || url.pathname === '/login/challenge',
    );

    if (page.url().includes('/login/challenge')) {
        const otp = getLatestOtp(resolvedUser);
        const trustCheckbox = page.getByLabel(/Trust this device for 30 days/i);

        if (await trustCheckbox.isVisible()) {
            await trustCheckbox.check();
        }

        await page.getByPlaceholder('000000').fill(otp.code);
        await page.getByRole('button', { name: 'Verify and sign in' }).click();
        await page.waitForURL(/\/$/);
    }
}

export async function browserFetch(
    page: Page,
    url: string,
): Promise<{
    status: number;
    contentType: string;
    disposition: string;
    body: string;
}> {
    const response = await page.request.get(
        new URL(url, page.url()).toString(),
        {
            timeout: 15_000,
            maxRedirects: 0,
        },
    );
    const headers = response.headers();

    return {
        status: response.status(),
        contentType: headers['content-type'] ?? '',
        disposition: headers['content-disposition'] ?? '',
        body: await response.text(),
    };
}

/** A quiet live-updates socket, so pages settle without a Reverb server. */
export async function mockWorkspaceRealtime(page: Page) {
    await page.routeWebSocket(/\/app\//, (socket) => {
        socket.onMessage((message) => {
            if (typeof message !== 'string') {
                return;
            }

            try {
                const event = JSON.parse(message) as { event?: string };

                if (event.event === 'pusher:ping') {
                    socket.send(JSON.stringify({ event: 'pusher:pong' }));
                }
            } catch {
                // Layout assertions do not depend on realtime payloads.
            }
        });
        socket.send(
            JSON.stringify({
                event: 'pusher:connection_established',
                data: JSON.stringify({
                    socket_id: '1.1',
                    activity_timeout: 120,
                }),
            }),
        );
    });
}
