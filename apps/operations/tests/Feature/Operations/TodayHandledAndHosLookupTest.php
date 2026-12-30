<?php

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Audit\ViewModels\AuditWorkspaceViewModel;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonInterface;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;
use Inertia\Testing\AssertableInertia as Assert;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function createUserWithRole(RoleName $role, string $name = 'Test User'): User
{
    /** @var User $user */
    $user = User::factory()->create([
        'name' => $name,
        'is_active' => true,
        'email_verified_at' => now(),
    ]);
    $user->syncRoles([$role->value]);

    return $user;
}

function recordAuditRow(?User $actor, string $action, CarbonInterface $occurredAt, ?string $subjectType = null, ?string $subjectId = null, ?array $after = null, ?string $reason = null): AuditEvent
{
    return AuditEvent::query()->create([
        'actor_id' => $actor?->id,
        'subject_type' => $subjectType ?? 'App\\Models\\DispatchJob',
        'subject_id' => $subjectId ?? '1',
        'action' => $action,
        'before' => ['secret_token' => 'tok-123', 'status' => 'pending_approval'],
        'after' => $after ?? ['status' => 'approved', 'email' => 'hidden@example.test'],
        'reason' => $reason,
        'request_id' => (string) Str::uuid(),
        'ip_address' => '192.0.2.55',
        'occurred_at' => $occurredAt,
    ]);
}

it('provides strictly self-scoped handledToday for today without granting audit.view', function (): void {
    $manager = createUserWithRole(RoleName::OperationsManager, 'Mia Manager');
    $otherManager = createUserWithRole(RoleName::OperationsManager, 'Owen Other');
    $admin = createUserWithRole(RoleName::SystemAdministrator, 'Ada Admin');

    expect($manager->can(PermissionName::AuditView->value))->toBeFalse();
    $this->actingAs($manager)->getJson('/operations/audit-events')->assertForbidden();

    $todayStart = now('Asia/Manila')->startOfDay()->utc();

    // 14 events by the signed-in manager today (should return newest 12 only).
    foreach (range(1, 14) as $index) {
        recordAuditRow(
            actor: $manager,
            action: $index === 14 ? 'approval.decided' : 'dispatch.activated',
            occurredAt: $todayStart->copy()->addMinutes($index * 5),
            subjectType: $index === 14 ? 'App\\Models\\DispatchJob' : 'App\\Models\\FuelRequest',
            subjectId: (string) (100 + $index),
            after: ['reference' => "REF-{$index}", 'decision' => 'approved', 'phone' => '+639171234567'],
            reason: "Handled item {$index}",
        );
    }

    // Yesterday's event for the same manager must be excluded.
    recordAuditRow(
        actor: $manager,
        action: 'dispatch.created',
        occurredAt: $todayStart->copy()->subMinute(),
        subjectId: '999',
        reason: 'Yesterday action',
    );

    // Other actors' and system events today must never leak.
    recordAuditRow($otherManager, 'dispatch.cancelled', $todayStart->copy()->addHours(2), subjectId: '888', reason: 'Other manager secret');
    recordAuditRow($admin, 'user.access_updated', $todayStart->copy()->addHours(2), subjectId: '777', reason: 'Admin secret');
    recordAuditRow(null, 'gpt.circuit_breaker_paused', $todayStart->copy()->addHours(2), subjectId: '666', reason: 'System secret');

    $this->actingAs($manager)
        ->get('/?view=overview')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-overview', function (Assert $section): void {
                $section->has('handledToday', 12)
                    ->where('handledToday.0.action', 'approval.decided')
                    ->where('handledToday.0.label', 'Approval decided')
                    ->where('handledToday.0.subject_type', 'App\\Models\\DispatchJob')
                    ->where('handledToday.0.subject_id', 114)
                    ->where('handledToday.11.subject_id', 103);

                $items = $section->toArray()['props']['handledToday'] ?? [];
                expect($items)->toHaveCount(12);

                foreach ($items as $item) {
                    expect(array_keys($item))->toBe([
                        'id',
                        'action',
                        'label',
                        'subject_type',
                        'subject_id',
                        'summary',
                        'occurred_at',
                    ])
                        ->and($item['summary'])->not->toContain('tok-123')
                        ->and($item['summary'])->not->toContain('192.0.2.55')
                        ->and($item['summary'])->not->toContain('hidden@example.test')
                        ->and($item['summary'])->not->toContain('+639171234567')
                        ->and($item['summary'])->not->toContain('Other manager secret')
                        ->and($item['summary'])->not->toContain('Admin secret')
                        ->and($item['summary'])->not->toContain('System secret')
                        ->and($item['summary'])->not->toContain('Yesterday action');
                }
            })
        );
});

