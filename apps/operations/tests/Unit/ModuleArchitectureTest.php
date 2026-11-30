<?php

use App\Modules\Assignment\Services\DispatchAssetUsageConflictChecker;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Services\ProjectAssetConflictChecker;
use App\Modules\Dispatch\ViewModels\DispatchWorkspaceViewModel;
use App\Modules\Fleet\Services\FleetAssetComplianceConflictChecker;
use App\Modules\Fuel\ViewModels\FuelWorkspaceViewModel;
use App\Modules\Rental\Services\RentalAssetUsageConflictChecker;
use App\Modules\Rental\ViewModels\RentalHandoffViewModel;
use App\Platform\Audit\ViewModels\AuditWorkspaceViewModel;
use App\Platform\Gpt\ViewModels\GptWorkspaceViewModel;
use App\Platform\Identity\ViewModels\IdentityWorkspaceViewModel;
use App\Platform\Reporting\ViewModels\ReportingWorkspaceViewModel;
use App\Platform\Safety\ViewModels\SafetyWorkspaceViewModel;
use App\Platform\Tracking\ViewModels\TrackingWorkspaceViewModel;
use App\Platform\Workspace\ViewModels\WorkspaceAssetsViewModel;
use App\Shared\Assets\Contracts\AssetUsageConflictChecker;
use App\Shared\Assets\Services\OperationalAssetAvailability;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Support\Facades\Artisan;
use Tests\TestCase;

uses(TestCase::class);

test('modular code does not depend on the retired type-first application namespaces', function (): void {
    $retiredNamespaces = [
        'App\\Actions\\',
        'App\\Models\\',
        'App\\Enums\\',
        'App\\Policies\\',
        'App\\Services\\',
        'App\\ViewModels\\',
        'App\\Console\\',
        'App\\Events\\',
        'App\\Exceptions\\',
        'App\\Http\\Middleware\\',
        'App\\Http\\Requests\\',
        'App\\Http\\Resources\\',
    ];

    $files = collect([
        app_path('Modules'),
        app_path('Platform'),
        app_path('Shared'),
    ])->filter(fn (string $path): bool => is_dir($path))
        ->flatMap(fn (string $path) => iterator_to_array(new RecursiveIteratorIterator(new RecursiveDirectoryIterator($path))))
        ->filter(fn (SplFileInfo $file): bool => $file->isFile() && $file->getExtension() === 'php');

    foreach ($files as $file) {
        $contents = file_get_contents($file->getPathname());

        foreach ($retiredNamespaces as $namespace) {
            expect($contents)->not->toMatch('/^use\s+'.preg_quote($namespace, '/').'/m');
        }
    }
});

test('tracking registers its scheduled command from its owning platform provider', function (): void {
    expect(Artisan::all())->toHaveKey('location:prune');
});

test('legacy polymorphic type names resolve to the modular model classes', function (): void {
    expect((new DispatchJob)->getMorphClass())
        ->toBe('App\\Models\\DispatchJob');

    expect(Relation::getMorphedModel('App\\Models\\DispatchJob'))
        ->toBe(DispatchJob::class);
});

test('the retired Sales module is fully removed and Rental no longer references it', function (): void {
    expect(is_dir(app_path('Modules/Sales')))->toBeFalse();

    $rentalFiles = collect(iterator_to_array(new RecursiveIteratorIterator(new RecursiveDirectoryIterator(app_path('Modules/Rental')))))
        ->filter(fn (SplFileInfo $file): bool => $file->isFile() && $file->getExtension() === 'php');

    foreach ($rentalFiles as $file) {
        $contents = file_get_contents($file->getPathname());
        expect($contents)->not->toContain('App\\Modules\\Sales\\')
            ->and($contents)->not->toMatch('/sales_[a-z0-9_]+/i');
    }
});

test('Shared Assets does not import product module models and checkers remain owner-local', function (): void {
    $sharedFiles = collect(iterator_to_array(new RecursiveIteratorIterator(new RecursiveDirectoryIterator(app_path('Shared/Assets')))))
        ->filter(fn (SplFileInfo $file): bool => $file->isFile() && $file->getExtension() === 'php');

    foreach ($sharedFiles as $file) {
        $contents = file_get_contents($file->getPathname());
        expect($contents)->not->toMatch('/^use\\s+App\\\\Modules\\\\(?:Rental|Assignment|Dispatch)\\\\.*Models\\\\/m');
    }

    $checkerFiles = collect(iterator_to_array(new RecursiveIteratorIterator(new RecursiveDirectoryIterator(app_path('Modules')))))
        ->filter(fn (SplFileInfo $file): bool => $file->isFile()
            && $file->getExtension() === 'php'
            && (
                str_ends_with($file->getFilename(), 'ConflictChecker.php')
                || str_contains((string) file_get_contents($file->getPathname()), 'implements AssetUsageConflictChecker')
            ));
    $allowed = array_map(static fn (string $path): string => str_replace('/', DIRECTORY_SEPARATOR, $path), [
        app_path('Modules/Rental/Services/RentalAssetUsageConflictChecker.php'),
        app_path('Modules/Assignment/Services/DispatchAssetUsageConflictChecker.php'),
        app_path('Modules/Dispatch/Planning/Services/ProjectAssetConflictChecker.php'),
        app_path('Modules/Fleet/Services/FleetAssetComplianceConflictChecker.php'),
    ]);

    expect($checkerFiles->map(fn (SplFileInfo $file): string => $file->getPathname())->values()->all())->toEqualCanonicalizing($allowed);
});

