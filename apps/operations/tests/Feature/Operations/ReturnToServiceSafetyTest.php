<?php

use App\Modules\Dvir\Models\DvirInspection;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\AssetWeekly\AssetWeeklyReportBuilder;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Platform\Workspace\ViewModels\WorkspaceAssetsViewModel;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

const RETURN_TO_SERVICE_ITEMS = [
    'brakes' => true,
    'steering' => true,
    'tires_or_tracks' => true,
    'hydraulics' => true,
    'lights_and_signals' => true,
];

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['is_active' => true]);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->asset = OperationalAsset::query()->create([
        'code' => 'CRN-RTS', 'name' => 'Return crane', 'kind' => 'crane', 'status' => AssetStatus::UnderMaintenance,
    ]);
});

function returnOrder(OperationalAsset $asset, array $attributes = []): MaintenanceWorkOrder
{
    $order = $asset->maintenanceWorkOrders()->make([
        'status' => 'under_maintenance',
        'defect' => 'Hydraulic hose burst',
        'dispatch_blocking' => true,
        ...$attributes,
    ]);
    $order->created_at = now()->subHours(3);
    $order->save();

    return $order;
}

function repairedOrder(OperationalAsset $asset, array $attributes = []): MaintenanceWorkOrder
{
    return returnOrder($asset, ['status' => 'repair_completed', 'completed_at' => now()->subHour(), ...$attributes]);
}

function postRepairInspection(OperationalAsset $asset, array $checklist, array $attributes = []): Inspection
{
    return $asset->inspections()->create([
        'technician_id' => User::query()->firstOrFail()->id,
        'type' => 'post_repair', 'result' => 'passed', 'checklist' => $checklist, 'completed_at' => now()->subMinutes(10), ...$attributes,
    ]);
}

describe('recording a workshop inspection on the web', function (): void {
    it('refuses Passed while a checklist item is not ticked', function (string $type, array $checklist, string $missing): void {
        $this->actingAs($this->manager)->postJson("/operations/assets/{$this->asset->id}/inspections", [
            'type' => $type, 'result' => 'passed', 'checklist' => $checklist,
        ])->assertUnprocessable()->assertJsonPath(
            'errors.checklist.0',
            "Passed needs every checklist item ticked. Not ticked: {$missing}. Tick an item only if you checked it and it is OK, or choose Failed or Conditional.",
        );

        expect(Inspection::query()->count())->toBe(0)
            ->and(AuditEvent::query()->where('action', 'asset.inspected')->count())->toBe(0);
    })->with(['post_repair', 'maintenance', 'safety'])->with([
        'one false' => [[...RETURN_TO_SERVICE_ITEMS, 'hydraulics' => false], 'Hydraulics'],
        'all false' => [array_map(fn (): bool => false, RETURN_TO_SERVICE_ITEMS), 'Brakes, Steering, Tires or tracks, Hydraulics, Lights and signals'],
        'a missing key' => [array_diff_key(RETURN_TO_SERVICE_ITEMS, ['brakes' => true]), 'Brakes'],
        'an own item' => [[...RETURN_TO_SERVICE_ITEMS, 'boom_pins' => false], 'Boom pins'],
        'a value that is not a tick' => [[...RETURN_TO_SERVICE_ITEMS, 'steering' => 'critical'], 'Steering'],
        'phone items' => [[...RETURN_TO_SERVICE_ITEMS, ['id' => 'boom', 'label' => 'Boom crack', 'status' => 'good']], 'Boom crack'],
    ]);

    it('keeps the release closed after a refused inspection', function (): void {
        $order = repairedOrder($this->asset);
        $this->actingAs($this->manager)->postJson("/operations/assets/{$this->asset->id}/inspections", [
            'type' => 'post_repair', 'result' => 'passed', 'checklist' => [...RETURN_TO_SERVICE_ITEMS, 'hydraulics' => false, "work_order_{$order->id}" => true],
        ])->assertUnprocessable();

        $this->postJson("/operations/maintenance/{$order->id}/release", ['work_performed' => ['New hose']])
            ->assertUnprocessable()->assertJsonValidationErrors('inspection');
        expect($order->refresh()->released_at)->toBeNull();
    });

    it('saves Passed when every item is ticked', function (): void {
        $this->actingAs($this->manager)->postJson("/operations/assets/{$this->asset->id}/inspections", [
            'type' => 'safety', 'result' => 'passed', 'checklist' => [...RETURN_TO_SERVICE_ITEMS, 'boom_pins' => true],
        ])->assertCreated();

        expect(Inspection::query()->sole()->checklist)->toEqual([...RETURN_TO_SERVICE_ITEMS, 'boom_pins' => true]);
    });

    it('never stops Failed or Conditional', function (string $result): void {
        $order = repairedOrder($this->asset);
        $this->actingAs($this->manager)->postJson("/operations/assets/{$this->asset->id}/inspections", [
            'type' => 'post_repair', 'result' => $result, 'checklist' => ['brakes' => false, "work_order_{$order->id}" => false],
        ])->assertCreated();

        expect(Inspection::query()->sole()->result)->toBe($result);
    })->with(['failed', 'conditional']);

    it('needs each repaired blocking defect confirmed before a post-repair Passed', function (): void {
        $first = repairedOrder($this->asset);
        $second = repairedOrder($this->asset, ['defect' => 'Boom pin crack']);
        returnOrder($this->asset, ['defect' => 'Not repaired yet']);
        repairedOrder($this->asset, ['dispatch_blocking' => false]);
        repairedOrder($this->asset, ['released_at' => now()]);
        $url = "/operations/assets/{$this->asset->id}/inspections";
        $payload = fn (array $orders): array => ['type' => 'post_repair', 'result' => 'passed', 'checklist' => [...RETURN_TO_SERVICE_ITEMS, ...$orders]];

        $this->actingAs($this->manager)->postJson($url, $payload([]))
            ->assertUnprocessable()
            ->assertJsonPath('errors.checklist.0', "Confirm that the defects on work orders #{$first->id} and #{$second->id} are fixed, or choose Failed or Conditional.");
        $this->postJson($url, $payload(["work_order_{$first->id}" => true, "work_order_{$second->id}" => false]))
            ->assertUnprocessable()
            ->assertJsonPath('errors.checklist.0', "Confirm that the defect on work order #{$second->id} is fixed, or choose Failed or Conditional.");
        expect(Inspection::query()->count())->toBe(0);

        $this->postJson($url, $payload(["work_order_{$first->id}" => true, "work_order_{$second->id}" => true]))->assertCreated();
    });

    it('asks nothing about work orders for the other inspection types', function (): void {
        repairedOrder($this->asset);
        $this->actingAs($this->manager)->postJson("/operations/assets/{$this->asset->id}/inspections", [
            'type' => 'safety', 'result' => 'passed', 'checklist' => RETURN_TO_SERVICE_ITEMS,
        ])->assertCreated();
    });
});

