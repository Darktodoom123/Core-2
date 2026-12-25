---
name: laravel-patterns
description: Write or restructure Laravel code in Core-2 (apps/operations, apps/tracking) — module layout, controllers, actions, Eloquent models, locking, idempotency, API resources, migrations, jobs, events, caching. Test-first work is laravel-tdd; auth, input and secrets are laravel-security.
origin: ECC, rewritten for Core-2
version: 2.0.0
---

# Laravel Patterns in Core-2

How PHP code is structured here. The root `AGENTS.md` "Engineering Constraints" is the policy; open a neighbouring class in the same module before writing a new one, and match it.

Paths are relative to `apps/operations/` unless they start with `apps/`.

## Where code goes

There is no `app/Models`, `app/Services` or `app/Actions`. `tests/Unit/ModuleArchitectureTest.php` fails if module code imports those retired namespaces.

| Folder | Holds |
| :--- | :--- |
| `app/Modules/<Module>/` | A product area: Assignment, CraneEquipment, Dispatch, Dvir, Fleet, Fuel, HoursOfService, Rental |
| `app/Platform/<Area>/` | Cross-cutting capabilities: Identity, Idempotency, Audit, Attachments, Storage, Safety, Integrations, Gpt, Tracking and others |
| `app/Shared/` | Code several modules use, such as `Shared/Assets` |

Inside a module, use the folders that already exist: `Actions`, `Data`, `Enums`, `Events`, `Http/Controllers`, `Http/Requests`, `Http/Resources`, `Jobs`, `Models`, `Policies`, `Routes`, `Services`, `ViewModels`. Do not add a new module or a new top-level folder without the user's agreement.

- Register policies and bindings in the module's own provider (`app/Modules/Fuel/FuelServiceProvider.php`), which is listed in `bootstrap/providers.php`.
- `Shared/Assets` must not import module services. Invert the dependency with a contract, as `AssetUsageConflictChecker` does.
- Legacy morph names such as `App\Models\DispatchJob` are stored in the database and mapped to the module classes. Leave them alone.

`apps/tracking` is a small API-only service with a conventional layout and its own database. Never add foreign keys or Eloquent relations from it to Operations.

## Controllers and actions

A controller authorizes, reads validated input, calls one action and shapes the response. Business rules, locks and transactions live in a `final class` action with a `handle()` method.

```php
final class FuelNoteController extends Controller
{
    public function store(StoreFuelNoteRequest $request, FuelRequest $fuelRequest, RecordFuelNote $action): JsonResponse
    {
        Gate::authorize('update', $fuelRequest);

        /** @var User $user */
        $user = $request->user();
        $note = $action->handle($user, $fuelRequest, $request->validated());

        return response()->json(['data' => FuelNoteResource::make($note)], 201);
    }
}
```

- Use `Gate::authorize()`. The base `Controller` is empty, so `$this->authorize()` does not exist here.
- Query Eloquent directly in actions and services. The codebase has no repository layer; do not introduce one. Bind an interface only when there are real alternatives, such as the tracking clients.
- Pass structured input between classes as a `final readonly class` in the module's `Data` folder. Do not add a DTO package.
- Inertia pages get their props from the existing `ViewModels`.

## State changes: transaction, lock, version

```php
return DB::transaction(function () use ($job, $version): DispatchJob {
    $job = DispatchJob::query()->lockForUpdate()->findOrFail($job->id);

    if ($job->version !== $version) {
        throw ValidationException::withMessages([
            'version' => 'This dispatch changed on another device. Refresh and review it again.',
        ]);
    }

    // Decide from the locked row only, then write and increment the version.
    $job->update(['status' => DispatchStatus::Active, 'version' => $job->version + 1]);

    return $job;
});
```

- Lock several rows in ascending ID order (`->orderBy('id')->lockForUpdate()`), and follow the order of the existing action when it locks more than one table.
- Web and planning actions report a stale version as the validation error above. API controllers throw `App\Shared\Http\Exceptions\VersionConflictException` (409 `stale_version`). Keep whichever the surrounding endpoint uses.
- No HTTP calls or R2/S3 uploads inside a transaction. Upload first and delete the object if the write fails (`UploadAttachmentAction`).
- Dispatch broadcasts, notifications and follow-up jobs with `DB::afterCommit()`, or implement `ShouldDispatchAfterCommit` on the event.

