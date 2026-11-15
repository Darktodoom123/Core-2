<?php

use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Data\LocationSampleDto;
use App\Platform\Tracking\Services\DatabaseTrackingClient;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

it('allowlists order_by in DatabaseTrackingClient::queryLocationHistory', function (): void {
    $user = User::factory()->create(['is_active' => true]);
    $client = new DatabaseTrackingClient;

    $first = $client->ingestLocation(LocationSampleDto::fromArray([
        'command_id' => (string) Str::uuid(),
        'user_id' => $user->id,
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'sharing_enabled' => true,
        'captured_at' => CarbonImmutable::parse('2026-11-15T10:00:00Z'),
        'received_at' => CarbonImmutable::parse('2026-11-15T10:02:00Z'),
    ]));

    $second = $client->ingestLocation(LocationSampleDto::fromArray([
        'command_id' => (string) Str::uuid(),
        'user_id' => $user->id,
        'latitude' => 14.6100,
        'longitude' => 120.9900,
        'sharing_enabled' => true,
        'captured_at' => CarbonImmutable::parse('2026-11-15T10:05:00Z'),
        'received_at' => CarbonImmutable::parse('2026-11-15T10:01:00Z'),
    ]));

    // Disallowed SQL expression / arbitrary column must fall back to captured_at without executing arbitrary order column
    DB::enableQueryLog();
    $fallbackResults = $client->queryLocationHistory([
        'user_id' => $user->id,
        'order_by' => 'password; DROP TABLE users;--',
        'order_direction' => 'asc',
    ]);
    $queries = DB::getQueryLog();
    DB::disableQueryLog();

    $lastQuerySql = (string) ($queries[array_key_last($queries)]['query'] ?? '');
    expect($lastQuerySql)->toContain('captured_at')
        ->and($lastQuerySql)->not->toContain('password')
        ->and($fallbackResults->pluck('latitude')->all())->toBe([14.5995, 14.61]);

    // Allowed column received_at works as expected
    $byReceivedAt = $client->queryLocationHistory([
        'user_id' => $user->id,
        'order_by' => 'received_at',
        'order_direction' => 'asc',
    ]);

    expect($byReceivedAt->pluck('latitude')->all())->toBe([14.61, 14.5995]);
    expect($first->userId)->toBe($user->id)->and($second->userId)->toBe($user->id);
});

it('removes hardcoded test-tracking-service-secret fallback from operations services config', function (): void {
    $contents = file_get_contents(base_path('config/services.php'));

    expect($contents)->not->toBeFalse()
        ->and($contents)->not->toContain('test-tracking-service-secret')
        ->and($contents)->not->toContain('VITE_STADIA_MAPS_API_KEY');
});
