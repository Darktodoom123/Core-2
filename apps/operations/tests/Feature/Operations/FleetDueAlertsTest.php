<?php

declare(strict_types=1);

use App\Modules\Fleet\Jobs\SendFleetDueAlerts;
use App\Modules\Fleet\Models\AssetDocument;
use App\Modules\Fleet\Services\AssetPermitCompliance;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\ViewModels\WorkspaceAssetsViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    // 06:00 in Manila on 28 December 2026.
    $this->travelTo(CarbonImmutable::parse('2026-12-28 06:00:00', 'Asia/Manila'));
    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
});

function dueUnit(string $code, string $kind = 'truck'): OperationalAsset
{
    return OperationalAsset::query()->create(['code' => $code, 'name' => $code, 'kind' => $kind, 'status' => AssetStatus::Available]);
}

function dueMaintenance(OperationalAsset $asset, string $manilaDueAt, int $releasedDaysAgo = 10): void
{
    $asset->maintenanceWorkOrders()->create([
        'defect' => 'Service', 'status' => 'released', 'dispatch_blocking' => false,
        'released_at' => now()->subDays($releasedDaysAgo),
        'next_due_at' => CarbonImmutable::parse($manilaDueAt, 'Asia/Manila')->utc(),
    ]);
}

function duePermit(OperationalAsset $asset, string $expiresOn, string $category = 'insurance'): AssetDocument
{
    return AssetDocument::query()->create([
        'operational_asset_id' => $asset->id, 'category' => $category, 'document_type' => $category,
        'title' => $category, 'document_number' => 'DOC-'.fake()->unique()->numerify('#####'),
        'issuing_authority' => 'Authority', 'status' => 'active', 'expires_at' => $expiresOn,
    ]);
}

function sendDueAlerts(): void
{
    app()->call([new SendFleetDueAlerts, 'handle']);
}

/** @return list<string> */
function dueMessages(User $user): array
{
    return Notification::query()->where('notifiable_id', $user->id)->get()
        ->map(static fn (Notification $row): string => $row->data['event'].' | '.$row->data['message'])
        ->sort()->values()->all();
}

it('announces maintenance and permits that are due soon or overdue', function (): void {
    dueMaintenance(dueUnit('PM-SOON'), '2027-01-11 23:00:00');
    dueMaintenance(dueUnit('PM-LATER'), '2027-01-12 00:00:00');
    dueMaintenance(dueUnit('PM-OVER'), '2026-12-20 09:00:00');
    $permit = duePermit(dueUnit('PERMIT-SOON', 'equipment'), '2027-01-27');
    duePermit(dueUnit('PERMIT-LATER', 'equipment'), '2027-01-28');
    duePermit(dueUnit('PERMIT-OVER', 'equipment'), '2026-12-27');

    sendDueAlerts();

    expect(dueMessages($this->manager))->toBe([
        "maintenance.permit_expired | PERMIT-OVER: Comprehensive / Third-Party Insurance expired Dec 27, 2026. It can't be dispatched until this is renewed.",
        'maintenance.permit_expiring | PERMIT-SOON: Comprehensive / Third-Party Insurance expires Jan 27, 2027.',
        'maintenance.pm_due_soon | PM-SOON: preventive maintenance is due Jan 11, 2027.',
        "maintenance.pm_overdue | PM-OVER: preventive maintenance was due Dec 20, 2026. It can't be dispatched until maintenance is recorded.",
    ]);

    $data = Notification::query()->get()->pluck('data')->firstWhere('event', 'maintenance.permit_expiring');
    expect($data)->toMatchArray([
        'asset_code' => 'PERMIT-SOON',
        'operational_asset_id' => $permit->operational_asset_id,
        'permit_category' => 'insurance',
        'document_id' => $permit->id,
        'due_on' => '2027-01-27',
    ]);
});

it('announces an item once per stage and date', function (): void {
    $unit = dueUnit('PM-ONCE');
    dueMaintenance($unit, '2026-12-30 09:00:00');

    sendDueAlerts();
    Notification::query()->update(['status' => 'read', 'read_at' => now()]);
    $this->travel(1)->days();
    sendDueAlerts();
    expect(dueMessages($this->manager))->toHaveCount(1);

    $this->travelTo(CarbonImmutable::parse('2026-12-31 06:00:00', 'Asia/Manila'));
    sendDueAlerts();
    $this->travel(1)->days();
    sendDueAlerts();
    expect(dueMessages($this->manager))->toHaveCount(2);

    dueMaintenance($unit, '2027-01-08 09:00:00', releasedDaysAgo: 0);
    sendDueAlerts();
    expect(dueMessages($this->manager))->toHaveCount(3);
});

it('queues nothing for items everyone was already told about, but still tells a new manager', function (): void {
    dueMaintenance(dueUnit('PM-QUEUE'), '2026-12-30 09:00:00');
    sendDueAlerts();

    Queue::fake();
    sendDueAlerts();
    Queue::assertNothingPushed();

    $newManager = User::factory()->create();
    $newManager->syncRoles([RoleName::OperationsManager->value]);
    sendDueAlerts();
    Queue::assertPushed(SendQueuedNotificationJob::class, fn (SendQueuedNotificationJob $job): bool => $job->recipient->is($newManager));
});

