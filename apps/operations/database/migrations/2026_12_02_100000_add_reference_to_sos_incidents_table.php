<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('sos_reference_sequences')) {
            Schema::create('sos_reference_sequences', function (Blueprint $table): void {
                $table->unsignedSmallInteger('reference_year');
                $table->unsignedInteger('next_number')->default(1);
                $table->timestamps();
                $table->primary('reference_year');
            });
        }

        if (Schema::hasTable('sos_incidents') && ! Schema::hasColumn('sos_incidents', 'reference')) {
            Schema::table('sos_incidents', function (Blueprint $table): void {
                $table->string('reference', 32)->nullable()->unique()->after('id');
            });

            $nextByYear = [];
            $existing = DB::table('sos_incidents')
                ->whereNull('reference')
                ->orderBy('received_at')
                ->orderBy('id')
                ->get(['id', 'received_at']);

            foreach ($existing as $row) {
                $year = $row->received_at !== null
                    ? Carbon::parse((string) $row->received_at)->year
                    : now()->year;
                $number = $nextByYear[$year] ?? 1;
                $reference = sprintf('SOS-%d-%04d', $year, $number);

                DB::table('sos_incidents')
                    ->where('id', $row->id)
                    ->update(['reference' => $reference]);

                $nextByYear[$year] = $number + 1;
            }

            $timestamp = now();
            foreach ($nextByYear as $year => $nextNumber) {
                DB::table('sos_reference_sequences')->updateOrInsert(
                    ['reference_year' => $year],
                    [
                        'next_number' => $nextNumber,
                        'created_at' => $timestamp,
                        'updated_at' => $timestamp,
                    ],
                );
            }
        }

        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::statement('alter table "public"."sos_reference_sequences" enable row level security');

            foreach (['anon', 'authenticated'] as $role) {
                $exists = DB::selectOne('select exists (select 1 from pg_roles where rolname = ?) as present', [$role]);
                if ((bool) ($exists->present ?? false)) {
                    DB::statement(sprintf('revoke all privileges on table "public"."sos_reference_sequences" from "%s"', $role));
                }
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('sos_incidents') && Schema::hasColumn('sos_incidents', 'reference')) {
            Schema::table('sos_incidents', function (Blueprint $table): void {
                $table->dropUnique(['reference']);
                $table->dropColumn('reference');
            });
        }

        Schema::dropIfExists('sos_reference_sequences');
    }
};
