<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

/**
 * Lift load data and load-chart checks are out of scope (FR-CEQ-010, retired
 * 2026-11-02). No model, action, route or screen ever used this table.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('critical_lift_plans');
    }

    /**
     * Irreversible: the table never held product data.
     */
    public function down(): void
    {
        //
    }
};
