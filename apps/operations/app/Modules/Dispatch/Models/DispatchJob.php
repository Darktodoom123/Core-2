<?php

namespace App\Modules\Dispatch\Models;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchSourceType;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Planning\Models\ProjectShift;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Rental\Models\RentalHandoverEvidence;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Tracking\Models\LocationUpdate;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * @property int $id
 * @property DispatchPriority $priority
 * @property DispatchStatus $status
 * @property int $version
 * @property array<string, array<string, int>>|null $resource_requirements
 * @property string|null $source_type
 * @property int|null $source_id
 * @property string|null $site
 * @property string|null $site_notes
 * @property float|null $site_latitude
 * @property float|null $site_longitude
 * @property Carbon|null $scheduled_start
 * @property Carbon|null $scheduled_end
 * @property int|null $cancelled_by
 * @property string|null $cancellation_reason
 * @property CarbonImmutable|null $completed_at
 * @property CarbonImmutable|null $cancelled_at
 * @property CarbonImmutable|null $activated_at
 */
class DispatchJob extends Model
{
    use SoftDeletes;

    protected $fillable = ['service_request_id', 'source_type', 'source_id', 'source_reference', 'reference', 'client', 'title', 'site', 'site_notes', 'site_latitude', 'site_longitude', 'planned_crane_slots', 'scheduled_start', 'scheduled_end', 'priority', 'status', 'requirements', 'resource_requirements', 'created_by', 'activated_by', 'cancelled_by', 'cancellation_reason', 'version'];

    /**
     * Every status write goes through the model, so the finish time is set in
     * one place: stamped on entering a terminal state, cleared on reopening.
     */
    protected static function booted(): void
    {
        static::saving(function (DispatchJob $job): void {
            if (! $job->isDirty('status')) {
                return;
            }

            $status = $job->status;

            if ($status === DispatchStatus::Dispatched) {
                $job->activated_at = CarbonImmutable::now();
            } elseif ($status === DispatchStatus::Draft) {
                $job->activated_at = null;
            }

            $job->completed_at = $status === DispatchStatus::Completed
                ? ($job->completed_at ?? CarbonImmutable::now())
                : null;
            $job->cancelled_at = $status === DispatchStatus::Cancelled
                ? ($job->cancelled_at ?? CarbonImmutable::now())
                : null;
        });
    }

    protected function casts(): array
    {
        return [
            'site_latitude' => 'float',
            'site_longitude' => 'float',
            'planned_crane_slots' => 'array',
            'scheduled_start' => 'datetime',
            'scheduled_end' => 'datetime',
            'completed_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'activated_at' => 'datetime',
            'priority' => DispatchPriority::class,
            'status' => DispatchStatus::class,
            'requirements' => 'array',
            'resource_requirements' => 'array',
        ];
    }

