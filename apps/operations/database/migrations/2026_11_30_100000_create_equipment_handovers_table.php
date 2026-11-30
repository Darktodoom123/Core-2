<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Durable custody table for equipment hot-seat handovers (survives cache eviction). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('equipment_handovers', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('dispatch_job_id')->constrained('dispatch_jobs')->cascadeOnDelete();
            $table->foreignId('outgoing_user_id')->constrained('users');
            $table->foreignId('relief_user_id')->nullable()->constrained('users');
            $table->string('asset_code')->index();
            $table->string('handover_token_hash', 64)->unique();
            $table->string('pin_hash', 64);
            $table->unsignedSmallInteger('wrong_pin_attempts')->default(0);
            $table->json('payload');
            $table->timestamp('expires_at')->index();
            $table->timestamp('claimed_at')->nullable();
            $table->foreignId('claimed_by')->nullable()->constrained('users');
            $table->timestamp('cancelled_at')->nullable();
            $table->timestamps();

            $table->index('dispatch_job_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('equipment_handovers');
    }
};
