<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('operational_assets', function (Blueprint $table): void {
            $table->string('serial_number', 64)->nullable()->unique()->after('registration_number');
            $table->date('purchase_date')->nullable()->after('serial_number');
        });
    }

    public function down(): void
    {
        Schema::table('operational_assets', function (Blueprint $table): void {
            $table->dropUnique(['serial_number']);
            $table->dropColumn(['serial_number', 'purchase_date']);
        });
    }
};
