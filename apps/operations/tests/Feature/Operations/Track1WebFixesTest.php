<?php

use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\EmailOneTimeCode;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('allows resending a 2FA code after the 5-minute OTP expires while the 15-minute challenge session is active', function (): void {
    Mail::fake();

    $user = User::factory()->create([
        'username' => 'expired.otp.manager',
        'email' => 'expired.otp@example.com',
        'email_otp_enabled' => true,
        'email_verified_at' => now(),
        'is_active' => true,
    ]);
    $user->syncRoles([RoleName::OperationsManager->value]);

    $this->post('/login', [
        'username' => 'expired.otp.manager',
        'password' => 'password',
    ])->assertRedirect(route('login.challenge'));

    $sessionData = session('login.two_factor');
    expect($sessionData)->toBeArray()
        ->and($sessionData['session_expires_at'])->toBeGreaterThan($sessionData['expires_at']);

    // Advance past the 5-minute OTP expiry while staying inside the 15-minute challenge session.
    $this->travel(6)->minutes();
    RateLimiter::clear('email-otp-cooldown:'.$user->id.':'.EmailOneTimeCode::PURPOSE_LOGIN);

    $this->get('/login/challenge')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('auth/two-factor-challenge')
            ->where('expires_in_seconds', 0));

    $this->post('/login/challenge/resend')
        ->assertRedirect(route('login.challenge'))
        ->assertSessionHas('status', 'A new verification code has been sent to your email.');

    expect(session('login.two_factor.challenge_id'))->not->toBe($sessionData['challenge_id']);

    $this->get('/login/challenge')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('auth/two-factor-challenge')
            ->where('expires_in_seconds', fn (int $ttl): bool => $ttl > 200));

    // Once the 15-minute session window itself expires, resend destroys the challenge session and redirects to /login.
    $this->travel(20)->minutes();
    $this->post('/login/challenge/resend')
        ->assertRedirect(route('login'))
        ->assertSessionHasErrors(['username']);
    expect(session('login.two_factor'))->toBeNull();
});

it('normalizes invalid account tab query params to profile and exposes tracking access on /settings', function (): void {
    $manager = User::factory()->create(['email_verified_at' => now()]);
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $this->actingAs($manager)
        ->get('/account?tab=bogus-tab')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('account')
            ->where('current_tab', 'profile')
            ->where('can_view_tracking', true));

    $this->actingAs($manager)
        ->get('/settings?tab=security')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('account')
            ->where('current_tab', 'security')
            ->where('can_view_tracking', true));
});

