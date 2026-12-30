<?php

declare(strict_types=1);

namespace App\Modules\Dispatch\Support;

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * Who and what was put on a job, accepted, declined or taken off it, told from the
 * assignment rows themselves (FR-DSP-022). Newest first.
 *
 * @phpstan-type Entry array{id: string, kind: 'crew'|'unit', title: string, detail: string|null, recorded_at: string|null}
 */
final class DispatchAssignmentActivity
{
    /** Assignments closed together with the job end within this many seconds of it. */
    private const int CLOSING_SECONDS = 5;

    /** The earliest an assignment can have ended and still count as lasting to the job's end. */
    public static function closedWithTheJobFrom(CarbonInterface $jobClosedAt): CarbonInterface
    {
        return $jobClosedAt->copy()->subSeconds(self::CLOSING_SECONDS);
    }

    public function __construct(private readonly DispatchResourceEligibility $eligibility) {}

    /**
     * Someone who may not see all assignments gets their own rows, and nobody else's name.
     *
     * @return list<Entry>
     */
    public function for(DispatchJob $job, User $viewer): array
    {
        $canViewAll = $viewer->can(PermissionName::AssignmentsViewAll->value);
        $crew = DispatchPersonnelAssignment::query()
            ->where('dispatch_job_id', $job->id)
            ->when(! $canViewAll, static fn ($own) => $own->where('user_id', $viewer->id))
            ->with('user:id,name')
            ->orderBy('id')
            ->get();
        /** @var Collection<int, DispatchAssetAssignment> $units */
        $units = $canViewAll
            ? DispatchAssetAssignment::query()->where('dispatch_job_id', $job->id)
                ->with(['asset' => static fn ($asset) => $asset->withTrashed()->select(['id', 'code'])])
                ->orderBy('id')
                ->get()
            : collect();
        $actors = $canViewAll
            ? User::query()->whereKey([...$crew->pluck('assigned_by'), ...$units->pluck('assigned_by')])->pluck('name', 'id')->all()
            : [];

        $entries = [];

        foreach ($crew as $row) {
            array_push($entries, ...$this->crewEntries($row, $job, $actors));
        }

        foreach ($units as $row) {
            array_push($entries, ...$this->unitEntries($row, $job, $actors));
        }

        usort($entries, static fn (array $a, array $b): int => $b['recorded_at'] <=> $a['recorded_at']);

        return $entries;
    }

    /**
     * @param  array<int, string>  $actors
     * @return list<Entry>
     */
    private function crewEntries(DispatchPersonnelAssignment $row, DispatchJob $job, array $actors): array
    {
        $person = $row->user;
        $name = $person instanceof User ? $person->name : 'A removed user';
        $role = mb_strtolower($this->eligibility->personnelAssignmentLabel($row->assignment_type));
        $entries = [$this->entry('crew', "assigned-{$row->id}", "{$name} assigned as {$role}", $row->created_at, $this->by($row->assigned_by, $actors))];

        if ($row->response_status === AssignmentResponse::Accepted && $row->responded_at !== null) {
            $entries[] = $this->entry('crew', "accepted-{$row->id}", "{$name} accepted", $row->responded_at);
        }

        if ($row->response_status === AssignmentResponse::Rejected) {
            $reason = trim((string) $row->response_reason);
            $entries[] = $this->entry('crew', "declined-{$row->id}", $reason === '' ? "{$name} declined" : "{$name} declined: {$reason}", $row->responded_at);
        } elseif ($this->wasTakenOff($row->active_until, $job)) {
            $entries[] = $this->entry('crew', "ended-{$row->id}", "{$name} taken off the job", $row->active_until);
        }

        return $entries;
    }

    /**
     * @param  array<int, string>  $actors
     * @return list<Entry>
     */
    private function unitEntries(DispatchAssetAssignment $row, DispatchJob $job, array $actors): array
    {
        $unit = $row->getRelation('asset');
        $code = $unit instanceof OperationalAsset ? $unit->code : 'A removed unit';
        $type = mb_strtolower($this->eligibility->assetAssignmentLabel($row->assignment_type));
        $entries = [$this->entry('unit', "assigned-{$row->id}", "{$code} assigned as {$type}", $row->created_at, $this->by($row->assigned_by, $actors))];

        if ($this->wasTakenOff($row->active_until, $job)) {
            $entries[] = $this->entry('unit', "ended-{$row->id}", "{$code} taken off the job", $row->active_until);
        }

        return $entries;
    }

    /** Finishing or cancelling a job closes its open assignments too; that is not a crew change. */
    private function wasTakenOff(?CarbonInterface $endedAt, DispatchJob $job): bool
    {
        if ($endedAt === null || $endedAt->isFuture()) {
            return false;
        }

        $closedAt = $job->completed_at ?? $job->cancelled_at;

        return $closedAt === null || $endedAt->lessThan(self::closedWithTheJobFrom($closedAt));
    }

    /** @param array<int, string> $actors */
    private function by(mixed $actorId, array $actors): ?string
    {
        $name = $actors[(int) $actorId] ?? null;

        return $name === null ? null : "By {$name}";
    }

    /**
     * @param  'crew'|'unit'  $kind
     * @return Entry
     */
    private function entry(string $kind, string $key, string $title, ?CarbonInterface $at, ?string $detail = null): array
    {
        return ['id' => "{$kind}-{$key}", 'kind' => $kind, 'title' => $title, 'detail' => $detail, 'recorded_at' => $at?->toIso8601String()];
    }
}