it('leaves the phone API as it was', function (array $checklist): void {
    repairedOrder($this->asset);
    $this->withToken($this->manager->createToken('Phone')->plainTextToken)
        ->postJson("/api/v1/assets/{$this->asset->id}/inspections", [
            'type' => 'post_repair', 'result' => 'passed', 'checklist' => $checklist,
        ])->assertCreated()
        ->assertJsonPath('data.checklist', $checklist)
        ->assertJsonPath('data.result', 'passed');
})->with([
    'phone list' => [[['id' => 'boom', 'status' => 'good']]],
    'an item that is not OK' => [['brakes' => false]],
]);

describe('releasing on a verification with items not ticked', function (): void {
    it('refuses the web release and names the items', function (array $checklist, string $items): void {
        $order = repairedOrder($this->asset);
        postRepairInspection($this->asset, $checklist);

        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$order->id}/release", ['work_performed' => ['New hose']])
            ->assertUnprocessable()
            ->assertJsonPath('errors.inspection.0', "The post-repair verification was saved as Passed with items not ticked: {$items}. Record a new one before release.");
        expect($order->refresh()->released_at)->toBeNull();
    })->with([
        'unticked' => [['hydraulics' => false, 'brakes' => true], 'Hydraulics'],
        'phone statuses' => [[
            ['id' => 'a', 'label' => 'Boom', 'status' => 'critical'],
            ['id' => 'b', 'label' => 'Hook', 'status' => 'attention'],
            ['id' => 'c', 'label' => 'Rope', 'status' => 'failed'],
            ['id' => 'd', 'label' => 'Horn', 'status' => 'bad'],
            ['id' => 'e', 'status' => 'pending'],
            ['id' => 'f', 'label' => 'Lamp', 'status' => 'good'],
        ], 'Boom, Hook, Rope, Horn, E'],
    ]);

    it('accepts one without a bad item, also when no checklist was kept', function (array $checklist): void {
        $order = repairedOrder($this->asset);
        postRepairInspection($this->asset, $checklist);

        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$order->id}/release", ['work_performed' => ['New hose']])->assertOk();
    })->with([[[]], [['brakes' => true]], [[['id' => 'boom', 'status' => 'good']]]]);

    it('does not change the API release', function (): void {
        $order = repairedOrder($this->asset);
        postRepairInspection($this->asset, ['hydraulics' => false]);

        $this->withToken($this->manager->createToken('Phone')->plainTextToken)
            ->postJson("/api/v1/maintenance/{$order->id}/release", ['work_performed' => ['New hose']])->assertOk();
    });
});

