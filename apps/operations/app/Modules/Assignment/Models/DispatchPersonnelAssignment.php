<?php

namespace App\Modules\Assignment\Models;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Carbon;

/**
 * @property AssignmentResponse $response_status
 * @property Carbon|null $responded_at
 * @property string|null $response_reason
 * @property Carbon|null $active_from
 * @property Carbon|null $active_until
 * @property DispatchJob $job
 */
class DispatchPersonnelAssignment extends Model
{
    protected $fillable = [
        'dispatch_job_id',
        'user_id',
        'assignment_type',
        'response_status',
        'responded_at',
        'response_reason',
        'assigned_by',
        'approved_by',
        'active_from',
        'active_until',
    ];

    protected function casts(): array
    {
        return [
            'response_status' => AssignmentResponse::class,
            'responded_at' => 'datetime',
            'active_from' => 'datetime',
            'active_until' => 'datetime',
        ];
    }

    /** @return BelongsTo<DispatchJob, $this> */
    public function job(): BelongsTo
    {
        return $this->belongsTo(DispatchJob::class, 'dispatch_job_id');
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * @param  Builder<DispatchPersonnelAssignment>  $query
     * @return Builder<DispatchPersonnelAssignment>
     */
    public function scopeActive(Builder $query): Builder
    {
        $now = now();

        return $query->open()
            ->where(function (Builder $query) use ($now): void {
                $query->whereNull('active_from')->orWhere('active_from', '<=', $now);
            });
    }

    /**
     * Scope assignments that have not been ended.
     *
     * @param  Builder<DispatchPersonnelAssignment>  $query
     * @return Builder<DispatchPersonnelAssignment>
     */
    public function scopeOpen(Builder $query): Builder
    {
        return $query->where(function (Builder $query): void {
            $query->whereNull('active_until')->orWhere('active_until', '>', now());
        });
    }

    /**
     * Declines nobody has filled since (BR-ASG-022). Each person assigned to
     * the same type at or after a response fills one gap, the oldest first; a
     * decline counts as open once there are more declines than people to fill
     * them since some earlier (or its own) response.
     *
     * @param  Builder<DispatchPersonnelAssignment>  $query
     * @return Builder<DispatchPersonnelAssignment>
     */
    public function scopeUnreplacedDecline(Builder $query): Builder
    {
        return $query
            ->where($query->qualifyColumn('response_status'), AssignmentResponse::Rejected->value)
            ->whereExists(function (QueryBuilder $earlier) use ($query): void {
                $this->sameSlot($earlier, 'earlier', $query)
                    ->selectRaw('1')
                    ->where('earlier.response_status', AssignmentResponse::Rejected->value)
                    ->whereColumn('earlier.responded_at', '<=', $query->qualifyColumn('responded_at'))
                    ->where(
                        fn (QueryBuilder $declines) => $this->sameSlot($declines, 'declined', $query)
                            ->selectRaw('count(*)')
                            ->where('declined.response_status', AssignmentResponse::Rejected->value)
                            ->whereColumn('declined.responded_at', '>=', 'earlier.responded_at')
                            ->whereColumn('declined.responded_at', '<=', $query->qualifyColumn('responded_at')),
                        '>',
                        fn (QueryBuilder $fills) => $this->sameSlot($fills, 'filled', $query)
                            ->selectRaw('count(*)')
                            ->whereColumn('filled.created_at', '>=', 'earlier.responded_at')
                            ->where(static fn (QueryBuilder $kept) => $kept
                                ->where('filled.response_status', AssignmentResponse::Rejected->value)
                                ->orWhereNull('filled.active_until')),
                    );
            });
    }

    /**
     * Assignments of the same type on the same job as the outer query's row.
     *
     * @param  Builder<DispatchPersonnelAssignment>  $outer
     */
    private function sameSlot(QueryBuilder $query, string $alias, Builder $outer): QueryBuilder
    {
        return $query->from("dispatch_personnel_assignments as {$alias}")
            ->whereColumn("{$alias}.dispatch_job_id", $outer->qualifyColumn('dispatch_job_id'))
            ->whereColumn("{$alias}.assignment_type", $outer->qualifyColumn('assignment_type'));
    }
}
