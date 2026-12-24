<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('command_logs', function (Blueprint $table): void {
            $table->index(['action_name', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::table('command_logs', function (Blueprint $table): void {
            $table->dropIndex(['action_name', 'created_at']);
        });
    }
};
