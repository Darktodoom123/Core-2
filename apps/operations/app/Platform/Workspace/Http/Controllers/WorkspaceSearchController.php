<?php

namespace App\Platform\Workspace\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Workspace\Queries\WorkspaceAssetsQuery;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class WorkspaceSearchController extends Controller
{
    private const int GROUP_LIMIT = 6;

    public function __invoke(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'q' => ['nullable', 'string', 'max:80'],
        ]);

        $term = trim((string) ($validated['q'] ?? ''));

        if (mb_strlen($term) < 2) {
            return response()->json([
                'dispatches' => [],
                'assets' => [],
                'people' => [],
            ]);
        }

        $user = $request->user();

        if (! $user instanceof User) {
            return response()->json([
                'dispatches' => [],
                'assets' => [],
                'people' => [],
            ]);
        }

        $pattern = '%'.str_replace(['!', '%', '_'], ['!!', '!%', '!_'], mb_strtolower($term)).'%';

        return response()->json([
            'dispatches' => $this->searchDispatches($user, $pattern),
            'assets' => $this->searchAssets($user, $pattern),
            'people' => $this->searchPeople($user, $pattern),
        ]);
    }

    /**
     * @return list<array{
     *     id: int,
     *     reference: string,
     *     title: string,
     *     client: string,
     *     site: string|null,
     *     status: array{value: string, label: string},
     *     url: string,
     * }>
     */
    private function searchDispatches(User $user, string $pattern): array
    {
        if (! $user->can(PermissionName::DispatchViewAll->value)) {
            return [];
        }

        return array_values(DispatchJob::query()
            ->where(function (Builder $query) use ($pattern): void {
                $query->whereRaw("LOWER(reference) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(title) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(site) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(client) LIKE ? ESCAPE '!'", [$pattern]);
            })
            ->orderByDesc('scheduled_start')
            ->orderByDesc('id')
            ->limit(self::GROUP_LIMIT)
            ->get(['id', 'reference', 'title', 'client', 'site', 'status'])
            ->map(static fn (DispatchJob $job): array => [
                'id' => (int) $job->getKey(),
                'reference' => $job->reference,
                'title' => $job->title,
                'client' => $job->client,
                'site' => $job->site,
                'status' => [
                    'value' => $job->status->value,
                    'label' => $job->status->label(),
                ],
                'url' => route('dispatch-jobs.show', $job, false),
            ])
            ->all());
    }

    /**
     * @return list<array{
     *     id: int,
     *     code: string,
     *     name: string,
     *     kind: string,
     *     subtype: string|null,
     *     scope: string,
     *     status: array{value: string, label: string},
     *     url: string,
     * }>
     */
    private function searchAssets(User $user, string $pattern): array
    {
        $allowedKinds = [];

        if ($user->can(PermissionName::FleetViewAll->value)) {
            $allowedKinds = [...$allowedKinds, ...WorkspaceAssetsQuery::SCOPE_KINDS['fleet']];
        }

        if ($user->can(PermissionName::EquipmentViewAll->value)) {
            $allowedKinds = [...$allowedKinds, ...WorkspaceAssetsQuery::SCOPE_KINDS['equipment']];
        }

        if ($allowedKinds === []) {
            return [];
        }

        return array_values(OperationalAsset::query()
            ->whereIn('kind', $allowedKinds)
            ->where(function (Builder $query) use ($pattern): void {
                $query->whereRaw("LOWER(code) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(kind) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(subtype) LIKE ? ESCAPE '!'", [$pattern]);
            })
            ->orderBy('code')
            ->orderBy('id')
            ->limit(self::GROUP_LIMIT)
            ->get(['id', 'code', 'name', 'kind', 'subtype', 'status'])
            ->map(static function (OperationalAsset $asset): array {
                $scope = in_array($asset->kind, WorkspaceAssetsQuery::SCOPE_KINDS['fleet'], true)
                    ? 'fleet'
                    : 'equipment';

                return [
                    'id' => (int) $asset->getKey(),
                    'code' => $asset->code,
                    'name' => $asset->name,
                    'kind' => $asset->kind,
                    'subtype' => $asset->subtype,
                    'scope' => $scope,
                    'status' => [
                        'value' => $asset->status->value,
                        'label' => $asset->status->label(),
                    ],
                    'url' => '/operations?view=assets&asset_scope='.$scope.'&asset_search='.urlencode($asset->code),
                ];
            })
            ->all());
    }

    /**
     * @return list<array{
     *     id: int,
     *     name: string,
     *     role_label: string,
     *     url: string,
     * }>
     */
    private function searchPeople(User $user, string $pattern): array
    {
        $canUsersManage = $user->can(PermissionName::UsersManage->value);
        $canAssign = $user->can(PermissionName::AssignmentsCreate->value);

        if (! $canUsersManage && ! $canAssign) {
            return [];
        }

        $peopleBaseUrl = $canUsersManage ? '/operations?view=users&user_search=' : '/operations?view=assign&operator_search=';

        return array_values(User::query()
            ->select(['id', 'name'])
            ->with('roles:id,name')
            ->when(! $canUsersManage, static function (Builder $query): void {
                $query->where('is_active', true)
                    ->whereNull('suspended_at')
                    ->whereHas('roles', static fn (Builder $roles) => $roles->where('name', RoleName::CraneOperator->value));
            })
            ->where(function (Builder $query) use ($pattern): void {
                $query->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(email) LIKE ? ESCAPE '!'", [$pattern])
                    ->orWhereRaw("LOWER(username) LIKE ? ESCAPE '!'", [$pattern]);
            })
            ->orderBy('name')
            ->orderBy('id')
            ->limit(self::GROUP_LIMIT)
            ->get()
            ->map(static fn (User $person): array => [
                'id' => (int) $person->getKey(),
                'name' => $person->name,
                'role_label' => $person->operationalRole()?->label() ?? 'Staff',
                'url' => $peopleBaseUrl.urlencode($person->name),
            ])
            ->all());
    }
}
