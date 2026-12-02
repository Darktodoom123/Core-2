<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->decimal('variance_percentage', 10, 2)->nullable()->change();
            $table->decimal('effective_burn_rate', 10, 4)->nullable()->change();
        });

        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->unique('fuel_request_id', 'fuel_logs_fuel_request_id_unique');
        });
    }

    public function down(): void
    {
        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->dropUnique('fuel_logs_fuel_request_id_unique');
        });

        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->decimal('variance_percentage', 6, 2)->nullable()->change();
            $table->decimal('effective_burn_rate', 8, 2)->nullable()->change();
        });
    }
};