test('Shared Assets core directories do not import module services or new module namespaces', function (): void {
    $directories = [
        app_path('Shared/Assets/Services'),
        app_path('Shared/Assets/Actions'),
        app_path('Shared/Assets/Contracts'),
        app_path('Shared/Assets/Data'),
        app_path('Shared/Assets/Http'),
        app_path('Shared/Assets/Policies'),
    ];

    // Pre-existing transitional model/enum references kept out of scope for this inversion pass.
    // Module Services are forbidden across all Shared/Assets core directories without exception.
    $legacyTransitionalFiles = array_map(
        static fn (string $path): string => str_replace('/', DIRECTORY_SEPARATOR, $path),
        [
            app_path('Shared/Assets/Services/AssetInspectionReadiness.php'),
            app_path('Shared/Assets/Http/Controllers/AssetDocumentController.php'),
            app_path('Shared/Assets/Http/Controllers/Api/V1/AssetDocumentApiController.php'),
        ],
    );

    $files = collect($directories)
        ->filter(fn (string $path): bool => is_dir($path))
        ->flatMap(fn (string $path) => iterator_to_array(new RecursiveIteratorIterator(new RecursiveDirectoryIterator($path))))
        ->filter(fn (SplFileInfo $file): bool => $file->isFile() && $file->getExtension() === 'php');

    foreach ($files as $file) {
        $pathname = str_replace('/', DIRECTORY_SEPARATOR, $file->getPathname());
        $contents = (string) file_get_contents($file->getPathname());

        expect($contents)->not->toMatch('/^use\s+App\\\\Modules\\\\[^;]+\\\\Services\\\\/m');

        if (! in_array($pathname, $legacyTransitionalFiles, true)) {
            expect($contents)->not->toMatch('/^use\s+App\\\\Modules\\\\/m');
        }
    }

    $availabilityContents = (string) file_get_contents(app_path('Shared/Assets/Services/OperationalAssetAvailability.php'));
    expect($availabilityContents)->not->toMatch('/^use\s+App\\\\Modules\\\\/m');
});

test('all tagged asset usage checkers and their providers are registered', function (): void {
    $providers = file_get_contents(base_path('bootstrap/providers.php'));

    expect($providers)->toContain('RentalServiceProvider::class')
        ->and($providers)->not->toContain('SalesServiceProvider::class')
        ->and($providers)->toContain('AssignmentServiceProvider::class')
        ->and($providers)->toContain('FleetServiceProvider::class')
        ->and($providers)->toContain('DispatchServiceProvider::class');

    expect(app()->make(OperationalAssetAvailability::class))->toBeInstanceOf(OperationalAssetAvailability::class);

    $taggedClasses = collect(app()->tagged(AssetUsageConflictChecker::TAG))
        ->map(static fn (object $checker): string => $checker::class)
        ->all();

    expect($taggedClasses)->toEqualCanonicalizing([
        RentalAssetUsageConflictChecker::class,
        DispatchAssetUsageConflictChecker::class,
        ProjectAssetConflictChecker::class,
        FleetAssetComplianceConflictChecker::class,
    ]);

    // Regulatory permit and preventive-maintenance safety checks must run before schedule/rental overlaps.
    expect($taggedClasses[0] ?? null)->toBe(FleetAssetComplianceConflictChecker::class);

    expect(Artisan::all())->toHaveKey('dispatch:outbox:process');
});

test('domain modules encapsulate their own workspace view models', function (): void {
    expect(class_exists(RentalHandoffViewModel::class))->toBeTrue()
        ->and(class_exists(FuelWorkspaceViewModel::class))->toBeTrue()
        ->and(class_exists(DispatchWorkspaceViewModel::class))->toBeTrue()
        ->and(class_exists(WorkspaceAssetsViewModel::class))->toBeTrue()
        ->and(class_exists(IdentityWorkspaceViewModel::class))->toBeTrue()
        ->and(class_exists(SafetyWorkspaceViewModel::class))->toBeTrue()
        ->and(class_exists(GptWorkspaceViewModel::class))->toBeTrue()
        ->and(class_exists(ReportingWorkspaceViewModel::class))->toBeTrue()
        ->and(class_exists(TrackingWorkspaceViewModel::class))->toBeTrue()
        ->and(class_exists(AuditWorkspaceViewModel::class))->toBeTrue();
});
