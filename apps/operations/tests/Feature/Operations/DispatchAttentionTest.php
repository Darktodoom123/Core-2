<?php

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Queries\DispatchActivationReadinessQuery;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchHandoff;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchJobDelay;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\DispatchDeskIncomingQuery;
use App\Platform\Workspace\Queries\WorkspaceBadgesQuery;
use App\Platform\Workspace\Support\WorkspaceRecordData;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = attentionUser('Attention manager', RoleName::OperationsManager);
});

function attentionUser(string $name, RoleName $role = RoleName::CraneOperator): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([$role->value]);

    return $user;
}

/** @param array<string, mixed> $attributes */
function attentionJob(User $creator, string $status, array $attributes = []): DispatchJob
{
    static $slot = 0;
    $slot++;

    return DispatchJob::query()->create([
        'reference' => 'ATT-'.Str::random(10),
        'client' => 'Attention client',
        'title' => 'Attention work',
        'site' => 'Manila',
        'status' => $status,
        'priority' => 'routine',
        'scheduled_start' => now()->addDays($slot + 2)->startOfHour(),
        'scheduled_end' => now()->addDays($slot + 2)->startOfHour()->addHours(4),
        'created_by' => $creator->id,
        ...$attributes,
    ]);
}

function attentionCrew(DispatchJob $job, User $person, string $type = 'crane_operator'): DispatchPersonnelAssignment
{
    return $job->personnelAssignments()->create([
        'user_id' => $person->id,
        'assignment_type' => $type,
        'assigned_by' => $job->created_by,
        'active_from' => now()->subHour(),
    ]);
}

function attentionDecline(DispatchJob $job, User $person, string $reason = 'Sick today', ?CarbonInterface $at = null, string $type = 'crane_operator'): DispatchPersonnelAssignment
{
    $at ??= now()->subMinutes(10);
    $assignment = attentionCrew($job, $person, $type);
    $assignment->forceFill([
        'created_at' => $at->copy()->subHours(6),
        'response_status' => 'rejected',
        'responded_at' => $at,
        'response_reason' => $reason,
        'active_until' => $at,
    ])->save();

    return $assignment;
}

function attentionUnit(DispatchJob $job, AssetStatus $status = AssetStatus::Available, bool $cleared = true, string $kind = 'mobile_crane'): OperationalAsset
{
    $asset = OperationalAsset::query()->create([
        'code' => 'ATT-'.Str::random(8), 'name' => 'Attention unit', 'kind' => $kind, 'status' => $status,
    ]);
    if ($cleared) {
        $asset->inspections()->create([
            'technician_id' => $job->created_by, 'type' => 'daily_safety', 'result' => 'passed',
            'checklist' => ['ok' => true], 'completed_at' => now()->subDay(),
        ]);
    }
    $job->assetAssignments()->create([
        'operational_asset_id' => $asset->id, 'assignment_type' => $kind,
        'assigned_by' => $job->created_by, 'active_from' => now()->subHour(),
    ]);

    return $asset;
}

function attentionDelay(DispatchJob $job, User $reporter): void
{
    DispatchJobDelay::query()->create([
        'workspace_key' => 'operations', 'dispatch_job_id' => $job->id, 'reported_by' => $reporter->id,
        'context' => 'transit', 'reason' => 'traffic', 'reason_label' => 'Traffic', 'estimated_minutes' => 45,
        'job_version' => 1, 'reported_at' => now()->subMinutes(50), 'command_id' => (string) Str::uuid(),
    ]);
}

/** @return array<string, list<string>> attention causes by reference, for every job the desk lists */
function attentionCauses(User $viewer): array
{
    return collect(test()->actingAs($viewer)
        ->getJson('/operations/dispatch-desk/jobs?'.http_build_query([
            'view' => 'schedule', 'ends_after' => now()->subYear()->toIso8601String(), 'starts_before' => now()->addYear()->toIso8601String(),
        ]))->assertOk()->json('jobs'))->pluck('attention_causes', 'reference')->all();
}

