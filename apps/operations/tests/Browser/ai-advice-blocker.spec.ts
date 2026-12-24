import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { browserFixtures, signIn } from './browser-fixtures';

type BlockerFixtures = {
    working_job_id: number;
    blocker_rec_id: number;
    broken_crane_code: string;
    option_1_code: string;
    option_1_name: string;
    option_1_id: number;
};

type BlockerState = {
    status: string;
    active_asset_codes: string[];
};

const operationsRoot = resolve(import.meta.dirname, '../..');

const BLOCKER_FIXTURE_PHP = `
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
putenv('OPENAI_BLOCKER_RESOLUTION_ENABLED=true');
$_ENV['BROADCAST_CONNECTION'] = 'null';
$_SERVER['BROADCAST_CONNECTION'] = 'null';

require_once $root . DIRECTORY_SEPARATOR . 'vendor' . DIRECTORY_SEPARATOR . 'autoload.php';
$app = require_once $root . DIRECTORY_SEPARATOR . 'bootstrap' . DIRECTORY_SEPARATOR . 'app.php';
$app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
$app['config']->set('broadcasting.default', 'null');
$app['config']->set('broadcasting.connections.null', ['driver' => 'null']);
$app['config']->set('services.openai.blocker_resolution_enabled', true);
Illuminate\\Support\\Facades\\Event::fake([App\\Platform\\Workspace\\Events\\WorkspaceUpdated::class]);

$ref = 'AI-BLK-WORK-001';
$assetCodes = ['AI-BLK-BRK', 'AI-BLK-OK'];
$email = 'ai.blk.worker@example.com';

$cleanup = static function () use ($ref, $assetCodes, $email): void {
    $jobIds = App\\Modules\\Dispatch\\Models\\DispatchJob::withTrashed()->where('reference', $ref)->pluck('id')->all();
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
    $userIds = App\\Platform\\Identity\\Models\\User::query()->where('email', $email)->pluck('id')->all();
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
    $codes = $job->assetAssignments()->whereNull('active_until')->with('asset')->get()->map(static fn ($a) => $a->asset?->code)->filter()->values()->all();
    echo json_encode([
        'status' => $rec->status->value,
        'active_asset_codes' => $codes,
    ], JSON_THROW_ON_ERROR);
    exit(0);
}

if ($action === 'seed') {
    $cleanup();
    $manager = App\\Platform\\Identity\\Models\\User::query()->where('username', 'browser.manager')->firstOrFail();

    $worker = new App\\Platform\\Identity\\Models\\User([
        'name' => 'AI Blocker Operator',
        'username' => 'ai.blk.worker',
        'email' => $email,
        'password' => Illuminate\\Support\\Facades\\Hash::make('password'),
    ]);
    $worker->forceFill(['email_verified_at' => now(), 'is_active' => true])->save();
    $worker->syncRoles([App\\Platform\\Identity\\Enums\\RoleName::CraneOperator->value]);
    App\\Platform\\Identity\\Models\\PersonnelProfile::query()->create(['user_id' => $worker->id, 'availability_status' => 'available']);
    App\\Platform\\Identity\\Models\\PersonnelCredential::query()->create([
        'user_id' => $worker->id,
        'kind' => 'operator_certification',
        'credential_number' => 'BLK-OP-' . $worker->id,
        'credential_type' => 'TESDA NC-II',
        'status' => 'active',
        'issued_at' => now()->subYear(),
        'expires_at' => now()->addYears(2),
    ]);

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

    $brokenCrane = $makeCrane('AI-BLK-BRK', 'AI Blocker Broken Crane');
    $makeCrane('AI-BLK-OK', 'AI Blocker Replacement Crane');

    $job = App\\Modules\\Dispatch\\Models\\DispatchJob::query()->create([
        'reference' => $ref,
        'client' => 'AI Blocker Client',
        'title' => 'AI Blocker Working Replacement Lift',
        'site' => 'North Yard Pier 5',
        'scheduled_start' => Carbon\\CarbonImmutable::parse($payload['start']),
        'scheduled_end' => Carbon\\CarbonImmutable::parse($payload['end']),
        'resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['crane' => 1]],
        'priority' => App\\Modules\\Dispatch\\Enums\\DispatchPriority::Routine,
        'status' => App\\Modules\\Dispatch\\Enums\\DispatchStatus::Working,
        'created_by' => $manager->id,
    ]);

    $job->personnelAssignments()->create([
        'user_id' => $worker->id,
        'assignment_type' => 'crane_operator',
        'response_status' => App\\Modules\\Assignment\\Enums\\AssignmentResponse::Accepted,
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);
    $job->assetAssignments()->create([
        'operational_asset_id' => $brokenCrane->id,
        'assignment_type' => 'crane',
        'assigned_by' => $manager->id,
        'active_from' => now()->subHour(),
    ]);
    $brokenCrane->update(['status' => App\\Shared\\Assets\\Enums\\AssetStatus::UnderMaintenance]);

    $ctx = app(App\\Platform\\Gpt\\Services\\BlockerResolutionContextBuilder::class)->buildForDispatchJob($job);
    if ($ctx === null || ($ctx['context']['options'] ?? []) === []) {
        fwrite(STDERR, 'No blocker options built for working dispatch');
        exit(1);
    }

    $ranked = array_map(
        static fn (array $opt): array => ['id' => $opt['id'], 'focus' => 'readiness'],
        $ctx['context']['options'],
    );
    $formatted = app(App\\Platform\\Gpt\\Services\\BlockerAdviceFormatter::class)->build($ctx['context'], $ranked);

    $rec = App\\Platform\\Gpt\\Models\\GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $manager->id,
        'purpose' => 'dispatch_blocker_resolution',
        'context_hash' => $ctx['context_hash'],
        'automation_hash' => $ctx['automation_hash'],
        'input_references' => $ctx['input_references'],
        'recommendation' => $formatted,
        'conflicts' => [],
        'model' => count($ranked) <= 1 ? 'rules' : 'gpt-6-luna',
        'status' => App\\Platform\\Gpt\\Enums\\GptRecommendationStatus::PendingReview,
        'prompt_summary' => $ctx['prompt_summary'],
        'response_summary' => $formatted['summary'],
        'generated_at' => now()->subMinute(),
        'expires_at' => now()->addMinutes(14),
        'purge_at' => now()->addDays(90),
    ]);

    $firstCandidate = App\\Shared\\Assets\\Models\\OperationalAsset::query()->findOrFail((int) $ctx['context']['options'][0]['candidate_id']);

    echo json_encode([
        'working_job_id' => $job->id,
        'blocker_rec_id' => $rec->id,
        'broken_crane_code' => $brokenCrane->code,
        'option_1_code' => $firstCandidate->code,
        'option_1_name' => $firstCandidate->name,
        'option_1_id' => $firstCandidate->id,
    ], JSON_THROW_ON_ERROR);
    exit(0);
}
`;

