<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fuel_requests', function (Blueprint $table): void {
            $table->unsignedSmallInteger('po_validity_hours')->nullable()->after('po_expires_at');
        });

        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->timestamp('dispensed_at')->nullable()->after('recorded_at');
        });

        if (DB::getDriverName() === 'sqlite') {
            DB::statement(
                "CREATE UNIQUE INDEX IF NOT EXISTS fuel_requests_active_external_po_unique ON fuel_requests (UPPER(TRIM(external_po_number))) WHERE external_po_number IS NOT NULL AND status NOT IN ('rejected', 'withdrawn', 'cancelled')"
            );
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            DB::statement('DROP INDEX IF EXISTS fuel_requests_active_external_po_unique');
        }

        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->dropColumn('dispensed_at');
        });

        Schema::table('fuel_requests', function (Blueprint $table): void {
            $table->dropColumn('po_validity_hours');
        });
    }
};
