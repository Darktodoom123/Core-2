<?php

declare(strict_types=1);

use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Queries\PersonnelCandidateQuery;
use App\Modules\Assignment\Services\CraneTypeConfirmations;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\ViewModels\DispatchWorkspaceViewModel;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Inertia\Testing\AssertableInertia;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->travelTo(CarbonImmutable::parse('2026-12-28 09:00', 'Asia/Manila'));
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['name' => 'Maria Manager']);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->manager->givePermissionTo(PermissionName::AssignmentsOverride->value);
    $this->tower = craneTypeOperator('Ramon Tower', 'Tower crane operation');
    $this->mobile = craneTypeOperator('Mina Mobile', 'Mobile crane operation');
    $this->unstated = craneTypeOperator('Una Stated', 'TESDA NC II');
    $this->mobileCrane = craneTypeUnit('MC-1', 'mobile_crane');
    $this->towerCrane = craneTypeUnit('TC-1', 'tower_crane');
});

function craneTypeOperator(string $name, string ...$certificates): User
{
    $user = User::factory()->create(['name' => $name]);
    $user->syncRoles([RoleName::CraneOperator->value]);
    $user->personnelProfile()->create(['availability_status' => 'available']);
    foreach ($certificates as $certificate) {
        craneTypeCertificate($user, $certificate);
    }

    return $user;
}

/** @param array<string, mixed> $overrides */
function craneTypeCertificate(User $user, string $name, array $overrides = []): void
{
    $user->personnelCredentials()->create([
        'kind' => 'operator_certification', 'credential_number' => 'SECRET-'.$user->id.'-'.crc32($name), 'credential_type' => $name,
        'status' => 'active', 'issued_at' => now()->subYear(), 'expires_at' => now()->addYear(), ...$overrides,
    ]);
}

function craneTypeUnit(string $code, string $kind, ?string $subtype = null): OperationalAsset
{
    $unit = OperationalAsset::query()->create(['code' => $code, 'name' => $code, 'kind' => $kind, 'subtype' => $subtype, 'status' => AssetStatus::Available]);
    clearDispatchAsset($unit);

    return $unit;
}

/**
 * @param  list<User>  $crew
 * @param  list<OperationalAsset>  $units
 * @param  array<string, mixed>  $overrides
 */
function craneTypeJob(User $manager, array $crew = [], array $units = [], array $overrides = []): DispatchJob
{
    $start = CarbonImmutable::now()->addDays(2);
    $job = DispatchJob::query()->create([
        'reference' => 'CRANE-'.(DispatchJob::query()->count() + 1), 'client' => 'Client', 'title' => 'Lift', 'site' => 'Taguig', 'priority' => 'routine',
        'status' => 'scheduled', 'scheduled_start' => $start, 'scheduled_end' => $start->addHours(4), 'created_by' => $manager->id, 'version' => 1, ...$overrides,
    ]);
    foreach ($crew as $person) {
        $job->personnelAssignments()->create(['user_id' => $person->id, 'assignment_type' => 'crane_operator', 'assigned_by' => $manager->id, 'active_from' => $start, 'response_status' => 'accepted']);
    }
    foreach ($units as $unit) {
        $job->assetAssignments()->create(['operational_asset_id' => $unit->id, 'assignment_type' => $unit->kind, 'assigned_by' => $manager->id, 'active_from' => $start]);
    }

    return $job;
}

/** @return array{user_id: int, assignment_type: string} */
function cranePerson(User $user, string $type = 'crane_operator'): array
{
    return ['user_id' => $user->id, 'assignment_type' => $type];
}

/** @return array{operational_asset_id: int, assignment_type: string} */
function craneUnit(OperationalAsset $unit): array
{
    return ['operational_asset_id' => $unit->id, 'assignment_type' => $unit->kind];
}

/** @return array{user_id: int, crane_type: string} */
function craneTick(User $user, string $type = 'mobile_cranes'): array
{
    return ['user_id' => $user->id, 'crane_type' => $type];
}