/** @return list<string> references the "Needs attention" filter opens */
function attentionReferences(User $viewer): array
{
    $response = test()->actingAs($viewer)->getJson('/operations/dispatch-desk/jobs?view=schedule&attention=1')->assertOk();
    expect($response->json('attention_total'))->toBe($response->json('total'))
        ->and($response->json('desk_counts.needs_attention'))->toBe($response->json('total'));

    return array_column($response->json('jobs'), 'reference');
}

it('shows an unreplaced decline apart from the current crew until someone of that type is assigned', function (): void {
    $job = attentionJob($this->manager, 'scheduled');
    attentionUnit($job);
    $first = attentionUser('Noel Castillo');
    $second = attentionUser('Second Decliner');
    attentionDecline($job, $first, 'Sick today', now()->subHours(2));
    $latest = attentionDecline($job, $second, 'On another site', now()->subHour());
    attentionDecline($job, attentionUser('Driver Decliner'), 'No licence with me', now()->subHours(3), 'driver');
    $payload = fn (): array => $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->viewData('page')['props']['job'];

    $shown = $payload();
    expect(array_column($shown['declined_assignments'], 'name'))->toBe(['Second Decliner', 'Noel Castillo', 'Driver Decliner'])
        ->and($shown['declined_assignments'][0])->toBe([
            'assignment_id' => $latest->id,
            'user_id' => $second->id,
            'name' => 'Second Decliner',
            'type' => 'crane_operator',
            'type_label' => 'Crane operator',
            'reason' => 'On another site',
            'responded_at' => $latest->responded_at->toIso8601String(),
        ])
        ->and($shown['declined_assignments'][2]['type_label'])->toBe('Driver')
        ->and($shown['personnel_assignments'])->toBe([]);

    // One person fills one gap, and leaves the other type's decline open.
    attentionCrew($job, attentionUser('Replacement'));
    expect(array_column($payload()['declined_assignments'], 'name'))->toBe(['Second Decliner', 'Driver Decliner']);
    attentionCrew($job, attentionUser('Second Replacement'));
    expect(array_column($payload()['declined_assignments'], 'name'))->toBe(['Driver Decliner']);
});

it('shows one gap when the replacement declines too, and none once it is filled', function (): void {
    $job = attentionJob($this->manager, 'dispatched');
    attentionDecline($job, attentionUser('First'), 'Sick', now()->subHours(3));
    $standIn = attentionDecline($job, attentionUser('Stand-in'), 'Too far', now()->subHour());
    $standIn->forceFill(['created_at' => now()->subHours(2)])->save();
    $names = fn (): array => $job->unreplacedDeclines()->with('user')->get()->pluck('user.name')->all();

    expect($names())->toBe(['Stand-in']);
    $final = attentionCrew($job, attentionUser('Final'));
    expect($names())->toBe([]);

    // Someone taken off the job again fills nothing.
    $final->forceFill(['active_until' => now()->subMinute()])->save();
    expect($names())->toBe(['Stand-in']);
});

it('sends the same decline to the desk, the workspace snapshot and the job list', function (): void {
    $job = attentionJob($this->manager, 'dispatched');
    attentionDecline($job, attentionUser('Noel Castillo'));

    $desk = $this->actingAs($this->manager)->getJson('/operations/dispatch-desk/jobs?view=in-progress')->assertOk()->json('jobs.0');
    $snapshot = OperationsWorkspaceViewModel::jobs(app(WorkspaceRecordData::class)->fetchJobs($this->manager, true))[0];
    $index = $this->getJson('/operations/dispatch-jobs')->assertOk()->json('data.data.0');

    expect($desk['declined_assignments'])->toHaveCount(1)
        ->and($snapshot['declined_assignments'])->toBe($desk['declined_assignments'])
        ->and($index['declined_assignments'])->toBe($desk['declined_assignments']);
});

it('drops declines once the job has ended', function (string $status): void {
    $job = attentionJob($this->manager, $status);
    attentionDecline($job, attentionUser('Noel Castillo'));

    expect($this->actingAs($this->manager)->getJson('/operations/dispatch-desk/jobs?view=history')->assertOk()->json('jobs.0.declined_assignments'))->toBe([])
        ->and(app(WorkspaceBadgesQuery::class)->forUser($this->manager)['dispatch_needs_action']['declined'])->toBe(0);
})->with(['completed', 'cancelled']);

