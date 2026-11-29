<?php

ini_set('memory_limit', '1024M');

require_once __DIR__.'/../bootstrap/autoload.php';

use App\Modules\Fuel\Actions\SubmitMobileFuelRequest;
use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/*
|--------------------------------------------------------------------------
| Test Case
|--------------------------------------------------------------------------
|
| The closure you provide to your test functions is always bound to a specific PHPUnit test
| case class. By default, that class is "PHPUnit\Framework\TestCase". Of course, you may
| need to change it using the "pest()" function to bind different classes or traits.
|
*/

pest()->extend(TestCase::class)->in(__DIR__.'/Feature/', __DIR__.'/Concurrency/');

/*
|--------------------------------------------------------------------------
| Expectations
|--------------------------------------------------------------------------
|
| When you're writing tests, you often need to check that values meet certain conditions. The
| "expect()" function gives you access to a set of "expectations" methods that you can use
| to assert different things. Of course, you may extend the Expectation API at any time.
|
*/

expect()->extend('toBeOne', function () {
    return $this->toBe(1);
});

/*
|--------------------------------------------------------------------------
| Functions
|--------------------------------------------------------------------------
|
| While Pest is very powerful out-of-the-box, you may have some testing code specific to your
| project that you don't want to repeat in every file. Here you can also expose helpers as
| global functions to help you to reduce the number of lines of code in your test files.
|
*/

function something()
{
    // ..
}

function clearDispatchAsset(OperationalAsset $asset): void
{
    $asset->inspections()->create([
        'technician_id' => User::query()->firstOrFail()->id,
        'type' => 'daily_safety',
        'result' => 'passed',
        'checklist' => ['fixture_readiness' => true],
        'completed_at' => now()->subDay(),
    ]);
}

/**
 * Submits a fuel request the way the field app does. Operators have no web
 * workspace, so tests create their requests through the mobile action.
 *
 * @param  array<string, mixed>  $data
 */
function submitFieldFuelRequest(User $operator, array $data): FuelRequest
{
    return app(SubmitMobileFuelRequest::class)->handle($operator, [
        'client_request_id' => (string) Str::uuid(),
        ...$data,
    ]);
}

/**
 * Signs an operator in the way the field app does: an API token, never a web session.
 *
 * @return TestCase
 */
function actingAsFieldApp(User $operator)
{
    Sanctum::actingAs($operator, ['*']);

    return test();
}
