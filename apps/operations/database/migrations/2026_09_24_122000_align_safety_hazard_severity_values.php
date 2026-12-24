<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('site_hazard_tickets')) {
            return;
        }

        DB::table('site_hazard_tickets')->where('severity', 'minor')->update(['severity' => 'low']);
        DB::table('site_hazard_tickets')->where('severity', 'moderate')->update(['severity' => 'medium']);
        DB::table('site_hazard_tickets')->where('severity', 'imminent_danger')->update([
            'severity' => 'critical',
            'work_stoppage_issued' => false,
        ]);
    }

    public function down(): void
    {
        if (! Schema::hasTable('site_hazard_tickets')) {
            return;
        }

        DB::table('site_hazard_tickets')->where('severity', 'low')->update(['severity' => 'minor']);
        DB::table('site_hazard_tickets')->where('severity', 'medium')->update(['severity' => 'moderate']);
        DB::table('site_hazard_tickets')->where('severity', 'critical')->update(['severity' => 'imminent_danger']);
    }
};
