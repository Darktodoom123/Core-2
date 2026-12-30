<?php

namespace Database\Seeders\Acceptance\Scenario;

use App\Modules\Dispatch\Actions\RecordTowerCraneShiftLog;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Fuel\Actions\CalculateFuelVarianceAndBurnRate;
use App\Modules\Fuel\Enums\FuelNoReceiptReason;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelPoNumberGenerator;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\ShiftStatus;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Shared\Assets\Models\UnitLink;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Storage;

/** Three weeks of refuels, open fuel requests, duty shifts and tower crane logs. */
trait SeedsScenarioFuelAndHours
{
    private const STATION = 'Petron Valenzuela';

    private function seedFuel(): void
    {
        $weekStart = $this->now->startOfWeek();
        $elapsed = (int) max(60, $weekStart->diffInMinutes($this->now));
        $receipt = 'fuel-receipts/scenario/receipt.txt';
        Storage::disk((string) config('attachments.disk', 'private'))->put($receipt, 'Scenario fuel receipt');

        // code => refuels in time order: [weeks ago, weekday, hours or km run, burn factor, flag]
        $normal = static fn (int $run): array => [
            [2, 0, $run, 1.0, null], [2, 3, $run, 0.97, null], [1, 1, $run, 1.02, null], [0, 0, $run, 0.99, null],
        ];
        $plan = [
            self::CRANE_READY => $normal(8),
            self::CRANE_FUEL_OVER => [[2, 1, 8, 1.0, null], [1, 0, 8, 1.01, null], [1, 3, 8, 1.65, self::FUEL_FLAGGED], [0, 0, 8, 1.0, null]],
            self::CRANE_EXPIRING_PERMIT => [[2, 2, 9, 1.0, null], [1, 2, 9, 0.98, self::FUEL_VARIANCE], [0, 0, 9, 1.01, null]],
            self::TRUCK_READY => [[2, 1, 210, 1.0, null], [1, 1, 230, 1.02, self::FUEL_NO_RECEIPT], [0, 0, 190, 0.98, null]],
            self::TRUCK_PM_OVERDUE => [[2, 4, 180, 1.0, null], [1, 4, 200, 1.1, null], [0, 0, 170, 1.08, null]],
            'EQP-601' => [[2, 0, 7, 1.0, null], [1, 0, 7, 1.08, null], [1, 4, 7, 1.07, null], [0, 0, 7, 1.0, null]],
            self::EQUIPMENT_NO_BASELINE => $normal(6),
        ];

        $calculator = app(CalculateFuelVarianceAndBurnRate::class);
        $sequence = 0;
        foreach ($plan as $code => $refuels) {
            $asset = $this->assets[$code];
            foreach ($refuels as [$weeksAgo, $weekday, $run, $factor, $reference]) {
                $sequence++;
                $at = $weeksAgo === 0
                    ? $weekStart->addMinutes(intdiv($elapsed * ($sequence % 9 + 1), 11))->utc()
                    : $weekStart->subWeeks($weeksAgo)->addDays($weekday)->setTime(10, $sequence % 60)->utc();
                $isOdometer = $asset->meter_type === 'odometer';
                $baseline = (float) ($asset->baseline_burn_rate ?? 4);
                $litres = round($isOdometer ? $run / $baseline * $factor : $run * $baseline * $factor, 2);
                $meter = (float) $asset->meter_value + $run;
                // A burn-rate excess keeps requested = filled; the variance case asks for less.
                $requested = $reference === self::FUEL_VARIANCE ? round($litres / 1.25, 2) : $litres;
                $operator = $this->operators[[self::OPERATOR_READY_1, self::OPERATOR_READY_2, self::OPERATOR_READY_3][$sequence % 3]];

                $request = $this->fuelRequest($reference ?? sprintf('FUEL-SCN-%03d', $sequence), $code, $operator->id, $requested, FuelRequestStatus::Logged, $at->subHours(2));
                $result = $calculator->execute($request->setRelation('asset', $asset), $litres, $isOdometer ? (int) $meter : null, $isOdometer ? null : $meter);
                $missingReceipt = $reference === self::FUEL_NO_RECEIPT;

                FuelLog::query()->create([
                    'fuel_request_id' => $request->id,
                    'recorded_by' => $operator->id,
                    'quantity_litres' => $litres,
                    'price_per_litre' => 62.5,
                    'total_cost' => round($litres * 62.5, 2),
                    'fuel_station' => self::STATION,
                    'odometer_km' => $isOdometer ? (int) $meter : null,
                    'hour_meter' => $isOdometer ? null : $meter,
                    'receipt_path' => $missingReceipt ? null : $receipt,
                    'receipt_number' => $missingReceipt ? null : sprintf('OR-SCN-%05d', $sequence),
                    'no_receipt_reason' => $missingReceipt ? FuelNoReceiptReason::ReceiptLost->value : null,
                    'no_receipt_note' => $missingReceipt ? 'Receipt got wet and unreadable.' : null,
                    'variance_litres' => $result->varianceLitres,
                    'variance_percentage' => $result->variancePercentage,
                    'effective_burn_rate' => $result->effectiveBurnRate,
                    'burn_rate_unit' => $result->burnRateUnit,
                    'is_anomaly' => $result->isAnomaly,
                    'anomaly_reason' => $result->anomalyReason,
                    'recorded_at' => $at,
                    'dispensed_at' => $at,
                ]);
                $asset->update(['meter_value' => $meter]);
            }
        }

        foreach ([
            ['FUEL-SCN-SUB-1', FuelRequestStatus::Submitted, self::CRANE_READY, self::OPERATOR_READY_1],
            ['FUEL-SCN-SUB-2', FuelRequestStatus::Submitted, self::TRUCK_READY, self::OPERATOR_READY_2],
            ['FUEL-SCN-FWD', FuelRequestStatus::Forwarded, 'EQP-601', self::OPERATOR_READY_3],
            ['FUEL-SCN-APR', FuelRequestStatus::Approved, self::CRANE_FUEL_OVER, self::OPERATOR_DISPATCHED],
            ['FUEL-SCN-VER', FuelRequestStatus::Verified, self::TRUCK_PM_DUE_SOON, self::DRIVER_DVIR],
        ] as $index => [$reference, $status, $code, $username]) {
            $this->fuelRequest($reference, $code, $this->operators[$username]->id, 60 + $index * 15, $status, $this->ago(300 - $index * 40));
        }
    }

