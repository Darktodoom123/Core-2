<?php

use App\Modules\Dispatch\Planning\Models\ProjectShift;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Locked-shift crew changes now apply at once, so nothing can decide a
     * change still waiting at `pending_roster`. Clear each one and audit the
     * dropped roster, requester and reason so nothing is lost silently; the
     * manager re-enters any change still wanted.
     */
    public function up(): void
    {
        $subjectType = (new ProjectShift)->getMorphClass();

        DB::table('dispatch_project_shifts')
            ->whereNotNull('pending_roster')
            ->orderBy('id')
            ->select(['id'])
            ->chunkById(200, function ($shifts) use ($subjectType): void {
                foreach ($shifts as $row) {
                    DB::transaction(function () use ($row, $subjectType): void {
                        $shift = DB::table('dispatch_project_shifts')->where('id', $row->id)->lockForUpdate()->first();
                        if ($shift === null || $shift->pending_roster === null) {
                            return;
                        }

                        $now = now();
                        DB::table('dispatch_project_shifts')->where('id', $shift->id)->update([
                            'pending_roster' => null,
                            'requested_by' => null,
                            'version' => (int) $shift->version + 1,
                            'updated_at' => $now,
                        ]);
                        DB::table('audit_events')->insert([
                            'actor_id' => null,
                            'subject_type' => $subjectType,
                            'subject_id' => (string) $shift->id,
                            'action' => 'project_shift.pending_change_cleared_on_retirement',
                            'before' => json_encode([
                                'pending_roster' => json_decode((string) $shift->pending_roster, true),
                                'requested_by' => $shift->requested_by === null ? null : (int) $shift->requested_by,
                                'reason' => $shift->reason,
                            ]),
                            'after' => json_encode(['pending_roster' => null]),
                            'reason' => 'Crew change approval retired; re-enter the change if it is still needed.',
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
        // Cleared changes are kept in the audit trail, not returned to a decision step that no longer exists.
    }
};
