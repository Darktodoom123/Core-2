<?php

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Idempotency\Models\CommandLog;
use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Models\LocationUpdate;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

it('prunes precise coordinates older than 30 days while preserving non-coordinate audit metadata', function () {
    $user = User::factory()->create();

    // Recent update (10 days old)
    $recent = LocationUpdate::query()->create([
        'user_id' => $user->id,
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'accuracy_metres' => 5,
        'speed' => 18.5,
        'source' => 'mobile',
        'sharing_enabled' => true,
        'captured_at' => now()->subDays(10),
        'received_at' => now()->subDays(10),
    ]);

    // Old update (35 days old)
    $old = LocationUpdate::query()->create([
        'user_id' => $user->id,
        'latitude' => 14.6010,
        'longitude' => 120.9850,
        'accuracy_metres' => 8,
        'speed' => 24.0,
        'source' => 'mobile',
        'sharing_enabled' => true,
        'captured_at' => now()->subDays(35),
        'received_at' => now()->subDays(35),
    ]);

    // Run pruning command
    $this->artisan('location:prune')->assertSuccessful();

    $recent->refresh();
    $old->refresh();

    // Recent coordinates are intact
    expect((float) $recent->latitude)->toBe(14.5995)
        ->and((float) $recent->longitude)->toBe(120.9842)
        ->and((float) $recent->accuracy_metres)->toBe(5.0)
        ->and((float) $recent->speed)->toBe(18.5);

    // Old coordinates, accuracy, and speed are pruned (set to null)
    expect($old->latitude)->toBeNull()
        ->and($old->longitude)->toBeNull()
        ->and($old->accuracy_metres)->toBeNull()
        ->and($old->speed)->toBeNull();

    // Non-coordinate audit facts are preserved
    expect($old->user_id)->toBe($user->id)
        ->and($old->source)->toBe('mobile')
        ->and($old->sharing_enabled)->toBeTrue()
        ->and($old->captured_at->toIso8601String())->toBe(now()->subDays(35)->toIso8601String());
});

it('redacts old duty-event coordinates without deleting the accepted transition audit', function () {
    $user = User::factory()->create();
    $oldRecordedAt = now()->subDays(35);
    $shift = OperatorShift::query()->create([
        'user_id' => $user->id,
        'status' => ShiftStatus::COMPLETED,
        'started_at' => $oldRecordedAt,
        'ended_at' => $oldRecordedAt->copy()->addHour(),
    ]);
    $log = OperatorDutyLog::query()->create([
        'operator_shift_id' => $shift->id,
        'user_id' => $user->id,
        'duty_status' => DutyStatus::OPERATING,
        'started_at' => $oldRecordedAt,
        'ended_at' => $oldRecordedAt->copy()->addHour(),
        'duration_minutes' => 60,
        'occurred_at' => $oldRecordedAt,
        'accepted_at' => $oldRecordedAt,
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'accuracy_metres' => 5,
        'location_observed_at' => $oldRecordedAt,
        'location_source' => 'gps',
        'location_freshness' => 'fresh',
    ]);
    $delayed = OperatorDutyLog::query()->create([
        'operator_shift_id' => $shift->id,
        'user_id' => $user->id,
        'duty_status' => DutyStatus::DRIVING,
        'started_at' => now()->subDays(35)->addHours(1),
        'ended_at' => now()->subDays(35)->addHours(2),
        'duration_minutes' => 60,
        'occurred_at' => now()->subDays(35)->addHours(1),
        'accepted_at' => now()->subMinute(),
        'latitude' => 14.6010,
        'longitude' => 120.9850,
        'accuracy_metres' => 8,
        'location_observed_at' => now()->subDays(35)->addHours(1),
        'location_source' => 'last_known',
        'location_freshness' => 'last_known',
    ]);
    DB::table('operator_duty_logs')->where('id', $log->id)->update([
        'created_at' => $oldRecordedAt,
        'updated_at' => $oldRecordedAt,
    ]);

    $this->artisan('location:prune')->assertSuccessful();

    $log->refresh();
    $delayed->refresh();

    expect($log->latitude)->toBeNull()
        ->and($log->longitude)->toBeNull()
        ->and($log->accuracy_metres)->toBeNull()
        ->and($log->location_source)->toBe('retention_pruned')
        ->and($log->location_freshness)->toBe('unavailable')
        ->and($log->duty_status)->toBe(DutyStatus::OPERATING)
        ->and($log->duration_minutes)->toBe(60)
        ->and($log->occurred_at->toIso8601String())->toBe($oldRecordedAt->toIso8601String())
        ->and($log->accepted_at->toIso8601String())->toBe($oldRecordedAt->toIso8601String())
        ->and($delayed->latitude)->toBeNull()
        ->and($delayed->longitude)->toBeNull()
        ->and($delayed->location_source)->toBe('retention_pruned')
        ->and($delayed->location_freshness)->toBe('unavailable')
        ->and($delayed->accepted_at->isToday())->toBeTrue();
});