    private function fuelRequest(string $reference, string $code, int $requesterId, float $litres, FuelRequestStatus $status, CarbonImmutable $at): FuelRequest
    {
        $reviewed = $status !== FuelRequestStatus::Submitted;
        $decided = in_array($status, [FuelRequestStatus::Approved, FuelRequestStatus::Verified, FuelRequestStatus::Logged], true);
        $verified = in_array($status, [FuelRequestStatus::Verified, FuelRequestStatus::Logged], true);

        $request = new FuelRequest([
            'reference' => $reference,
            'requester_id' => $requesterId,
            'operational_asset_id' => $this->assets[$code]->id,
            'quantity_litres' => $litres,
            'fuel_type' => 'diesel',
            'purpose' => 'Refuel for scheduled site work',
            'urgency' => 'normal',
            'status' => $status,
            // Every seeded refuel is bought at Petron, so a released request carries a partner PO.
            'fuel_source' => $verified ? FuelSource::PetronPartner : null,
            'authorized_station_name' => $verified ? self::STATION : null,
            'po_number' => $verified ? app(FuelPoNumberGenerator::class)->generate() : null,
            'po_issued_by' => $verified ? $this->manager->id : null,
            'po_issued_at' => $verified ? $at->addMinutes(30) : null,
            'po_expires_at' => $verified ? $at->addMinutes(30)->addHours(48) : null,
            'po_validity_hours' => $verified ? 48 : null,
            'reviewed_by' => $reviewed ? $this->manager->id : null,
            'reviewed_at' => $reviewed ? $at->addMinutes(10) : null,
            'approved_by' => $decided ? $this->manager->id : null,
            'approved_at' => $decided ? $at->addMinutes(20) : null,
            'verified_by' => $verified ? $this->manager->id : null,
            'verified_at' => $verified ? $at->addMinutes(30) : null,
        ]);
        $request->forceFill(['created_at' => $at, 'updated_at' => $at])->save();

        return $request;
    }

