<?php

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Idempotency\Models\CommandLog;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\Inspection;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use App\Shared\Assets\Services\AssetInspectionReadiness;
use App\Shared\Assets\Support\InspectionChecklist;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/** What the phone's own form sent: a list of items with a status each. */
const PHONE_ITEMS_OK = [
    ['id' => 'hyd-01', 'label' => 'Hydraulic cylinders', 'status' => 'good'],
    ['id' => 'rope-01', 'label' => 'Hoist wire rope', 'status' => 'good'],
];

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
    $this->manager = User::factory()->create(['is_active' => true]);
    $this->manager->syncRoles([RoleName::OperationsManager->value]);
    $this->asset = OperationalAsset::query()->create([
        'code' => 'CRN-PHONE', 'name' => 'Phone crane', 'kind' => 'crane', 'status' => AssetStatus::UnderMaintenance,
    ]);
    $this->withToken($this->manager->createToken('Phone')->plainTextToken);
    $this->inspect = fn (array $payload, ?string $commandId = null) => $this->postJson(
        "/api/v1/assets/{$this->asset->id}/inspections",
        [...$payload, ...($commandId === null ? [] : ['command_id' => $commandId])],
    );
    $this->release = fn (MaintenanceWorkOrder $order, array $payload = []) => $this->postJson(
        "/api/v1/maintenance/{$order->id}/release",
        ['work_performed' => ['New hose'], ...$payload],
    );
});

function phoneOrder(OperationalAsset $asset, array $attributes = []): MaintenanceWorkOrder
{
    $order = $asset->maintenanceWorkOrders()->make([
        'status' => 'repair_completed', 'completed_at' => now()->subHour(), 'defect' => 'Hydraulic hose burst', 'dispatch_blocking' => true, ...$attributes,
    ]);
    $order->created_at = now()->subHours(3);
    $order->save();

    return $order;
}

function phoneVerification(OperationalAsset $asset, array $checklist, array $attributes = []): Inspection
{
    return $asset->inspections()->create([
        'technician_id' => User::query()->firstOrFail()->id, 'type' => 'post_repair', 'result' => 'passed',
        'checklist' => $checklist, 'completed_at' => now()->subMinutes(10), ...$attributes,
    ]);
}

describe('saving Passed through the phone API', function (): void {
    it('is refused while an item is not OK, and gives the unit no clearance', function (string $type, array $checklist, string $items): void {
        ($this->inspect)(['type' => $type, 'result' => 'passed', 'checklist' => $checklist])
            ->assertUnprocessable()
            ->assertJsonPath('error', 'validation_failed')
            ->assertJsonPath('message', "Passed needs every checklist item ticked. Not ticked: {$items}. Tick an item only if you checked it and it is OK, or choose Failed or Conditional.")
            ->assertJsonValidationErrors('checklist');

        expect(Inspection::query()->count())->toBe(0)
            ->and(AuditEvent::query()->where('action', 'asset.inspected')->count())->toBe(0)
            ->and(app(AssetInspectionReadiness::class)->lacksPassingClearance($this->asset->inspections()->get(), null))->toBeTrue();
    })->with(['post_repair', 'safety', 'pre_operation'])->with([
        'critical' => [[...PHONE_ITEMS_OK, ['id' => 'lmi', 'label' => 'Load indicator', 'status' => 'critical']], 'Load indicator'],
        'attention, as the old form sent it' => [[['id' => 'lmi', 'label' => 'Load indicator', 'status' => 'attention']], 'Load indicator'],
        'not looked at yet' => [[['id' => 'lmi', 'label' => 'Load indicator', 'status' => 'pending']], 'Load indicator'],
        'no status' => [[['id' => 'lmi']], 'Lmi'],
        'an unknown status' => [[['id' => 'lmi', 'status' => 'repair required']], 'Lmi'],
        'one bad entry of two with the same id' => [[['id' => 'lmi', 'status' => 'bad'], ['id' => 'lmi', 'status' => 'good']], 'Lmi'],
        'the web form with an item not ticked' => [[...array_fill_keys(InspectionChecklist::STANDARD_ITEMS, true), 'hydraulics' => false], 'Hydraulics'],
        'the web form with an item left out' => [array_diff_key(array_fill_keys(InspectionChecklist::STANDARD_ITEMS, true), ['brakes' => true]), 'Brakes'],
    ]);

    it('is saved unchanged when every item is OK', function (array $checklist): void {
        ($this->inspect)(['type' => 'safety', 'result' => 'passed', 'checklist' => $checklist])
            ->assertCreated()
            ->assertJsonPath('data.result', 'passed')
            ->assertJsonPath('data.checklist', $checklist);
    })->with([
        'phone list' => [PHONE_ITEMS_OK],
        'web form' => [array_fill_keys(InspectionChecklist::STANDARD_ITEMS, true)],
    ]);

    it('never holds back Failed or Conditional', function (string $result): void {
        phoneOrder($this->asset);
        ($this->inspect)(['type' => 'post_repair', 'result' => $result, 'checklist' => [['id' => 'lmi', 'status' => 'critical']]])->assertCreated();
    })->with(['failed', 'conditional']);

    it('needs each repaired blocking defect confirmed after a repair', function (): void {
        $order = phoneOrder($this->asset);
        $payload = fn (array $items): array => ['type' => 'post_repair', 'result' => 'passed', 'checklist' => [...PHONE_ITEMS_OK, ...$items]];
        $message = "Confirm that the defect on work order #{$order->id} is fixed, or choose Failed or Conditional.";

        ($this->inspect)($payload([]))->assertUnprocessable()->assertJsonPath('message', $message);
        ($this->inspect)($payload([['id' => "work_order_{$order->id}", 'status' => 'critical']]))->assertUnprocessable()->assertJsonPath('message', $message);
        expect(Inspection::query()->count())->toBe(0);

        ($this->inspect)($payload([['id' => "work_order_{$order->id}", 'status' => 'good']]))->assertCreated();
        ($this->release)($order)->assertOk();
    });

    it('answers a resend of an inspection saved before the rule as it did then', function (): void {
        $commandId = (string) Str::uuid();
        $payload = ['checklist' => [['id' => 'lmi', 'status' => 'attention']], 'command_id' => $commandId, 'result' => 'passed', 'type' => 'safety'];
        CommandLog::query()->create([
            'user_id' => $this->manager->id, 'command_id' => $commandId, 'action_name' => 'asset.inspection.store',
            'payload_hash' => hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR)), 'expected_version' => null,
            'status' => 'completed', 'response_code' => 201, 'response_payload' => ['data' => ['id' => 7, 'result' => 'passed']],
        ]);

        ($this->inspect)($payload)->assertCreated()->assertJsonPath('data.id', 7);
        expect(Inspection::query()->count())->toBe(0);
    });

    it('gives the same refusal each time the phone resends it', function (): void {
        $commandId = (string) Str::uuid();
        $payload = ['type' => 'safety', 'result' => 'passed', 'checklist' => [['id' => 'lmi', 'status' => 'attention']]];

        ($this->inspect)($payload, $commandId)->assertUnprocessable()->assertJsonValidationErrors('checklist');
        ($this->inspect)($payload, $commandId)->assertUnprocessable()->assertJsonValidationErrors('checklist');
        expect(Inspection::query()->count())->toBe(0);
    });
});

