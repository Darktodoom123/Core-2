---
name: laravel-tdd
description: Write or fix Pest tests for Core-2 PHP (apps/operations, apps/tracking) test-first — feature and unit tests, roles and permissions, fakes, SQLite versus PostgreSQL locking tests, and running one test safely. Use for new behaviour, bug fixes and failing PHP tests.
origin: ECC, rewritten for Core-2
version: 2.0.0
---

# Laravel TDD in Core-2

Both apps use **Pest 4**. Do not write PHPUnit-style test classes.

## Cycle

1. Write a test for the behaviour, citing the `Docs/srs/` rule it proves. For a bug, reproduce the bug.
2. Run it and confirm it fails for the expected reason, not because of a typo or missing setup.
3. Make the smallest change that passes.
4. Refactor with the test green, then run the wider suite.

Never weaken or delete a test to get green. If a test contradicts the SRS, say so.

## Running tests

Run a single file from inside the app folder. From the repository root, `php apps/operations/artisan test` fails because it cannot find Pest.

| Purpose | Command |
| :--- | :--- |
| One Operations file | `cd apps/operations`, then `php artisan test tests/Feature/Security/CorsSecurityTest.php` |
| By name | add `--filter="rejects unassigned"` |
| One Tracking file | `cd apps/tracking`, then `vendor/bin/pest tests/Tracking/ServiceAuthenticationTest.php` |
| Full suites (repository root) | `composer test:operations`, `composer test:tracking` |

The full commands run Pint and PHPStan for Operations as well as the tests.

**Protect the local database.** `phpunit.xml` points tests at in-memory SQLite, but a cached config overrides it, and `RefreshDatabase` would then wipe the database named in `.env`. If `bootstrap/cache/config.php` exists, run `php artisan config:clear` before any test. The composer scripts do this for Operations; a direct run does not.

## Where tests go

| Folder in `apps/operations/tests/` | Use for | Database |
| :--- | :--- | :--- |
| `Unit/` | Rules and value objects without HTTP | None, or SQLite |
| `Feature/<Area>/` | Endpoints, actions, policies, jobs, Inertia pages | In-memory SQLite |
| `Concurrency/` | Races and row locks; needs PCNTL (Linux) | PostgreSQL, `phpunit.concurrency.xml` |
| `PostgreSQL/` | Indexes, constraints, database permissions | PostgreSQL, `phpunit.postgresql.xml` |

- `Feature/` and `Concurrency/` get `Tests\TestCase` from `tests/Pest.php`. In `Unit/`, add `uses(TestCase::class)` when the test needs the framework.
- In Operations, each file that touches the database declares `uses(RefreshDatabase::class)`. Tracking applies it to every test in `tests/Pest.php`.
- SQLite ignores `lockForUpdate()`. A passing feature test proves nothing about locking: cover races in `Concurrency/`, which CI runs. If you could not run it locally, say so.

## Feature test

```php
<?php

use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Models\User;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->seed(RolePermissionSeeder::class);
});

function fuelNotePayload(): array
{
    return [
        'client_request_id' => (string) Str::uuid(),
        'quantity_litres' => 50,
        'fuel_type' => 'diesel',
        'purpose' => 'Field operation',
    ];
}

it('lets a permitted operator request fuel once per client request id', function (): void {
    $user = User::factory()->create(['is_active' => true]);
    $user->givePermissionTo(['fuel.request', 'fuel.view_own']);
    $this->withToken($user->createToken('mobile')->plainTextToken);

    $payload = fuelNotePayload();
    $id = $this->postJson('/api/v1/fuel-requests', $payload)->assertCreated()->json('data.id');
    $this->postJson('/api/v1/fuel-requests', $payload)->assertOk()->assertJsonPath('data.id', $id);

    expect(FuelRequest::query()->count())->toBe(1);
});

it('refuses a user without the fuel permission', function (): void {
    $user = User::factory()->create(['is_active' => true]);
    $this->withToken($user->createToken('mobile')->plainTextToken);

    $this->postJson('/api/v1/fuel-requests', fuelNotePayload())->assertForbidden();
    expect(FuelRequest::query()->count())->toBe(0);
});
```

## Setup rules

- Seed `RolePermissionSeeder` before using roles or permissions. Assign roles with `$user->syncRoles([RoleName::OperationsManager->value])`. The only roles are system administrator, operations manager and crane operator.
- Crane operators have no web workspace. Use a bearer token as above, or `actingAsFieldApp($user)` from `tests/Pest.php`. Use `actingAs($user)` only for web routes and web roles.
- When one test switches API users, call `$this->app['auth']->forgetGuards()` before setting the next token.
- Only `User` and the SOS models have factories. Create other models with `::query()->create([...])` or a helper from a neighbouring test. Do not write `DispatchJob::factory()`.
- Helper functions in test files are global in PHP. Give them names specific to the file, or a full run fails with "Cannot redeclare".
- Control time with `$this->travelTo(...)`; never `sleep()`.

## What to cover

For each endpoint or action, pick those that apply:

- happy path: the response and the stored row
- unauthenticated (401), wrong role or someone else's record (403 or 404), invalid input (422)
- stale `version` (409 on the API, a `version` validation error on web actions)
- the same command ID replayed: no second write, same result; the same ID with a different payload is rejected
- state-machine refusals, and that nothing was written
- time limits on both sides of the boundary, such as 9.0h and 10.0h for Hours of Service
- audit events, and events or jobs dispatched after commit

Inertia pages: `->assertInertia(fn (Assert $page) => $page->component('...')->has('...'))`, including that restricted props are absent.

## Fakes

Fake every external boundary: `Http::fake()` with `Http::preventStrayRequests()`, `Queue::fake()`, `Event::fake([OnlyThisEvent::class])`, `Notification::fake()`, `Storage::fake('private')`. Fake events narrowly, because faking all of them also stops model events. No test may reach a real network, OpenAI or R2.

## Coverage

The target is 80% for new code, but CI enforces no threshold. Coverage needs Xdebug or PCOV; without one, `--coverage` fails. Report it as not measured rather than guessing.