/** @param array<string, mixed> $payload */
function craneAssign(DispatchJob $job, array $payload): TestResponse
{
    return test()->actingAs(test()->manager)->post("/operations/dispatch-jobs/{$job->id}/assignments", ['version' => $job->fresh()->version, ...$payload]);
}

/** @param array<string, mixed> $payload */
function craneReassign(DispatchJob $job, array $payload, ?User $actor = null): TestResponse
{
    return test()->actingAs($actor ?? test()->manager)->post("/operations/dispatch-jobs/{$job->id}/reassign", ['version' => $job->fresh()->version, 'reason' => 'Change', ...$payload]);
}

/** @param list<array{user_id: int, crane_type: string}> $ticks */
function craneActivate(DispatchJob $job, array $ticks = []): TestResponse
{
    return test()->actingAs(test()->manager)->post("/operations/dispatch-jobs/{$job->id}/activate", ['version' => $job->fresh()->version, 'crane_type_confirmations' => $ticks]);
}

/** @return list<array<string, mixed>> */
function craneAudit(string $action = CraneTypeConfirmations::CONFIRMED): array
{
    return AuditEvent::query()->where('action', $action)->orderBy('id')->get()->map(fn (AuditEvent $event): array => ['actor' => $event->actor_id, 'subject' => (int) $event->subject_id, ...$event->after])->all();
}

it('refuses an unticked mismatch and saves it with the tick and one audit event', function (): void {
    $job = craneTypeJob($this->manager);
    $picks = ['personnel' => [cranePerson($this->tower)], 'assets' => [craneUnit($this->mobileCrane)]];

    craneAssign($job, $picks)->assertSessionHasErrors([
        "crane_type_confirmations.{$this->tower->id}.mobile_cranes" => "Ramon Tower's certificate names a tower crane; this job is for a mobile crane. Tick that you checked they may operate it.",
    ]);
    expect($job->personnelAssignments()->count())->toBe(0)->and($job->fresh()->version)->toBe(1)->and(craneAudit())->toBe([]);

    $payload = [...$picks, 'version' => 1, 'crane_type_confirmations' => [craneTick($this->tower)]];
    craneAssign($job, $payload)->assertSessionHasNoErrors();
    craneAssign($job, $payload)->assertSessionHasErrors('version');

    expect(craneAudit())->toBe([[
        'actor' => $this->manager->id, 'subject' => $job->id, 'user_id' => $this->tower->id,
        'certificate_names' => ['Tower crane operation'], 'certificate_types' => ['tower_cranes'], 'job_crane_types' => ['mobile_cranes'],
        'asset_codes' => ['MC-1'], 'path' => 'assign', 'version' => 2,
    ]]);
});

it('asks nothing when a certificate names the crane, or names none', function (string $certificate, string $kind, ?string $subtype): void {
    $person = craneTypeOperator('Someone Else', $certificate);
    $unit = craneTypeUnit('UNIT-9', $kind, $subtype);

    craneAssign(craneTypeJob($this->manager), [
        'personnel' => [cranePerson($person)], 'assets' => [craneUnit($unit)], 'crane_type_confirmations' => [craneTick($person)],
    ])->assertSessionHasNoErrors();

    expect(craneAudit())->toBe([])->and(craneAudit(CraneTypeConfirmations::UNCONFIRMED))->toBe([]);
})->with([
    'crawler on mobile' => ['Crawler crane', 'mobile_crane', null],
    'nothing named' => ['TESDA NC II', 'mobile_crane', null],
    'an unclear name' => ['Heavy Equipment Operator (Mobile)', 'tower_crane', null],
    'tower on tower' => ['Tower crane', 'crane', 'Topless'],
]);

