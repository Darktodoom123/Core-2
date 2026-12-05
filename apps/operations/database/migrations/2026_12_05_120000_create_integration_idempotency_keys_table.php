<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const string TABLE = 'integration_idempotency_keys';

    /** @var list<string> */
    private const DATA_API_ROLES = ['anon', 'authenticated'];

    /** @var list<string> */
    private const SEQUENCE_PRIVILEGES = ['USAGE', 'SELECT', 'UPDATE'];

    public function up(): void
    {
        Schema::create(self::TABLE, function (Blueprint $table): void {
            $table->id();
            $table->string('peer', 32);
            $table->uuid('idempotency_key');
            $table->string('action_name', 120);
            $table->string('payload_hash', 64);
            $table->string('status', 24)->default('completed');
            $table->unsignedSmallInteger('response_code')->default(200);
            $table->json('response_payload')->nullable();
            $table->string('request_id', 64)->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamps();

            $table->unique(['peer', 'idempotency_key']);
            $table->index(['peer', 'action_name']);
        });

        if (DB::connection()->getDriverName() !== 'pgsql') {
            return;
        }

        DB::statement(sprintf(
            'alter table %s enable row level security',
            $this->qualifiedIdentifier('public', self::TABLE),
        ));

        $roles = array_values(array_filter(
            self::DATA_API_ROLES,
            fn (string $role): bool => $this->roleExists($role),
        ));

        $sequence = $this->sequenceName();

        foreach ($roles as $role) {
            $quotedRole = $this->identifier($role);

            DB::statement(sprintf(
                'revoke all privileges on table %s from %s',
                $this->qualifiedIdentifier('public', self::TABLE),
                $quotedRole,
            ));

            if ($sequence !== null) {
                DB::statement(sprintf(
                    'revoke %s on sequence %s from %s',
                    implode(', ', self::SEQUENCE_PRIVILEGES),
                    $sequence,
                    $quotedRole,
                ));
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists(self::TABLE);
    }

    private function sequenceName(): ?string
    {
        $sequence = DB::selectOne(
            <<<'SQL'
            select n.nspname as schema_name, c.relname as sequence_name
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            where c.oid = to_regclass(pg_get_serial_sequence(?, 'id'))
            SQL,
            ['public.'.self::TABLE],
        );

        if ($sequence === null) {
            return null;
        }

        return $this->qualifiedIdentifier(
            (string) $sequence->schema_name,
            (string) $sequence->sequence_name,
        );
    }

    private function roleExists(string $role): bool
    {
        $result = DB::selectOne('select exists (select 1 from pg_roles where rolname = ?) as present', [$role]);

        return (bool) ($result->present ?? false);
    }

    private function identifier(string $identifier): string
    {
        return '"'.str_replace('"', '""', $identifier).'"';
    }

    private function qualifiedIdentifier(string $schema, string $identifier): string
    {
        return $this->identifier($schema).'.'.$this->identifier($identifier);
    }
};
