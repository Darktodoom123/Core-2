<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var list<string> */
    private const DATA_API_ROLES = ['anon', 'authenticated'];

    public function up(): void
    {
        Schema::create('sos_incident_repeats', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('sos_incident_id')->constrained('sos_incidents')->cascadeOnDelete();
            $table->uuid('command_id')->unique();
            $table->foreignId('dispatch_job_id')->nullable()->index()->constrained()->nullOnDelete();
            $table->foreignId('operational_asset_id')->nullable()->index()->constrained()->nullOnDelete();
            $table->string('category', 40)->default('unclassified');
            $table->text('worker_note')->nullable();
            $table->timestamp('device_activated_at');
            $table->timestamp('received_at');
            $table->decimal('latitude', 10, 7)->nullable();
            $table->decimal('longitude', 10, 7)->nullable();
            $table->decimal('accuracy_metres', 10, 2)->nullable();
            $table->timestamp('location_captured_at')->nullable();
            $table->timestamp('location_pruned_at')->nullable();
            $table->boolean('reopened_incident')->default(false);
            $table->boolean('alerts_responders')->default(false);
            $table->timestamp('alerted_at')->nullable();
            $table->timestamps();
            $table->index(['sos_incident_id', 'received_at']);
        });

        if (DB::connection()->getDriverName() !== 'pgsql') {
            return;
        }

        DB::statement("alter table sos_incident_repeats add constraint sos_incident_repeats_category_check check (category in ('unclassified', 'vehicular_accident', 'site_accident', 'critical_asset_malfunction', 'other_immediate_danger'))");
        DB::statement('alter table sos_incident_repeats add constraint sos_incident_repeats_coordinates_check check ((latitude is null and longitude is null) or (latitude between -90 and 90 and longitude between -180 and 180))');
        DB::statement('alter table sos_incident_repeats add constraint sos_incident_repeats_accuracy_check check (accuracy_metres is null or accuracy_metres >= 0)');

        $this->lockDown();
    }

    public function down(): void
    {
        Schema::dropIfExists('sos_incident_repeats');
    }

    /** Server-only, like the other SOS tables (2026_08_27_180000). */
    private function lockDown(): void
    {
        DB::statement('alter table public.sos_incident_repeats enable row level security');

        foreach (self::DATA_API_ROLES as $role) {
            $exists = DB::selectOne('select exists (select 1 from pg_roles where rolname = ?) as present', [$role]);
            if (! (bool) ($exists->present ?? false)) {
                continue;
            }

            DB::statement(sprintf('revoke all privileges on table public.sos_incident_repeats from "%s"', $role));
            DB::statement(sprintf('revoke all privileges on sequence public.sos_incident_repeats_id_seq from "%s"', $role));
        }
    }
};
