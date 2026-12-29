<?php

declare(strict_types=1);

use App\Platform\Safety\Models\SosIncident;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\AssignmentFixtures as Fix;

uses(RefreshDatabase::class);

it('sends the server time with every open SOS, for the countdown on the web', function (): void {
    $this->travelTo(Fix::at('2026-12-28 09:00'));
    $this->seed(RolePermissionSeeder::class);
    $manager = Fix::manager();
    $job = Fix::job($manager, 'DSP-1', '2026-12-30 08:00', '2026-12-30 12:00');
    SosIncident::factory()->create();

    $page = $this->actingAs($manager)->get("/operations/dispatch-jobs/{$job->id}")->assertOk();

    expect($page->inertiaProps('sos_strip.0.server_now'))->toBe('2026-12-28T01:00:00.000Z');
});