it('keeps truck-mounted, rough terrain and crawler cranes apart', function (): void {
    $crawler = craneTypeOperator('Cara Crawler', 'HEO (Crawler Crane) NC III');
    $truckCrane = craneTypeUnit('MC-9', 'mobile_crane', 'Truck Crane');
    $job = craneTypeJob($this->manager);
    $payload = ['personnel' => [cranePerson($crawler)], 'assets' => [craneUnit($truckCrane)]];

    craneAssign($job, $payload)->assertSessionHasErrors([
        "crane_type_confirmations.{$crawler->id}.truck_cranes" => "Cara Crawler's certificate names a crawler crane; this job is for a truck-mounted crane. Tick that you checked they may operate it.",
    ]);
    craneAssign($job, [...$payload, 'crane_type_confirmations' => [craneTick($crawler, 'truck_cranes')]])->assertSessionHasNoErrors();

    expect(craneAudit())->toHaveCount(1)
        ->and(craneAudit()[0])->toMatchArray(['certificate_types' => ['crawler_cranes'], 'job_crane_types' => ['truck_cranes']]);
});

it('counts every valid certificate and no expired one', function (): void {
    $both = craneTypeOperator('Both Named', 'Tower crane', 'Mobile crane');
    $expired = craneTypeOperator('Expired Mobile', 'Tower crane');
    craneTypeCertificate($expired, 'Mobile crane', ['expires_at' => now()->subDay()]);
    $unit = craneTypeUnit('MC-2', 'mobile_crane');

    craneAssign(craneTypeJob($this->manager), ['personnel' => [cranePerson($both)], 'assets' => [craneUnit($this->mobileCrane)]])->assertSessionHasNoErrors();
    craneAssign(craneTypeJob($this->manager), ['personnel' => [cranePerson($expired)], 'assets' => [craneUnit($unit)]])
        ->assertSessionHasErrors("crane_type_confirmations.{$expired->id}.mobile_cranes");
});

it('refuses a tick for another person or crane type, and one without a version', function (): void {
    $job = craneTypeJob($this->manager);
    $picks = ['personnel' => [cranePerson($this->tower)], 'assets' => [craneUnit($this->mobileCrane)]];
    $key = "crane_type_confirmations.{$this->tower->id}.mobile_cranes";

    craneAssign($job, [...$picks, 'crane_type_confirmations' => [craneTick($this->mobile)]])->assertSessionHasErrors($key);
    craneAssign($job, [...$picks, 'crane_type_confirmations' => [craneTick($this->tower, 'tower_cranes')]])->assertSessionHasErrors($key);
    craneAssign($job, [...$picks, 'crane_type_confirmations' => [craneTick($this->tower, 'gantry')]])->assertSessionHasErrors('crane_type_confirmations.0.crane_type');
    craneAssign($job, [...$picks, 'version' => null, 'crane_type_confirmations' => [craneTick($this->tower)]])->assertSessionHasErrors('version');

    expect($job->personnelAssignments()->count())->toBe(0);
});

it('asks when the crane comes after the crew, but not for a driver, a truck or an ending', function (): void {
    $job = craneTypeJob($this->manager, [$this->tower]);
    $driver = User::factory()->create(['name' => 'Dina Driver']);
    $driver->syncRoles([RoleName::CraneOperator->value]);
    $driver->personnelProfile()->create(['availability_status' => 'available']);
    craneTypeCertificate($driver, 'Professional', ['kind' => 'driver_license']);
    $truck = craneTypeUnit('TR-1', 'truck');

    craneAssign($job, ['assets' => [craneUnit($this->mobileCrane)]])->assertSessionHasErrors("crane_type_confirmations.{$this->tower->id}.mobile_cranes");
    craneAssign($job, ['assets' => [craneUnit($this->mobileCrane)], 'crane_type_confirmations' => [craneTick($this->tower)]])->assertSessionHasNoErrors();
    craneAssign($job, ['personnel' => [cranePerson($driver, 'driver')], 'assets' => [craneUnit($truck)]])->assertSessionHasNoErrors();
    craneReassign($job, ['end_asset_assignment_ids' => [$job->assetAssignments()->where('operational_asset_id', $truck->id)->sole()->id]])->assertSessionHasNoErrors();

    expect(craneAudit())->toHaveCount(1);
});