describe('managerial override', function (): void {
    it('records the open defect and leaves the repair date empty when no repair was recorded', function (): void {
        $order = returnOrder($this->asset);
        $dvir = DvirInspection::query()->create([
            'user_id' => $this->manager->id, 'operational_asset_id' => $this->asset->id, 'inspection_type' => 'pre_trip',
            'has_defects' => true, 'critical_defects_count' => 1, 'signature_captured' => true, 'completed_at' => now()->subHours(3),
        ]);

        $this->actingAs($this->manager)->from('/?view=assets')->post("/operations/maintenance/{$order->id}/release", [
            'work_performed' => ['No repair done'], 'managerial_override' => true, 'override_reason' => 'Needed to clear the road.',
        ])->assertRedirect()->assertSessionHas('flash.message', 'Work order for CRN-RTS released by managerial override. No post-repair verification.');

        expect($order->refresh()->completed_at)->toBeNull()
            ->and($order->released_at)->not->toBeNull();

        $event = AuditEvent::query()->where('action', 'maintenance.released')->sole();
        expect($event->reason)->toBe('Needed to clear the road.')
            ->and($event->before)->toMatchArray([
                'status' => 'under_maintenance', 'dispatch_blocking' => true, 'completed_at' => null, 'defect' => 'Hydraulic hose burst',
            ])
            ->and($event->after)->toMatchArray([
                'managerial_override' => true,
                'override_reason' => 'Needed to clear the road.',
                'open_defect' => 'Hydraulic hose burst',
                'work_performed' => ['No repair done'],
                'repair_recorded' => false,
                'repair_completed_at' => null,
                'post_repair_verified' => false,
                'latest_defective_dvir' => $dvir->reference,
            ]);
    });

    it('keeps the recorded repair date', function (): void {
        $order = repairedOrder($this->asset);
        $repairedAt = $order->refresh()->completed_at;

        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$order->id}/release", [
            'work_performed' => ['New hose'], 'managerial_override' => true, 'override_reason' => 'No inspector on site.',
        ])->assertOk();

        expect($order->refresh()->completed_at->equalTo($repairedAt))->toBeTrue();
        $event = AuditEvent::query()->where('action', 'maintenance.released')->sole();
        expect($event->after)->toMatchArray([
            'repair_recorded' => true, 'repair_completed_at' => $repairedAt->toIso8601String(), 'post_repair_verified' => false, 'latest_defective_dvir' => null,
        ])->and($event->before['completed_at'])->toBe($repairedAt->toIso8601String());
    });

    it('says verified only when the verification has no item left unticked', function (array $checklist, bool $verified): void {
        $order = repairedOrder($this->asset);
        postRepairInspection($this->asset, $checklist);

        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$order->id}/release", [
            'work_performed' => ['New hose'], 'managerial_override' => true, 'override_reason' => 'Urgent lift.',
        ])->assertOk();

        expect(AuditEvent::query()->where('action', 'maintenance.released')->sole()->after['post_repair_verified'])->toBe($verified);
    })->with([[['brakes' => true], true], [['brakes' => false], false]]);

    it('audits the API override too, with the same response as before', function (): void {
        $order = returnOrder($this->asset);

        $response = $this->withToken($this->manager->createToken('Phone')->plainTextToken)
            ->postJson("/api/v1/maintenance/{$order->id}/release", [
                'work_performed' => ['Taped'], 'managerial_override' => true, 'override_reason' => 'Remote site.',
            ])->assertOk();

        expect($order->refresh()->completed_at)->not->toBeNull()
            ->and($response->json('data'))->not->toHaveKeys(['open_defect', 'repair_recorded', 'post_repair_verified']);
        $event = AuditEvent::query()->where('action', 'maintenance.released')->sole();
        expect($event->reason)->toBe('Remote site.')
            ->and($event->after)->toMatchArray(['open_defect' => 'Hydraulic hose burst', 'repair_recorded' => false, 'repair_completed_at' => null]);
    });
});