    /**
     * Change status only along the DispatchStatus transition table
     * (Docs/srs/m1-dispatch.md §1.3). New jobs set their first status directly.
     *
     * @param  array<string, mixed>  $attributes  other columns written in the same update
     *
     * @throws ValidationException when the move is not allowed
     */
    public function transitionTo(DispatchStatus $next, array $attributes = []): void
    {
        if (! $this->status->canTransitionTo($next)) {
            throw ValidationException::withMessages([
                'status' => "This dispatch is {$this->status->label()} and cannot move to {$next->label()}. Refresh and review it again.",
            ]);
        }

        $this->update(['status' => $next, ...$attributes]);
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /** @return BelongsTo<ServiceRequest, $this> */
    public function serviceRequest(): BelongsTo
    {
        return $this->belongsTo(ServiceRequest::class);
    }

    /** @return MorphTo<Model, $this> */
    public function source(): MorphTo
    {
        return $this->morphTo(__FUNCTION__, 'source_type', 'source_id');
    }

    public function sourceType(): ?DispatchSourceType
    {
        return DispatchSourceType::tryFrom((string) $this->source_type);
    }

    /** @return HasOne<DispatchHandoff, $this> */
    public function canonicalHandoff(): HasOne
    {
        return $this->hasOne(DispatchHandoff::class, 'legacy_dispatch_job_id');
    }

    /** @return HasMany<DispatchExecutionAttempt, $this> */
    public function attempts(): HasMany
    {
        return $this->hasMany(DispatchExecutionAttempt::class, 'legacy_dispatch_job_id');
    }

    /** @return HasOne<DispatchExecutionAttempt, $this> */
    public function currentAttempt(): HasOne
    {
        return $this->hasOne(DispatchExecutionAttempt::class, 'legacy_dispatch_job_id')->latestOfMany('attempt_number');
    }

    /** @return HasOne<ProjectShift, $this> */
    public function projectShift(): HasOne
    {
        return $this->hasOne(ProjectShift::class, 'dispatch_job_id');
    }

    /** @return HasMany<DispatchPersonnelAssignment, $this> */
    public function personnelAssignments(): HasMany
    {
        return $this->hasMany(DispatchPersonnelAssignment::class);
    }

    /**
     * People who declined and were not replaced, newest first. They are not crew.
     *
     * @return HasMany<DispatchPersonnelAssignment, $this>
     */
    public function unreplacedDeclines(): HasMany
    {
        return $this->personnelAssignments()->unreplacedDecline()->orderByDesc('responded_at')->orderByDesc('id');
    }

    /**
     * Eager load for unreplacedDeclines: whoever may only see their own
     * assignments never receives a colleague's decline or its reason.
     *
     * @return array<string, Closure(Relation<*, *, *>): mixed>
     */
    public static function declinesVisibleTo(User $user): array
    {
        $canViewAll = $user->can(PermissionName::AssignmentsViewAll->value);

        return ['unreplacedDeclines' => static fn (Relation $declines) => $declines
            ->when(! $canViewAll, static fn ($own) => $own->where('user_id', $user->id))
            ->with('user:id,name')];
    }

    /** @return HasMany<DispatchAssetAssignment, $this> */
    public function assetAssignments(): HasMany
    {
        return $this->hasMany(DispatchAssetAssignment::class);
    }

    /** @return HasMany<ApprovalRequest, $this> */
    public function approvals(): HasMany
    {
        return $this->hasMany(ApprovalRequest::class, 'subject_id')->where('subject_type', $this->getMorphClass());
    }

    /**
     * The job's one completion record.
     *
     * @return HasOne<JobReport, $this>
     */
    public function report(): HasOne
    {
        return $this->hasOne(JobReport::class);
    }

    /** @return HasMany<DvirInspection, $this> */
    public function dvirInspections(): HasMany
    {
        return $this->hasMany(DvirInspection::class, 'dispatch_job_id');
    }

    /** @return HasMany<FuelRequest, $this> */
    public function fuelRequests(): HasMany
    {
        return $this->hasMany(FuelRequest::class, 'dispatch_job_id');
    }

    /** @return HasMany<LocationUpdate, $this> */
    public function locationUpdates(): HasMany
    {
        return $this->hasMany(LocationUpdate::class);
    }

    /** @return HasMany<RentalHandoverEvidence, $this> */
    public function rentalHandoverEvidences(): HasMany
    {
        return $this->hasMany(RentalHandoverEvidence::class);
    }

    /** @return HasMany<DispatchJobDelay, $this> */
    public function delays(): HasMany
    {
        return $this->hasMany(DispatchJobDelay::class, 'dispatch_job_id');
    }

    /** @return HasOne<DispatchJobDelay, $this> */
    public function latestDelay(): HasOne
    {
        return $this->hasOne(DispatchJobDelay::class, 'dispatch_job_id')->latestOfMany('reported_at');
    }

    /** @return HasOne<DispatchJobDelay, $this> */
    public function latestJobLevelDelay(): HasOne
    {
        return $this->hasOne(DispatchJobDelay::class, 'dispatch_job_id')
            ->whereNull('operational_asset_id')
            ->latestOfMany('reported_at');
    }

    /**
     * @param  Builder<DispatchJob>  $query
     * @return Builder<DispatchJob>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->can(PermissionName::DispatchViewAll->value)) {
            return $query;
        }

        return $query->whereIn('id', DispatchPersonnelAssignment::query()
            ->open()
            ->where('user_id', $user->id)
            ->select('dispatch_job_id'));
    }
}
