<?php

use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use Database\Seeders\Acceptance\BrowserAcceptanceSeeder;
use Database\Seeders\DatabaseSeeder;
use Database\Seeders\Development\LocalDevelopmentSeeder;
use Database\Seeders\Development\PhilippineSafetyOperationsSeeder;
use Database\Seeders\RolePermissionSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

uses(RefreshDatabase::class);

it('rejects a production bootstrap password before writing any records', function (): void {
    $originalEnvironment = app()->environment();
    $originalPassword = config('auth.bootstrap_admin_password');

    app()->detectEnvironment(fn (): string => 'production');
    config(['auth.bootstrap_admin_password' => 'too-short']);

    try {
        expect(function (): void {
            app(DatabaseSeeder::class)->run();
        })->toThrow(RuntimeException::class, 'ADMIN_PASSWORD must contain at least 12 characters');
        expect(User::query()->count())->toBe(0);
    } finally {
        app()->detectEnvironment(fn () => $originalEnvironment);
        config(['auth.bootstrap_admin_password' => $originalPassword]);
    }
});

it('bootstraps production administration without creating or re-enabling fixture accounts', function (): void {
    $fixture = new User([
        'name' => 'Existing Dispatcher Fixture',
        'username' => 'dispatcher',
        'email' => 'dispatcher@example.com',
        'password' => Hash::make('existing-secret'),
    ]);
    $fixture->forceFill([
        'email_verified_at' => now(),
        'is_active' => false,
        'suspended_at' => now(),
    ]);
    $fixture->save();
    $existingPasswordHash = $fixture->getRawOriginal('password');
    $originalEnvironment = app()->environment();
    $originalPassword = config('auth.bootstrap_admin_password');

    app()->detectEnvironment(fn (): string => 'production');
    config(['auth.bootstrap_admin_password' => 'production-only-bootstrap-secret']);

    try {
        app(DatabaseSeeder::class)->run();

        $administrator = User::query()->where('email', 'admin@example.com')->firstOrFail();

        expect(User::query()->where('email', 'admin@example.com')->count())->toBe(1)
            ->and($administrator->hasRole(RoleName::SystemAdministrator->value))->toBeTrue()
            ->and(Hash::check('production-only-bootstrap-secret', $administrator->getRawOriginal('password')))->toBeTrue()
            ->and(User::query()->whereIn('email', [
                'dispatcher@example.com',
                'manager@example.com',
                'driver@example.com',
                'operator@example.com',
                'browser.dispatcher@example.com',
                'browser.manager@example.com',
                'browser.driver@example.com',
            ])->count())->toBe(1);

        $fixture->refresh();
        expect($fixture->is_active)->toBeFalse()
            ->and($fixture->suspended_at)->not->toBeNull()
            ->and($fixture->getRawOriginal('password'))->toBe($existingPasswordHash);
    } finally {
        app()->detectEnvironment(fn () => $originalEnvironment);
        config(['auth.bootstrap_admin_password' => $originalPassword]);
    }
});

it('rejects local and browser fixture seeders outside local or testing environments', function (): void {
    $originalEnvironment = app()->environment();
    app()->detectEnvironment(fn (): string => 'production');
    app(RolePermissionSeeder::class)->run();

    try {
        foreach ([LocalDevelopmentSeeder::class, BrowserAcceptanceSeeder::class] as $seeder) {
            expect(function () use ($seeder): void {
                app($seeder)->run();
            })->toThrow(LogicException::class, 'only be seeded in local or testing environments');
        }

        expect(User::query()->count())->toBe(0);
    } finally {
        app()->detectEnvironment(fn () => $originalEnvironment);
    }
});

it('keeps local developer seeding idempotent and usable', function (): void {
    $originalEnvironment = app()->environment();
    app()->detectEnvironment(fn (): string => 'local');

    try {
        app(DatabaseSeeder::class)->run();
        app(DatabaseSeeder::class)->run();

        expect(User::query()->where('email', 'admin@example.com')->count())->toBe(1)
            ->and(User::query()->role(RoleName::SystemAdministrator->value)->count())->toBe(1)
            ->and(User::query()->role(RoleName::OperationsManager->value)->count())->toBe(1)
            ->and(Role::query()->where('name', 'rigger')->exists())->toBeFalse()
            ->and(User::query()->whereIn('email', [
                'manager@example.com',
                'operator@example.com',
            ])->count())->toBe(2);

        $manager = User::query()->where('email', 'manager@example.com')->firstOrFail();
        expect(Hash::check('password', $manager->getRawOriginal('password')))->toBeTrue()
            ->and($manager->is_active)->toBeTrue();
    } finally {
        app()->detectEnvironment(fn () => $originalEnvironment);
    }
});

