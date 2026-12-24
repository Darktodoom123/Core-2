<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->foreignId('anomaly_reviewed_by')
                ->nullable()
                ->after('anomaly_reason')
                ->constrained('users')
                ->nullOnDelete();
            $table->timestamp('anomaly_reviewed_at')
                ->nullable()
                ->after('anomaly_reviewed_by');
            $table->text('anomaly_review_note')
                ->nullable()
                ->after('anomaly_reviewed_at');
        });
    }

    public function down(): void
    {
        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('anomaly_reviewed_by');
            $table->dropColumn([
                'anomaly_reviewed_at',
                'anomaly_review_note',
            ]);
        });
    }
};
