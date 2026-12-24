<?php

namespace App\Modules\Dispatch\Models;

use App\Modules\Dispatch\Enums\ApprovalStatus;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property string $kind
 * @property int $requested_by
 * @property int|null $decided_by
 * @property array<string, mixed>|null $requested_changes
 * @property ApprovalStatus $status
 * @property string|null $reason
 * @property Carbon|null $decided_at
 */
class ApprovalRequest extends Model
{
    protected $fillable = ['subject_type', 'subject_id', 'kind', 'requested_changes', 'status', 'requested_by', 'decided_by', 'reason', 'decided_at'];

    /**
     * Dispatch approval kinds that still wait for a decision. Saved assignments
     * (`assignment_override`) and activations (`dispatch_activation`) no longer
     * need approval; old rows of those kinds are kept for history only.
     *
     * @return list<string>
     */
    public static function pendingDispatchKindsFor(User $user): array
    {
        return $user->can(PermissionName::AssignmentsApprove->value) ? ['reassignment_override'] : [];
    }

    public static function closePendingForDispatch(int $dispatchJobId, User $actor, string $reason, ?RecordAuditEvent $audit = null): int
    {
        $pending = self::query()
            ->where('subject_type', (new DispatchJob)->getMorphClass())
            ->where('subject_id', $dispatchJobId)
            ->where('status', ApprovalStatus::Pending)
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        if ($pending->isEmpty()) {
            return 0;
        }

        $now = now();
        $recorder = $audit ?? app(RecordAuditEvent::class);

        foreach ($pending as $approval) {
            $before = ['status' => $approval->status->value];
            $approval->update([
                'status' => ApprovalStatus::Rejected,
                'decided_by' => $actor->id,
                'decided_at' => $now,
                'reason' => $reason,
            ]);
            $recorder->handle(
                $actor,
                $approval,
                'approval.auto_closed',
                $before,
                ['status' => ApprovalStatus::Rejected->value],
                $reason,
            );
        }

        return $pending->count();
    }

    protected function casts(): array
    {
        return ['requested_changes' => 'array', 'status' => ApprovalStatus::class, 'decided_at' => 'datetime'];
    }

    /** @return MorphTo<Model, $this> */
    public function subject(): MorphTo
    {
        return $this->morphTo();
    }

    /** @return BelongsTo<User, $this> */
    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    /** @return BelongsTo<User, $this> */
    public function decider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'decided_by');
    }
}
