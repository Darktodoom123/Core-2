<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('latest_locations', function (Blueprint $table): void {
            $table->unique('operational_asset_id');
        });
    }

    public function down(): void
    {
        Schema::table('latest_locations', function (Blueprint $table): void {
            $table->dropUnique(['operational_asset_id']);
        });
    }
};
