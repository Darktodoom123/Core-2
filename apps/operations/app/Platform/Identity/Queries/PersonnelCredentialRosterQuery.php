<?php

declare(strict_types=1);

namespace App\Platform\Identity\Queries;

use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\ViewModels\IdentityWorkspaceViewModel;
use Illuminate\Database\Eloquent\Collection;

/**
 * The Personnel credentials table: one row per credential, and one for a person
 * with none. Rows are built over the whole directory so search, status, counts
 * and pages agree, using the model's own validity rule.
 */
final class PersonnelCredentialRosterQuery
{
    public const PER_PAGE = 25;

    public const STATUSES = ['all', 'needs_attention', 'expiring_soon', 'valid'];

    /** Table order: expired, missing, revoked, then current by urgency. */
    private const RANKS = ['expired' => 0, 'missing' => 1, 'revoked' => 2, 'expiring_soon' => 3, 'valid' => 4, 'no_expiration' => 5, 'superseded' => 6];

    /** @return array<string, mixed> */
    public function get(string $search, string $status, int $page): array
    {
        $users = User::query()
            ->with(['roles:id,name', 'personnelProfile', 'personnelCredentials'])
            ->orderBy('name')
            ->orderBy('id')
            ->get();
        $rows = $this->rows($users);
        $searched = $this->matching($rows, $search);
        $shown = $status === 'all'
            ? $searched
            : array_values(array_filter($searched, fn (array $row): bool => $this->statusGroup($row['validity']) === $status));
        $total = count($shown);
        $lastPage = max(1, (int) ceil($total / self::PER_PAGE));
        $page = min($page, $lastPage);
        $slice = array_slice($shown, ($page - 1) * self::PER_PAGE, self::PER_PAGE);

        return [
            'data' => $this->present($slice),
            'meta' => [
                'current_page' => $page,
                'last_page' => $lastPage,
                'per_page' => self::PER_PAGE,
                'total' => $total,
                'from' => $slice === [] ? null : ($page - 1) * self::PER_PAGE + 1,
                'to' => $slice === [] ? null : ($page - 1) * self::PER_PAGE + count($slice),
            ],
            'counts' => $this->counts($searched),
            'overview' => $this->overview($users, $rows),
            'people' => $users->map(static fn (User $user): array => [
                'id' => (int) $user->getKey(),
                'name' => $user->name,
                'role_label' => $user->operationalRole()?->label(),
            ])->values()->all(),
        ];
    }

    /**
     * @param  Collection<int, User>  $users
     * @return list<array{user: User, credential: PersonnelCredential|null, validity: string}>
     */
    private function rows(Collection $users): array
    {
        $rows = [];
        foreach ($users as $user) {
            if ($user->personnelCredentials->isEmpty()) {
                $rows[] = ['user' => $user, 'credential' => null, 'validity' => 'missing'];
            }

            foreach ($user->personnelCredentials as $credential) {
                $rows[] = ['user' => $user, 'credential' => $credential, 'validity' => $credential->validityStatus()];
            }
        }

        // Stable, so people stay in name order inside each rank.
        usort($rows, static fn (array $a, array $b): int => self::RANKS[$a['validity']] <=> self::RANKS[$b['validity']]);

        return $rows;
    }

    /**
     * @param  list<array{user: User, credential: PersonnelCredential|null, validity: string}>  $rows
     * @return list<array{user: User, credential: PersonnelCredential|null, validity: string}>
     */
    private function matching(array $rows, string $search): array
    {
        $needle = mb_strtolower(trim($search));

        if ($needle === '') {
            return $rows;
        }

        return array_values(array_filter($rows, static function (array $row) use ($needle): bool {
            ['user' => $user, 'credential' => $credential] = $row;
            $haystack = [
                $user->name,
                $user->email,
                $user->operationalRole()?->label(),
                $user->personnelProfile?->employee_number,
                $credential?->credential_type,
                $credential?->credential_number,
                $credential?->issuing_authority,
            ];

            foreach ($haystack as $value) {
                if (str_contains(mb_strtolower((string) $value), $needle)) {
                    return true;
                }
            }

            return false;
        }));
    }

    private function statusGroup(string $validity): ?string
    {
        return match ($validity) {
            'missing', 'expired', 'revoked' => 'needs_attention',
            'expiring_soon' => 'expiring_soon',
            'valid', 'no_expiration' => 'valid',
            default => null,
        };
    }

    /**
     * @param  list<array{user: User, credential: PersonnelCredential|null, validity: string}>  $rows
     * @return array<string, int>
     */
    private function counts(array $rows): array
    {
        $counts = ['all' => count($rows), 'needs_attention' => 0, 'expiring_soon' => 0, 'valid' => 0];
        foreach ($rows as $row) {
            $group = $this->statusGroup($row['validity']);
            if ($group !== null) {
                $counts[$group]++;
            }
        }

        return $counts;
    }

    /**
     * @param  Collection<int, User>  $users
     * @param  list<array{user: User, credential: PersonnelCredential|null, validity: string}>  $rows
     * @return array<string, int>
     */
    private function overview(Collection $users, array $rows): array
    {
        $tally = array_count_values(array_column($rows, 'validity'));
        $missing = $tally['missing'] ?? 0;

        return [
            'people' => $users->count(),
            'credentials' => count($rows) - $missing,
            'expired' => $tally['expired'] ?? 0,
            'expiring_soon' => $tally['expiring_soon'] ?? 0,
            'missing' => $missing,
        ];
    }

    /**
     * @param  list<array{user: User, credential: PersonnelCredential|null, validity: string}>  $rows
     * @return list<array<string, mixed>>
     */
    private function present(array $rows): array
    {
        $users = new Collection(array_values(array_column(
            array_map(static fn (array $row): array => ['id' => $row['user']->getKey(), 'user' => $row['user']], $rows),
            'user',
            'id',
        )));
        $users->load('personnelCredentials.latestAttachment');
        $views = array_column(IdentityWorkspaceViewModel::users($users), null, 'id');

        return array_map(static fn (array $row): array => [
            'credential_id' => $row['credential'] === null ? null : (int) $row['credential']->getKey(),
            'user' => $views[(int) $row['user']->getKey()],
        ], $rows);
    }
}