it('never shows a colleague\'s decline to someone who may only see their own assignments', function (): void {
    $operator = attentionUser('Own work only');
    $job = attentionJob($this->manager, 'scheduled');
    attentionCrew($job, $operator, 'driver');
    attentionUnit($job);
    attentionDecline($job, attentionUser('Private Colleague'), 'Private medical reason');
    $limited = attentionUser('Limited viewer');
    $limited->givePermissionTo(PermissionName::DispatchViewAll->value);

    foreach ([[$operator, false], [$limited, false], [$this->manager, true]] as [$viewer, $sees]) {
        $response = $this->actingAs($viewer)->get("/operations/dispatch-jobs/{$job->id}");
        $body = $response->getContent();
        expect(str_contains((string) $body, 'Private medical reason'))->toBe($sees);
        $badge = app(WorkspaceBadgesQuery::class)->forUser($viewer)['dispatch_needs_action'];
        expect($badge['declined'])->toBe($sees ? 1 : 0);
        $snapshot = OperationsWorkspaceViewModel::jobs(app(WorkspaceRecordData::class)->fetchJobs($viewer, $viewer->can(PermissionName::AssignmentsViewAll->value)));
        expect($snapshot[0]['declined_assignments'])->toHaveCount($sees ? 1 : 0);
    }
});

it('calls a running job fine when its unit is only out on it, and flags it for a real problem', function (): void {
    $fine = attentionJob($this->manager, 'working');
    attentionCrew($fine, attentionUser('Fine crew'));
    attentionUnit($fine, AssetStatus::Working);
    $assigned = attentionJob($this->manager, 'dispatched');
    attentionCrew($assigned, attentionUser('Assigned crew'));
    attentionUnit($assigned, AssetStatus::Assigned);

    $delayed = attentionJob($this->manager, 'en_route');
    attentionCrew($delayed, $driver = attentionUser('Late crew'));
    attentionUnit($delayed, AssetStatus::Assigned);
    attentionDelay($delayed, $driver);
    $broken = attentionJob($this->manager, 'working');
    attentionCrew($broken, attentionUser('Broken crew'));
    attentionUnit($broken, AssetStatus::UnderMaintenance);
    $blocked = attentionJob($this->manager, 'working');
    attentionCrew($blocked, attentionUser('Blocked crew'));
    attentionUnit($blocked, AssetStatus::Working)->maintenanceWorkOrders()->create([
        'technician_id' => $this->manager->id, 'status' => 'open', 'defect' => 'Brakes', 'dispatch_blocking' => true,
    ]);
    $uncleared = attentionJob($this->manager, 'working');
    attentionCrew($uncleared, attentionUser('Uncleared crew'));
    attentionUnit($uncleared, AssetStatus::Working, cleared: false);

    expect(attentionCauses($this->manager))->toMatchArray([
        $fine->reference => [],
        $assigned->reference => [],
        $delayed->reference => ['delayed'],
        $broken->reference => ['unit_problem'],
        $blocked->reference => ['unit_problem'],
        $uncleared->reference => ['unit_problem'],
    ])->and(attentionReferences($this->manager))->toEqualCanonicalizing([
        $delayed->reference, $broken->reference, $blocked->reference, $uncleared->reference,
    ]);
});

