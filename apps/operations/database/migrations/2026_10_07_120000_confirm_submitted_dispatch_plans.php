<?php

use App\Modules\Dispatch\Models\DispatchPlanVersion;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * V2 dispatch plans no longer wait for approval: submitting confirms them.
     * Plan versions left at `submitted` were only waiting for that approval, so
     * confirm them, retire their pending approval records, and audit each one.
     */
    public function up(): void
    {
        $subjectType = (new DispatchPlanVersion)->getMorphClass();

        DB::table('dispatch_plan_versions')
            ->where('status', 'submitted')
            ->orderBy('id')
            ->select(['id'])
            ->chunkById(200, function ($plans) use ($subjectType): void {
                foreach ($plans as $plan) {
                    DB::transaction(function () use ($plan, $subjectType): void {
                        $now = now();
                        $superseded = DB::table('dispatch_plan_approvals')
                            ->where('plan_version_id', $plan->id)
                            ->where('status', 'pending')
                            ->update(['status' => 'superseded', 'updated_at' => $now]);
                        DB::table('dispatch_plan_versions')
                            ->where('id', $plan->id)
                            ->where('status', 'submitted')
                            ->update(['status' => 'approved']);
                        DB::table('audit_events')->insert([
                            'actor_id' => null,
                            'subject_type' => $subjectType,
                            'subject_id' => (string) $plan->id,
                            'action' => 'dispatch.v2.plan.confirmed_on_retirement',
                            'before' => json_encode(['status' => 'submitted']),
                            'after' => json_encode(['status' => 'approved', 'superseded_pending_approvals' => $superseded]),
                            'reason' => 'Dispatch plan approval retired; submitted plans are confirmed.',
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
        // Confirmed plans are not returned to an approval queue that no longer exists.
    }
};
