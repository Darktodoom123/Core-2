<?php

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

it('reports migrated readiness separately from the liveness endpoint without migration counts when unsigned', function (): void {
    $this->getJson('/up')->assertOk();

    $this->getJson('/ready')
        ->assertOk()
        ->assertJsonPath('status', 'ready')
        ->assertJsonPath('database', 'ok')
        ->assertJsonPath('migrations', 'ok')
        ->assertJsonMissingPath('migrations_applied')
        ->assertJsonMissingPath('migrations_expected');
});

it('reports unready while migrations are pending without migration counts when unsigned or invalidly signed', function (): void {
    DB::table('migrations')->delete();

    $this->getJson('/ready')
        ->assertStatus(503)
        ->assertJsonPath('status', 'unready')
        ->assertJsonPath('migrations', 'pending')
        ->assertJsonMissingPath('migrations_applied')
        ->assertJsonMissingPath('migrations_expected');

    $this->withHeaders(['X-Signature' => 'bogus', 'X-Service-Name' => 'operations'])
        ->getJson('/ready')
        ->assertStatus(503)
        ->assertJsonMissingPath('migrations_applied')
        ->assertJsonMissingPath('migrations_expected');
});

it('includes migration counts on /ready when validly signed by an allowed service', function (): void {
    $headers = $this->generateSignatureHeaders('GET', '/ready', '');

    $this->withHeaders($headers)
        ->getJson('/ready')
        ->assertOk()
        ->assertJsonPath('status', 'ready')
        ->assertJsonStructure(['status', 'database', 'migrations', 'migrations_applied']);

    DB::table('migrations')->delete();

    $unreadyHeaders = $this->generateSignatureHeaders('GET', '/ready', '');
    $this->withHeaders($unreadyHeaders)
        ->getJson('/ready')
        ->assertStatus(503)
        ->assertJsonPath('status', 'unready')
        ->assertJsonStructure(['status', 'database', 'migrations', 'migrations_expected', 'migrations_applied']);
});
