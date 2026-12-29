<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/** Records for the Assign tests. Every time is given in Manila time. */
final class AssignmentFixtures
{
    public static function at(string $manila): CarbonImmutable
    {
        return CarbonImmutable::parse($manila, 'Asia/Manila')->utc();
    }

    public static function manager(string $name = 'Maria Manager'): User
    {
        $user = User::factory()->create(['name' => $name]);
        $user->syncRoles([RoleName::OperationsManager->value]);

        return $user;
    }

    /** @param  array<string, array<string, mixed>>  $credentials  by kind; pass [] for none */
    public static function operator(string $name, ?string $availability = 'available', array $credentials = ['operator_certification' => []]): User
    {
        $user = User::factory()->create(['name' => $name, 'phone' => '+63 917 555 0101']);
        $user->syncRoles([RoleName::CraneOperator->value]);
        if ($availability !== null) {
            $user->personnelProfile()->create(['availability_status' => $availability, 'employee_number' => "EMP-SECRET-{$user->id}"]);
        }
        foreach ($credentials as $kind => $values) {
            $user->personnelCredentials()->create([
                'kind' => $kind, 'credential_number' => "NUMBER-SECRET-{$user->id}-{$kind}", 'credential_type' => 'TESDA NC II Mobile Crane Operation',
                'status' => 'active', 'issued_at' => '2025-01-01', 'expires_at' => '2027-12-31', ...$values,
            ]);
        }

        return $user;
    }

    /** @param  array<string, mixed>  $values */
    public static function job(User $by, string $reference, ?string $from = null, ?string $to = null, array $values = []): DispatchJob
    {
        return DispatchJob::query()->create([
            'reference' => $reference, 'client' => 'Client Co', 'title' => "Work {$reference}", 'site' => 'Taguig yard', 'priority' => 'routine',
            'status' => DispatchStatus::Scheduled, 'version' => 1, 'created_by' => $by->id,
            'scheduled_start' => $from === null ? null : self::at($from), 'scheduled_end' => $to === null ? null : self::at($to),
            ...$values,
        ]);
    }

    /** @param  array<string, mixed>  $values */
    public static function assign(DispatchJob $job, User $person, string $type = 'crane_operator', array $values = []): DispatchPersonnelAssignment
    {
        return $job->personnelAssignments()->create([
            'user_id' => $person->id, 'assignment_type' => $type, 'assigned_by' => $job->created_by, 'response_status' => 'accepted', ...$values,
        ]);
    }

    public static function decline(DispatchJob $job, User $person, string $type = 'crane_operator'): DispatchPersonnelAssignment
    {
        $assignment = self::assign($job, $person, $type, [
            'response_status' => 'rejected', 'response_reason' => 'Sick', 'responded_at' => now(), 'active_until' => now(),
        ]);
        // Asked before they answered, as in real use.
        $assignment->forceFill(['created_at' => now()->subHour()])->save();

        return $assignment;
    }

    public static function onDuty(User $person, float $hours): void
    {
        $from = now()->subMinutes((int) round($hours * 60));
        $shift = OperatorShift::query()->create(['user_id' => $person->id, 'status' => ShiftStatus::ACTIVE, 'started_at' => $from]);
        $shift->dutyLogs()->create(['user_id' => $person->id, 'duty_status' => DutyStatus::OPERATING, 'started_at' => $from, 'occurred_at' => $from]);
    }

    /** How many queries a call makes, after one call to warm the permission cache. */
    public static function queries(callable $call): int
    {
        $call();
        DB::flushQueryLog();
        DB::enableQueryLog();
        $call();
        DB::disableQueryLog();

        return count(DB::getQueryLog());
    }
}
