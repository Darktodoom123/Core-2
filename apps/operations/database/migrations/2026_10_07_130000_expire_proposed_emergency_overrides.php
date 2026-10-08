<?php

use App\Modules\Dispatch\Models\DispatchEmergencyOverride;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * An emergency override is now granted in one call, so nothing can decide
     * an override still waiting at `proposed`. Expire those (they last 24 hours
     * at most) and audit each one; the manager grants a new one if still needed.
     */
    public function up(): void
    {
        $subjectType = (new DispatchEmergencyOverride)->getMorphClass();

        DB::table('dispatch_emergency_overrides')
            ->where('status', 'proposed')
            ->orderBy('id')
            ->select(['id'])
            ->chunkById(200, function ($overrides) use ($subjectType): void {
                foreach ($overrides as $override) {
                    DB::transaction(function () use ($override, $subjectType): void {
                        $now = now();
                        $expired = DB::table('dispatch_emergency_overrides')
                            ->where('id', $override->id)
                            ->where('status', 'proposed')
                            ->update(['status' => 'expired', 'updated_at' => $now]);
                        if ($expired === 0) {
                            return;
                        }

                        DB::table('audit_events')->insert([
                            'actor_id' => null,
                            'subject_type' => $subjectType,
                            'subject_id' => (string) $override->id,
                            'action' => 'dispatch.v2.emergency_override.expired_on_retirement',
                            'before' => json_encode(['status' => 'proposed']),
                            'after' => json_encode(['status' => 'expired']),
                            'reason' => 'Emergency override approval retired; overrides are now granted in one call.',
                            'occurred_at' => $now,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    });
                }
            });
    }

    public function down(): void
    {
        // Expired overrides are not returned to a decision step that no longer exists.
    }
};
