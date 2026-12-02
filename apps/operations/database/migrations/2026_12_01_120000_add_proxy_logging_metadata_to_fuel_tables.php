<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->boolean('is_proxy_recorded')->default(false)->after('recorded_by');
            $table->text('proxy_reason')->nullable()->after('is_proxy_recorded');
        });

        Schema::table('fuel_requests', function (Blueprint $table): void {
            $table->foreignId('submitted_by')->nullable()->after('requester_id')->constrained('users')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('fuel_requests', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('submitted_by');
        });

        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->dropColumn(['is_proxy_recorded', 'proxy_reason']);
        });
    }
};