it('flags draft, pending and scheduled jobs that are short of the crew or equipment they need', function (string $status): void {
    $empty = attentionJob($this->manager, $status);
    $noCrew = attentionJob($this->manager, $status);
    attentionUnit($noCrew);
    $noUnit = attentionJob($this->manager, $status);
    attentionCrew($noUnit, attentionUser('Alone'));
    $complete = attentionJob($this->manager, $status);
    attentionCrew($complete, attentionUser('Complete crew'));
    attentionUnit($complete);
    $needs = ['personnel' => ['crane_operator' => 1, 'driver' => 1], 'assets' => ['mobile_crane' => 1, 'truck' => 1]];
    $short = attentionJob($this->manager, $status, ['resource_requirements' => $needs]);
    attentionCrew($short, attentionUser('Only operator'));
    attentionUnit($short);
    $full = attentionJob($this->manager, $status, ['resource_requirements' => $needs]);
    attentionCrew($full, attentionUser('Full operator'));
    attentionCrew($full, attentionUser('Full driver'), 'driver');
    attentionUnit($full);
    attentionUnit($full, kind: 'truck');
    $emptyTomorrow = attentionJob($this->manager, 'cancelled');

    expect(collect(attentionCauses($this->manager))->all())->toMatchArray([
        $empty->reference => ['crew_missing', 'equipment_missing'],
        $noCrew->reference => ['crew_missing'],
        $noUnit->reference => ['equipment_missing'],
        $complete->reference => [],
        $short->reference => ['crew_missing', 'equipment_missing'],
        $full->reference => [],
    ])->and(attentionReferences($this->manager))->toEqualCanonicalizing([
        $empty->reference, $noCrew->reference, $noUnit->reference, $short->reference,
    ])->not->toContain($emptyTomorrow->reference);

    // The header counts the jobs, not the people or units that are missing.
    expect($this->actingAs($this->manager)->getJson('/operations/dispatch-desk/jobs?view=in-progress')->json('desk_counts.needs_assignment'))->toBe(4)
        ->and($this->getJson('/operations/dispatch-desk/jobs?view=schedule&q=&ends_after=2020-01-01T00:00:00Z&starts_before=2040-01-01T00:00:00Z&needs_assignment=1')->json('total'))->toBe(4);
})->with(['draft', 'pending_approval', 'scheduled']);

it('flags declines and overlaps, and stops flagging a decline once replaced', function (): void {
    $declined = attentionJob($this->manager, 'working');
    attentionUnit($declined, AssetStatus::Working);
    attentionDecline($declined, attentionUser('Declined on site'));
    $window = ['scheduled_start' => now()->addDays(60), 'scheduled_end' => now()->addDays(60)->addHours(4)];
    $shared = attentionUser('Double booked');
    $left = attentionJob($this->manager, 'scheduled', $window);
    $right = attentionJob($this->manager, 'scheduled', $window);
    foreach ([$left, $right] as $job) {
        attentionCrew($job, $shared);
        attentionUnit($job);
    }

    expect(attentionCauses($this->manager))->toMatchArray([
        $declined->reference => ['crew_declined'],
        $left->reference => ['schedule_overlap'],
        $right->reference => ['schedule_overlap'],
    ]);

    attentionCrew($declined, attentionUser('Stand-in'));
    expect(attentionCauses($this->manager)[$declined->reference])->toBe([]);
});

it('flags a pending approval only for someone who may decide it', function (): void {
    $job = attentionJob($this->manager, 'scheduled');
    attentionCrew($job, attentionUser('Approval crew'));
    attentionUnit($job);
    $requester = attentionUser('Custom approver');
    $requester->syncRoles([]);
    $requester->givePermissionTo(array_map(static fn (PermissionName $permission): string => $permission->value, [
        PermissionName::DispatchViewAll, PermissionName::AssignmentsViewAll, PermissionName::AssignmentsApprove,
    ]));
    ApprovalRequest::query()->create([
        'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id, 'kind' => 'reassignment_override',
        'requested_changes' => [], 'status' => 'pending', 'requested_by' => $requester->id,
    ]);

    expect(attentionCauses($this->manager)[$job->reference])->toBe(['approval_pending'])
        ->and(attentionReferences($requester))->toBe([]);
});

