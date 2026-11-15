<?php

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Tracking\Models\LatestLocation;
use Tracking\Models\LocationSample;
use Tracking\Models\TrackingCommandReceipt;

uses(RefreshDatabase::class);

it('attaches baseline security headers to tracking responses across status codes', function (): void {
    $okResponse = $this->getJson('/ready');
    $okResponse->assertOk()
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('X-Frame-Options', 'DENY')
        ->assertHeader('Referrer-Policy', 'no-referrer');

    $unauthResponse = $this->withoutServiceSignature()
        ->getJson('/internal/v1/locations/latest');
    $unauthResponse->assertStatus(401)
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('X-Frame-Options', 'DENY')
        ->assertHeader('Referrer-Policy', 'no-referrer');

    DB::table('migrations')->delete();
    $unreadyResponse = $this->getJson('/ready');
    $unreadyResponse->assertStatus(503)
        ->assertHeader('X-Content-Type-Options', 'nosniff')
        ->assertHeader('X-Frame-Options', 'DENY')
        ->assertHeader('Referrer-Policy', 'no-referrer');
});

it('throttles readiness and internal tracking endpoints when request budget is exceeded', function (): void {
    RateLimiter::clear('tracking-readiness');
    RateLimiter::clear('tracking-internal');

    config()->set('services.tracking.readiness_rate_limit', 2);
    $this->getJson('/ready')->assertOk();
    $this->getJson('/ready')->assertOk();
    $this->getJson('/ready')->assertStatus(429);

    config()->set('services.tracking.internal_rate_limit', 2);
    $headers = $this->generateSignatureHeaders('GET', '/internal/v1/locations/latest', '');
    $this->withHeaders($headers)->getJson('/internal/v1/locations/latest')->assertOk();
    $this->withHeaders($headers)->getJson('/internal/v1/locations/latest')->assertOk();
    $this->withHeaders($headers)->getJson('/internal/v1/locations/latest')->assertStatus(429);
});

it('uses explicit fillable attributes instead of unguarded mass assignment on tracking models', function (): void {
    $sample = new LocationSample;
    $latest = new LatestLocation;
    $receipt = new TrackingCommandReceipt;

    expect($sample->getGuarded())->toBe(['*'])
        ->and($sample->getFillable())->toContain('user_id', 'latitude', 'longitude', 'command_id', 'captured_at', 'received_at')
        ->and($sample->getFillable())->not->toContain('id')
        ->and($latest->getGuarded())->toBe(['*'])
        ->and($latest->getFillable())->toContain('user_id', 'location_sample_id', 'latitude', 'longitude', 'command_id')
        ->and($latest->getFillable())->not->toContain('id')
        ->and($receipt->getGuarded())->toBe(['*'])
        ->and($receipt->getFillable())->toContain('command_id', 'action', 'payload_hash', 'status_code')
        ->and($receipt->getFillable())->not->toContain('id');

    $filled = LocationSample::make([
        'id' => 999999,
        'user_id' => 42,
        'latitude' => 14.5995,
        'longitude' => 120.9842,
        'sharing_enabled' => true,
        'command_id' => '00000000-0000-0000-0000-000000000001',
        'captured_at' => now(),
        'received_at' => now(),
    ]);

    expect($filled->id)->toBeNull()
        ->and($filled->user_id)->toBe(42);
});