it('asks for the cranes a typed plan still waits for, and not for a plan that only says crane', function (): void {
    $typed = craneTypeJob($this->manager, overrides: ['resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['mobile_crane' => 1]]]);
    $generic = craneTypeJob($this->manager, overrides: ['resource_requirements' => ['personnel' => ['crane_operator' => 1], 'assets' => ['crane' => 1]], 'scheduled_start' => now()->addDays(9), 'scheduled_end' => now()->addDays(9)->addHours(4)]);

    craneAssign($typed, ['personnel' => [cranePerson($this->tower)]])->assertSessionHasErrors("crane_type_confirmations.{$this->tower->id}.mobile_cranes");
    craneAssign($generic, ['personnel' => [cranePerson($this->tower)]])->assertSessionHasNoErrors();
});

it('asks on a replaced person or unit before and after activation', function (string $status): void {
    $job = craneTypeJob($this->manager, [$this->mobile], [$this->mobileCrane], ['status' => $status]);
    $person = ['end_personnel_assignment_ids' => [$job->personnelAssignments()->sole()->id], 'personnel' => [cranePerson($this->tower)]];

    craneReassign($job, $person)->assertSessionHasErrors("crane_type_confirmations.{$this->tower->id}.mobile_cranes");
    craneReassign($job, [...$person, 'crane_type_confirmations' => [craneTick($this->tower)]])->assertSessionHasNoErrors();
    expect(craneAudit()[0]['path'])->toBe('reassign');

    $second = craneTypeJob($this->manager, [$this->mobile], [craneTypeUnit('MC-3', 'mobile_crane')], ['status' => $status, 'scheduled_start' => now()->addDays(9), 'scheduled_end' => now()->addDays(9)->addHours(4)]);
    craneReassign($second, ['end_asset_assignment_ids' => [$second->assetAssignments()->sole()->id], 'assets' => [craneUnit($this->towerCrane)]])
        ->assertSessionHasErrors("crane_type_confirmations.{$this->mobile->id}.tower_cranes");
})->with(['scheduled', 'dispatched']);

/** @return array{0: DispatchJob, 1: User, 2: array<string, mixed>} */
function craneApprovalRequest(): array
{
    $requester = User::factory()->create(['name' => 'Rita Requester']);
    $requester->givePermissionTo([PermissionName::AssignmentsReassign->value, PermissionName::AssignmentsViewAll->value, PermissionName::DispatchViewAll->value]);
    $job = craneTypeJob(test()->manager, [test()->mobile], [test()->mobileCrane], ['status' => 'dispatched']);

    return [$job, $requester, ['end_personnel_assignment_ids' => [$job->personnelAssignments()->sole()->id], 'personnel' => [cranePerson(test()->tower)]]];
}

function craneApprove(): TestResponse
{
    return test()->actingAs(test()->manager)->post('/operations/approval-requests/'.ApprovalRequest::query()->sole()->id.'/decision', ['status' => 'approved', 'reason' => 'Checked']);
}

it('has the requester tick, and records it when the approval is applied', function (): void {
    [$job, $requester, $change] = craneApprovalRequest();

    craneReassign($job, $change, $requester)->assertSessionHasErrors("crane_type_confirmations.{$this->tower->id}.mobile_cranes");
    expect(ApprovalRequest::query()->count())->toBe(0);

    craneReassign($job, [...$change, 'crane_type_confirmations' => [craneTick($this->tower)]], $requester)->assertSessionHasNoErrors();
    expect(craneAudit())->toBe([]);
    craneApprove()->assertSessionHasNoErrors();

    expect(craneAudit())->toHaveCount(1)
        ->and(craneAudit()[0])->toMatchArray(['actor' => $requester->id, 'user_id' => $this->tower->id, 'path' => 'reassign_approved', 'approval_request_id' => ApprovalRequest::query()->sole()->id]);
});

it('names the person and crane type the requester confirmed to the approver and in the history', function (): void {
    [$job, $requester, $change] = craneApprovalRequest();
    craneReassign($job, [...$change, 'crane_type_confirmations' => [craneTick($this->tower)]], $requester)->assertSessionHasNoErrors();
    $confirmed = [['user_id' => $this->tower->id, 'name' => 'Ramon Tower', 'crane_type' => 'mobile_cranes', 'certificate_names' => ['Tower crane operation']]];

    expect(AuditEvent::query()->where('action', 'dispatch.reassignment_approval_requested')->sole()->after['crane_type_confirmations'])->toBe($confirmed);
    $this->actingAs($this->manager)->get('/?view=approvals')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
        ->loadDeferredProps('workspace-approvals', fn (AssertableInertia $section) => $section
            ->where('approvals.0.requested_changes.crane_type_confirmations', $confirmed)->etc()));
});

it('shows an older request without confirmations as an empty list', function (): void {
    [$job, $requester, $change] = craneApprovalRequest();
    craneReassign($job, [...$change, 'personnel' => [cranePerson($this->unstated)]], $requester)->assertSessionHasNoErrors();
    $approval = ApprovalRequest::query()->sole();
    $approval->update(['requested_changes' => array_diff_key($approval->requested_changes, ['crane_type_confirmations' => true])]);

    $shown = DispatchWorkspaceViewModel::approvals(ApprovalRequest::query()->with(['subject', 'requester'])->get(), $this->manager);
    expect($shown[0]['requested_changes']['crane_type_confirmations'])->toBe([]);
});

it('checks a saved lead or foreman too, and does not let their unclear certificate cover a crane type', function (): void {
    $foreman = craneTypeJob($this->manager, [$this->tower], [$this->mobileCrane]);
    $foreman->personnelAssignments()->update(['assignment_type' => 'foreman']);
    craneActivate($foreman)->assertSessionHasErrors("crane_type_confirmations.{$this->tower->id}.mobile_cranes");
    craneActivate($foreman, [craneTick($this->tower)])->assertSessionHasNoErrors();

    $mixed = craneTypeJob($this->manager, [$this->mobile, $this->unstated], [craneTypeUnit('MC-L', 'mobile_crane'), $this->towerCrane], ['scheduled_start' => now()->addDays(9), 'scheduled_end' => now()->addDays(9)->addHours(4)]);
    $mixed->personnelAssignments()->where('user_id', $this->unstated->id)->update(['assignment_type' => 'lead']);
    craneActivate($mixed)->assertSessionHasErrors("crane_type_confirmations.{$this->mobile->id}.tower_cranes");
});

it('refuses an approval whose request no longer covers the mismatch', function (string $case): void {
    [$job, $requester, $change] = craneApprovalRequest();
    craneReassign($job, [...$change, 'crane_type_confirmations' => [craneTick($this->tower)]], $requester)->assertSessionHasNoErrors();

    if ($case === 'legacy') {
        $approval = ApprovalRequest::query()->sole();
        $approval->update(['requested_changes' => array_diff_key($approval->requested_changes, ['crane_type_confirmations' => true])]);
    } else {
        $this->tower->personnelCredentials()->update(['credential_type' => 'Gantry crane']);
    }

    expect(craneApprove()->assertSessionHasErrors('approval')->getSession()->get('errors')->first('approval'))->toContain('send a new request')
        ->and($job->personnelAssignments()->whereNull('active_until')->sole()->user_id)->toBe($this->mobile->id)
        ->and(craneAudit())->toBe([]);
})->with(['legacy', 'changed certificate']);

it('applies an older request without a mismatch unchanged', function (): void {
    [$job, $requester, $change] = craneApprovalRequest();
    $other = craneTypeOperator('Otto Other', 'Mobile crane');
    craneReassign($job, [...$change, 'personnel' => [cranePerson($other)]], $requester)->assertSessionHasNoErrors();
    $approval = ApprovalRequest::query()->sole();
    $approval->update(['requested_changes' => array_diff_key($approval->requested_changes, ['crane_type_confirmations' => true])]);

    craneApprove()->assertSessionHasNoErrors();
    expect($job->personnelAssignments()->whereNull('active_until')->sole()->user_id)->toBe($other->id);
});

it('asks once at activation for a job saved before this rule, and not again when confirmed', function (): void {
    $job = craneTypeJob($this->manager, [$this->tower], [$this->mobileCrane]);

    craneActivate($job)->assertSessionHasErrors("crane_type_confirmations.{$this->tower->id}.mobile_cranes");
    expect($job->fresh()->status)->toBe(DispatchStatus::Scheduled);
    craneActivate($job, [craneTick($this->tower)])->assertSessionHasNoErrors();
    expect($job->fresh()->status)->toBe(DispatchStatus::Dispatched)->and(craneAudit())->toHaveCount(1)->and(craneAudit()[0]['path'])->toBe('activate');
});

it('sends a job whose mismatch was confirmed when it was saved, until the certificate changes', function (): void {
    $job = craneTypeJob($this->manager);
    craneAssign($job, ['personnel' => [cranePerson($this->tower)], 'assets' => [craneUnit($this->mobileCrane)], 'crane_type_confirmations' => [craneTick($this->tower)]])->assertSessionHasNoErrors();

    craneTypeCertificate($this->tower, 'Gantry crane');
    craneActivate($job)->assertSessionHasErrors("crane_type_confirmations.{$this->tower->id}.mobile_cranes");
    $this->tower->personnelCredentials()->where('credential_type', 'Gantry crane')->delete();
    craneActivate($job)->assertSessionHasNoErrors();
});

it('asks at activation for a crane type nobody names, unless somebody leaves it open', function (): void {
    $job = craneTypeJob($this->manager, [$this->mobile], [$this->mobileCrane, $this->towerCrane]);

    craneActivate($job)->assertSessionHasErrors([
        "crane_type_confirmations.{$this->mobile->id}.tower_cranes" => 'No crane operator on this job has a certificate that names a tower crane. Tick that you checked Mina Mobile may operate it.',
    ]);
    craneActivate($job, [craneTick($this->mobile, 'tower_cranes')])->assertSessionHasNoErrors();

    $open = craneTypeJob($this->manager, [$this->mobile, $this->unstated], [craneTypeUnit('MC-4', 'mobile_crane'), craneTypeUnit('TC-4', 'tower_crane')], ['scheduled_start' => now()->addDays(9), 'scheduled_end' => now()->addDays(9)->addHours(4)]);
    craneActivate($open)->assertSessionHasNoErrors();
});

it('checks a new crane type on a sent job, not on a planned one', function (): void {
    $payload = ['assets' => [craneUnit($this->towerCrane)]];
    $planned = craneTypeJob($this->manager, [$this->mobile], [$this->mobileCrane]);
    craneAssign($planned, $payload)->assertSessionHasNoErrors();
    $planned->update(['status' => 'cancelled']);

    $sent = craneTypeJob($this->manager, [$this->mobile], [$this->mobileCrane], ['status' => 'dispatched']);
    craneReassign($sent, $payload)->assertSessionHasErrors("crane_type_confirmations.{$this->mobile->id}.tower_cranes");
});

it('shows a mismatch on the dispatch page, also after acceptance, with what the dialog sends', function (): void {
    $job = craneTypeJob($this->manager, [$this->tower], [$this->mobileCrane], ['status' => 'dispatched']);
    $read = fn (): array => collect($this->actingAs($this->manager)->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->inertiaProps('activation.warnings'))
        ->where('code', 'crane_type_mismatch')->values()->all();

    expect($read())->toBe([[
        'user_id' => $this->tower->id, 'name' => 'Ramon Tower', 'code' => 'crane_type_mismatch', 'severity' => 'warning',
        'message' => 'Certificate names a tower crane; this job is for a mobile crane.',
        'summary' => 'Ramon Tower\'s certificate names a tower crane; this job is for a mobile crane',
        'crane_type' => 'mobile_cranes', 'certificate_names' => ['Tower crane operation'], 'confirmed_by' => null,
    ]]);

    AuditEvent::query()->create(['actor_id' => $this->manager->id, 'subject_type' => $job->getMorphClass(), 'subject_id' => $job->id, 'action' => CraneTypeConfirmations::CONFIRMED, 'after' => ['user_id' => $this->tower->id, 'certificate_names' => ['Tower crane operation'], 'job_crane_types' => ['mobile_cranes']], 'occurred_at' => now()]);
    expect($read()[0]['confirmed_by'])->toBe(['name' => 'Maria Manager', 'at' => now()->toIso8601String()]);
});

it('says on the page which crane type nobody names and who can be ticked for it', function (): void {
    $job = craneTypeJob($this->manager, [$this->mobile], [$this->mobileCrane, $this->towerCrane]);
    $activation = $this->actingAs($this->manager)->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->inertiaProps('activation');

    expect($activation['ready'])->toBeTrue()->and($activation['blockers'])->toBe([])
        ->and($activation['warnings'])->toHaveCount(1)
        ->and($activation['warnings'][0])->toMatchArray([
            'user_id' => $this->mobile->id, 'code' => 'crane_type_not_covered', 'crane_type' => 'tower_cranes', 'confirmed_by' => null,
            'people' => [['user_id' => $this->mobile->id, 'name' => 'Mina Mobile']],
        ]);
});

it('gives the picker the certificate, the crane type and a warning, and no block', function (): void {
    $job = craneTypeJob($this->manager, [], [$this->mobileCrane]);
    $rows = collect(app(PersonnelCandidateQuery::class)->page($job, ListDispatchCandidatesRequest::create('/', 'GET', ['resource' => 'personnel']))->data);
    $row = $rows->firstWhere('id', $this->tower->id);
    $quiet = $rows->firstWhere('id', $this->unstated->id);

    expect($row['eligible'])->toBeTrue()
        ->and($row['crane_certificate'])->toBe(['status' => 'mismatch', 'types' => ['tower_cranes'], 'names' => ['Tower crane operation']])
        ->and($row['warnings'])->toBe([['code' => 'crane_type_mismatch', 'severity' => 'warning', 'message' => 'Certificate names a tower crane; this job is for a mobile crane.']])
        ->and($quiet['crane_certificate']['status'])->toBe('not_stated')
        ->and($quiet['warnings'])->toBe([])
        ->and($rows->firstWhere('id', $this->mobile->id)['warnings'])->toBe([]);
});

it('uses the same number of queries for one person and for five', function (): void {
    $count = function (int $size): int {
        $crew = array_map(fn (int $n): User => craneTypeOperator("Crew {$size}-{$n}", 'Tower crane'), range(1, $size));
        $job = craneTypeJob($this->manager, $crew, [craneTypeUnit("MC-Q{$size}", 'mobile_crane')]);
        $service = app(CraneTypeConfirmations::class);
        DB::flushQueryLog();
        DB::enableQueryLog();
        $service->open($service->current($job->fresh()), $service->recorded($job));
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    };

    expect($count(5))->toBe($count(1));
});

it('never writes a certificate number to the history', function (): void {
    craneActivate(craneTypeJob($this->manager, [$this->tower], [$this->mobileCrane]), [craneTick($this->tower)])->assertSessionHasNoErrors();

    expect(json_encode(craneAudit()))->not->toContain('SECRET-');
});

it('names a checked and an unchecked certificate in plain words on the timeline', function (): void {
    $job = craneTypeJob($this->manager, [$this->tower], [$this->mobileCrane]);
    craneActivate($job, [craneTick($this->tower)])->assertSessionHasNoErrors();
    app(RecordAuditEvent::class)->handle($this->tower, $job, CraneTypeConfirmations::UNCONFIRMED, null, ['user_id' => $this->tower->id, 'path' => 'link_unit']);

    $labels = array_column($this->get("/operations/dispatch-jobs/{$job->id}")->assertOk()->inertiaProps('timeline'), 'label');
    expect($labels)->toContain('Crane certificate checked', 'Crane certificate not checked');
});

it('leaves the crane types out of the job lists, which do not load the units in full', function (): void {
    craneTypeJob($this->manager, [$this->tower], [$this->mobileCrane]);

    $this->actingAs($this->manager)->get('/?view=dispatch')->assertOk()->assertInertia(fn (AssertableInertia $page) => $page
        ->loadDeferredProps('workspace-dispatch', fn (AssertableInertia $section) => $section
            ->where('jobs.0.crane_types', null)
            ->where('jobs.0.asset_assignments.0.crane_type', null)
            ->where('jobs.0.personnel_assignments.0.crane_certificate', null)
            ->etc()));
});
