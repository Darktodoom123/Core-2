<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Queries;

use App\Modules\Assignment\Data\OperatorRosterFilters;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\OperatorDayState;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\ViewModels\IdentityWorkspaceViewModel;
use App\Shared\Support\LikePattern;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * The Operator roster on Assign for one day (FR-ASG-006). Readiness is decided
 * by `standing()`, which SQL cannot repeat, so everyone who matches is judged
 * and ordered before the page is cut: pages stay stable and counts are whole.
 *
 * @phpstan-import-type Readiness from OperatorDayState
 */
final class OperatorRosterQuery
{
    private const int PER_PAGE = 25;

    public function __construct(
        private readonly DispatchResourceEligibility $eligibility,
        private readonly OperatorCommitments $commitments,
    ) {}

    /** The roster shows where everyone is booked, so seeing only your own assignments is not enough. */
    public static function canView(User $viewer): bool
    {
        return $viewer->can(PermissionName::AssignmentsViewAll->value);
    }

    /**
     * @return array{
     *     data: list<array<string, mixed>>,
     *     meta: array{current_page: int, last_page: int, per_page: int, total: int, from: int|null, to: int|null, date: string, is_today: bool, search: string|null, state: string|null, roster_total: int},
     *     counts: array{all: int, ready: int, check: int, unavailable: int, blocked: int}
     * }
     */
    public function page(OperatorRosterFilters $filters): array
    {
        $operators = $this->operators($filters->search);
        $ids = array_values($operators->map(static fn (User $user): int => (int) $user->id)->all());
        $jobsNow = $filters->isToday() ? $this->commitments->now($ids) : [];
        $booked = $this->commitments->onDay($ids, $filters->day);
        $readiness = [];
        foreach ($operators as $operator) {
            $id = (int) $operator->id;
            $readiness[$id] = OperatorDayState::readiness(
                $this->eligibility->standing($operator, $filters->day),
                $jobsNow[$id] ?? null,
                $booked[$id]['has_overlap'] ?? false,
            );
        }

        $listed = $operators
            ->when($filters->state !== null, static fn (Collection $all): Collection => $all->filter(
                static fn (User $user): bool => $readiness[(int) $user->id]['state'] === $filters->state,
            ))
            ->sortBy(static fn (User $user): array => [
                array_search($readiness[(int) $user->id]['state'], OperatorRosterFilters::STATES, true), mb_strtolower($user->name), (int) $user->id,
            ])
            ->values();
        $lastPage = max(1, (int) ceil($listed->count() / self::PER_PAGE));
        $page = min($filters->page, $lastPage);
        $shown = $listed->forPage($page, self::PER_PAGE)->values();
        $rows = IdentityWorkspaceViewModel::rosterRows($shown, $readiness, $jobsNow, $filters->day);

        return [
            'data' => array_map(static fn (array $row): array => [
                ...$row, ...($booked[$row['id']] ?? ['commitments' => [], 'has_overlap' => false]),
            ], $rows),
            'meta' => [
                'current_page' => $page,
                'last_page' => $lastPage,
                'per_page' => self::PER_PAGE,
                'total' => $listed->count(),
                'from' => $shown->isEmpty() ? null : ($page - 1) * self::PER_PAGE + 1,
                'to' => $shown->isEmpty() ? null : ($page - 1) * self::PER_PAGE + $shown->count(),
                'date' => $filters->day->toDateString(),
                'is_today' => $filters->isToday(),
                // What this list answers, so the screen can drop a late answer for older filters.
                'search' => $filters->search,
                'state' => $filters->state,
                // Everyone, whatever is searched, so "3 of 22" can be said.
                'roster_total' => $filters->search === null
                    ? count($ids)
                    : User::query()->role(RoleName::CraneOperator->value)->count(),
            ],
            'counts' => $this->counts($readiness),
        ];
    }

    /** @return Collection<int, User> */
    private function operators(?string $search): Collection
    {
        return User::query()
            ->role(RoleName::CraneOperator->value)
            ->select(['id', 'name', 'is_active', 'suspended_at'])
            ->with([
                'roles:id,name',
                'personnelProfile:id,user_id,availability_status',
                'personnelCredentials:id,user_id,kind,credential_type,status,issued_at,expires_at,verified_at',
            ])
            ->when($search !== null, static function (Builder $query) use ($search): void {
                $name = LikePattern::contains((string) $search);
                // A slug such as `tower_crane` is shown, and so searched, as words.
                $certificate = LikePattern::contains(str_replace('_', ' ', (string) $search));
                $query->where(static fn (Builder $matching) => $matching
                    ->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$name])
                    ->when(trim((string) $search, ' _') !== '', static fn (Builder $either) => $either
                        ->orWhereHas('personnelCredentials', static fn (Builder $credential) => $credential
                            ->whereNotIn('status', ['revoked', 'superseded'])
                            ->whereRaw("REPLACE(LOWER(credential_type), '_', ' ') LIKE ? ESCAPE '!'", [$certificate]))));
            })
            ->get()
            ->toBase();
    }

    /**
     * @param  array<int, Readiness>  $readiness
     * @return array{all: int, ready: int, check: int, unavailable: int, blocked: int}
     */
    private function counts(array $readiness): array
    {
        $states = array_count_values(array_column($readiness, 'state'));

        return [
            'all' => count($readiness),
            'ready' => $states['ready'] ?? 0,
            'check' => $states['check'] ?? 0,
            'unavailable' => $states['unavailable'] ?? 0,
            'blocked' => $states['blocked'] ?? 0,
        ];
    }
}
