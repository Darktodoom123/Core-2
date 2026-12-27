<?php

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);

    $this->manager = User::factory()->create();
    $this->manager->syncRoles([RoleName::OperationsManager->value]);

    $this->ana = User::factory()->create(['name' => 'Ana Operator']);
    $this->ana->syncRoles([RoleName::CraneOperator->value]);
    $this->ben = User::factory()->create(['name' => 'Ben Driver']);
    $this->ben->syncRoles([RoleName::CraneOperator->value]);

    $this->crane = OperationalAsset::query()->create([
        'code' => 'CRN-HOS-01',
        'name' => 'HoS Crane',
        'kind' => 'mobile_crane',
        'status' => AssetStatus::Available,
    ]);

    $this->shift = fn (User $user, int $daysAgo, array $overrides = []): OperatorShift => OperatorShift::query()->create([
        'user_id' => $user->id,
        'operational_asset_id' => $this->crane->id,
        'status' => ShiftStatus::COMPLETED,
        'started_at' => now()->subDays($daysAgo)->setTime(7, 0),
        'ended_at' => now()->subDays($daysAgo)->setTime(17, 0),
        'operating_minutes' => 300,
        'driving_minutes' => 60,
        'standby_minutes' => 30,
        'break_minutes' => 60,
        'is_certified' => true,
        'certified_at' => now()->subDays($daysAgo)->setTime(17, 5),
        ...$overrides,
    ]);
});

it('lists completed shifts newest first with DOLE flags and the asset', function (): void {
    $older = ($this->shift)($this->ana, 3, ['operating_minutes' => 500, 'driving_minutes' => 60]);
    $newer = ($this->shift)($this->ben, 1);

    $this->actingAs($this->manager)
        ->getJson('/operations/hos-shifts')
        ->assertOk()
        ->assertJsonPath('meta.total', 2)
        ->assertJsonPath('meta.thresholds.cap_minutes', 600)
        ->assertJsonPath('data.0.id', $newer->id)
        ->assertJsonPath('data.0.operator.name', 'Ben Driver')
        ->assertJsonPath('data.0.asset.code', 'CRN-HOS-01')
        ->assertJsonPath('data.0.counted_minutes', 360)
        ->assertJsonPath('data.0.near_limit', false)
        ->assertJsonPath('data.1.id', $older->id)
        ->assertJsonPath('data.1.counted_minutes', 560)
        ->assertJsonPath('data.1.near_limit', true)
        ->assertJsonPath('data.1.cap_reached', false);
});

it('includes the duty still running, so the parts add up to the counted time', function (): void {
    $shift = ($this->shift)($this->ana, 0, [
        'status' => ShiftStatus::ACTIVE,
        'started_at' => now()->subHours(4),
        'ended_at' => null,
        'operating_minutes' => 0,
        'driving_minutes' => 60,
        'is_certified' => false,
        'certified_at' => null,
    ]);
    OperatorDutyLog::query()->create([
        'operator_shift_id' => $shift->id,
        'user_id' => $this->ana->id,
        'duty_status' => DutyStatus::OPERATING,
        'started_at' => now()->subMinutes(150),
    ]);

    $this->actingAs($this->manager)
        ->getJson('/operations/hos-shifts')
        ->assertOk()
        ->assertJsonPath('data.0.operating_minutes', 150)
        ->assertJsonPath('data.0.driving_minutes', 60)
        ->assertJsonPath('data.0.standby_minutes', 30)
        ->assertJsonPath('data.0.counted_minutes', 210);
});

it('filters by flag, operator, name search and period', function (): void {
    ($this->shift)($this->ana, 2, ['operating_minutes' => 560, 'driving_minutes' => 60]);
    ($this->shift)($this->ana, 20, ['is_certified' => false, 'certified_at' => null]);
    ($this->shift)($this->ben, 1, ['status' => ShiftStatus::LOCKED_OUT, 'ended_at' => null]);
    ($this->shift)($this->ben, 4, ['operating_minutes' => 530, 'driving_minutes' => 20]);

    $as = $this->actingAs($this->manager);

    $as->getJson('/operations/hos-shifts?flag=cap_reached')
        ->assertOk()->assertJsonPath('meta.total', 2);
    $as->getJson('/operations/hos-shifts?flag=near_limit')
        ->assertOk()->assertJsonPath('meta.total', 2);
    $as->getJson('/operations/hos-shifts?flag=uncertified')
        ->assertOk()->assertJsonPath('meta.total', 1);
    $as->getJson('/operations/hos-shifts?flag=open')
        ->assertOk()->assertJsonPath('meta.total', 1)
        ->assertJsonPath('data.0.status.value', 'locked_out');
    $as->getJson("/operations/hos-shifts?operator_id={$this->ana->id}")
        ->assertOk()->assertJsonPath('meta.total', 2);
    $as->getJson('/operations/hos-shifts?search=ben')
        ->assertOk()->assertJsonPath('meta.total', 2);
    $as->getJson('/operations/hos-shifts?days=7')
        ->assertOk()->assertJsonPath('meta.total', 3);
});

it('pages shifts with a stable cursor', function (): void {
    foreach (range(1, 5) as $daysAgo) {
        ($this->shift)($daysAgo % 2 === 0 ? $this->ana : $this->ben, $daysAgo);
    }

    $first = $this->actingAs($this->manager)
        ->getJson('/operations/hos-shifts?limit=3')
        ->assertOk()
        ->assertJsonPath('meta.has_more', true)
        ->assertJsonCount(3, 'data');
    $cursor = $first->json('meta.next');

    $second = $this->actingAs($this->manager)
        ->getJson('/operations/hos-shifts?limit=3&before_id='.$cursor['before_id'].'&before_started_at='.urlencode($cursor['before_started_at']))
        ->assertOk()
        ->assertJsonPath('meta.has_more', false)
        ->assertJsonCount(2, 'data');

    expect(collect($second->json('data'))->pluck('id')->intersect(collect($first->json('data'))->pluck('id')))->toBeEmpty();
});

it('rejects unknown filters', function (string $query): void {
    $this->actingAs($this->manager)
        ->getJson("/operations/hos-shifts?{$query}")
        ->assertStatus(422);
})->with([
    'flag' => 'flag=sleepy',
    'oversized search' => 'search='.str_repeat('a', 101),
]);

it('refuses operators and guests', function (): void {
    $this->actingAs($this->ana)->getJson('/operations/hos-shifts')->assertForbidden();
    auth()->logout();
    $this->getJson('/operations/hos-shifts')->assertUnauthorized();
});