it('sends every repaired blocking order and the newest defective DVIR to the unit panel', function (): void {
    $repaired = collect(range(1, 12))->map(fn (int $n): MaintenanceWorkOrder => repairedOrder($this->asset, ['defect' => "Defect {$n}"]));
    returnOrder($this->asset, ['defect' => 'Not repaired yet']);
    $defectAt = now()->subDays(2)->startOfSecond();
    foreach ([$defectAt, ...array_map(fn (int $hours) => now()->subHours($hours), range(1, 16))] as $index => $completedAt) {
        DvirInspection::query()->create([
            'user_id' => $this->manager->id, 'operational_asset_id' => $this->asset->id, 'inspection_type' => 'pre_trip',
            'has_defects' => $index === 0, 'critical_defects_count' => 0, 'signature_captured' => true, 'completed_at' => $completedAt,
        ]);
    }

    $asset = app(WorkspaceAssetsQuery::class)->findVisibleById($this->manager, $this->asset->id);
    [$unit] = WorkspaceAssetsViewModel::assets(collect([$asset]), $this->manager);

    expect($unit['maintenance_work_orders'])->toHaveCount(10)
        ->and($unit['repaired_blocking_orders'])->toBe($repaired->map(fn (MaintenanceWorkOrder $order): array => ['id' => $order->id, 'defect' => $order->defect])->all())
        ->and(collect($unit['dvir_inspections'])->where('has_defects', true))->toBeEmpty()
        ->and($unit['latest_defective_dvir_at'])->toBe($defectAt->toIso8601String());
});

it('tells the reader to open a work order when overdue maintenance has none open', function (bool $hasOpenOrder, string $step): void {
    repairedOrder($this->asset, ['dispatch_blocking' => false, 'released_at' => now()->subMonth(), 'next_due_at' => now()->subDay()]);
    if ($hasOpenOrder) {
        returnOrder($this->asset, ['dispatch_blocking' => false]);
    }

    $asset = app(WorkspaceAssetsQuery::class)->findVisibleById($this->manager, $this->asset->id);
    [$unit] = WorkspaceAssetsViewModel::assets(collect([$asset]), $this->manager);

    expect(collect($unit['dispatchability']['blockers'])->firstWhere('code', 'preventive_maintenance')['detail'])->toEndWith($step);
})->with([
    [true, 'Complete and release maintenance before dispatch.'],
    [false, 'Open a maintenance work order, then complete and release it with the next due date.'],
]);

describe('a repair recorded after the inspection, with an earlier time', function (): void {
    it('is refused on the web, so the old inspection cannot release it', function (): void {
        $order = returnOrder($this->asset);
        postRepairInspection($this->asset, RETURN_TO_SERVICE_ITEMS);

        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$order->id}/complete", [
            'completed_at' => now()->subHour()->toIso8601String(),
        ])->assertUnprocessable()->assertJsonPath(
            'errors.completed_at.0',
            'A post-repair inspection was already recorded after this time. Leave the time empty and record a new inspection.',
        );
        expect($order->refresh()->completed_at)->toBeNull();

        $this->postJson("/operations/maintenance/{$order->id}/complete")->assertOk();
        $this->postJson("/operations/maintenance/{$order->id}/release", ['work_performed' => ['Hose replaced']])->assertUnprocessable();
        expect($order->refresh()->released_at)->toBeNull();
    });

    it('is still accepted when no inspection came after it', function (): void {
        $order = returnOrder($this->asset);
        postRepairInspection($this->asset, RETURN_TO_SERVICE_ITEMS, ['completed_at' => now()->subHours(2)]);

        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$order->id}/complete", [
            'completed_at' => now()->subHour()->toIso8601String(),
        ])->assertOk();
    });
});

it('lists an order released without a repair in that week of the asset report', function (): void {
    $order = returnOrder($this->asset, ['status' => 'released', 'released_at' => now()]);
    $order->forceFill(['created_at' => now()->subWeeks(3)])->save();

    $report = app(AssetWeeklyReportBuilder::class)->build($this->manager, $this->asset, CarbonImmutable::now('Asia/Manila')->startOfWeek());

    expect(json_encode($report))->toContain('Hydraulic hose burst');
});

