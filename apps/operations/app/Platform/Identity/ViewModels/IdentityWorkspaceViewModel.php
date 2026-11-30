<?php

namespace App\Platform\Identity\ViewModels;

use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\DoleOperatingLimit;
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
        $userIds = $users->pluck('id')->filter()->map(static fn (mixed $id): int => (int) $id)->values()->all();
        $now = Carbon::now();
        $activeShiftsByUser = $userIds === []
            ? collect()
            : OperatorShift::query()
                ->active()
                ->whereIn('user_id', $userIds)
                ->with(['activeDutyLog'])
                ->latest('started_at')
                ->get()
                ->groupBy('user_id')
                ->map(static fn (Collection $shifts): ?OperatorShift => $shifts->first());

        return $users->map(static function (User $user) use ($activeShiftsByUser, $now): array {
            $profile = $user->relationLoaded('personnelProfile') ? $user->personnelProfile : null;
            $credentials = $user->relationLoaded('personnelCredentials') ? $user->personnelCredentials : collect();
            /** @var OperatorShift|null $activeShift */
            $activeShift = $activeShiftsByUser->get((int) $user->getKey());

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

            $hosSummary = null;
            if ($activeShift instanceof OperatorShift) {
                $activeDutyLog = $activeShift->activeDutyLog;
                $minutesUsed = DoleOperatingLimit::minutesUsed($activeShift, $activeDutyLog, $now);
                $hoursUsed = round($minutesUsed / 60, 1);
                $currentDuty = $activeDutyLog !== null ? $activeDutyLog->duty_status : DutyStatus::OFF_DUTY;
                $fatigueStatus = match (true) {
                    $minutesUsed > DoleOperatingLimit::CAP_MINUTES => 'violation',
                    $minutesUsed >= DoleOperatingLimit::CAP_MINUTES => 'critical',
                    $minutesUsed >= DoleOperatingLimit::WARNING_MINUTES => 'warning',
                    default => 'normal',
                };

                $hosSummary = [
                    'shift_active' => true,
                    'hours_elapsed' => $hoursUsed,
                    'limit_cap_hours' => (int) (DoleOperatingLimit::CAP_MINUTES / 60),
                    'limit_warning_hours' => (int) (DoleOperatingLimit::WARNING_MINUTES / 60),
                    'dole_warning' => $minutesUsed >= DoleOperatingLimit::WARNING_MINUTES,
                    'dole_limit_reached' => $minutesUsed >= DoleOperatingLimit::CAP_MINUTES,
                    'fatigue_status' => $fatigueStatus,
                    'current_duty_status' => $currentDuty->label(),
                ];
            }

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
            ];
        })->values()->all();
    }
}
