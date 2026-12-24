<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

/**
 * Unused safety governance tables dropped per open-issues B14 (decided 2026-12-06).
 * No model, action, route, or screen ever used `site_hazard_tickets` or `toolbox_meetings`.
 * `work_stoppage_notices` is intentionally retained for potential future DOLE work-stoppage workflows.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('site_hazard_tickets');
        Schema::dropIfExists('toolbox_meetings');
    }

    /**
     * Irreversible: neither table ever held product data.
     */
    public function down(): void
    {
        //
    }
};
