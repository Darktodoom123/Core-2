<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Support;

use App\Modules\Assignment\Http\Requests\ListDispatchCandidatesRequest;
use App\Modules\Dispatch\Models\DispatchJob;

/**
 * Which crew a job still needs: its plan by role, or without one the roles of
 * people who declined and were not replaced (the same rule the picker shows).
 */
final readonly class CrewNeed
{
    /** @param  array<string, int>  $byRole  only roles that are short */
    private function __construct(public array $byRole, public bool $hasPlan, public bool $isShort) {}

    /** Reads the loaded `personnelAssignments` and `unreplacedDeclines`. */
    public static function of(DispatchJob $job): self
    {
        $planned = $job->resource_requirements['personnel'] ?? [];
        $roles = array_reverse(ListDispatchCandidatesRequest::personnelTypes());
        $hasPlan = array_filter($roles, static fn (string $role): bool => (int) ($planned[$role] ?? 0) > 0) !== [];
        $crew = $job->personnelAssignments->whereNull('active_until');
        $byRole = [];
        foreach ($roles as $role) {
            $short = $hasPlan
                ? (int) ($planned[$role] ?? 0) - $crew->where('assignment_type', $role)->count()
                : $job->unreplacedDeclines->where('assignment_type', $role)->count();
            if ($short > 0) {
                $byRole[$role] = $short;
            }
        }

        return new self($byRole, $hasPlan, $byRole !== [] || $crew->isEmpty());
    }

    /** A plan is recorded and nobody more of this role is needed. */
    public function isFilled(string $role): bool
    {
        return $this->hasPlan && ! isset($this->byRole[$role]);
    }

    /** "1 crane operator and 2 drivers", or "Crew" when no role is recorded. */
    public function words(): string
    {
        $parts = [];
        foreach ($this->byRole as $role => $count) {
            $parts[] = $count.' '.self::roleWord($role).($count === 1 ? '' : 's');
        }

        return $parts === [] ? 'Crew' : implode(' and ', $parts);
    }

    public static function roleWord(string $role): string
    {
        return $role === 'driver' ? 'driver' : 'crane operator';
    }
}
