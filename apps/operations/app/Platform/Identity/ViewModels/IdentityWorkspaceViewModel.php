<?php

namespace App\Platform\Identity\ViewModels;

use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\HoursOfService\Support\OperatorHosSummaryBuilder;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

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
        $now = Carbon::now();
        $hosSummariesByUser = OperatorHosSummaryBuilder::forUsers($users, $now);
        $eligibility = app(DispatchResourceEligibility::class);

        return $users->map(static function (User $user) use ($eligibility, $hosSummariesByUser, $now): array {
            $profile = $user->relationLoaded('personnelProfile') ? $user->personnelProfile : null;
            $credentials = $user->relationLoaded('personnelCredentials') ? $user->personnelCredentials : collect();
            $hosSummary = $hosSummariesByUser[(int) $user->getKey()] ?? null;

            // Non-PII qualification summaries only: never expose credential_number,
            // issuing_authority, notes, attachments, email, phone, or employee_number.
            $credentialSummaries = $credentials
                ->filter(static fn (PersonnelCredential $cred): bool => ! in_array($cred->validityStatus($now), ['superseded', 'revoked'], true))
                ->map(static function (PersonnelCredential $cred) use ($now): array {
                    $label = trim((string) ($cred->credential_type ?? ''));
                    if ($label === '') {
                        $label = match ((string) $cred->kind) {
                            'driver_license' => 'Driver license',
                            'operator_certification' => 'Operator certification',
                            default => ucfirst(str_replace('_', ' ', (string) $cred->kind)),
                        };
                    }

                    return [
                        'kind' => (string) $cred->kind,
                        'label' => $label,
                        'validity_status' => $cred->validityStatus($now),
                        'expires_at' => $cred->expires_at?->toDateString(),
                        'verified' => $cred->verified_at !== null,
                    ];
                })
                ->values()
                ->all();

            return [
                'id' => (int) $user->getKey(),
                'name' => $user->name,
                'is_active' => (bool) $user->is_active,
                'suspended_at' => $user->suspended_at?->toIso8601String(),
                'role' => $user->operationalRole()?->value,
                'role_label' => $user->operationalRole()?->label(),
                'availability_status' => $profile?->availability_status,
                'has_credentials' => $credentials->isNotEmpty(),
                'credential_summaries' => $credentialSummaries,
                'hos_summary' => $hosSummary,
                'readiness' => $eligibility->standing($user),
            ];
        })->values()->all();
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