function runBlockerFixture<T>(
    action: 'seed' | 'cleanup' | 'state',
    payload: Record<string, unknown> = {},
): T {
    const stdout = execFileSync(
        'php',
        [
            '-r',
            BLOCKER_FIXTURE_PHP,
            operationsRoot,
            action,
            JSON.stringify(payload),
        ],
        { encoding: 'utf8' },
    );

    return JSON.parse(stdout.trim()) as T;
}

async function applyTheme(page: Page, theme: 'light' | 'dark'): Promise<void> {
    await page.evaluate((nextTheme) => {
        window.localStorage.setItem('core2-theme-preference', nextTheme);
        document.documentElement.classList.toggle('dark', nextTheme === 'dark');
        document.documentElement.setAttribute('data-theme', nextTheme);
    }, theme);
}

test.describe('Blocker mode on a Working dispatch (OPENAI_BLOCKER_RESOLUTION_ENABLED=true)', () => {
    test.skip(
        process.env.OPENAI_BLOCKER_RESOLUTION_ENABLED !== 'true',
        'Requires OPENAI_BLOCKER_RESOLUTION_ENABLED=true in local test environment',
    );

    let seeded: BlockerFixtures;

    test.beforeAll(() => {
        const start = new Date();
        start.setDate(start.getDate() + 8);
        start.setHours(9, 0, 0, 0);
        const end = new Date(start.getTime() + 4 * 60 * 60 * 1000);

        seeded = runBlockerFixture<BlockerFixtures>('seed', {
            start: start.toISOString(),
            end: end.toISOString(),
        });
    });

    test.afterAll(() => {
        runBlockerFixture('cleanup');
    });

    test('blocker card passes WCAG 2.2 AA axe & contrast in light/dark and clicking an option opens the prefilled ReassignmentModal on a Working dispatch', async ({
        page,
    }) => {
        test.setTimeout(120_000);
        const fixtures = browserFixtures();
        await signIn(page, fixtures.users.manager, fixtures.password);

        await page.setViewportSize({ width: 1440, height: 1000 });
        await page.goto(
            '/?view=dispatch&dispatch_view=in-progress&dispatch_q=AI-BLK-WORK-001',
        );
        await page
            .getByRole('region', { name: 'Dispatch list' })
            .getByRole('button', { name: /AI-BLK-WORK-001/ })
            .click();

        const deskDetails = page.getByRole('region', {
            name: 'Dispatch details',
        });
        await expect(deskDetails).toBeVisible();
        await deskDetails.getByRole('button', { name: 'Review →' }).click();

        const blockerPanel = page.locator('#dispatch-ai-assistance');
        await expect(blockerPanel).toBeVisible();
        await expect(
            blockerPanel.getByText(seeded.option_1_code),
        ).toBeVisible();

        const reviewOptionLink = blockerPanel.getByRole('link', {
            name: new RegExp(`Review ${seeded.option_1_name}`),
        });
        await expect(reviewOptionLink).toBeVisible();

        // Accessibility & contrast check on blocker card in both light and dark modes
        for (const theme of ['light', 'dark'] as const) {
            await applyTheme(page, theme);
            const blockerAxe = await new AxeBuilder({ page })
                .include('#dispatch-ai-assistance')
                .withTags(['wcag2a', 'wcag21aa', 'wcag22aa'])
                .analyze();
            expect(
                blockerAxe.violations,
                `Blocker advisory card axe (${theme})`,
            ).toEqual([]);
        }

        await applyTheme(page, 'light');

        // Navigate via keyboard (Enter) to the Working dispatch page with advice_id + option_id
        await reviewOptionLink.focus();
        await expect(reviewOptionLink).toBeFocused();
        await page.keyboard.press('Enter');

        await expect(page).toHaveURL(
            new RegExp(
                `/operations/dispatch-jobs/${seeded.working_job_id}\\?.*advice_id=${seeded.blocker_rec_id}.*option_id=1`,
            ),
        );

        // FieldExecutionWorkspace renders AND auto-opens ReassignmentModal prefilled with option #1
        await expect(
            page.getByRole('navigation', { name: 'Execution view sections' }),
        ).toBeVisible();

        const modal = page.getByRole('dialog');
        await expect(modal).toBeVisible();
        await expect(
            modal.getByText(seeded.option_1_code).first(),
        ).toBeVisible();

        const confirmReplace = modal.getByRole('button', {
            name: 'Replace equipment',
        });
        await expect(confirmReplace).toBeEnabled();

        await modal
            .getByLabel(/Reassignment reason/i)
            .fill('Replacing crane under maintenance via blocker advice');
        await confirmReplace.click();

        await expect(modal).toBeHidden();
        await expect(
            page.getByText('Assignments were updated for AI-BLK-WORK-001.'),
        ).toBeVisible();

        const state = runBlockerFixture<BlockerState>('state', {
            rec_id: seeded.blocker_rec_id,
            job_id: seeded.working_job_id,
        });
        expect(state.status).toBe('accepted');
        expect(state.active_asset_codes).toContain(seeded.option_1_code);
        expect(state.active_asset_codes).not.toContain(
            seeded.broken_crane_code,
        );
    });
});
