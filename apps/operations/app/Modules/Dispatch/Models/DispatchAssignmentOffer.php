<?php

namespace App\Modules\Dispatch\Models;

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchAssignmentOfferStatus;
use App\Platform\Identity\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * @property int $id
 * @property int $attempt_id
 * @property int $plan_version_id
 * @property string $workspace_key
 * @property int $user_id
 * @property int|null $legacy_assignment_id
 * @property string $assignment_type
 * @property bool $is_mandatory
 * @property DispatchAssignmentOfferStatus $status
 * @property Carbon|null $offered_at
 * @property Carbon|null $response_deadline
 * @property Carbon|null $responded_at
 * @property string|null $response_reason
 * @property Carbon|null $accepted_at
 * @property Carbon|null $rejected_at
 * @property Carbon|null $withdrawn_at
 * @property Carbon|null $expired_at
 * @property int|null $created_by
 * @property int|null $approved_by
 * @property string|null $legacy_response_status
 * @property string|null $compatibility_state
 * @property Carbon|null $ended_at
 * @property int|null $ended_by
 * @property string|null $ended_reason
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class DispatchAssignmentOffer extends Model
{
    protected $fillable = [
        'attempt_id', 'plan_version_id', 'workspace_key', 'user_id', 'legacy_assignment_id', 'assignment_type',
        'is_mandatory', 'status', 'offered_at', 'response_deadline', 'responded_at', 'response_reason',
        'accepted_at', 'rejected_at', 'withdrawn_at', 'expired_at', 'created_by', 'approved_by',
        'legacy_response_status', 'compatibility_state', 'ended_at', 'ended_by', 'ended_reason',
    ];

    protected function casts(): array
    {
        return [
            'is_mandatory' => 'boolean',
            'status' => DispatchAssignmentOfferStatus::class,
            'offered_at' => 'datetime',
            'response_deadline' => 'datetime',
            'responded_at' => 'datetime',
            'accepted_at' => 'datetime',
            'rejected_at' => 'datetime',
            'withdrawn_at' => 'datetime',
            'expired_at' => 'datetime',
            'ended_at' => 'datetime',
        ];
    }

    /**
     * Change status only along DispatchAssignmentOfferStatus::allowedTransitions().
     *
     * @param  array<string, mixed>  $attributes  other columns written in the same update
     *
     * @throws ValidationException when the move is not allowed
     */
    public function transitionTo(DispatchAssignmentOfferStatus $next, array $attributes = []): void
    {
        if (! $this->status->canTransitionTo($next)) {
            throw ValidationException::withMessages([
                'status' => "This assignment offer is {$this->status->value} and cannot become {$next->value}. Refresh and review it again.",
            ]);
        }

        $this->update(['status' => $next, ...$attributes]);
    }

    /**
     * Take this person off the crew: an accepted offer ends, one not yet
     * accepted is withdrawn. Closed offers are left as they are.
     */
    public function release(int $actorId, string $reason, CarbonInterface $at): void
    {
        if ($this->status->terminal()) {
            return;
        }

        $closing = ['ended_at' => $at, 'ended_by' => $actorId, 'ended_reason' => $reason];

        if ($this->status === DispatchAssignmentOfferStatus::Accepted) {
            $this->transitionTo(DispatchAssignmentOfferStatus::Ended, $closing);

            return;
        }

        $this->transitionTo(DispatchAssignmentOfferStatus::Withdrawn, [
            ...$closing,
            'withdrawn_at' => $at,
            'response_reason' => $reason,
        ]);
    }

    /** @return BelongsTo<DispatchExecutionAttempt, $this> */
    public function attempt(): BelongsTo
    {
        return $this->belongsTo(DispatchExecutionAttempt::class, 'attempt_id');
    }

    /** @return BelongsTo<DispatchPlanVersion, $this> */
    public function planVersion(): BelongsTo
    {
        return $this->belongsTo(DispatchPlanVersion::class, 'plan_version_id');
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /** @return BelongsTo<DispatchPersonnelAssignment, $this> */
    public function legacyAssignment(): BelongsTo
    {
        return $this->belongsTo(DispatchPersonnelAssignment::class, 'legacy_assignment_id');
    }
}
