<?php

namespace App\Modules\Dispatch\Planning\Models;

use App\Modules\Dispatch\Planning\Enums\ProjectPlanStatus;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * @property int $id
 * @property int $version
 * @property int|null $approved_version
 * @property int $created_by
 * @property int|null $submitted_by
 * @property int|null $approved_by
 * @property Carbon|null $approved_at
 * @property string $name
 * @property string $source_reference
 * @property string $client
 * @property string $site
 * @property string $status
 * @property Collection<int, ProjectPhase> $phases
 */
class ProjectPlan extends Model
{
    protected $table = 'dispatch_project_plans';

    /** @var list<string> */
    protected $fillable = [
        'source_reference',
        'name',
        'client',
        'site',
        'status',
        'version',
        'approved_version',
        'created_by',
        'submitted_by',
        'approved_by',
        'approved_at',
        'decision_reason',
    ];

    protected function casts(): array
    {
        return [
            'version' => 'integer',
            'approved_version' => 'integer',
            'approved_at' => 'datetime',
        ];
    }

    public function statusEnum(): ProjectPlanStatus
    {
        return ProjectPlanStatus::from((string) $this->status);
    }

    /** @return HasMany<ProjectPhase, $this> */
    public function phases(): HasMany
    {
        return $this->hasMany(ProjectPhase::class)->orderBy('starts_at')->orderBy('id');
    }
}