it('includes sosHistory in reports, defaults fuel_tab logs/consumption to logged, exposes sos_enabled, and hydrates deep-linked records outside page 1', function (): void {
    config(['sos.enabled' => true]);

    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    $resolvedSos = SosIncident::factory()->create([
        'reporter_id' => $operator->id,
        'category' => SosIncidentCategory::SiteAccident,
        'status' => SosIncidentStatus::Resolved,
        'resolved_by' => $manager->id,
        'resolved_at' => now()->subDays(10),
        'resolution_code' => SosResolutionCode::WorkerSafe->value,
        'resolution_notes' => 'Cleared safely.',
    ]);

    // Reports section includes sosHistory and capabilities.sos_enabled
    $this->actingAs($manager)
        ->get('/?view=reports&report=sos')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->where('initial_section', 'reports')
            ->where('capabilities.sos_enabled', true)
            ->loadDeferredProps('workspace-reports', fn (Assert $section) => $section
                ->has('sosHistory', 1)
                ->where('sosHistory.0.id', (string) $resolvedSos->id)));

    // Fuel tab logs & consumption default to logged status when fuel_status is omitted
    FuelRequest::query()->create([
        'reference' => 'FR-SUB-1',
        'requester_id' => $operator->id,
        'quantity_litres' => 80,
        'fuel_type' => 'diesel',
        'purpose' => 'Pending request',
        'status' => FuelRequestStatus::Submitted,
    ]);
    $loggedFuel = FuelRequest::query()->create([
        'reference' => 'FR-LOG-1',
        'requester_id' => $operator->id,
        'quantity_litres' => 90,
        'fuel_type' => 'diesel',
        'purpose' => 'Logged request',
        'status' => FuelRequestStatus::Logged,
    ]);

    foreach (['logs', 'consumption'] as $tab) {
        $this->actingAs($manager)
            ->get("/?view=fuel&fuel_tab={$tab}")
            ->assertOk()
            ->assertInertia(fn (Assert $page) => $page
                ->loadDeferredProps('workspace-fuel', fn (Assert $section) => $section
                    ->where('fuelRequests_total', 1)
                    ->where('fuelRequests.0.id', $loggedFuel->id)));
    }

    // Deep-linked asset past page 1 (per_page=1) is hydrated
    $assetA = OperationalAsset::query()->create([
        'code' => 'CRN-AAA-01',
        'name' => 'Alpha Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Available,
    ]);
    $assetZ = OperationalAsset::query()->create([
        'code' => 'CRN-ZZZ-99',
        'name' => 'Zulu Crane',
        'kind' => 'crane',
        'status' => AssetStatus::Working,
    ]);

    $this->actingAs($manager)
        ->get("/?view=assets&asset_per_page=1&asset={$assetZ->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-assets', fn (Assert $section) => $section
                ->where('assets', fn ($assets): bool => collect($assets)->pluck('id')->all() === [$assetA->id])
                ->where('selectedAsset.id', $assetZ->id)));

    // Deep-linked fuel request past page 1 (per_page=1) is hydrated
    $oldestFuel = FuelRequest::query()->create([
        'reference' => 'FR-OLD-001',
        'requester_id' => $operator->id,
        'quantity_litres' => 50,
        'fuel_type' => 'diesel',
        'purpose' => 'Oldest fuel request',
        'status' => FuelRequestStatus::Submitted,
        'created_at' => now()->subDays(5),
    ]);

    $this->actingAs($manager)
        ->get("/?view=fuel&fuel_per_page=1&fuel_request={$oldestFuel->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-fuel', fn (Assert $section) => $section
                ->where('fuelRequests', fn ($requests): bool => collect($requests)->pluck('id')->contains($oldestFuel->id))));

    // Deep-linked job report past page 1 (per_page=1) is hydrated
    $job1 = DispatchJob::query()->create([
        'reference' => 'DSP-RPT-1',
        'client' => 'Client A',
        'title' => 'Older job',
        'site' => 'Site A',
        'status' => DispatchStatus::Completed,
        'priority' => DispatchPriority::Routine,
        'created_by' => $manager->id,
    ]);
    $job2 = DispatchJob::query()->create([
        'reference' => 'DSP-RPT-2',
        'client' => 'Client B',
        'title' => 'Newer job',
        'site' => 'Site B',
        'status' => DispatchStatus::Completed,
        'priority' => DispatchPriority::Routine,
        'created_by' => $manager->id,
    ]);
    $olderReport = JobReport::query()->create([
        'dispatch_job_id' => $job1->id,
        'author_id' => $operator->id,
        'work_summary' => 'Older completion report',
        'submitted_at' => now()->subDays(2),
    ]);
    JobReport::query()->create([
        'dispatch_job_id' => $job2->id,
        'author_id' => $operator->id,
        'work_summary' => 'Newer completion report',
        'submitted_at' => now(),
    ]);

    $this->actingAs($manager)
        ->get("/?view=reports&report_per_page=1&job_report={$olderReport->id}")
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-reports', fn (Assert $section) => $section
                ->where('jobReports', fn ($reports): bool => collect($reports)->pluck('id')->contains($olderReport->id))));

    // Malformed ?sos_incident= does not crash
    $this->actingAs($manager)
        ->get('/?view=sos&sos_incident=not-a-uuid')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->where('initial_section', 'sos'));
});

it('supports working, inspection, other, awaiting_parts, and maintenance asset filters cleanly', function (): void {
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    $working = OperationalAsset::query()->create([
        'code' => 'FLT-WRK-1',
        'name' => 'Working Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Working,
    ]);
    $working->inspections()->create([
        'technician_id' => $manager->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['brakes' => true],
        'completed_at' => now()->subHour(),
    ]);

    $inspecting = OperationalAsset::query()->create([
        'code' => 'FLT-INS-1',
        'name' => 'Inspecting Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::UnderInspection,
    ]);

    $parts = OperationalAsset::query()->create([
        'code' => 'FLT-PRT-1',
        'name' => 'Parts Wait Unit',
        'kind' => 'generator',
        'subtype' => 'diesel_gen',
        'status' => AssetStatus::AwaitingParts,
    ]);
    $parts->inspections()->create([
        'technician_id' => $manager->id,
        'type' => 'safety',
        'result' => 'passed',
        'checklist' => ['engine' => true],
        'completed_at' => now()->subHour(),
    ]);

    $query = app(WorkspaceAssetsQuery::class);

    expect(collect($query->paginate($manager, ['category' => 'working'])->items())->pluck('code')->all())
        ->toBe(['FLT-WRK-1'])
        ->and(collect($query->paginate($manager, ['category' => 'awaiting_parts'])->items())->pluck('code')->all())
        ->toBe(['FLT-PRT-1'])
        ->and(collect($query->paginate($manager, ['category' => 'maintenance'])->items())->pluck('code')->all())
        ->toBe(['FLT-PRT-1'])
        ->and(collect($query->paginate($manager, ['category' => 'other'])->items())->pluck('code')->all())
        ->toBe(['FLT-PRT-1'])
        ->and(collect($query->paginate($manager, ['category' => 'inspection'])->items())->pluck('code')->all())
        ->toBe(['FLT-INS-1']);
});