describe('releasing through the phone API', function (): void {
    it('refuses a verification saved earlier with an item that is not OK', function (array $checklist, string $items): void {
        $order = phoneOrder($this->asset);
        phoneVerification($this->asset, $checklist);

        ($this->release)($order)->assertUnprocessable()->assertJsonPath(
            'errors.inspection.0',
            "The post-repair verification was saved as Passed with items not ticked: {$items}. Record a new one before release.",
        );
        expect($order->refresh()->released_at)->toBeNull()
            ->and($this->asset->refresh()->status)->toBe(AssetStatus::UnderMaintenance);
    })->with([
        [['hydraulics' => false], 'Hydraulics'],
        [[['id' => 'lmi', 'label' => 'Load indicator', 'status' => 'attention']], 'Load indicator'],
    ]);

    it('refuses a verification made before the server knew of the repair', function (): void {
        $order = phoneOrder($this->asset, ['status' => 'under_maintenance', 'completed_at' => null]);
        phoneVerification($this->asset, PHONE_ITEMS_OK);
        $this->postJson("/api/v1/maintenance/{$order->id}/complete", ['completed_at' => now()->subHour()->toIso8601String()])->assertOk();

        ($this->release)($order)->assertUnprocessable()->assertJsonPath(
            'errors.inspection.0',
            'The repair was recorded in the system after the last post-repair inspection, so that inspection may not cover it. Record a new post-repair inspection before release.',
        );
        expect($order->refresh()->released_at)->toBeNull();
    });

    it('accepts an earlier verification that confirms this very defect', function (string $format): void {
        $order = phoneOrder($this->asset, ['status' => 'under_maintenance', 'completed_at' => null]);
        phoneVerification($this->asset, $format === 'list'
            ? [...PHONE_ITEMS_OK, ['id' => "work_order_{$order->id}", 'status' => 'good']]
            : ["work_order_{$order->id}" => true]);
        $this->postJson("/api/v1/maintenance/{$order->id}/complete", ['completed_at' => now()->subHour()->toIso8601String()])->assertOk();

        ($this->release)($order)->assertOk();
    })->with(['list', 'map']);

    it('still allows the managerial override, and says it was not verified', function (): void {
        $order = phoneOrder($this->asset);
        phoneVerification($this->asset, ['hydraulics' => false]);

        ($this->release)($order, ['managerial_override' => true, 'override_reason' => 'Checked on site by the mechanic'])->assertOk();
        expect(AuditEvent::query()->where('action', 'maintenance.released')->sole()->after['post_repair_verified'])->toBeFalse();
    });
});
