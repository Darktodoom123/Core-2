<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Services\HttpTrackingClient;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

const TRIP_SECRET = 'test-tracking-service-secret';
const TRIP_TRACKING_URL = 'http://tracking.test/internal/v1/locations';

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);

    // 2026-11-18 03:00 UTC is 11:00 on 18 November in Asia/Manila.
    $this->travelTo(CarbonImmutable::parse('2026-11-18 03:00:00', 'UTC'));

    app()->instance(TrackingClientInterface::class, new HttpTrackingClient(
        baseUrl: 'http://tracking.test',
        secret: TRIP_SECRET,
        allowReadFallback: false,
    ));
});

afterEach(function (): void {
    $this->travelBack();
});

/** @return array<string, mixed> */
function tripSample(array $overrides = []): array
{
    return array_merge([
        'id' => 1,
        'user_id' => 5,
        'operational_asset_id' => 9,
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'speed' => 4.2,
        'source' => 'field-mobile',
        'sharing_enabled' => true,
        'captured_at' => '2026-11-18T01:00:00+00:00',
        'received_at' => '2026-11-18T01:00:02+00:00',
    ], $overrides);
}

/** A realistic day: three moves, a 10 minute stop, one sharing-off sample and one without coordinates. */
function tripDayRows(): array
{
    return [
        tripSample(['id' => 1, 'captured_at' => '2026-11-18T01:00:00+00:00', 'latitude' => 14.5995, 'longitude' => 120.9842]),
        tripSample(['id' => 2, 'captured_at' => '2026-11-18T01:05:00+00:00', 'latitude' => 14.6100, 'longitude' => 120.9900]),
        tripSample(['id' => 3, 'captured_at' => '2026-11-18T01:10:00+00:00', 'latitude' => 14.6200, 'longitude' => 121.0000]),
        tripSample(['id' => 4, 'captured_at' => '2026-11-18T01:15:00+00:00', 'latitude' => 14.62005, 'longitude' => 121.00003]),
        tripSample(['id' => 5, 'captured_at' => '2026-11-18T01:20:00+00:00', 'latitude' => 14.62003, 'longitude' => 121.00001]),
        tripSample(['id' => 6, 'captured_at' => '2026-11-18T01:30:00+00:00', 'latitude' => 14.6300, 'longitude' => 121.0100]),
        tripSample(['id' => 7, 'captured_at' => '2026-11-18T01:35:00+00:00', 'latitude' => 14.7000, 'longitude' => 121.1000, 'sharing_enabled' => false]),
        tripSample(['id' => 8, 'captured_at' => '2026-11-18T01:40:00+00:00', 'latitude' => null, 'longitude' => null]),
    ];
}

function tripAsset(string $kind = 'truck'): OperationalAsset
{
    return OperationalAsset::query()->create([
        'code' => strtoupper($kind).'-TRIP-'.random_int(1000, 9999),
        'name' => 'Trip test asset',
        'kind' => $kind,
        'status' => AssetStatus::Available,
    ]);
}

function tripManager(): User
{
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);

    return $manager;
}

function tripHistoryUrl(OperationalAsset $asset, ?string $date = '2026-11-18'): string
{
    return '/operations/assets/'.$asset->id.'/location-history'.($date === null ? '' : '?date='.$date);
}

/** @return array<string, string> */
function parsedTrackingQuery(Request $request): array
{
    parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $params);

    return $params;
}

it('returns the signed route, start, end and stops for an authorised manager', function (): void {
    $manager = tripManager();
    $asset = tripAsset('truck');

    Http::fake([
        TRIP_TRACKING_URL.'*' => Http::response(['data' => tripDayRows()], 200),
    ]);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset))
        ->assertOk()
        ->assertJsonPath('data.asset_id', $asset->id)
        ->assertJsonPath('data.date', '2026-11-18')
        ->assertJsonPath('data.timezone', 'Asia/Manila')
        ->assertJsonPath('data.retention_days', 30)
        ->assertJsonPath('data.point_count', 6)
        ->assertJsonPath('data.start.captured_at', '2026-11-18T01:00:00+00:00')
        ->assertJsonPath('data.end.captured_at', '2026-11-18T01:30:00+00:00')
        ->assertJsonPath('data.truncated', false)
        ->assertJsonCount(1, 'data.stops')
        ->assertJsonPath('data.stops.0.duration_seconds', 600)
        ->assertJsonPath('data.stops.0.arrived_at', '2026-11-18T01:10:00+00:00')
        ->assertJsonPath('data.stops.0.departed_at', '2026-11-18T01:20:00+00:00')
        ->assertJsonMissing(['latitude' => 14.7])
        ->assertJsonMissing(['longitude' => 121.1]);

    Http::assertSent(function (Request $request) use ($asset): bool {
        if (! str_starts_with($request->url(), TRIP_TRACKING_URL.'?')) {
            return false;
        }

        $params = parsedTrackingQuery($request);
        $timestamp = $request->header('X-Timestamp')[0] ?? '';
        $digest = $request->header('X-Payload-Digest')[0] ?? '';
        $signature = $request->header('X-Signature')[0] ?? '';

        ksort($params, SORT_STRING);
        $canonical = http_build_query($params, '', '&', PHP_QUERY_RFC3986);
        $expectedSignature = hash_hmac('sha256', "GET\n/internal/v1/locations?{$canonical}\n{$timestamp}\n{$digest}", TRIP_SECRET);

        return $params['operational_asset_id'] === (string) $asset->id
            && $params['date_from'] === '2026-11-17 16:00:00'
            && $params['date_to'] === '2026-11-18 15:59:59'
            && $params['order_direction'] === 'asc'
            && $params['order_by'] === 'captured_at'
            && $params['limit'] === '1000'
            && $request->header('X-Service-Name')[0] === 'operations'
            && $signature !== ''
            && hash_equals($expectedSignature, $signature);
    });
});