it('counts handledToday by the Manila day, not the UTC day', function (): void {
    $manager = createUserWithRole(RoleName::OperationsManager, 'Early Manager');
    // 07:00 in Manila is still the previous day in UTC.
    $this->travelTo(Carbon::parse('2026-12-29 07:00:00', 'Asia/Manila'));
    recordAuditRow($manager, 'dispatch.activated', Carbon::parse('2026-12-28 20:00:00', 'Asia/Manila')->utc(), subjectId: '1');
    $own = recordAuditRow($manager, 'dispatch.created', Carbon::parse('2026-12-29 00:30:00', 'Asia/Manila')->utc(), subjectId: '2');

    expect(array_column(AuditWorkspaceViewModel::handledToday($manager), 'id'))->toBe([$own->id]);
});

it('names a repeated SOS press in plain words', function (): void {
    $manager = createUserWithRole(RoleName::OperationsManager, 'Mia Manager');
    recordAuditRow($manager, 'safety.sos_repeated', now());

    expect(array_column(AuditWorkspaceViewModel::handledToday($manager), 'label'))->toBe(['SOS pressed again']);
});

it('leaves sign-in and session events out of handledToday', function (): void {
    $manager = createUserWithRole(RoleName::OperationsManager, 'Mia Manager');
    $todayStart = now('Asia/Manila')->startOfDay()->utc();

    recordAuditRow($manager, 'user.login', $todayStart->copy()->addMinutes(5), subjectId: (string) $manager->id);
    recordAuditRow($manager, 'user.logout', $todayStart->copy()->addMinutes(6), subjectId: (string) $manager->id);
    recordAuditRow($manager, 'user.session_revoked', $todayStart->copy()->addMinutes(7), subjectId: (string) $manager->id);
    recordAuditRow($manager, 'user.trusted_device_revoked', $todayStart->copy()->addMinutes(8), subjectId: (string) $manager->id);
    recordAuditRow($manager, 'dispatch.created', $todayStart->copy()->addMinutes(9), subjectId: '42');

    $this->actingAs($manager)
        ->get('/?view=overview')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->loadDeferredProps('workspace-overview', function (Assert $section): void {
                $section->has('handledToday', 1)
                    ->where('handledToday.0.action', 'dispatch.created')
                    ->etc();
            }));
});

it('enforces RBAC on GET /operations/operators/{user}/current-shift', function (): void {
    $operatorA = createUserWithRole(RoleName::CraneOperator, 'Op Alpha');
    $operatorB = createUserWithRole(RoleName::CraneOperator, 'Op Beta');
    $manager = createUserWithRole(RoleName::OperationsManager, 'Mia Manager');

    /** @var User $basicViewer */
    $basicViewer = User::factory()->create([
        'name' => 'Basic Viewer',
        'is_active' => true,
        'email_verified_at' => now(),
    ]);

    $this->getJson("/operations/operators/{$operatorA->id}/current-shift")
        ->assertUnauthorized();

    // Field-only operator sessions are refused on web routes.
    $this->actingAs($operatorB)
        ->getJson("/operations/operators/{$operatorA->id}/current-shift")
        ->assertForbidden();

    // Non-operator user without view/assignment permissions gets 403 for another user.
    $this->actingAs($basicViewer)
        ->getJson("/operations/operators/{$operatorA->id}/current-shift")
        ->assertForbidden();

    // Viewing own shift is allowed ($request->user()->id === $user->id).
    $this->actingAs($basicViewer)
        ->getJson("/operations/operators/{$basicViewer->id}/current-shift")
        ->assertOk()
        ->assertJson([
            'operator' => [
                'id' => $basicViewer->id,
                'name' => 'Basic Viewer',
            ],
            'shift' => null,
            'dole_thresholds' => [
                'warning_minutes' => 540,
                'cap_minutes' => 600,
            ],
        ]);

    // Operations Manager is allowed.
    $this->actingAs($manager)
        ->getJson("/operations/operators/{$operatorA->id}/current-shift")
        ->assertOk()
        ->assertJsonPath('shift', null);

    // Individual permissions also grant access.
    foreach ([
        PermissionName::DispatchViewAll,
        PermissionName::FleetViewAll,
        PermissionName::EquipmentViewAll,
        PermissionName::AssignmentsCreate,
    ] as $permission) {
        /** @var User $scopedViewer */
        $scopedViewer = User::factory()->create([
            'is_active' => true,
            'email_verified_at' => now(),
        ]);
        $scopedViewer->givePermissionTo($permission->value);

        $this->actingAs($scopedViewer)
            ->getJson("/operations/operators/{$operatorA->id}/current-shift")
            ->assertOk();
    }
});

