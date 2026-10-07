<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('asset_documents', function (Blueprint $table): void {
            $table->softDeletes();
        });

        Schema::table('personnel_credentials', function (Blueprint $table): void {
            $table->softDeletes();
            $table->dropUnique(['kind', 'credential_number']);
        });

        // A removed credential keeps its number on record but must not block re-issuing it.
        DB::statement('create unique index personnel_credentials_live_number_unique on personnel_credentials (kind, credential_number) where deleted_at is null');
    }

    public function down(): void
    {
        DB::statement('drop index personnel_credentials_live_number_unique');

        Schema::table('personnel_credentials', function (Blueprint $table): void {
            $table->unique(['kind', 'credential_number']);
            $table->dropSoftDeletes();
        });

        Schema::table('asset_documents', function (Blueprint $table): void {
            $table->dropSoftDeletes();
        });
    }
};
