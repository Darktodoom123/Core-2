<?php

namespace App\Platform\Workspace\Queries;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Pagination\LengthAwarePaginator;

final class WorkspaceArchivedJobsQuery
{
    /**
     * @param  array{
     *     search?: string|null,
     *     page?: int|null,
     *     per_page?: int|null,
     * }  $filters
     * @return LengthAwarePaginator<int, DispatchJob>
     */
    public function paginate(User $user, array $filters = []): LengthAwarePaginator
    {
        if (
            ! $user->can(PermissionName::ArchiveManage->value)
            && ! $user->can(PermissionName::DispatchViewAll->value)
        ) {
            /** @var LengthAwarePaginator<int, DispatchJob> $emptyPaginator */
            $emptyPaginator = new LengthAwarePaginator([], 0, 25, 1, ['path' => request()->url()]);

            return $emptyPaginator;
        }

        $query = DispatchJob::onlyTrashed()->visibleTo($user);

        $search = trim((string) ($filters['search'] ?? ''));
        if ($search !== '') {
            $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($search)).'%';
            $query->where(function (Builder $q) use ($pattern, $search): void {
                $q->whereRaw("LOWER(reference) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(client) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(title) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(COALESCE(cancellation_reason, '')) LIKE ? ESCAPE '!'", [$pattern]);

                if (ctype_digit($search)) {
                    $q->orWhere('id', (int) $search);
                }
            });
        }

        $perPage = max(1, min(100, (int) ($filters['per_page'] ?? 25)));
        $pageNumber = max(1, (int) ($filters['page'] ?? 1));

        /** @var LengthAwarePaginator<int, DispatchJob> $paginator */
        $paginator = $query
            ->with([
                'personnelAssignments.user:id,name',
                'assetAssignments.asset:id,code,name',
            ])
            ->latest('deleted_at')
            ->orderByDesc('id')
            ->paginate($perPage, ['*'], 'archive_page', $pageNumber);

        return $paginator;
    }

    public function count(User $user): int
    {
        if (
            ! $user->can(PermissionName::ArchiveManage->value)
            && ! $user->can(PermissionName::DispatchViewAll->value)
        ) {
            return 0;
        }

        return DispatchJob::onlyTrashed()->visibleTo($user)->count();
    }
}