it('returns active shift clocks, duty history, fatigue status, and 540m/600m DOLE thresholds', function (): void {
    Carbon::setTestNow(Carbon::parse('2026-11-19 16:00:00'));

    try {
        $manager = createUserWithRole(RoleName::OperationsManager, 'Mia Manager');
        $operator = createUserWithRole(RoleName::CraneOperator, 'Ben Cruz');

        $asset = OperationalAsset::query()->create([
            'code' => 'CRN-901',
            'name' => 'Grove Mobile Crane',
            'kind' => 'crane',
            'status' => AssetStatus::Working,
        ]);

        $shift = OperatorShift::query()->create([
            'user_id' => $operator->id,
            'operational_asset_id' => $asset->id,
            'status' => ShiftStatus::ACTIVE,
            'started_at' => now()->subMinutes(570),
            'operating_minutes' => 450,
            'driving_minutes' => 45,
            'standby_minutes' => 30,
            'break_minutes' => 15,
            'is_certified' => false,
        ]);

        OperatorDutyLog::query()->create([
            'operator_shift_id' => $shift->id,
            'user_id' => $operator->id,
            'operational_asset_id' => $asset->id,
            'previous_duty_status' => null,
            'duty_status' => DutyStatus::DRIVING,
            'started_at' => now()->subMinutes(570),
            'ended_at' => now()->subMinutes(525),
            'duration_minutes' => 45,
            'occurred_at' => now()->subMinutes(570),
            'accepted_at' => now()->subMinutes(570),
        ]);

        OperatorDutyLog::query()->create([
            'operator_shift_id' => $shift->id,
            'user_id' => $operator->id,
            'operational_asset_id' => $asset->id,
            'previous_duty_status' => DutyStatus::DRIVING,
            'duty_status' => DutyStatus::OPERATING,
            'started_at' => now()->subMinutes(60),
            'ended_at' => null,
            'occurred_at' => now()->subMinutes(60),
            'accepted_at' => now()->subMinutes(60),
        ]);

        $response = $this->actingAs($manager)
            ->getJson("/operations/operators/{$operator->id}/current-shift")
            ->assertOk();

        $response->assertJsonPath('operator.id', $operator->id)
            ->assertJsonPath('operator.name', 'Ben Cruz')
            ->assertJsonPath('dole_thresholds.warning_minutes', 540)
            ->assertJsonPath('dole_thresholds.cap_minutes', 600)
            ->assertJsonPath('shift.operator_id', $operator->id)
            ->assertJsonPath('shift.fatigue_status', 'warning')
            ->assertJsonPath('shift.operating_minutes', 510)
            ->assertJsonPath('shift.driving_minutes', 45)
            ->assertJsonPath('shift.standby_minutes', 30)
            ->assertJsonPath('shift.break_minutes', 15)
            ->assertJsonPath('shift.limit_counter_minutes', 555)
            ->assertJsonPath('shift.limit_warning_minutes', 540)
            ->assertJsonPath('shift.limit_cap_minutes', 600)
            ->assertJsonPath('shift.dole_warning', true)
            ->assertJsonPath('shift.dole_limit_reached', false)
            ->assertJsonCount(2, 'shift.duty_history');
    } finally {
        Carbon::setTestNow();
    }
});

it('returns shift null when the operator only has completed shifts', function (): void {
    $manager = createUserWithRole(RoleName::OperationsManager, 'Mia Manager');
    $operator = createUserWithRole(RoleName::CraneOperator, 'Off Duty Op');

    OperatorShift::query()->create([
        'user_id' => $operator->id,
        'status' => ShiftStatus::COMPLETED,
        'started_at' => now()->subHours(10),
        'ended_at' => now()->subHours(2),
        'operating_minutes' => 420,
        'driving_minutes' => 30,
        'standby_minutes' => 0,
        'break_minutes' => 30,
        'is_certified' => true,
    ]);

    $this->actingAs($manager)
        ->getJson("/operations/operators/{$operator->id}/current-shift")
        ->assertOk()
        ->assertJson([
            'operator' => [
                'id' => $operator->id,
                'name' => 'Off Duty Op',
            ],
            'shift' => null,
            'dole_thresholds' => [
                'warning_minutes' => 540,
                'cap_minutes' => 600,
            ],
        ]);
});