it('counts what waits on the Dispatch page once per job', function (): void {
    $both = attentionJob($this->manager, 'working');
    attentionDecline($both, $late = attentionUser('Late decliner'));
    attentionDecline($both, attentionUser('Another decliner'));
    attentionDelay($both, $late);
    attentionDelay($both, $late);
    attentionDecline(attentionJob($this->manager, 'scheduled'), attentionUser('Planned decliner'));
    $onlyLate = attentionJob($this->manager, 'en_route');
    attentionDelay($onlyLate, $late);
    // A delay reported before the job ended or went back to draft is no longer current.
    attentionDelay(attentionJob($this->manager, 'completed'), $late);
    attentionDelay(attentionJob($this->manager, 'draft'), $late);

    $client = Client::query()->create(['code' => 'ATT-CL', 'company_name' => 'Attention client', 'status' => 'active']);
    ServiceRequest::query()->create([
        'reference' => 'JO-ATT-1', 'client_id' => $client->id, 'created_by' => $this->manager->id, 'business_line' => 'service',
        'project_name' => 'Lift', 'service_type' => 'crane_lift', 'location' => 'Manila', 'priority' => 'routine',
        'status' => 'submitted', 'requirements' => [],
    ]);
    $incoming = app(DispatchDeskIncomingQuery::class)->counts($this->manager)['total'];

    expect($incoming)->toBe(1)
        ->and(app(WorkspaceBadgesQuery::class)->forUser($this->manager)['dispatch_needs_action'])->toBe([
            'total' => 4, 'incoming' => 1, 'declined' => 2, 'delayed' => 2, 'ready_to_send' => 0, 'plan_missing' => 0,
        ]);

    $nobody = User::factory()->create();
    $nobody->syncRoles([]);
    expect(app(WorkspaceBadgesQuery::class)->forUser($nobody)['dispatch_needs_action'])->toBe([
        'total' => 0, 'incoming' => 0, 'declined' => 0, 'delayed' => 0, 'ready_to_send' => 0, 'plan_missing' => 0,
    ]);
});

it('keeps desk queries fixed however many jobs the calendar shows', function (): void {
    $seed = function (int $jobs): void {
        for ($index = 0; $index < $jobs; $index++) {
            $job = attentionJob($this->manager, 'dispatched', [
                'scheduled_start' => now()->addDays(3), 'scheduled_end' => now()->addDays(3)->addHours(4),
            ]);
            attentionDecline($job, attentionUser("Decliner {$index}"));
            attentionUnit($job);
        }
    };
    $count = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->actingAs($this->manager)->getJson('/operations/dispatch-desk/jobs?'.http_build_query([
            'view' => 'schedule', 'calendar' => 1, 'ends_after' => now()->toIso8601String(), 'starts_before' => now()->addWeek()->toIso8601String(),
        ]))->assertOk();
        $queries = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $queries;
    };

    $seed(2);
    $count();
    $few = $count();
    $seed(30);

    expect($count())->toBe($few);
});

it('replaces a declined person on a running job by adding someone, without ending anything', function (): void {
    $job = attentionJob($this->manager, 'dispatched', ['version' => 3]);
    attentionUnit($job, AssetStatus::Assigned);
    $declined = attentionDecline($job, $decliner = attentionUser('Noel Castillo'));
    $replacement = attentionUser('Able Replacement');
    $post = fn (User $person) => $this->actingAs($this->manager)->post("/operations/dispatch-jobs/{$job->id}/reassign", [
        'personnel' => [['user_id' => $person->id, 'assignment_type' => 'crane_operator']],
        'reason' => 'Declined by the first operator',
        'version' => $job->refresh()->version,
    ]);

    // The normal eligibility rules still apply.
    $post($replacement)->assertSessionHasErrors('personnel');
    $replacement->personnelCredentials()->create([
        'kind' => 'operator_certification', 'credential_number' => 'OC-1', 'credential_type' => 'NC II', 'status' => 'active',
        'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(),
    ]);
    $post($replacement)->assertSessionHasNoErrors()->assertRedirect("/operations/dispatch-jobs/{$job->id}");

    expect($job->refresh()->status)->toBe(DispatchStatus::Dispatched)
        ->and($job->version)->toBe(4)
        ->and($job->personnelAssignments()->whereNull('active_until')->sole()->user_id)->toBe($replacement->id)
        ->and($declined->refresh()->response_reason)->toBe('Sick today')
        ->and($declined->user_id)->toBe($decliner->id)
        ->and($job->assetAssignments()->whereNull('active_until')->count())->toBe(1)
        ->and(attentionCauses($this->manager)[$job->reference])->toBe([]);
});

