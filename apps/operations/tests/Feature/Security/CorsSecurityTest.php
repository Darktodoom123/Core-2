<?php

declare(strict_types=1);

use Tests\TestCase;

it('allows CORS preflight only for configured origins and denies untrusted origins', function (): void {
    /** @var TestCase $this */
    config([
        'cors.allowed_origins' => ['https://core-2.alibaton-ph.com'],
        'cors.allowed_methods' => ['GET', 'POST', 'OPTIONS'],
        'cors.allowed_headers' => ['Authorization', 'Content-Type'],
    ]);

    $allowed = $this->withHeaders([
        'Origin' => 'https://core-2.alibaton-ph.com',
        'Access-Control-Request-Method' => 'POST',
    ])->options('/api/v1/auth/login');

    $allowed->assertStatus(204);
    $allowed->assertHeader('Access-Control-Allow-Origin', 'https://core-2.alibaton-ph.com');

    $disallowedSingle = $this->withHeaders([
        'Origin' => 'https://evil.example.com',
        'Access-Control-Request-Method' => 'POST',
    ])->options('/api/v1/auth/login');

    $disallowedSingle->assertHeader('Access-Control-Allow-Origin', 'https://core-2.alibaton-ph.com');

    config([
        'cors.allowed_origins' => ['https://core-2.alibaton-ph.com', 'https://admin.alibaton-ph.com'],
    ]);

    $allowedMulti = $this->withHeaders([
        'Origin' => 'https://admin.alibaton-ph.com',
        'Access-Control-Request-Method' => 'POST',
    ])->options('/api/v1/auth/login');

    $allowedMulti->assertStatus(204);
    $allowedMulti->assertHeader('Access-Control-Allow-Origin', 'https://admin.alibaton-ph.com');

    $disallowedMulti = $this->withHeaders([
        'Origin' => 'https://evil.example.com',
        'Access-Control-Request-Method' => 'POST',
    ])->options('/api/v1/auth/login');

    $disallowedMulti->assertHeaderMissing('Access-Control-Allow-Origin');
});
