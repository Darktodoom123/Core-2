import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

type AiDefaultFixtures = {
    draft_job_id: number;
    draft_rec_id: number;
    draft_date: string;
    a11y_job_id: number;
    a11y_rec_id: number;
    a11y_date: string;
    retry_job_id: number;
    retry_rec_id: number;
    working_job_id: number;
    operator_name: string;
    crane_code: string;
    crane_name: string;
};

type RecommendationState = {
    status: string;
    personnel_count: number;
    asset_count: number;
};

const operationsRoot = resolve(import.meta.dirname, '../..');

const AI_FIXTURE_PHP = `
$root = $argv[1];
$action = $argv[2];
$payload = json_decode($argv[3] ?? '{}', true, 512, JSON_THROW_ON_ERROR);

$testingDir = $root . DIRECTORY_SEPARATOR . 'storage' . DIRECTORY_SEPARATOR . 'framework' . DIRECTORY_SEPARATOR . 'testing';
$db = getenv('CORE2_E2E_DB_DATABASE') ?: ($testingDir . DIRECTORY_SEPARATOR . 'browser.sqlite');

putenv('APP_ENV=testing');
putenv('DB_CONNECTION=sqlite');
putenv('DB_DATABASE=' . $db);
putenv('CACHE_STORE=array');
putenv('BROADCAST_CONNECTION=null');
putenv('BROADCAST_DRIVER=null');
$_ENV['BROADCAST_CONNECTION'] = 'null';
$_SERVER['BROADCAST_CONNECTION'] = 'null';

require_once $root . DIRECTORY_SEPARATOR . 'vendor' . DIRECTORY_SEPARATOR . 'autoload.php';
$app = require_once $root . DIRECTORY_SEPARATOR . 'bootstrap' . DIRECTORY_SEPARATOR . 'app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
$app['config']->set('broadcasting.default', 'null');
$app['config']->set('broadcasting.connections.null', ['driver' => 'null']);
Illuminate\\Support\\Facades\\Event::fake([App\\Platform\\Workspace\\Events\\WorkspaceUpdated::class]);

$refs = ['AI-E2E-DRAFT-001', 'AI-E2E-A11Y-001', 'AI-E2E-RETRY-001', 'AI-E2E-WORK-001'];
$assetCodes = ['AI-CRN-901', 'AI-CRN-902'];
$emails = ['ai.e2e.operator@example.com', 'ai.e2e.worker@example.com'];

$cleanup = static function () use ($refs, $assetCodes, $emails): void {
    $jobIds = App\\Modules\\Dispatch\\Models\\DispatchJob::withTrashed()->whereIn('reference', $refs)->pluck('id')->all();
    if ($jobIds !== []) {
        App\\Platform\\Gpt\\Models\\GptRecommendation::query()->whereIn('subject_id', $jobIds)->delete();
        App\\Modules\\Assignment\\Models\\DispatchPersonnelAssignment::query()->whereIn('dispatch_job_id', $jobIds)->delete();
        App\\Modules\\Assignment\\Models\\DispatchAssetAssignment::query()->whereIn('dispatch_job_id', $jobIds)->delete();
        App\\Modules\\Dispatch\\Models\\DispatchJob::withTrashed()->whereIn('id', $jobIds)->forceDelete();
    }
    $assetIds = App\\Shared\\Assets\\Models\\OperationalAsset::withTrashed()->whereIn('code', $assetCodes)->pluck('id')->all();
    if ($assetIds !== []) {
        App\\Shared\\Assets\\Models\\Inspection::query()->whereIn('operational_asset_id', $assetIds)->delete();
        App\\Shared\\Assets\\Models\\OperationalAsset::withTrashed()->whereIn('id', $assetIds)->forceDelete();
    }
    $userIds = App\\Platform\\Identity\\Models\\User::query()->whereIn('email', $emails)->pluck('id')->all();
    if ($userIds !== []) {
        App\\Platform\\Identity\\Models\\PersonnelCredential::query()->whereIn('user_id', $userIds)->delete();
        App\\Platform\\Identity\\Models\\PersonnelProfile::query()->whereIn('user_id', $userIds)->delete();
        App\\Platform\\Identity\\Models\\User::query()->whereIn('id', $userIds)->delete();
    }
};

if ($action === 'cleanup') {
    $cleanup();
    echo json_encode(['cleaned' => true], JSON_THROW_ON_ERROR);
    exit(0);
}

if ($action === 'state') {
    $rec = App\\Platform\\Gpt\\Models\\GptRecommendation::query()->findOrFail((int) $payload['rec_id']);
    $job = App\\Modules\\Dispatch\\Models\\DispatchJob::query()->findOrFail((int) $payload['job_id']);
    echo json_encode([
        'status' => $rec->status->value,
        'personnel_count' => $job->personnelAssignments()->whereNull('active_until')->count(),
        'asset_count' => $job->assetAssignments()->whereNull('active_until')->count(),
    ], JSON_THROW_ON_ERROR);
    exit(0);
}

if ($action === 'seed') {
    $cleanup();
    $manager = App\\Platform\\Identity\\Models\\User::query()->where('username', 'browser.manager')->firstOrFail();

    $makeOp = static function (string $name, string $email, string $username): App\\Platform\\Identity\\Models\\User {
        $u = new App\\Platform\\Identity\\Models\\User([
            'name' => $name,
            'username' => $username,
            'email' => $email,
            'password' => Illuminate\\Support\\Facades\\Hash::make('password'),
        ]);
        $u->forceFill(['email_verified_at' => now(), 'is_active' => true])->save();
        $u->syncRoles([App\\Platform\\Identity\\Enums\\RoleName::CraneOperator->value]);
        App\\Platform\\Identity\\Models\\PersonnelProfile::query()->create([
            'user_id' => $u->id,
            'availability_status' => 'available',
        ]);
        foreach (['operator_certification', 'driver_license'] as $kind) {
            App\\Platform\\Identity\\Models\\PersonnelCredential::query()->create([
                'user_id' => $u->id,
                'kind' => $kind,
                'credential_number' => strtoupper($kind) . '-' . $u->id,
                'credential_type' => 'TESDA NC-II',
                'status' => 'active',
                'issued_at' => now()->subYear(),
                'expires_at' => now()->addYears(2),
            ]);
        }
        return $u;
    };

    $operator = $makeOp('AI E2E Operator', 'ai.e2e.operator@example.com', 'ai.e2e.operator');
    $worker = $makeOp('AI E2E Working Operator', 'ai.e2e.worker@example.com', 'ai.e2e.worker');

    $makeCrane = static function (string $code, string $name) use ($manager): App\\Shared\\Assets\\Models\\OperationalAsset {
        $asset = App\\Shared\\Assets\\Models\\OperationalAsset::query()->create([
            'code' => $code,
            'name' => $name,
            'kind' => 'mobile_crane',
            'rated_capacity' => 80,
            'capacity_unit' => 't',
            'status' => App\\Shared\\Assets\\Enums\\AssetStatus::Available,
        ]);
        $asset->inspections()->create([
            'technician_id' => $manager->id,
            'type' => 'daily_safety',
            'result' => 'passed',
            'checklist' => ['ok' => true],
            'completed_at' => now()->subDay(),
        ]);
        return $asset;
    };

    $crane = $makeCrane('AI-CRN-901', 'AI E2E 80T Mobile Crane');
    $workingCrane = $makeCrane('AI-CRN-902', 'AI E2E Active Crane');

    $createJob = static function (string $ref, string $title, string $startIso, string $endIso, App\\Modules\\Dispatch\\Enums\\DispatchStatus $status) use ($manager): App\\Modules\\Dispatch\\Models\\DispatchJob {
        return App\\Modules\\Dispatch\\Models\\DispatchJob::query()->create([
            'reference' => $ref,
            'client' => 'AI E2E Client',
            'title' => $title,
            'site' => 'North Yard Pier 4',
            'scheduled_start' => Carbon\\CarbonImmutable::parse($startIso),
            'scheduled_end' => Carbon\\CarbonImmutable::parse($endIso),
            'resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['crane' => 1]],
            'priority' => App\\Modules\\Dispatch\\Enums\\DispatchPriority::Routine,
            'status' => $status,
            'created_by' => $manager->id,
        ]);
    };

    $draftJob = $createJob('AI-E2E-DRAFT-001', 'AI E2E Draft Suggestion Lift', $payload['draft_start'], $payload['draft_end'], App\\Modules\\Dispatch\\Enums\\DispatchStatus::Draft);
    $a11yJob = $createJob('AI-E2E-A11Y-001', 'AI E2E Accessibility Lift', $payload['a11y_start'], $payload['a11y_end'], App\\Modules\\Dispatch\\Enums\\DispatchStatus::Draft);
    $retryJob = $createJob('AI-E2E-RETRY-001', 'AI E2E Retry Lift', $payload['retry_start'], $payload['retry_end'], App\\Modules\\Dispatch\\Enums\\DispatchStatus::Draft);
    $workingJob = $createJob('AI-E2E-WORK-001', 'AI E2E Live Working Lift', $payload['working_start'], $payload['working_end'], App\\Modules\\Dispatch\\Enums\\DispatchStatus::Working);

    $workingJob->personnelAssignments()->create([
        'user_id' => $worker->id,
        'assignment_type' => 'crane_operator',
        'response_status' => App\\Modules\\Assignment\\Enums\\AssignmentResponse::Accepted,
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);
    $workingJob->assetAssignments()->create([
        'operational_asset_id' => $workingCrane->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);

    $ctxBuilder = app(App\\Platform\\Gpt\\Services\\BoundedContextBuilder::class);

    $seedPending = static function (App\\Modules\\Dispatch\\Models\\DispatchJob $job) use ($manager, $operator, $crane, $ctxBuilder): App\\Platform\\Gpt\\Models\\GptRecommendation {
        $ctx = $ctxBuilder->buildForDispatchJob($job);
        return App\\Platform\\Gpt\\Models\\GptRecommendation::query()->create([
            'subject_type' => $job->getMorphClass(),
            'subject_id' => $job->id,
            'requested_by' => $manager->id,
            'purpose' => 'dispatch_assignment',
            'context_hash' => $ctx['context_hash'],
            'input_references' => $ctx['input_references'],
            'recommendation' => [
                'summary' => 'Assign AI E2E Operator and AI-CRN-901 for the planned lift window.',
                'job_version' => (int) $job->fresh()->version,
                'reasons' => ['AI-CRN-901 holds a passing workshop inspection and fits the crane slot.'],
                'assumptions' => ['Site ground bearing remains verified before mobilization.'],
                'conflicts' => [],
                'proposed_personnel' => [[
                    'user_id' => $operator->id,
                    'name' => $operator->name,
                    'role' => 'crane_operator',
                    'assignment_type' => 'crane_operator',
                    'optional' => false,
                ]],
                'proposed_assets' => [[
                    'operational_asset_id' => $crane->id,
                    'asset_code' => $crane->code,
                    'name' => $crane->name,
                    'assignment_type' => 'crane',
                    'kind' => 'mobile_crane',
                    'capacity' => '80 t',
                    'optional' => false,
                ]],
            ],
            'conflicts' => [],
            'model' => 'gpt-6-luna',
            'status' => App\\Platform\\Gpt\\Enums\\GptRecommendationStatus::PendingReview,
            'prompt_summary' => 'Seeded deterministic AI suggestion for Playwright verification.',
            'response_summary' => 'Assign AI E2E Operator and AI-CRN-901 for the planned lift window.',
            'usage' => ['prompt_tokens' => 400, 'completion_tokens' => 120, 'total_tokens' => 520],
            'cost_usd' => 0.0005,
            'generated_at' => now()->subMinute(),
            'latency_ms' => 120,
            'expires_at' => now()->addMinutes(14),
            'purge_at' => now()->addDays(90),
        ]);
    };

    $draftRec = $seedPending($draftJob);
    $a11yRec = $seedPending($a11yJob);
    $retryCtx = $ctxBuilder->buildForDispatchJob($retryJob);
    $retryRec = App\\Platform\\Gpt\\Models\\GptRecommendation::query()->create([
        'subject_type' => $retryJob->getMorphClass(),
        'subject_id' => $retryJob->id,
        'requested_by' => $manager->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => $retryCtx['context_hash'],
        'input_references' => $retryCtx['input_references'],
        'recommendation' => [],
        'conflicts' => [],
        'model' => 'gpt-6-luna',
        'status' => App\\Platform\\Gpt\\Enums\\GptRecommendationStatus::Failed,
        'prompt_summary' => 'Seeded failed AI suggestion for keyboard retry test.',
        'error_message' => 'GPT generation failed. Please retry.',
        'generated_at' => now()->subMinutes(2),
        'purge_at' => now()->addDays(90),
    ]);

    echo json_encode([
        'draft_job_id' => $draftJob->id,
        'draft_rec_id' => $draftRec->id,
        'draft_date' => $payload['draft_date'],
        'a11y_job_id' => $a11yJob->id,
        'a11y_rec_id' => $a11yRec->id,
        'a11y_date' => $payload['a11y_date'],
        'retry_job_id' => $retryJob->id,
        'retry_rec_id' => $retryRec->id,
        'working_job_id' => $workingJob->id,
        'operator_name' => $operator->name,
        'crane_code' => $crane->code,
        'crane_name' => $crane->name,
    ], JSON_THROW_ON_ERROR);
    exit(0);
}
`;

