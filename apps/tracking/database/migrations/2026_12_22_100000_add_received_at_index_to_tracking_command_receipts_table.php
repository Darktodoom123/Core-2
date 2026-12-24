<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tracking_command_receipts', function (Blueprint $table): void {
            $table->index('received_at');
        });
    }

    public function down(): void
    {
        Schema::table('tracking_command_receipts', function (Blueprint $table): void {
            $table->dropIndex(['received_at']);
        });
    }
};
