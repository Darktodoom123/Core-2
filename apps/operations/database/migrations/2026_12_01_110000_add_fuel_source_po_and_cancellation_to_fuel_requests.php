<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fuel_po_sequences', function (Blueprint $table): void {
            $table->unsignedSmallInteger('reference_year');
            $table->unsignedInteger('next_number')->default(1);
            $table->timestamps();
            $table->primary('reference_year');
        });

        Schema::table('fuel_requests', function (Blueprint $table): void {
            $table->string('fuel_source', 32)->nullable()->after('decision_reason');
            $table->string('authorized_station_code', 32)->nullable()->after('fuel_source');
            $table->string('authorized_station_name', 255)->nullable()->after('authorized_station_code');
            $table->string('po_number', 40)->nullable()->unique()->after('authorized_station_name');
            $table->string('external_po_number', 64)->nullable()->after('po_number');
            $table->timestamp('po_issued_at')->nullable()->after('external_po_number');
            $table->foreignId('po_issued_by')->nullable()->after('po_issued_at')->constrained('users')->nullOnDelete();
            $table->timestamp('po_expires_at')->nullable()->after('po_issued_by');
            $table->foreignId('cancelled_by')->nullable()->after('po_expires_at')->constrained('users')->nullOnDelete();
            $table->timestamp('cancelled_at')->nullable()->after('cancelled_by');
            $table->text('cancellation_reason')->nullable()->after('cancelled_at');
            $table->foreignId('superseded_from_request_id')->nullable()->after('cancellation_reason')->constrained('fuel_requests')->nullOnDelete();

            $table->index(['fuel_source', 'status'], 'fuel_requests_fuel_source_status_index');
            $table->index(['status', 'created_at'], 'fuel_requests_status_created_at_index');
            $table->index(['po_expires_at'], 'fuel_requests_po_expires_at_index');
        });

        if (DB::getDriverName() === 'pgsql') {
            DB::statement(
                "CREATE UNIQUE INDEX fuel_requests_active_external_po_unique ON fuel_requests (UPPER(BTRIM(external_po_number))) WHERE external_po_number IS NOT NULL AND status NOT IN ('rejected', 'withdrawn', 'cancelled')"
            );
            DB::statement(
                "ALTER TABLE fuel_requests ADD CONSTRAINT fuel_requests_fuel_source_check CHECK (fuel_source IS NULL OR fuel_source IN ('petron_partner', 'on_site_bowser', 'other_retail'))"
            );
            DB::statement(
                "ALTER TABLE fuel_requests ADD CONSTRAINT fuel_requests_po_number_source_check CHECK (po_number IS NULL OR fuel_source = 'petron_partner')"
            );
            DB::statement(
                'ALTER TABLE fuel_requests ADD CONSTRAINT fuel_requests_po_expiry_window_check CHECK (po_expires_at IS NULL OR po_issued_at IS NULL OR po_expires_at > po_issued_at)'
            );
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('DROP INDEX IF EXISTS fuel_requests_active_external_po_unique');
            DB::statement('ALTER TABLE fuel_requests DROP CONSTRAINT IF EXISTS fuel_requests_po_expiry_window_check');
            DB::statement('ALTER TABLE fuel_requests DROP CONSTRAINT IF EXISTS fuel_requests_po_number_source_check');
            DB::statement('ALTER TABLE fuel_requests DROP CONSTRAINT IF EXISTS fuel_requests_fuel_source_check');
        }

        Schema::table('fuel_requests', function (Blueprint $table): void {
            $table->dropIndex('fuel_requests_fuel_source_status_index');
            $table->dropIndex('fuel_requests_status_created_at_index');
            $table->dropIndex('fuel_requests_po_expires_at_index');
            $table->dropUnique(['po_number']);
            $table->dropConstrainedForeignId('superseded_from_request_id');
            $table->dropConstrainedForeignId('cancelled_by');
            $table->dropConstrainedForeignId('po_issued_by');
            $table->dropColumn([
                'fuel_source',
                'authorized_station_code',
                'authorized_station_name',
                'po_number',
                'external_po_number',
                'po_issued_at',
                'po_expires_at',
                'cancelled_at',
                'cancellation_reason',
            ]);
        });

        Schema::dropIfExists('fuel_po_sequences');
    }
};