function runAiFixture<T>(
    action: 'seed' | 'cleanup' | 'state',
    payload: Record<string, unknown> = {},
): T {
    const stdout = execFileSync(
        'php',
        ['-r', AI_FIXTURE_PHP, operationsRoot, action, JSON.stringify(payload)],
        { encoding: 'utf8' },
    );

    return JSON.parse(stdout.trim()) as T;
}

function futureWindow(daysAhead: number): {
    date: string;
    start: string;
    end: string;
} {
    const start = new Date();
    start.setDate(start.getDate() + daysAhead);
    start.setHours(9, 0, 0, 0);
    const end = new Date(start.getTime() + 4 * 60 * 60 * 1000);
    const date = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;

    return { date, start: start.toISOString(), end: end.toISOString() };
}

async function applyTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
    await page.evaluate((nextTheme) => {
        window.localStorage.setItem('core2-theme-preference', nextTheme);
        document.documentElement.classList.toggle('dark', nextTheme === 'dark');
        document.documentElement.setAttribute('data-theme', nextTheme);
    }, theme);
}

test.describe('AI advice default-mode journeys & accessibility', () => {
    let seeded: AiDefaultFixtures;

    test.beforeAll(() => {
        const draftWindow = futureWindow(4);
        const a11yWindow = futureWindow(5);
        const retryWindow = futureWindow(6);
        const workingWindow = futureWindow(7);

        seeded = runAiFixture<AiDefaultFixtures>('seed', {
            draft_date: draftWindow.date,
            draft_start: draftWindow.start,
            draft_end: draftWindow.end,
            a11y_date: a11yWindow.date,
            a11y_start: a11yWindow.start,
            a11y_end: a11yWindow.end,
            retry_start: retryWindow.start,
            retry_end: retryWindow.end,
            working_start: workingWindow.start,
            working_end: workingWindow.end,
        });
    });

    test.afterAll(() => {
        runAiFixture('cleanup');
    });

    test('seeded suggestion on a draft dispatch opens the prefilled picker and saves, while a working dispatch hides default advice', async ({
        page,
    }) => {
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);

        // 1. Draft dispatch shows seeded suggestion card and hands off to the prefilled assignment picker
        await page.goto(`/operations/dispatch-jobs/${seeded.draft_job_id}`);
        const advisory = page.getByRole('region', { name: 'AI suggestion' });
        await expect(advisory).toBeVisible();
        await expect(advisory.getByText('Suggested resources')).toBeVisible();
        await expect(
            advisory.getByRole('checkbox', {
                name: `Select ${seeded.operator_name}`,
            }),
        ).toBeChecked();
        await expect(
            advisory.getByRole('checkbox', {
                name: `Select ${seeded.crane_code} · ${seeded.crane_name}`,
            }),
        ).toBeChecked();

        await advisory
            .getByRole('button', { name: 'Review & apply 1 crew & 1 asset' })
            .click();

        await expect(page).toHaveURL(
            new RegExp(
                `/operations/dispatch-jobs/${seeded.draft_job_id}\\?.*advice_id=${seeded.draft_rec_id}`,
            ),
        );
        expect(new URL(page.url()).searchParams.get('option_id')).toBeNull();

        await expect(
            page.getByText(
                `Prefilled from AI suggestion #${seeded.draft_rec_id}`,
            ),
        ).toBeVisible();

        const summary = page.getByRole('region', {
            name: 'Assignment summary',
        });
        await expect(summary).toBeVisible();
        await expect(
            summary.getByText(seeded.operator_name, { exact: true }),
        ).toBeVisible();
        await expect(
            summary.getByText(seeded.crane_code, { exact: true }),
        ).toBeVisible();

        await summary.getByRole('button', { name: 'Save assignment' }).click();

        await expect(
            page.getByText('Resources were assigned to AI-E2E-DRAFT-001.'),
        ).toBeVisible();
        expect(new URL(page.url()).searchParams.get('advice_id')).toBeNull();

        const savedState = runAiFixture<RecommendationState>('state', {
            rec_id: seeded.draft_rec_id,
            job_id: seeded.draft_job_id,
        });
        expect(savedState.status).toBe('accepted');
        expect(savedState.personnel_count).toBe(1);
        expect(savedState.asset_count).toBe(1);

        // 2. Live Working dispatch shows no default AI suggestion on the desk review panel or dispatch detail
        await page.goto(
            '/?view=dispatch&dispatch_view=in-progress&dispatch_q=AI-E2E-WORK-001',
        );
        await page
            .getByRole('region', { name: 'Dispatch list' })
            .getByRole('button', { name: /AI-E2E-WORK-001/ })
            .click();
        const details = page.getByRole('region', { name: 'Dispatch details' });
        await expect(details).toBeVisible();
        await expect(
            details.getByRole('region', { name: 'AI suggestion' }),
        ).toHaveCount(0);

        await page.goto(`/operations/dispatch-jobs/${seeded.working_job_id}`);
        await expect(
            page.getByRole('region', { name: 'AI suggestion' }),
        ).toHaveCount(0);
    });

    test('AI surfaces pass WCAG 2.2 AA axe & contrast in light/dark, keep countdown out of aria-live, announce status changes, and operate by keyboard', async ({
        page,
    }) => {
        test.setTimeout(120_000);
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);

        // 1. Dispatch Desk review panel with AI suggestion: axe + contrast in light & dark
        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.goto(
            `/?view=dispatch&dispatch_view=schedule&dispatch_date=${seeded.a11y_date}&dispatch_q=AI-E2E-A11Y-001`,
        );
        await page
            .getByRole('region', { name: 'Dispatch list' })
            .getByRole('button', { name: /AI-E2E-A11Y-001/ })
            .click();

        const deskDetails = page.getByRole('region', {
            name: 'Dispatch details',
        });
        await expect(deskDetails).toBeVisible();
        await deskDetails.getByRole('button', { name: 'Review →' }).click();
        await expect(page.locator('#dispatch-ai-assistance')).toBeVisible();

        for (const theme of ['light', 'dark'] as const) {
            await applyTheme(page, theme);
            const deskPanelAxe = await new AxeBuilder({ page })
                .include(
                    'aside[aria-label="Dispatch details"], [aria-label="Dispatch details"]',
                )
                .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
                .analyze();
            expect(
                deskPanelAxe.violations,
                `Dispatch Desk review panel axe (${theme})`,
            ).toEqual([]);
        }

        // 2. Dispatch Detail suggestion card: axe + contrast in light & dark
        await page.goto(`/operations/dispatch-jobs/${seeded.a11y_job_id}`);
        const advisory = page.getByRole('region', { name: 'AI suggestion' });
        await expect(advisory).toBeVisible();

        for (const theme of ['light', 'dark'] as const) {
            await applyTheme(page, theme);
            const cardAxe = await new AxeBuilder({ page })
                .include(
                    `section[aria-labelledby="dispatch-gpt-advisory-${seeded.a11y_job_id}"]`,
                )
                .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
                .analyze();
            expect(
                cardAxe.violations,
                `Dispatch Detail suggestion card axe (${theme})`,
            ).toEqual([]);
        }

        await applyTheme(page, 'light');

        // 3. Countdown sits outside aria-live and ticks without mutating the status live region
        const statusRegion = advisory.locator(
            '[role="status"][aria-live="polite"]',
        );
        await expect(statusRegion).toBeVisible();
        const initialStatusText = (await statusRegion.textContent()) ?? '';
        expect(initialStatusText).toContain('Suggested resources');
        expect(initialStatusText).not.toMatch(/\d+m \d+s left/);

        const countdown = advisory.getByText(/\(\d+m \d+s left\)/);
        await expect(countdown).toBeVisible();
        const countdownInsideLiveRegion = await countdown.evaluate((element) =>
            Boolean(
                element.closest('[aria-live], [role="status"], [role="alert"]'),
            ),
        );
        expect(countdownInsideLiveRegion).toBe(false);

        const initialCountdown = (await countdown.textContent()) ?? '';
        await expect
            .poll(async () => (await countdown.textContent()) ?? '', {
                timeout: 4_000,
            })
            .not.toBe(initialCountdown);
        expect(await statusRegion.textContent()).toBe(initialStatusText);

        // 4. Keyboard operation: Review & apply via Enter opens the prefilled picker
        const reviewButton = advisory.getByRole('button', {
            name: 'Review & apply 1 crew & 1 asset',
        });
        await reviewButton.focus();
        await expect(reviewButton).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(
            new RegExp(
                `/operations/dispatch-jobs/${seeded.a11y_job_id}\\?.*advice_id=${seeded.a11y_rec_id}`,
            ),
        );

        // 5. Keyboard operation: Decline / Dismiss modal safe focus, Escape focus return, and live-region announcement on submit
        await page.goto(`/operations/dispatch-jobs/${seeded.a11y_job_id}`);
        const declineButton = page
            .getByRole('region', { name: 'AI suggestion' })
            .getByRole('button', { name: 'Decline suggestion' });
        await declineButton.focus();
        await expect(declineButton).toBeFocused();
        await page.keyboard.press('Enter');

        const rejectDialog = page.getByRole('dialog', {
            name: 'Reject proposal',
        });
        await expect(rejectDialog).toBeVisible();
        await expect(
            rejectDialog.getByRole('button', { name: 'Keep proposal' }),
        ).toBeFocused();

        await page.keyboard.press('Escape');
        await expect(rejectDialog).toBeHidden();
        await expect(declineButton).toBeFocused();

        // Confirm decline via keyboard and verify live status region announces the state change
        await page.keyboard.press('Enter');
        await expect(rejectDialog).toBeVisible();
        const confirmReject = rejectDialog.getByRole('button', {
            name: 'Reject proposal',
        });
        await confirmReject.focus();
        await page.keyboard.press('Enter');
        await expect(rejectDialog).toBeHidden();
        await expect(
            page
                .getByRole('region', { name: 'AI suggestion' })
                .locator('[role="status"][aria-live="polite"]'),
        ).toContainText('Suggestion declined');

        // 6. Keyboard operation: Retry ("Try again") on a failed suggestion
        await page.goto(`/operations/dispatch-jobs/${seeded.retry_job_id}`);
        const retryCard = page.getByRole('region', { name: 'AI suggestion' });
        const retryButton = retryCard.getByRole('button', {
            name: 'Try again',
        });
        await expect(retryButton).toBeVisible();
        await retryButton.focus();
        await expect(retryButton).toBeFocused();

        const retryPost = page.waitForResponse(
            (response) =>
                new URL(response.url()).pathname ===
                    `/operations/gpt-recommendations/${seeded.retry_rec_id}/retry` &&
                response.request().method() === 'POST',
        );
        await page.keyboard.press('Enter');
        const retryResponse = await retryPost;
        expect(retryResponse.status()).toBeLessThan(400);
        await expect(
            retryCard.locator('[role="status"][aria-live="polite"]'),
        ).toContainText(
            /Suggested resources|No resources proposed|Suggestion queued|Finding suitable resources/,
        );
    });
});
