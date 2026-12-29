<?php

namespace App\Platform\Identity\ViewModels;

use App\Modules\Assignment\Queries\OperatorCommitments;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Assignment\Support\CredentialSummary;
use App\Modules\Assignment\Support\OperatorDayState;
use App\Modules\HoursOfService\Support\OperatorHosSummaryBuilder;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

/**
 * @phpstan-import-type JobNow from OperatorDayState
 * @phpstan-import-type Readiness from OperatorDayState
 */
final class IdentityWorkspaceViewModel
{
    /**
     * @param  Collection<int, User>  $users
     * @return array<int, array<string, mixed>>
     */
    public static function users(Collection $users): array
    {
        return $users->map(static function (User $user): array {
            $profile = $user->relationLoaded('personnelProfile') ? $user->personnelProfile : null;
            $credentials = $user->relationLoaded('personnelCredentials') ? $user->personnelCredentials : collect();

            return [
                'id' => (int) $user->getKey(),
                'name' => $user->name,
                'username' => $user->username,
                'email' => $user->email,
                'phone' => $user->phone,
                'is_active' => (bool) $user->is_active,
                'suspended_at' => $user->suspended_at?->toIso8601String(),
                'role' => $user->operationalRole()?->value,
                'role_label' => $user->operationalRole()?->label(),
                'profile' => $profile === null ? null : [
                    'employee_number' => $profile->employee_number,
                    'availability_status' => $profile->availability_status,
                    'emergency_contact_name' => $profile->emergency_contact_name,
                    'emergency_contact_phone' => $profile->emergency_contact_phone,
                ],
                'credentials' => $credentials->map(static function ($cred): array {
                    return [
                        'id' => (int) $cred->id,
                        'kind' => $cred->kind,
                        'credential_number' => $cred->credential_number,
                        'credential_type' => $cred->credential_type,
                        'issuing_authority' => $cred->issuing_authority,
                        'issued_at' => $cred->issued_at?->toDateString(),
                        'expires_at' => $cred->expires_at?->toDateString(),
                        'status' => $cred->status,
                        'validity_status' => $cred->validityStatus(),
                        'is_expired' => $cred->isExpired(),
                        'expires_soon' => $cred->expiresSoon(),
                        'notes' => $cred->notes,
                        'verified_at' => $cred->verified_at?->toIso8601String(),
                        'attachment' => $cred->relationLoaded('latestAttachment') && $cred->latestAttachment !== null ? [
                            'id' => (int) $cred->latestAttachment->getKey(),
                            'original_filename' => $cred->latestAttachment->original_filename,
                            'mime_type' => $cred->latestAttachment->mime_type,
                            'size_bytes' => (int) $cred->latestAttachment->size_bytes,
                            'download_url' => "/operations/attachments/{$cred->latestAttachment->getKey()}/download",
                        ] : null,
                    ];
                })->values()->all(),
            ];
        })->values()->all();
    }

    /**
     * Personnel fields required by dispatch resource discovery. Contact details,
     * employee numbers, and credential identifiers stay out of the browser payload.
     *
     * @param  Collection<int, User>  $users
     * @return array<int, array<string, mixed>>
     */
    public static function dispatchResourceUsers(Collection $users): array
    {
        $eligibility = app(DispatchResourceEligibility::class);
        $jobsNow = app(OperatorCommitments::class)->now(array_values($users->map(static fn (User $user): int => (int) $user->getKey())->all()));
        $readiness = [];
        foreach ($users as $user) {
            $id = (int) $user->getKey();
            $readiness[$id] = OperatorDayState::readiness($eligibility->standing($user), $jobsNow[$id] ?? null);
        }

        return self::rosterRows($users, $readiness, $jobsNow, Carbon::now());
    }

    /**
     * The same fields for people whose readiness on `$at` is already known.
     *
     * @param  Collection<int, User>  $users
     * @param  array<int, Readiness>  $readiness
     * @param  array<int, JobNow>  $jobsNow
     * @return list<array<string, mixed>>
     */
    public static function rosterRows(Collection $users, array $readiness, array $jobsNow, CarbonInterface $at): array
    {
        $hosSummariesByUser = OperatorHosSummaryBuilder::forUsers($users);
        $eligibility = app(DispatchResourceEligibility::class);

        return array_values($users->map(static function (User $user) use ($eligibility, $hosSummariesByUser, $readiness, $jobsNow, $at): array {
            $id = (int) $user->getKey();
            $profile = $user->relationLoaded('personnelProfile') ? $user->personnelProfile : null;
            $credentials = $user->relationLoaded('personnelCredentials') ? $user->personnelCredentials : collect();

            return [
                'id' => $id,
                'name' => $user->name,
                'is_active' => (bool) $user->is_active,
                'suspended_at' => $user->suspended_at?->toIso8601String(),
                'role' => $user->operationalRole()?->value,
                'role_label' => $user->operationalRole()?->label(),
                'availability_status' => $profile?->availability_status,
                'availability' => OperatorDayState::availability($eligibility->recordedAvailability($user), $jobsNow[$id] ?? null),
                'on_job_now' => $jobsNow[$id] ?? null,
                'has_credentials' => $credentials->isNotEmpty(),
                'credential_summaries' => self::credentialSummaries($credentials, $at),
                'hos_summary' => $hosSummariesByUser[$id] ?? null,
                'readiness' => $readiness[$id],
            ];
        })->all());
    }

    /**
     * Non-PII qualification summaries only: never expose credential_number,
     * issuing_authority, notes, attachments, email, phone, or employee_number.
     *
     * @param  Collection<int, PersonnelCredential>  $credentials
     * @return list<array<string, mixed>>
     */
    private static function credentialSummaries(Collection $credentials, CarbonInterface $at): array
    {
        return array_values($credentials
            ->filter(static fn (PersonnelCredential $credential): bool => ! in_array($credential->validityStatus($at), ['superseded', 'revoked'], true))
            ->map(static function (PersonnelCredential $credential) use ($at): array {
                $summary = CredentialSummary::of($credential, $at);

                return [
                    'kind' => (string) $credential->kind,
                    'label' => $summary['name'] ?? $summary['kind_label'],
                    'validity_status' => $credential->validityStatus($at),
                    'verified' => $credential->verified_at !== null,
                    ...$summary,
                ];
            })
            ->all());
    }

    /**
     * Who cannot be put on a job, by the same rule as the Assign roster. Null
     * when the viewer may not see operators.
     *
     * @param  Collection<int, User>  $users
     * @return array{total: int, held: list<array{id: int, name: string, state: string, reason: string|null}>}|null
     */
    public static function crewStanding(Collection $users): ?array
    {
        if ($users->isEmpty()) {
            return null;
        }

        $eligibility = app(DispatchResourceEligibility::class);
        $held = [];
        foreach ($users as $user) {
            $standing = $eligibility->standing($user);
            if (in_array($standing['state'], ['blocked', 'unavailable'], true)) {
                $held[] = [
                    'id' => (int) $user->getKey(),
                    'name' => $user->name,
                    'state' => $standing['state'],
                    'reason' => $standing['reason'],
                ];
            }
        }

        return ['total' => $users->count(), 'held' => $held];
    }
}