it('works for a crane and equipment asset', function (): void {
    $manager = tripManager();
    $crane = tripAsset('mobile_crane');

    Http::fake([
        TRIP_TRACKING_URL.'*' => Http::response(['data' => tripDayRows()], 200),
    ]);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($crane))
        ->assertOk()
        ->assertJsonPath('data.asset_id', $crane->id)
        ->assertJsonPath('data.point_count', 6);
});

it('forbids users without tracking.view_all and sends no tracking request', function (): void {
    $operator = User::factory()->create();
    $operator->syncRoles([RoleName::CraneOperator->value]);
    $asset = tripAsset('mobile_crane');

    Http::fake();

    $this->actingAs($operator)
        ->getJson(tripHistoryUrl($asset))
        ->assertForbidden();

    Http::assertNothingSent();
});

it('redirects guests to login', function (): void {
    $asset = tripAsset('truck');

    Http::fake();

    $this->get(tripHistoryUrl($asset))->assertRedirect();

    Http::assertNothingSent();
});

it('returns an empty trip when the asset has no positions', function (): void {
    $manager = tripManager();
    $asset = tripAsset('truck');

    Http::fake([
        TRIP_TRACKING_URL.'*' => Http::response(['data' => []], 200),
    ]);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset))
        ->assertOk()
        ->assertJsonPath('data.point_count', 0)
        ->assertJsonPath('data.points', [])
        ->assertJsonPath('data.start', null)
        ->assertJsonPath('data.end', null)
        ->assertJsonPath('data.stops', [])
        ->assertJsonPath('data.distance_metres', 0)
        ->assertJsonPath('data.truncated', false);
});

it('returns 503 with clear copy when the tracking service answers with an error', function (): void {
    $manager = tripManager();
    $asset = tripAsset('truck');

    Http::fake([
        TRIP_TRACKING_URL.'*' => Http::response(['message' => 'down'], 503),
    ]);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset))
        ->assertStatus(503)
        ->assertHeader('Retry-After', '5')
        ->assertJsonPath('error', 'tracking_unavailable')
        ->assertJsonPath('message', fn (string $message): bool => str_contains($message, 'tracking service is not responding'));
});

it('returns 503 with clear copy when the tracking service cannot be reached', function (): void {
    $manager = tripManager();
    $asset = tripAsset('mobile_crane');

    Http::fake(fn () => throw new ConnectionException('refused'));

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset))
        ->assertStatus(503)
        ->assertJsonPath('error', 'tracking_unavailable')
        ->assertJsonPath('message', fn (string $message): bool => str_contains($message, 'tracking service is not responding'));
});

it('rejects days outside retention, future days and bad formats without calling tracking', function (): void {
    $manager = tripManager();
    $asset = tripAsset('truck');

    Http::fake();

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset, '2026-10-18'))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['date']);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset, '2026-11-19'))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['date']);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset, '18-11-2026'))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['date']);

    Http::assertNothingSent();
});

it('accepts the oldest retained day (30 days back)', function (): void {
    $manager = tripManager();
    $asset = tripAsset('truck');

    Http::fake([
        TRIP_TRACKING_URL.'*' => Http::response(['data' => []], 200),
    ]);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset, '2026-10-19'))
        ->assertOk()
        ->assertJsonPath('data.date', '2026-10-19');

    Http::assertSent(fn (Request $request): bool => parsedTrackingQuery($request)['date_from'] === '2026-10-18 16:00:00');
});

it('defaults to today in Asia/Manila when no date is given', function (): void {
    $manager = tripManager();
    $asset = tripAsset('truck');

    Http::fake([
        TRIP_TRACKING_URL.'*' => Http::response(['data' => []], 200),
    ]);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset, null))
        ->assertOk()
        ->assertJsonPath('data.date', '2026-11-18');
});

it('flags truncated history when the tracking service returns the full page', function (): void {
    $manager = tripManager();
    $asset = tripAsset('truck');

    $rows = [];
    for ($index = 1; $index <= 1000; $index++) {
        $rows[] = tripSample([
            'id' => $index,
            'captured_at' => CarbonImmutable::parse('2026-11-18 01:00:00', 'UTC')->addSeconds($index * 10)->toIso8601String(),
            'latitude' => 14.5995 + ($index * 0.0001),
            'longitude' => 120.9842,
        ]);
    }

    Http::fake([
        TRIP_TRACKING_URL.'*' => Http::response(['data' => $rows], 200),
    ]);

    $this->actingAs($manager)
        ->getJson(tripHistoryUrl($asset))
        ->assertOk()
        ->assertJsonPath('data.point_count', 1000)
        ->assertJsonPath('data.truncated', true);
});