    private function seedHours(): void
    {
        $lastMonday = $this->now->startOfWeek()->subWeek();

        // [operator, weekday of last week, operating minutes, driving minutes, certified, unit, job of that day]
        // Every shift names its unit, so hours, fuel and unit use tell one story.
        foreach ([
            [self::OPERATOR_READY_2, 1, 480, 120, true, self::TRUCK_READY, 'DSP-SCN-1101'],
            [self::OPERATOR_READY_3, 2, 500, 40, true, 'EQP-601', 'DSP-SCN-1102'],
            [self::OPERATOR_DISPATCHED, 2, 420, 60, false, self::CRANE_FUEL_OVER, null],
            [self::OPERATOR_READY_1, 0, 400, 60, true, self::CRANE_READY, 'DSP-SCN-1100'],
            [self::OPERATOR_DELAYED, 3, 380, 45, true, 'CRN-205', null],
            [self::OPERATOR_TOWER, 4, 450, 0, true, self::TOWER_CRANE, null],
            [self::OPERATOR_READY_1, 3, 420, 50, true, self::CRANE_READY, 'DSP-SCN-1103'],
        ] as [$username, $weekday, $operating, $driving, $certified, $unit, $reference]) {
            $start = $lastMonday->addDays($weekday)->setTime(6, 0)->utc();
            $end = $start->addMinutes($operating + $driving + 30);
            $shift = OperatorShift::query()->create([
                'user_id' => $this->operators[$username]->id,
                'operational_asset_id' => $this->assets[$unit]->id,
                'dispatch_job_id' => $reference === null ? null : DispatchJob::query()->where('reference', $reference)->firstOrFail()->id,
                'status' => ShiftStatus::COMPLETED,
                'started_at' => $start,
                'ended_at' => $end,
                'operating_minutes' => $operating,
                'driving_minutes' => $driving,
                'break_minutes' => 30,
                'is_certified' => $certified,
                'certified_at' => $certified ? $end : null,
                'certification_statement' => $certified ? 'I certify that my duty log for this shift is true and correct.' : null,
            ]);
            $cursor = $start;
            foreach ([[DutyStatus::DRIVING, $driving], [DutyStatus::ON_BREAK, 30], [DutyStatus::OPERATING, $operating]] as [$duty, $minutes]) {
                if ($minutes > 0) {
                    $cursor = $this->dutyLog($shift, $duty, $cursor, $cursor->addMinutes($minutes));
                }
            }
        }

        $this->seedNearCapShift();
        $this->seedTowerLogs();
    }

    private function seedNearCapShift(): void
    {
        $user = $this->operators[self::OPERATOR_NEAR_CAP];
        $asset = $this->assets[self::CRANE_EXPIRING_PERMIT];
        $job = DispatchJob::query()->where('reference', self::JOB_WORKING)->firstOrFail();
        // 60 min driving + 504 min operating (still running) = 9.4 h; 30 min standby does not count.
        $start = $this->ago(594);
        $shift = OperatorShift::query()->create([
            'user_id' => $user->id,
            'operational_asset_id' => $asset->id,
            'dispatch_job_id' => $job->id,
            'status' => ShiftStatus::ACTIVE,
            'started_at' => $start,
            'driving_minutes' => 60,
            'standby_minutes' => 30,
        ]);
        $cursor = $this->dutyLog($shift, DutyStatus::DRIVING, $start, $start->addMinutes(60));
        $cursor = $this->dutyLog($shift, DutyStatus::STANDBY, $cursor, $cursor->addMinutes(30));
        $this->dutyLog($shift, DutyStatus::OPERATING, $cursor, null);
        UnitLink::query()->create([
            'operational_asset_id' => $asset->id,
            'user_id' => $user->id,
            'dispatch_job_id' => $job->id,
            'linked_at' => $start,
        ]);
    }

    private function dutyLog(OperatorShift $shift, DutyStatus $status, CarbonImmutable $from, ?CarbonImmutable $until): CarbonImmutable
    {
        OperatorDutyLog::query()->create([
            'operator_shift_id' => $shift->id,
            'user_id' => $shift->user_id,
            'operational_asset_id' => $shift->operational_asset_id,
            'dispatch_job_id' => $shift->dispatch_job_id,
            'duty_status' => $status,
            'started_at' => $from,
            'ended_at' => $until,
            'duration_minutes' => $until === null ? null : (int) $from->diffInMinutes($until),
            'occurred_at' => $from,
            'accepted_at' => $from,
        ]);

        return $until ?? $from;
    }

    private function seedTowerLogs(): void
    {
        foreach ([[3, 7.5, 42], [2, 8.0, 51], [1, 6.5, 33]] as [$daysAgo, $hours, $lifts]) {
            $this->asOf($this->manila(-$daysAgo, 17), fn () => app(RecordTowerCraneShiftLog::class)->handle($this->operators[self::OPERATOR_TOWER], [
                'operational_asset_id' => $this->assets[self::TOWER_CRANE]->id,
                'shift_date' => $this->now->subDays($daysAgo)->toDateString(),
                'pre_climb_harness_inspected' => true,
                'pre_climb_ladder_cleared' => true,
                'anemometer_verified' => true,
                'operating_hours' => $hours,
                'lift_count' => $lifts,
                'free_slew_engaged' => true,
                'notes' => 'Wind within limits all shift.',
            ]));
        }
    }
}
