<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Assignment\Support\CrewNeed;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Http\Request;

/**
 * The person "Assign to a job" sends to the picker, checked again (FR-ASG-007).
 * It never writes: the manager saves through the ordinary assignment action.
 */
final class PersonnelPrefill
{
    public function __construct(private readonly PersonnelCandidateQuery $candidates) {}

    /**
     * @param  DispatchJob  $job  with its open crew and unreplaced declines loaded
     * @return array{person: array<string, mixed>|null, notice: string|null}|null
     */
    public function for(DispatchJob $job, Request $request, bool $canAssign): ?array
    {
        $userId = $request->query('personnel');
        $viewer = $request->user();
        if (! is_string($userId) || preg_match('/^[1-9]\d{0,17}$/', $userId) !== 1
            || ! $viewer instanceof User || ! $viewer->can(PermissionName::AssignmentsViewAll->value)) {
            return null;
        }
        if (! $canAssign) {
            return $this->notTicked($job->status->isPostActivation()
                ? 'Crew cannot be added to this dispatch now. Use Reassign to change it.'
                : 'Crew cannot be added to this dispatch now.');
        }

        $type = $request->query('assignment_type');
        $person = $this->candidates->person(
            $job,
            (int) $userId,
            is_string($type) && in_array($type, ListDispatchCandidatesRequest::personnelTypes(), true) ? $type : null,
            $viewer,
        );

        return match (true) {
            $person === null => $this->notTicked('That person cannot be assigned to a dispatch.'),
            $person['already_assigned'] => $this->notTicked("{$person['name']} is already on this dispatch."),
            ! $person['eligible'] => $this->notTicked("{$person['name']} was not ticked. {$person['reasons'][0]}"),
            CrewNeed::of($job)->isFilled($person['assignment_type']) => $this->notTicked(
                "{$person['name']} was not ticked. This dispatch already has every ".CrewNeed::roleWord($person['assignment_type']).' it needs.',
            ),
            default => ['person' => $person, 'notice' => null],
        };
    }

    /** @return array{person: null, notice: string} */
    private function notTicked(string $notice): array
    {
        return ['person' => null, 'notice' => $notice];
    }
}