it('only tells active users who maintain that kind of unit', function (): void {
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $inactive = User::factory()->create(['is_active' => false]);
    $inactive->syncRoles([RoleName::OperationsManager->value]);
    $fleetOnly = User::factory()->create();
    $fleetOnly->givePermissionTo(PermissionName::FleetMaintain->value);
    $craneOnly = User::factory()->create();
    $craneOnly->givePermissionTo(PermissionName::EquipmentMaintain->value);
    dueMaintenance(dueUnit('TRK-A'), '2026-12-30 09:00:00');
    dueMaintenance(dueUnit('CRN-A', 'tower_crane'), '2026-12-30 09:00:00');

    sendDueAlerts();

    expect(dueMessages($operator))->toBe([])
        ->and(dueMessages($inactive))->toBe([])
        ->and(dueMessages($this->manager))->toHaveCount(2)
        ->and(dueMessages($fleetOnly))->toBe(['maintenance.pm_due_soon | TRK-A: preventive maintenance is due Dec 30, 2026.'])
        ->and(dueMessages($craneOnly))->toBe(['maintenance.pm_due_soon | CRN-A: preventive maintenance is due Dec 30, 2026.']);
});

it('stays quiet about missing, revoked, renewed and deleted records', function (): void {
    dueUnit('NOTHING');
    duePermit(dueUnit('REVOKED', 'equipment'), '2027-01-05')->update(['status' => 'revoked']);
    $renewed = dueUnit('RENEWED', 'equipment');
    duePermit($renewed, '2027-01-05');
    duePermit($renewed, '2028-01-05');
    $deleted = dueUnit('DELETED');
    dueMaintenance($deleted, '2026-12-20 09:00:00');
    $deleted->delete();

    sendDueAlerts();

    expect(dueMessages($this->manager))->toBe([]);
});

it('goes on with the other units when one fails', function (): void {
    Log::spy();
    dueMaintenance(dueUnit('PM-A'), '2026-12-30 09:00:00');
    dueMaintenance(dueUnit('PM-B'), '2026-12-30 09:00:00');
    $failed = false;
    Notification::creating(function () use (&$failed): void {
        if (! $failed) {
            $failed = true;
            throw new RuntimeException('Write failed');
        }
    });

    sendDueAlerts();

    expect(dueMessages($this->manager))->toHaveCount(1);
    Log::shouldHaveReceived('error')->once();
});

it('runs every day at 06:00 in Manila without overlapping', function (): void {
    $event = collect(app(Schedule::class)->events())->first(fn ($event): bool => $event->description === 'fleet:due-alerts');

    expect($event)->not->toBeNull()
        ->and($event->expression)->toBe('0 6 * * *')
        ->and((string) $event->timezone)->toBe('Asia/Manila')
        ->and($event->withoutOverlapping)->toBeTrue();
});

it('sends the next maintenance date and its state with each asset', function (): void {
    dueMaintenance(dueUnit('A-OK'), '2027-03-01 09:00:00');
    dueMaintenance(dueUnit('B-SOON'), '2027-01-11 23:00:00');
    dueMaintenance(dueUnit('C-OVER'), '2026-12-28 05:59:00');
    dueUnit('D-NONE');

    $rows = collect(WorkspaceAssetsViewModel::assets(app(WorkspaceAssetsQuery::class)->paginate($this->manager)->getCollection(), $this->manager));
    $unselected = collect(WorkspaceAssetsViewModel::assets(OperationalAsset::query()->orderBy('code')->get(), $this->manager));

    expect($rows->pluck('next_pm_state', 'code')->all())->toBe(['A-OK' => 'ok', 'B-SOON' => 'due_soon', 'C-OVER' => 'overdue', 'D-NONE' => 'not_recorded'])
        ->and($unselected->pluck('next_pm_state', 'code')->all())->toBe($rows->pluck('next_pm_state', 'code')->all())
        ->and($rows->pluck('next_pm_due_at', 'code')->all())->toBe([
            'A-OK' => '2027-03-01T01:00:00+00:00', 'B-SOON' => '2027-01-11T15:00:00+00:00', 'C-OVER' => '2026-12-27T21:59:00+00:00', 'D-NONE' => null,
        ])
        ->and(collect($rows->firstWhere('code', 'B-SOON')['dispatchability']['blockers'])->pluck('code')->all())->not->toContain('preventive_maintenance')
        ->and(collect($rows->firstWhere('code', 'C-OVER')['dispatchability']['blockers'])->pluck('code')->all())->toContain('preventive_maintenance');
});

it('filters and counts the units that are due soon on the server', function (): void {
    dueMaintenance(dueUnit('PM-SOON'), '2027-01-11 23:00:00');
    dueMaintenance(dueUnit('PM-LATER'), '2027-01-12 00:00:00');
    dueMaintenance(dueUnit('PM-OVER'), '2026-12-20 09:00:00');
    $rescheduled = dueUnit('PM-MOVED');
    dueMaintenance($rescheduled, '2026-12-30 09:00:00', releasedDaysAgo: 10);
    dueMaintenance($rescheduled, '2027-06-01 09:00:00', releasedDaysAgo: 1);
    duePermit(dueUnit('PERMIT-SOON', 'equipment'), '2027-01-27');
    duePermit(dueUnit('PERMIT-LATER', 'equipment'), '2027-01-28');
    duePermit(dueUnit('PERMIT-OVER', 'equipment'), '2026-12-27');

    $this->actingAs($this->manager)->get('/?view=assets&asset_attention=due_soon')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page->loadDeferredProps('workspace-assets', fn (Assert $section) => $section
            ->where('assets_total', 2)
            ->where('assets', fn ($assets): bool => collect($assets)->pluck('code')->all() === ['PERMIT-SOON', 'PM-SOON'])
            ->where('assets_pagination.counts.exceptions.due_soon', 2)));
    expect(app(AssetPermitCompliance::class)->assess(OperationalAsset::query()->firstWhere('code', 'PERMIT-SOON'))[0]['days_left'])->toBe(30);
});