it('standardizes flash tone/message payloads and persists OperationsSummaryController audit after state', function (): void {
    Queue::fake();
    Storage::fake('private');

    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);

    // 1. NotificationController flash schema
    $notification = Notification::query()->create([
        'id' => (string) Str::uuid(),
        'type' => 'dispatch.assigned',
        'notifiable_type' => $manager->getMorphClass(),
        'notifiable_id' => $manager->id,
        'status' => 'unread',
        'data' => ['event' => 'dispatch.assigned', 'message' => 'Test'],
    ]);

    $this->actingAs($manager)
        ->from('/')
        ->post("/operations/notifications/{$notification->id}/read")
        ->assertRedirect('/')
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Notification marked as read.',
        ]);

    $this->actingAs($manager)
        ->from('/')
        ->post('/operations/notifications/read-all')
        ->assertRedirect('/')
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'All notifications marked as read.',
        ]);

    // 2. SosResponderController flash schema
    $sos = SosIncident::factory()->create([
        'reporter_id' => $operator->id,
        'status' => SosIncidentStatus::Active,
    ]);

    $this->actingAs($manager)
        ->from('/?view=sos')
        ->post("/operations/sos-incidents/{$sos->id}/acknowledge")
        ->assertRedirect('/?view=sos')
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Emergency acknowledged.',
        ]);

    // 3. AttachmentController flash schema
    $job = DispatchJob::query()->create([
        'reference' => 'DSP-FLASH-01',
        'client' => 'Flash Client',
        'title' => 'Flash Test Lift',
        'site' => 'Makati',
        'status' => DispatchStatus::Completed,
        'priority' => DispatchPriority::Routine,
        'created_by' => $manager->id,
    ]);
    $report = JobReport::query()->create([
        'dispatch_job_id' => $job->id,
        'author_id' => $operator->id,
        'work_summary' => 'Done',
        'submitted_at' => now(),
    ]);

    $this->actingAs($manager)
        ->from('/?view=reports')
        ->post('/operations/attachments', [
            'owner_type' => 'job_report',
            'owner_id' => $report->id,
            'kind' => 'document',
            'file' => UploadedFile::fake()->create('proof.pdf', 10, 'application/pdf'),
        ])
        ->assertRedirect('/?view=reports')
        ->assertSessionHas('flash', [
            'tone' => 'success',
            'message' => 'Attachment uploaded successfully.',
        ]);

    // 4. GptRecommendationController flash schema (reject)
    $recommendation = GptRecommendation::query()->create([
        'subject_type' => $job->getMorphClass(),
        'subject_id' => $job->id,
        'requested_by' => $manager->id,
        'purpose' => 'dispatch_assignment',
        'context_hash' => 'flash-test-hash',
        'input_references' => [],
        'recommendation' => ['summary' => 'Test advice'],
        'conflicts' => [],
        'model' => 'gpt-6-luna',
        'status' => 'pending_review',
        'expires_at' => now()->addMinutes(15),
    ]);

    $this->actingAs($manager)
        ->from('/?view=gpt-recommendations')
        ->post("/operations/gpt-recommendations/{$recommendation->id}/reject", [
            'reason' => 'Not needed',
        ])
        ->assertRedirect('/?view=gpt-recommendations')
        ->assertSessionHas('flash', [
            'tone' => 'info',
            'message' => 'GPT recommendation rejected.',
        ]);

    // 5. OperationsSummaryController writes AuditEvent.after (not after_state)
    $this->actingAs($manager)
        ->getJson('/operations/reports/daily-summary')
        ->assertOk();

    $dailyAudit = AuditEvent::query()
        ->where('action', 'reports.daily_summary_viewed')
        ->latest('id')
        ->first();
    expect($dailyAudit)->not->toBeNull()
        ->and($dailyAudit->after)->toBeArray()
        ->and($dailyAudit->after)->toHaveKey('summary_date');

    $this->actingAs($manager)
        ->getJson('/operations/reports/weekly-fuel-summary')
        ->assertOk();

    $weeklyAudit = AuditEvent::query()
        ->where('action', 'reports.weekly_fuel_summary_viewed')
        ->latest('id')
        ->first();
    expect($weeklyAudit)->not->toBeNull()
        ->and($weeklyAudit->after)->toBeArray()
        ->and($weeklyAudit->after)->toHaveKeys(['week_starting', 'week_ending']);
});