it('leaves the field API as it was: no declines, causes or decline marks', function (): void {
    $job = attentionJob($this->manager, 'dispatched');
    $operator = attentionUser('Field Operator');
    attentionCrew($job, $operator);
    attentionDecline($job, attentionUser('Declined Colleague'), 'Private reason', now()->subHour(), 'driver');
    attentionDelay($job, $operator);
    $token = $operator->createToken('Mobile Token')->plainTextToken;

    foreach (['/api/v1/dispatch-jobs', "/api/v1/dispatch-jobs/{$job->id}"] as $url) {
        $body = $this->withToken($token)->getJson($url)->assertOk()->assertSee($job->reference)->getContent();
        expect($body)->not->toContain('declined_assignments')
            ->not->toContain('attention_causes')
            ->not->toContain('declined_this_job')
            ->not->toContain('Declined Colleague')
            ->not->toContain('Private reason');
    }
});

it('never lets readiness name a unit the page does not list', function (): void {
    $job = attentionJob($this->manager, 'scheduled');
    attentionUnit($job);
    $uncleared = attentionUnit($job, cleared: false);
    $page = fn (): array => $this->actingAs($this->manager)
        ->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->viewData('page')['props'];

    $both = $page();
    expect(implode(' ', $both['activation']['blockers']))->toContain($uncleared->code)
        ->and(array_column($both['job']['asset_assignments'], 'code'))->toContain($uncleared->code);

    $job->assetAssignments()->where('operational_asset_id', $uncleared->id)->update(['active_until' => now()]);
    $ended = $page();
    expect(implode(' ', $ended['activation']['blockers']))->not->toContain($uncleared->code)
        ->and(array_column($ended['job']['asset_assignments'], 'code'))->not->toContain($uncleared->code);
});

it('flags a job that should have started or ended, as information only', function (): void {
    $this->travelTo(now()->startOfDay()->addHours(12));
    $window = static fn (int $start, int $end): array => [
        'scheduled_start' => now()->addHours($start), 'scheduled_end' => now()->addHours($end),
    ];
    $make = function (string $status, array $window): DispatchJob {
        $job = attentionJob($this->manager, $status, $window);
        attentionCrew($job, attentionUser('Crew '.$job->id));
        attentionUnit($job, AssetStatus::Assigned);

        return $job;
    };
    $waiting = $make('scheduled', $window(-3, 2));
    $sent = $make('dispatched', $window(-4, 1));
    // Legacy: an accepted job has not started either (BR-DSP-021).
    $accepted = $make('accepted', $window(-2, 3));
    $overrun = $make('en_route', $window(-6, -1));
    $neverLeft = $make('dispatched', $window(-6, -2));
    $onTime = $make('working', $window(-2, 2));
    $future = $make('dispatched', $window(2, 4));
    $late = $make('dispatched', $window(-1, 5));
    attentionDelay($late, attentionUser('Reporter'));
    $done = $make('completed', $window(-8, -5));

    expect(attentionCauses($this->manager))->toMatchArray([
        $waiting->reference => ['not_started', 'ready_to_send'],
        $sent->reference => ['not_started'],
        $accepted->reference => ['not_started'],
        $overrun->reference => ['past_end'],
        $neverLeft->reference => ['not_started', 'past_end'],
        $onTime->reference => [],
        $future->reference => [],
        $late->reference => ['delayed', 'not_started'],
    ]);

    $flagged = [
        $waiting->reference, $sent->reference, $accepted->reference,
        $overrun->reference, $neverLeft->reference, $late->reference,
    ];
    expect(attentionReferences($this->manager))->toEqualCanonicalizing($flagged)
        ->not->toContain($done->reference, $onTime->reference, $future->reference);

    // "Late or delayed" on In progress and on the menu badge: each job once.
    $lateInProgress = array_values(array_diff($flagged, [$waiting->reference]));
    $filtered = $this->actingAs($this->manager)->getJson('/operations/dispatch-desk/jobs?view=in-progress&delayed=1')->assertOk();
    expect(array_column($filtered->json('jobs'), 'reference'))->toEqualCanonicalizing($lateInProgress)
        ->and(app(WorkspaceBadgesQuery::class)->forUser($this->manager)['dispatch_needs_action'])->toBe([
            'total' => 6, 'incoming' => 0, 'declined' => 0, 'delayed' => 6, 'ready_to_send' => 1, 'plan_missing' => 0,
        ]);

    // Nothing about the job changes: late is shown, never acted on.
    expect($waiting->refresh()->status)->toBe(DispatchStatus::Scheduled)
        ->and($overrun->refresh()->status)->toBe(DispatchStatus::EnRoute);
});

