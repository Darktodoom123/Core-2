<?php

declare(strict_types=1);

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Actions\AcknowledgeSosIncident;
use App\Platform\Safety\Actions\ResolveSosIncident;
use App\Platform\Safety\Actions\TriggerSosIncident;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Models\SosIncident;
use Database\Seeders\Acceptance\OperationsScenarioSeeder;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

$root = dirname(__DIR__, 2);
$testingDirectory = $root.DIRECTORY_SEPARATOR.'storage'.DIRECTORY_SEPARATOR.'framework'.DIRECTORY_SEPARATOR.'testing';
$databaseOverride = getenv('CORE2_E2E_DB_DATABASE');
$requested = is_string($databaseOverride) && trim($databaseOverride) !== ''
    ? $databaseOverride
    : $testingDirectory.DIRECTORY_SEPARATOR.'scenario.sqlite';

$resolvedTestingDirectory = realpath($testingDirectory);
$resolvedDatabase = realpath($requested);

if (
    $resolvedTestingDirectory === false
    || $resolvedDatabase === false
    || ! str_starts_with($resolvedDatabase, $resolvedTestingDirectory.DIRECTORY_SEPARATOR)
    || strtolower(pathinfo($resolvedDatabase, PATHINFO_EXTENSION)) !== 'sqlite'
) {
    fwrite(STDERR, "The scenario trigger only accepts SQLite fixtures inside storage/framework/testing.\n");
    exit(1);
}

foreach ([
    'APP_ENV' => 'testing',
    'DB_CONNECTION' => 'sqlite',
    'DB_DATABASE' => $resolvedDatabase,
    'CACHE_STORE' => 'array',
    'QUEUE_CONNECTION' => 'sync',
    'BROADCAST_CONNECTION' => 'null',
    'MAIL_MAILER' => 'array',
    'SOS_ENABLED' => 'true',
] as $key => $value) {
    putenv($key.'='.$value);
    $_ENV[$key] = $_SERVER[$key] = $value;
}

require_once $root.DIRECTORY_SEPARATOR.'vendor'.DIRECTORY_SEPARATOR.'autoload.php';
$app = require_once $root.DIRECTORY_SEPARATOR.'bootstrap'.DIRECTORY_SEPARATOR.'app.php';
$app->make(Kernel::class)->bootstrap();
config(['sos.enabled' => true]);

// A cached config or a DB_URL would override the variables above.
$connection = DB::connection();
if (
    ! $app->environment('testing')
    || $connection->getDriverName() !== 'sqlite'
    || realpath($connection->getDatabaseName()) !== $resolvedDatabase
) {
    fwrite(STDERR, "Refusing to run: the application is not using the scenario database.\n");
    exit(1);
}

$action = $argv[1] ?? '';

if ($action === 'sos') {
    $username = $argv[2] ?? OperationsScenarioSeeder::OPERATOR_NEAR_CAP;
    $operator = User::query()->role(RoleName::CraneOperator->value)->where('username', $username)->first();
    if ($operator === null) {
        fwrite(STDERR, "Operator '{$username}' not found.\n");
        exit(1);
    }

    // The phone reports from the site of the job its owner is out on.
    $site = (string) DispatchJob::query()
        ->whereIn('status', ['working', 'arrived', 'en_route', 'dispatched'])
        ->whereHas('personnelAssignments', fn ($query) => $query->where('user_id', $operator->id))
        ->value('site');
    [$latitude, $longitude] = match (true) {
        str_contains($site, 'Taguig') => [14.5565, 121.0541],
        str_contains($site, 'Makati') => [14.5570, 121.0230],
        str_contains($site, 'Pasay') => [14.5350, 120.9822],
        str_contains($site, 'Pasig') => [14.5790, 121.0710],
        default => [14.5995, 120.9842],
    };

    $result = app(TriggerSosIncident::class)->handle($operator, [
        'category' => SosIncidentCategory::CriticalAssetMalfunction,
        'worker_note' => 'Boom is not responding with a load suspended.',
        'device_activated_at' => now()->toIso8601String(),
        'latitude' => $latitude,
        'longitude' => $longitude,
        'accuracy_metres' => 6,
    ], (string) Str::uuid());

    echo json_encode([
        'reference' => $result->incident->reference,
        'id' => $result->incident->id,
        'status' => $result->incident->status->value,
        'reporter' => $username,
        'created' => $result->created,
    ], JSON_THROW_ON_ERROR);
    exit(0);
}

if ($action === 'sos-clear') {
    $manager = User::query()->where('username', 'browser.manager')->firstOrFail();
    $resolved = [];
    foreach (SosIncident::query()->unresolved()->get() as $incident) {
        if ($incident->status !== SosIncidentStatus::Acknowledged) {
            $incident = app(AcknowledgeSosIncident::class)->handle($manager, $incident);
        }
        $resolved[] = app(ResolveSosIncident::class)
            ->handle($manager, $incident, SosResolutionCode::WorkerSafe, 'Cleared by the scenario trigger.', $incident->repeats()->count())
            ->reference;
    }

    echo json_encode(['resolved' => $resolved], JSON_THROW_ON_ERROR);
    exit(0);
}

fwrite(STDERR, "Unknown action '{$action}'. Use 'sos [username]' or 'sos-clear'.\n");
exit(1);
