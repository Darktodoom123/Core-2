<?php

declare(strict_types=1);

namespace Tests\Support;

use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchJobDelay;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/** Records for the report tests. Every time is given in Manila time. */
final class ReportFixtures
{
    public static function at(string $manila): Carbon
    {
        return Carbon::parse($manila, 'Asia/Manila')->utc();
    }

    public static function user(RoleName $role, string $name): User
    {
        $user = User::factory()->create(['name' => $name]);
        $user->syncRoles([$role->value]);

        return $user;
    }

    public static function asset(string $code, string $kind = 'mobile_crane'): OperationalAsset
    {
        return OperationalAsset::query()->create(['code' => $code, 'name' => "Unit {$code}", 'kind' => $kind, 'status' => AssetStatus::Available]);
    }

    public static function job(User $by, string $reference, ?string $start, ?string $end = null, DispatchStatus $status = DispatchStatus::Scheduled, ?string $completedAt = null): DispatchJob
    {
        $job = DispatchJob::query()->create([
            'reference' => $reference, 'client' => 'Metro Rail', 'title' => "Lift {$reference}", 'site' => 'Pier 4',
            'status' => $status, 'priority' => DispatchPriority::Routine, 'created_by' => $by->id,
            'scheduled_start' => $start === null ? null : self::at($start),
            'scheduled_end' => $end === null ? null : self::at($end),
        ]);
        if ($status === DispatchStatus::Completed) {
            DB::table('dispatch_jobs')->where('id', $job->id)->update(['completed_at' => $completedAt === null ? null : self::at($completedAt)]);
        }

        return $job->refresh();
    }

    public static function delay(DispatchJob $job, User $by, string $reason = 'traffic', ?int $minutes = 30): void
    {
        DispatchJobDelay::query()->create([
            'dispatch_job_id' => $job->id, 'reported_by' => $by->id, 'context' => 'transit', 'reason' => $reason,
            'reason_label' => $reason, 'estimated_minutes' => $minutes, 'reported_at' => now(),
        ]);
    }

    /** @param array<string, mixed> $attributes */
    public static function crew(DispatchJob $job, User $operator, array $attributes = []): void
    {
        DispatchPersonnelAssignment::query()->create([
            'dispatch_job_id' => $job->id, 'user_id' => $operator->id, 'assignment_type' => 'crane_operator',
            'response_status' => 'accepted', 'assigned_by' => $job->created_by, 'active_from' => $job->scheduled_start, ...$attributes,
        ]);
    }

    public static function schedule(OperationalAsset $asset, User $by, string $from, string $to): void
    {
        DispatchAssetAssignment::query()->create([
            'dispatch_job_id' => self::job($by, 'UTL-'.uniqid(), $from, $to, DispatchStatus::Working)->id,
            'operational_asset_id' => $asset->id, 'assignment_type' => 'primary_crane', 'assigned_by' => $by->id, 'active_from' => self::at($from),
        ]);
    }

    /**
     * A shift with its duty log; a last duty without an end is still running.
     *
     * @param  list<array{0: DutyStatus, 1: string, 2: string|null}>  $duties
     */
    public static function shift(User $operator, ?OperationalAsset $asset, array $duties, ?ShiftStatus $status = null): OperatorShift
    {
        $end = $duties[array_key_last($duties)][2];
        $minutes = ['operating' => 0, 'driving' => 0, 'standby' => 0, 'on_break' => 0];
        foreach ($duties as [$duty, $from, $to]) {
            $minutes[$duty->value] += self::minutes($from, $to) ?? 0;
        }

        $shift = OperatorShift::query()->create([
            'user_id' => $operator->id, 'operational_asset_id' => $asset?->id,
            'status' => $status ?? ($end === null ? ShiftStatus::ACTIVE : ShiftStatus::COMPLETED),
            'started_at' => self::at($duties[0][1]), 'ended_at' => $end === null ? null : self::at($end),
            'operating_minutes' => $minutes['operating'], 'driving_minutes' => $minutes['driving'],
            'standby_minutes' => $minutes['standby'], 'break_minutes' => $minutes['on_break'],
        ]);
        foreach ($duties as [$duty, $from, $to]) {
            OperatorDutyLog::query()->create([
                'operator_shift_id' => $shift->id, 'user_id' => $operator->id, 'operational_asset_id' => $asset?->id, 'duty_status' => $duty,
                'started_at' => self::at($from), 'ended_at' => $to === null ? null : self::at($to), 'duration_minutes' => self::minutes($from, $to),
                'occurred_at' => self::at($from), 'accepted_at' => self::at($from),
            ]);
        }

        return $shift;
    }

    /** @param array<string, mixed> $log */
    public static function fuel(User $by, ?OperationalAsset $asset, string $at, float $litres, array $log = []): void
    {
        $request = FuelRequest::query()->create([
            'reference' => 'FUEL-'.uniqid(), 'requester_id' => $by->id, 'operational_asset_id' => $asset?->id, 'quantity_litres' => $litres,
            'fuel_type' => 'diesel', 'purpose' => 'Site work', 'status' => FuelRequestStatus::Logged,
        ]);
        FuelLog::query()->create([
            'fuel_request_id' => $request->id, 'recorded_by' => $by->id, 'quantity_litres' => $litres, 'total_cost' => $litres * 60,
            'recorded_at' => self::at($at), ...$log,
        ]);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return list<array<string, mixed>> the rows of an export, keyed by header
     */
    public static function exportRows(User $user, ReportExportType $type, array $filters): array
    {
        $dataset = app(ReportExportCatalog::class)->dataset($type);

        return array_map(
            static fn (array $row): array => array_combine($dataset->headers(), $row),
            iterator_to_array($dataset->rows($user, $filters), false),
        );
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed> the totals block of an export, keyed by label
     */
    public static function exportTotals(User $user, ReportExportType $type, array $filters): array
    {
        return array_column(app(ReportExportCatalog::class)->dataset($type)->summary($user, $filters), 1, 0);
    }

    public static function queries(callable $run): int
    {
        DB::flushQueryLog();
        DB::enableQueryLog();
        $run();
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    }

    private static function minutes(string $from, ?string $to): ?int
    {
        return $to === null ? null : (int) self::at($from)->diffInMinutes(self::at($to));
    }
}