it('flags a draft that is past its planned end without calling it not started', function (): void {
    $this->travelTo(now()->startOfDay()->addHours(12));
    $draft = attentionJob($this->manager, 'draft', [
        'scheduled_start' => now()->subHours(5), 'scheduled_end' => now()->subHour(),
    ]);
    attentionCrew($draft, attentionUser('Draft crew'));
    attentionUnit($draft);

    expect(attentionCauses($this->manager)[$draft->reference])->toBe(['past_end', 'ready_to_send']);
});

/** A job with one operator and one unit saved, starting at the given time. */
function attentionComplete(User $creator, string $status, CarbonInterface $start, array $attributes = []): DispatchJob
{
    $job = attentionJob($creator, $status, [
        'scheduled_start' => $start, 'scheduled_end' => $start->copy()->addHours(2), ...$attributes,
    ]);
    attentionCrew($job, attentionUser('Ready crew '.$job->id));
    attentionUnit($job);

    return $job;
}

it('flags a complete job that was never activated and starts before the end of tomorrow in Manila', function (): void {
    // 17:00 UTC is already 01:00 on 11 Nov in Manila, so tomorrow there is 12 Nov.
    $this->travelTo('2026-11-10 17:00:00');
    $manila = static fn (string $time): CarbonImmutable => CarbonImmutable::parse($time, 'Asia/Manila')->utc();

    $draft = attentionComplete($this->manager, 'draft', $manila('2026-11-11 09:00'));
    $lastHour = attentionComplete($this->manager, 'scheduled', $manila('2026-11-12 23:00'));
    $legacy = attentionComplete($this->manager, 'pending_approval', $manila('2026-11-11 10:00'));
    $later = attentionComplete($this->manager, 'draft', $manila('2026-11-13 00:00'));
    $sent = attentionComplete($this->manager, 'dispatched', $manila('2026-11-11 11:00'));
    // A typed plan that names only one kind on each side is still fully staffed.
    $planned = attentionComplete($this->manager, 'draft', $manila('2026-11-11 13:00'), [
        'resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['mobile_crane' => 1]],
    ]);

    expect(attentionCauses($this->manager))->toMatchArray([
        $draft->reference => ['ready_to_send'],
        $lastHour->reference => ['ready_to_send'],
        $legacy->reference => ['ready_to_send'],
        $later->reference => [],
        $sent->reference => [],
        $planned->reference => ['ready_to_send'],
    ]);

    $ready = [$draft->reference, $lastHour->reference, $legacy->reference, $planned->reference];
    expect(attentionReferences($this->manager))->toEqualCanonicalizing($ready)
        ->and(app(WorkspaceBadgesQuery::class)->forUser($this->manager)['dispatch_needs_action'])->toBe([
            'total' => 4, 'incoming' => 0, 'declined' => 0, 'delayed' => 0, 'ready_to_send' => 4, 'plan_missing' => 0,
        ]);
});