it('applies untracked local account overrides without duplicating fixture accounts on reseed', function (): void {
    $originalEnvironment = app()->environment();
    $originalOverrides = config('auth.local_account_overrides');
    app()->detectEnvironment(fn (): string => 'local');
    config(['auth.local_account_overrides' => [
        'admin' => ['name' => 'Local Admin', 'email' => 'local.admin@example.test'],
        'manager' => ['name' => null, 'email' => null],
    ]]);

    try {
        app(DatabaseSeeder::class)->run();
        app(DatabaseSeeder::class)->run();

        $administrator = User::query()->where('username', 'admin')->firstOrFail();

        expect($administrator->name)->toBe('Local Admin')
            ->and($administrator->email)->toBe('local.admin@example.test')
            ->and($administrator->hasRole(RoleName::SystemAdministrator->value))->toBeTrue()
            ->and(User::query()->role(RoleName::SystemAdministrator->value)->count())->toBe(1)
            ->and(User::query()->where('email', 'admin@example.com')->exists())->toBeFalse()
            ->and(User::query()->where('username', 'manager')->value('email'))->toBe('manager@example.com');
    } finally {
        app()->detectEnvironment(fn () => $originalEnvironment);
        config(['auth.local_account_overrides' => $originalOverrides]);
    }
});

it('rejects an invalid local account override email', function (): void {
    $originalEnvironment = app()->environment();
    $originalOverrides = config('auth.local_account_overrides');
    app()->detectEnvironment(fn (): string => 'local');
    config(['auth.local_account_overrides' => [
        'operator' => ['name' => null, 'email' => 'not-an-email'],
    ]]);

    try {
        expect(function (): void {
            app(DatabaseSeeder::class)->run();
        })->toThrow(InvalidArgumentException::class, 'LOCAL_OPERATOR_EMAIL');
    } finally {
        app()->detectEnvironment(fn () => $originalEnvironment);
        config(['auth.local_account_overrides' => $originalOverrides]);
    }
});

it('does not seed deprecated safety fixture accounts in local environment', function (): void {
    $originalEnvironment = app()->environment();
    app()->detectEnvironment(fn (): string => 'local');

    try {
        app(DatabaseSeeder::class)->run();

        expect(User::query()->whereIn('email', [
            'so.morales@core2.ph',
            'foreman.delacruz@core2.ph',
        ])->count())->toBe(0);

        $manager = User::query()->where('email', 'manager@example.com')->firstOrFail();
        $operator = User::query()->where('email', 'operator@example.com')->firstOrFail();

        expect(PersonnelCredential::query()->where('user_id', $manager->id)->where('credential_number', 'DOLE-BWC-SO3-2023-4412')->exists())->toBeTrue()
            ->and(PersonnelCredential::query()->where('user_id', $operator->id)->where('credential_number', 'TESDA-RIG-2024-9912')->exists())->toBeTrue();
    } finally {
        app()->detectEnvironment(fn () => $originalEnvironment);
    }
});

it('seeds Philippine safety fixtures using core manager and operator accounts', function (): void {
    app(RolePermissionSeeder::class)->run();
    app(PhilippineSafetyOperationsSeeder::class)->run();

    expect(User::query()->whereIn('email', [
        'so.morales@core2.ph',
        'foreman.delacruz@core2.ph',
    ])->count())->toBe(0);

    $manager = User::query()->where('email', 'manager@example.com')->firstOrFail();
    $operator = User::query()->where('email', 'operator@example.com')->firstOrFail();

    expect($manager->hasRole(RoleName::OperationsManager->value))->toBeTrue()
        ->and($operator->hasRole(RoleName::CraneOperator->value))->toBeTrue()
        ->and(PersonnelCredential::query()->where('user_id', $manager->id)->where('credential_number', 'DOLE-BWC-SO3-2023-4412')->exists())->toBeTrue()
        ->and(PersonnelCredential::query()->where('user_id', $operator->id)->where('credential_number', 'TESDA-RIG-2024-9912')->exists())->toBeTrue();
});
