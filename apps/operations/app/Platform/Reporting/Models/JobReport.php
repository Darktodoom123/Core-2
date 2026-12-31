<?php

namespace App\Platform\Reporting\Models;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $dispatch_job_id
 * @property int $author_id
 * @property Carbon|null $started_at
 * @property Carbon|null $ended_at
 * @property Carbon|null $recorded_at When the saved version was recorded on the device
 * @property Carbon|null $submitted_at
 * @property string $work_summary
 * @property string|null $remarks
 * @property float|null $ending_meter_value
 * @property string|null $meter_type
 * @property float|null $latitude
 * @property float|null $longitude
 * @property string|null $signer_name
 * @property string|null $signer_role
 * @property Carbon|null $signed_at
 * @property DispatchJob $job
 * @property User|null $author
 */
class JobReport extends Model
{
    /** The moment a report belongs to in lists and exports by day: work start, else sent, else created. */
    public const WORK_DAY = 'COALESCE(job_reports.started_at, job_reports.submitted_at, job_reports.created_at)';

    protected $fillable = [
        'dispatch_job_id',
        'author_id',
        'started_at',
        'ended_at',
        'ending_meter_value',
        'meter_type',
        'latitude',
        'longitude',
        'work_summary',
        'remarks',
        'recorded_at',
        'submitted_at',
        'signer_name',
        'signer_role',
        'signed_at',
    ];

    protected function casts(): array
    {
        return [
            'started_at' => 'datetime',
            'ended_at' => 'datetime',
            'recorded_at' => 'datetime',
            'submitted_at' => 'datetime',
            'ending_meter_value' => 'float',
            'latitude' => 'float',
            'longitude' => 'float',
            'signed_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<DispatchJob, $this> */
    public function job(): BelongsTo
    {
        return $this->belongsTo(DispatchJob::class, 'dispatch_job_id');
    }

    /** @return BelongsTo<User, $this> */
    public function author(): BelongsTo
    {
        return $this->belongsTo(User::class, 'author_id');
    }

    /** @return MorphMany<Attachment, $this> */
    public function attachments(): MorphMany
    {
        return $this->morphMany(Attachment::class, 'owner');
    }

    /**
     * @param  Builder<JobReport>  $query
     * @return Builder<JobReport>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->can(PermissionName::ReportsViewAll->value) || $user->can(PermissionName::ReportsViewDispatch->value)) {
            return $query;
        }

        $canViewCrewReports = $user->can(PermissionName::ReportsViewOwn->value)
            || $user->can(PermissionName::DispatchUpdateOwnStatus->value);

        return $query->where(static function (Builder $visible) use ($user, $canViewCrewReports): void {
            $visible->where('author_id', $user->id);

            if ($canViewCrewReports) {
                $visible->orWhereHas('job.personnelAssignments', static function (Builder $assignment) use ($user): void {
                    $assignment->where(static function (Builder $open): void {
                        $open->whereNull('active_until')->orWhere('active_until', '>', now());
                    })
                        ->where('user_id', $user->id)
                        ->where(static function (Builder $statusQuery): void {
                            $statusQuery->whereNull('response_status')
                                ->orWhere('response_status', '!=', AssignmentResponse::Rejected->value);
                        });
                });
            }
        });
    }
}