it('says the resource plan is missing, never ready to send, until activation would accept the job', function (): void {
    $this->travelTo(now()->startOfDay()->addHours(4));
    $slot = static fn (int $hours): CarbonInterface => now()->addHours($hours * 3);
    $manual = function (DispatchJob $job): DispatchJob {
        DispatchHandoff::query()->create([
            'workspace_key' => 'operations', 'source_type' => 'manual', 'source_id' => $job->id,
            'source_reference' => $job->reference, 'legacy_dispatch_job_id' => $job->id,
            'created_by' => $job->created_by, 'compatibility_state' => 'v2_command',
        ]);

        return $job;
    };
    $unsaved = $manual(attentionComplete($this->manager, 'draft', $slot(1)));
    $empty = attentionComplete($this->manager, 'draft', $slot(2), ['resource_requirements' => ['personnel' => [], 'assets' => []]]);
    $noCrewPlan = attentionComplete($this->manager, 'scheduled', $slot(3), [
        'resource_requirements' => ['personnel' => [], 'assets' => ['mobile_crane' => 1]],
    ]);
    $planned = $manual(attentionComplete($this->manager, 'draft', $slot(4), [
        'resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['mobile_crane' => 1]],
    ]));
    $legacy = attentionComplete($this->manager, 'draft', $slot(5));
    $later = $manual(attentionComplete($this->manager, 'draft', now()->addDays(5)));

    expect(attentionCauses($this->manager))->toMatchArray([
        $unsaved->reference => ['plan_missing'],
        $empty->reference => ['plan_missing'],
        $noCrewPlan->reference => ['plan_missing'],
        $planned->reference => ['ready_to_send'],
        $legacy->reference => ['ready_to_send'],
        $later->reference => [],
    ]);

    foreach ([$unsaved, $empty, $noCrewPlan, $planned, $legacy] as $job) {
        $blockers = app(DispatchActivationReadinessQuery::class)
            ->make($job->fresh()->load('personnelAssignments.user', 'assetAssignments.asset'))['blockers'];

        expect(preg_grep('/^Record /', $blockers) !== [])
            ->toBe(attentionCauses($this->manager)[$job->reference] === ['plan_missing'], $job->reference);
    }

    expect(app(WorkspaceBadgesQuery::class)->forUser($this->manager)['dispatch_needs_action'])->toBe([
        'total' => 5, 'incoming' => 0, 'declined' => 0, 'delayed' => 0, 'ready_to_send' => 2, 'plan_missing' => 3,
    ])->and(attentionReferences($this->manager))->toHaveCount(5);
});

it('never calls a job ready while something is missing, declined, double booked or blocked', function (): void {
    $this->travelTo(now()->startOfDay()->addHours(4));
    $start = now()->addHours(2);

    $noUnit = attentionJob($this->manager, 'draft', ['scheduled_start' => $start, 'scheduled_end' => $start->copy()->addHour()]);
    attentionCrew($noUnit, attentionUser('No unit crew'));
    $declined = attentionComplete($this->manager, 'draft', now()->addHours(3));
    attentionDecline($declined, attentionUser('Said no'), type: 'driver');
    $shared = attentionUser('Booked twice');
    $overlapping = collect([1, 2])->map(function () use ($shared): DispatchJob {
        $job = attentionJob($this->manager, 'draft', ['scheduled_start' => now()->addHours(5), 'scheduled_end' => now()->addHours(6)]);
        attentionCrew($job, $shared);
        attentionUnit($job);

        return $job;
    });
    $blocked = attentionJob($this->manager, 'draft', ['scheduled_start' => now()->addHours(7), 'scheduled_end' => now()->addHours(8)]);
    attentionCrew($blocked, attentionUser('Blocked unit crew'));
    attentionUnit($blocked, cleared: false);

    expect(attentionCauses($this->manager))->toMatchArray([
        $noUnit->reference => ['equipment_missing'],
        $declined->reference => ['crew_declined'],
        $overlapping[0]->reference => ['schedule_overlap'],
        $overlapping[1]->reference => ['schedule_overlap'],
        $blocked->reference => ['unit_problem'],
    ])->and(app(WorkspaceBadgesQuery::class)->forUser($this->manager)['dispatch_needs_action']['ready_to_send'])->toBe(0);
});

it('tells only someone who may activate that a job is ready', function (): void {
    $job = attentionComplete($this->manager, 'draft', now()->addHour());
    $viewer = User::factory()->create();
    $viewer->syncRoles([]);
    $viewer->givePermissionTo([PermissionName::DispatchViewAll->value, PermissionName::AssignmentsViewAll->value]);

    expect(attentionCauses($this->manager)[$job->reference])->toBe(['ready_to_send'])
        ->and(attentionReferences($viewer))->toBe([])
        ->and(app(WorkspaceBadgesQuery::class)->forUser($viewer)['dispatch_needs_action']['total'])->toBe(0);
});

it('sends the job page the same causes as the desk', function (): void {
    $this->travelTo(now()->startOfDay()->addHours(12));
    $job = attentionComplete($this->manager, 'dispatched', now()->subHour());

    expect($this->actingAs($this->manager)->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->inertiaProps('job.attention_causes'))
        ->toBe(['not_started']);
});