it('clears cached command_logs payloads older than 30 days and scrubs coordinates from recent delayed payloads', function (): void {
    $user = User::factory()->create();
    $oldAt = now()->subDays(35);
    $recentAt = now()->subHour();
    $actions = [
        'location.store',
        'hos.start_shift',
        'hos.change_duty_status',
        'hos.certify_shift',
        'job_report.store',
    ];

    $oldLogs = [];
    foreach ($actions as $index => $action) {
        $log = CommandLog::query()->create([
            'user_id' => $user->id,
            'command_id' => sprintf('00000000-0000-4000-8000-00000000020%d', $index),
            'action_name' => $action,
            'payload_hash' => hash('sha256', $action),
            'status' => 'completed',
            'response_code' => 201,
            'response_payload' => [
                'data' => [
                    'latitude' => 14.5995,
                    'longitude' => 120.9842,
                    'accuracy_metres' => 5.0,
                    'speed' => 10.0,
                    'place' => 'Manila',
                ],
            ],
        ]);
        DB::table('command_logs')->where('id', $log->id)->update(['created_at' => $oldAt, 'updated_at' => $oldAt]);
        $oldLogs[$action] = $log;
    }

    $unrelatedOld = CommandLog::query()->create([
        'user_id' => $user->id,
        'command_id' => '00000000-0000-4000-8000-000000000299',
        'action_name' => 'dispatch.transition',
        'payload_hash' => hash('sha256', 'dispatch.transition'),
        'status' => 'completed',
        'response_code' => 200,
        'response_payload' => ['data' => ['status' => 'accepted']],
    ]);
    DB::table('command_logs')->where('id', $unrelatedOld->id)->update(['created_at' => $oldAt, 'updated_at' => $oldAt]);

    $delayedLocation = CommandLog::query()->create([
        'user_id' => $user->id,
        'command_id' => '00000000-0000-4000-8000-000000000301',
        'action_name' => 'location.store',
        'payload_hash' => hash('sha256', 'delayed-location'),
        'status' => 'completed',
        'response_code' => 201,
        'response_payload' => [
            'data' => [
                'id' => 42,
                'user_id' => $user->id,
                'latitude' => 14.6010,
                'longitude' => 120.9850,
                'accuracy_metres' => 6.0,
                'speed' => 12.0,
                'place' => 'Quezon City',
                'captured_at' => $oldAt->toIso8601String(),
            ],
        ],
    ]);
    DB::table('command_logs')->where('id', $delayedLocation->id)->update(['created_at' => $recentAt, 'updated_at' => $recentAt]);

    $delayedHos = CommandLog::query()->create([
        'user_id' => $user->id,
        'command_id' => '00000000-0000-4000-8000-000000000302',
        'action_name' => 'hos.change_duty_status',
        'payload_hash' => hash('sha256', 'delayed-hos'),
        'status' => 'completed',
        'response_code' => 200,
        'response_payload' => [
            'data' => [
                'shift' => [
                    'active_duty' => [
                        'id' => 1,
                        'latitude' => 14.6111,
                        'longitude' => 120.9911,
                        'accuracy_metres' => 9.0,
                        'place' => 'Pasig',
                        'location_observed_at' => $oldAt->toIso8601String(),
                    ],
                    'duty_logs' => [
                        [
                            'id' => 1,
                            'latitude' => 14.6111,
                            'longitude' => 120.9911,
                            'accuracy_metres' => 9.0,
                            'place' => 'Pasig',
                            'occurred_at' => $oldAt->toIso8601String(),
                        ],
                        [
                            'id' => 2,
                            'latitude' => 14.5500,
                            'longitude' => 121.0200,
                            'accuracy_metres' => 4.0,
                            'place' => 'Makati',
                            'occurred_at' => now()->subDays(2)->toIso8601String(),
                        ],
                    ],
                ],
            ],
        ],
    ]);
    DB::table('command_logs')->where('id', $delayedHos->id)->update(['created_at' => $recentAt, 'updated_at' => $recentAt]);

    $recentLocation = CommandLog::query()->create([
        'user_id' => $user->id,
        'command_id' => '00000000-0000-4000-8000-000000000303',
        'action_name' => 'location.store',
        'payload_hash' => hash('sha256', 'recent-location'),
        'status' => 'completed',
        'response_code' => 201,
        'response_payload' => [
            'data' => [
                'id' => 43,
                'latitude' => 14.5547,
                'longitude' => 121.0244,
                'accuracy_metres' => 5.0,
                'speed' => 8.0,
                'place' => 'Makati',
                'captured_at' => now()->subDays(2)->toIso8601String(),
            ],
        ],
    ]);
    DB::table('command_logs')->where('id', $recentLocation->id)->update(['created_at' => $recentAt, 'updated_at' => $recentAt]);

    $this->artisan('location:prune')->assertSuccessful();

    foreach ($oldLogs as $action => $log) {
        $fresh = $log->fresh();
        expect($fresh)->not->toBeNull()
            ->and($fresh->response_payload)->toBeNull("Expected {$action} payload to be nullified")
            ->and($fresh->payload_hash)->toBe(hash('sha256', $action));
    }

    expect($unrelatedOld->fresh()->response_payload)->toBe(['data' => ['status' => 'accepted']]);

    $delayedLocationPayload = $delayedLocation->fresh()->response_payload;
    expect($delayedLocationPayload['data']['id'])->toBe(42)
        ->and($delayedLocationPayload['data']['user_id'])->toBe($user->id)
        ->and($delayedLocationPayload['data']['latitude'])->toBeNull()
        ->and($delayedLocationPayload['data']['longitude'])->toBeNull()
        ->and($delayedLocationPayload['data']['accuracy_metres'])->toBeNull()
        ->and($delayedLocationPayload['data']['speed'])->toBeNull()
        ->and($delayedLocationPayload['data']['place'])->toBeNull();

    $delayedHosPayload = $delayedHos->fresh()->response_payload;
    expect($delayedHosPayload['data']['shift']['active_duty']['latitude'])->toBeNull()
        ->and($delayedHosPayload['data']['shift']['active_duty']['longitude'])->toBeNull()
        ->and($delayedHosPayload['data']['shift']['active_duty']['accuracy_metres'])->toBeNull()
        ->and($delayedHosPayload['data']['shift']['active_duty']['place'])->toBeNull()
        ->and($delayedHosPayload['data']['shift']['duty_logs'][0]['latitude'])->toBeNull()
        ->and($delayedHosPayload['data']['shift']['duty_logs'][0]['place'])->toBeNull()
        ->and($delayedHosPayload['data']['shift']['duty_logs'][1]['latitude'])->toBe(14.55)
        ->and($delayedHosPayload['data']['shift']['duty_logs'][1]['place'])->toBe('Makati');

    $recentLocationPayload = $recentLocation->fresh()->response_payload;
    expect($recentLocationPayload['data']['latitude'])->toBe(14.5547)
        ->and($recentLocationPayload['data']['longitude'])->toBe(121.0244)
        ->and($recentLocationPayload['data']['place'])->toBe('Makati');
});