## Idempotent commands

Mutating API endpoints go through `App\Platform\Idempotency\Services\IdempotentCommandService`:

```php
$commandId = (string) $idempotency->resolveCommandId($request, required: true);

return $idempotency->process(
    $user,
    $commandId,
    'fuel_request.note.create',
    null, // expected version, when the command has one
    static fn (): JsonResponse => response()->json(['data' => $action->handle($user, $payload)], 201),
    $request->validated(),
);
```

`process()` opens a transaction by default. Pass `wrapInTransaction: false` when the action uploads files or calls another service.

## Routes

Routes live in `app/Modules/<Module>/Routes/web.php` and `api.php`, and `routes/web.php` and `routes/api.php` load each file with `require app_path(...)`. A new route file does nothing until it is added there. Copy the middleware of the neighbouring group.

```php
Route::prefix('v1')->name('api.v1.')
    ->middleware(['auth:sanctum', 'active', 'api-token', 'throttle:120,1'])
    ->group(function (): void {
        Route::post('/fuel-requests', [FuelRequestController::class, 'store'])
            ->middleware('throttle:30,1')
            ->name('fuel-requests.store');
    });
```

Use route-model binding with a policy check. For nested models, also check that the child belongs to the parent, or add `->scopeBindings()`.

## Models

```php
/**
 * @property int $id
 * @property string $body
 * @property CarbonImmutable|null $reviewed_at
 */
final class FuelNote extends Model
{
    protected $fillable = ['fuel_request_id', 'body'];

    /** @return array<string, string> */
    protected function casts(): array
    {
        return ['reviewed_at' => 'datetime'];
    }

    /** @return BelongsTo<FuelRequest, $this> */
    public function fuelRequest(): BelongsTo
    {
        return $this->belongsTo(FuelRequest::class);
    }
}
```

- Use an explicit `$fillable` list (a few models use the `#[Fillable]` attribute) and a `casts()` method, not a `$casts` property.
- Cast statuses to backed enums. Add `@property` and relation generics so PHPStan level 7 passes.
- Reusable filters are `scopeName()` methods, for example `visibleTo($user)`. The codebase uses no global scopes; do not hide rows with one.
- Dates are `CarbonImmutable` (`AppServiceProvider`), so use the returned value: `$date = $date->addDay();`.
- Eager load what the response uses, limit columns (`with(['operator:id,name'])`) and paginate lists.

## API responses

Return `['data' => ...]`, with an `Http/Resources` class where the module has them, or a paginator. Errors are rendered centrally in `bootstrap/app.php` as `message`, `error` and `request_id`. Do not add a `success` flag or a new envelope. The field app depends on the `v1` and `v2` shapes, so change them only additively.

## Migrations

- Add a new timestamped migration; never edit one that has already run.
- It must run on SQLite (tests) and PostgreSQL 16 (production). Guard engine-specific SQL with `DB::connection()->getDriverName()`, as existing migrations do.
- Choose the delete rule deliberately. Audit, safety and financial history must not disappear through `cascadeOnDelete()`.
- Add indexes for new filters and foreign keys, and write a working `down()`.

## Jobs, schedule and cache

- Queues are `default`, `high`, `ai`, `reports` and `emergency`. GPT work goes on `ai`, exports on `reports`.
- Jobs carry IDs, are safe to run twice, and set `$tries` and `$backoff`.
- Register scheduled work in `withSchedule()` in `bootstrap/app.php` with `->withoutOverlapping()->name(...)`.
- Do not use `Cache::tags()`: the default `database` store and the local `file` store do not support tags. Use explicit keys and forget them on write.
- Read `env()` only in `config/*.php`; use `config()` everywhere else.

## Before reporting done

Run `composer run lint:check`, `composer run types:check` and the affected tests (see `laravel-tdd`). Update `Docs/srs/` or `Docs/architecture/` when behaviour, routes or data models changed.
