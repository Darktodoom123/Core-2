<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Http\Middleware\HandleInertiaRequests;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/** @return array<string, string> */
function inertiaVisitHeaders(?string $only = null): array
{
    return array_filter([
        'X-Inertia' => 'true',
        'X-Inertia-Version' => (string) app(HandleInertiaRequests::class)->version(request()),
        'X-Inertia-Partial-Component' => $only === null ? null : 'workspace',
        'X-Inertia-Partial-Data' => $only,
    ]);
}

test('a background request does not use up the message the next page shows', function (array $headers) {
    $this->seed(RolePermissionSeeder::class);
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $message = ['tone' => 'success', 'message' => 'Resources were assigned.'];

    // As Laravel leaves it for the request that follows a redirect.
    $this->actingAs($manager)
        ->withSession(['flash' => $message, '_flash' => ['old' => ['flash'], 'new' => []]])
        ->get('/', $headers)->assertOk();

    $this->get('/', inertiaVisitHeaders())->assertOk()->assertJsonPath('props.flash.message', 'Resources were assigned.');
    $this->get('/', inertiaVisitHeaders())->assertOk()->assertJsonPath('props.flash', null);
})->with([
    'partial reload' => fn (): array => inertiaVisitHeaders('assets'),
    'poll' => fn (): array => ['Accept' => 'application/json', 'X-Requested-With' => 'XMLHttpRequest'],
]);

// History keeps a page's props, so the browser needs to know a message it has already shown.
test('every message is sent with its own id', function () {
    $this->seed(RolePermissionSeeder::class);
    $manager = User::factory()->create();
    $manager->syncRoles([RoleName::OperationsManager->value]);
    $message = ['tone' => 'success', 'message' => 'Export task requested.'];
    $ids = [];

    foreach ([1, 2] as $ignored) {
        $ids[] = $this->actingAs($manager)
            ->withSession(['flash' => $message, '_flash' => ['old' => ['flash'], 'new' => []]])
            ->get('/', inertiaVisitHeaders())->assertOk()->json('props.flash.id');
    }

    expect($ids[0])->toBeString()->not->toBe($ids[1]);
});