describe('a repair that reached the server after the inspection, through the phone API', function (): void {
    beforeEach(function (): void {
        $this->order = returnOrder($this->asset);
        $this->syncLate = function (array $checklist): void {
            postRepairInspection($this->asset, $checklist);
            $this->withToken($this->manager->createToken('Phone')->plainTextToken)->postJson("/api/v1/maintenance/{$this->order->id}/complete", [
                'completed_at' => now()->subHour()->toIso8601String(),
            ])->assertOk();
            $this->flushHeaders();
            app('auth')->forgetGuards();
        };
        $this->release = fn () => $this->actingAs($this->manager)
            ->postJson("/operations/maintenance/{$this->order->id}/release", ['work_performed' => ['New hose']]);
    });

    it('needs a new inspection before the web release, and says why', function (): void {
        ($this->syncLate)(RETURN_TO_SERVICE_ITEMS);

        ($this->release)()->assertUnprocessable()->assertJsonPath(
            'errors.inspection.0',
            'The repair was recorded in the system after the last post-repair inspection, so that inspection may not cover it. Record a new post-repair inspection before release.',
        );
        expect($this->order->refresh()->released_at)->toBeNull();

        $this->travel(1)->minutes();
        $this->postJson("/operations/assets/{$this->asset->id}/inspections", [
            'type' => 'post_repair', 'result' => 'passed',
            'checklist' => [...RETURN_TO_SERVICE_ITEMS, "work_order_{$this->order->id}" => true],
        ])->assertSuccessful();
        ($this->release)()->assertOk();
    });

    it('accepts an inspection that confirms this very defect', function (): void {
        ($this->syncLate)([...RETURN_TO_SERVICE_ITEMS, "work_order_{$this->order->id}" => true]);

        ($this->release)()->assertOk();
    });

    it('does not change the API release', function (): void {
        ($this->syncLate)(RETURN_TO_SERVICE_ITEMS);

        $this->withToken($this->manager->createToken('Phone')->plainTextToken)
            ->postJson("/api/v1/maintenance/{$this->order->id}/release", ['work_performed' => ['New hose']])->assertOk();
    });

    it('still allows the managerial override', function (): void {
        ($this->syncLate)(RETURN_TO_SERVICE_ITEMS);

        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$this->order->id}/release", [
            'work_performed' => ['New hose'], 'managerial_override' => true, 'override_reason' => 'Checked on site by the mechanic',
        ])->assertOk();
        expect(AuditEvent::query()->where('action', 'maintenance.released')->sole()->after['post_repair_verified'])->toBeFalse();
    });
});

describe('when the server recorded the repair, on the unit panel', function (): void {
    beforeEach(function (): void {
        $this->unit = function (): array {
            $asset = app(WorkspaceAssetsQuery::class)->findVisibleById($this->manager, $this->asset->id);

            return WorkspaceAssetsViewModel::assets(collect([$asset]), $this->manager)[0];
        };
    });

    it('is the time of the first record, not the finish time the phone gave', function (): void {
        $this->freezeSecond();
        $order = returnOrder($this->asset);
        $recordedAt = now()->toIso8601String();
        $finishedAt = now()->subHour()->toIso8601String();
        $this->actingAs($this->manager)->postJson("/operations/maintenance/{$order->id}/complete", ['completed_at' => $finishedAt])->assertOk();
        $this->travel(5)->minutes();
        $this->postJson("/operations/maintenance/{$order->id}/complete", ['work_performed' => ['New hose']])->assertOk();

        $sent = ($this->unit)()['maintenance_work_orders'][0];

        expect(AuditEvent::query()->where('action', 'maintenance.completed')->count())->toBe(2)
            ->and($sent['completed_at'])->toBe($finishedAt)
            ->and($sent['repair_recorded_at'])->toBe($recordedAt);
    });

    it('is empty when it was never recorded', function (): void {
        repairedOrder($this->asset);

        expect(($this->unit)()['maintenance_work_orders'][0])->toMatchArray(['repair_recorded_at' => null]);
    });

    it('is looked up once for all orders', function (): void {
        $repairLookups = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            ($this->unit)();
            DB::disableQueryLog();

            return collect(DB::getQueryLog())->filter(fn (array $query): bool => in_array('maintenance.completed', $query['bindings'], true))->count();
        };
        repairedOrder($this->asset);
        $one = $repairLookups();
        collect(range(1, 5))->each(fn () => repairedOrder($this->asset));

        expect($one)->toBe(1)->and($repairLookups())->toBe(1);
    });
});
