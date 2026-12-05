<?php

declare(strict_types=1);

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

uses(TestCase::class, RefreshDatabase::class);

beforeEach(function (): void {
    if (DB::connection()->getDriverName() !== 'pgsql') {
        $this->markTestSkipped('PostgreSQL server-only security suite requires a pgsql connection.');
    }
});

it('proves integration_idempotency_keys and its sequence enforce RLS with zero Data API grants', function (): void {
    $table = 'integration_idempotency_keys';
    $roles = ['anon', 'authenticated'];
    $tablePrivileges = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];

    expect(Schema::hasTable($table))->toBeTrue();

    $rls = DB::selectOne(
        'select c.relrowsecurity as enabled, c.relforcerowsecurity as forced from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = current_schema() and c.relname = ?',
        [$table],
    );
    expect((bool) ($rls->enabled ?? false))->toBeTrue("RLS is not enabled for {$table}.");
    expect((bool) ($rls->forced ?? true))->toBeFalse("RLS is forced for {$table}.");

    $policies = DB::selectOne(
        'select count(*) as count from pg_policies where schemaname = current_schema() and tablename = ?',
        [$table],
    );
    expect((int) ($policies->count ?? 0))->toBe(0, "A policy exists for {$table}.");

    $sequence = (string) DB::selectOne(
        "select pg_get_serial_sequence('public.{$table}', 'id') as qualified_name",
    )->qualified_name;

    foreach ($roles as $role) {
        expect((bool) DB::selectOne('select exists (select 1 from pg_roles where rolname = ?) as present', [$role])->present)
            ->toBeTrue("The required Data API role {$role} is missing.");

        foreach ($tablePrivileges as $privilege) {
            $allowed = DB::selectOne(
                'select has_table_privilege(?, ?, ?) as allowed',
                [$role, 'public.'.$table, $privilege],
            );
            expect((bool) ($allowed->allowed ?? true))->toBeFalse("{$role} has {$privilege} privilege on {$table}.");
        }

        foreach (['USAGE', 'SELECT', 'UPDATE'] as $privilege) {
            $allowed = DB::selectOne(
                'select has_sequence_privilege(?, ?, ?) as allowed',
                [$role, $sequence, $privilege],
            );
            expect((bool) ($allowed->allowed ?? true))->toBeFalse("{$role} has {$privilege} privilege on {$sequence}.");
        }
    }
});
