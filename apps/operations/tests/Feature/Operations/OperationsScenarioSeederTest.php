<?php

use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Dispatch\Models\TowerCraneShiftLog;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\HoursOfService\Models\OperatorShift;
use App\Modules\HoursOfService\Support\OperatorHosSummaryBuilder;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Models\SosIncident;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\OperationalAsset;
use Database\Seeders\Acceptance\OperationsScenarioSeeder as Scenario;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    Storage::fake('local');
    Storage::fake('private');
});

it('seeds the exploratory testing situations without touching the e2e fixture file', function (): void {
    $fixtures = storage_path('framework/testing/browser-fixtures.json');
    $before = is_file($fixtures) ? [md5_file($fixtures), filemtime($fixtures)] : null;

    $this->seed(Scenario::class);
    clearstatcache();

    expect(is_file($fixtures) ? [md5_file($fixtures), filemtime($fixtures)] : null)->toBe($before);

    $asset = static fn (string $code): OperationalAsset => OperationalAsset::query()->where('code', $code)->sole();
    $job = static fn (string $reference): DispatchJob => DispatchJob::query()->where('reference', $reference)->sole();
    $user = static fn (string $username): User => User::query()->where('username', $username)->sole();

    expect($user(Scenario::OPERATOR_NO_CREDENTIALS)->personnelCredentials()->count())->toBe(0)
        ->and($user(Scenario::OPERATOR_NO_PROFILE)->personnelProfile)->toBeNull()
        ->and($user(Scenario::OPERATOR_ON_LEAVE)->personnelProfile->availability_status)->toBe('on_leave');

    $nearCap = $user(Scenario::OPERATOR_NEAR_CAP);
    expect(OperatorHosSummaryBuilder::forUsers(collect([$nearCap]))[$nearCap->id]['hours_elapsed'])->toBe(9.4)
        ->and(OperatorShift::query()->where('is_certified', false)->where('status', 'completed')->exists())->toBeTrue();

    foreach ([Scenario::OPERATOR_READY_1, Scenario::OPERATOR_READY_2, Scenario::OPERATOR_READY_3] as $username) {
        $busyTomorrow = DispatchPersonnelAssignment::query()
            ->where('user_id', $user($username)->id)
            ->whereNull('active_until')
            ->exists();
        expect($busyTomorrow)->toBeFalse();
    }

    expect($asset(Scenario::CRANE_NO_INSPECTION)->inspections()->count())->toBe(0)
        ->and($asset(Scenario::TRUCK_DVIR_FAILED)->status)->toBe(AssetStatus::UnderMaintenance)
        ->and($asset(Scenario::TRUCK_DVIR_FAILED)->activeBlockingWorkOrder)->not->toBeNull()
        ->and($asset(Scenario::VEHICLE_MISSING_PERMITS)->documents()->count())->toBe(0)
        ->and($asset(Scenario::EQUIPMENT_NO_BASELINE)->baseline_burn_rate)->toBeNull()
        ->and(TowerCraneShiftLog::query()->count())->toBe(3);

    expect($job(Scenario::JOB_WORKING)->status)->toBe(DispatchStatus::Working)
        ->and($job(Scenario::JOB_EN_ROUTE)->status)->toBe(DispatchStatus::EnRoute)
        ->and($job(Scenario::JOB_DELAYED)->delays()->count())->toBe(1)
        ->and($job(Scenario::JOB_REJECTED)->personnelAssignments()->sole()->response_status)->toBe(AssignmentResponse::Rejected)
        ->and($job(Scenario::JOB_DRAFT_TOMORROW)->personnelAssignments()->count())->toBe(0)
        ->and($job(Scenario::JOB_RESCHEDULED_YESTERDAY)->status)->toBe(DispatchStatus::Scheduled)
        ->and(DispatchJob::query()->where('reference', 'like', 'DSP-SCN-%')->where('status', DispatchStatus::Cancelled)->count())->toBe(2);

    $month = now('Asia/Manila');
    expect(DispatchJob::query()->whereBetween('scheduled_start', [$month->copy()->startOfMonth()->utc(), $month->copy()->endOfMonth()->utc()])->count())
        ->toBeGreaterThanOrEqual(30);

    expect(ServiceRequest::query()->whereIn('reference', [Scenario::SERVICE_REQUEST_1, Scenario::SERVICE_REQUEST_2])->count())->toBe(2)
        ->and(RentalReservation::query()->where('reference', Scenario::RENTAL_DELIVERY)->sole()->isReadyForDispatchHandoff())->toBeTrue();

    $log = static fn (string $reference): FuelLog => FuelRequest::query()->where('reference', $reference)->sole()->logs()->sole();
    expect($log(Scenario::FUEL_FLAGGED)->is_anomaly)->toBeTrue()
        ->and((float) $log(Scenario::FUEL_VARIANCE)->variance_percentage)->toBeGreaterThanOrEqual(15.0)
        ->and($log(Scenario::FUEL_NO_RECEIPT)->requiresReceiptReview())->toBeTrue()
        ->and(FuelLog::query()->count())->toBeGreaterThanOrEqual(25)
        ->and(FuelLog::query()->where('is_anomaly', true)->count())->toBe(2)
        ->and(FuelRequest::query()->where('status', FuelRequestStatus::Submitted)->count())->toBe(2)
        ->and(FuelRequest::query()->whereIn('status', [FuelRequestStatus::Forwarded, FuelRequestStatus::Approved, FuelRequestStatus::Verified])->count())->toBe(3);

    $manager = $user('browser.manager');
    expect(Notification::query()->where('notifiable_id', $manager->id)->count())->toBeGreaterThanOrEqual(40)
        ->and(GptRecommendation::query()->where('status', GptRecommendationStatus::PendingReview)->count())->toBe(1)
        ->and(SosIncident::query()->unresolved()->count())->toBe(0)
        ->and(SosIncident::query()->where('status', SosIncidentStatus::Cancelled)->count())->toBe(1)
        ->and(SosIncident::query()->where('status', SosIncidentStatus::Resolved)->count())->toBe(4);
});

it('gives a running job one time for its crew acceptance, after it was assigned and activated', function (): void {
    $this->seed(Scenario::class);

    foreach ([Scenario::JOB_WORKING, Scenario::JOB_EN_ROUTE, Scenario::JOB_DELAYED, Scenario::JOB_DISPATCHED] as $reference) {
        $job = DispatchJob::query()->where('reference', $reference)->sole();
        $crew = $job->personnelAssignments()->sole();
        $accepted = AuditEvent::query()
            ->where('subject_type', $job->getMorphClass())->where('subject_id', $job->id)
            ->where('action', 'dispatch.status_updated')->oldest('occurred_at')->first();

        expect($crew->created_at->lessThan($job->activated_at))->toBeTrue($reference)
            ->and($crew->responded_at->greaterThan($job->activated_at))->toBeTrue($reference);
        if ($reference !== Scenario::JOB_DISPATCHED) {
            expect($accepted->after['status'])->toBe('accepted')
                ->and($crew->responded_at->toIso8601String())->toBe($accepted->occurred_at->toIso8601String(), $reference);
        }
    }
});

it('seeds every refuel bought at Petron as a Petron purchase order', function (): void {
    $this->seed(Scenario::class);

    $petron = FuelLog::query()->with('request')->where('fuel_station', 'like', 'Petron%')->get();

    expect($petron)->not->toBeEmpty()
        ->and($petron->map(static fn (FuelLog $log): ?string => $log->request->fuel_source?->value)->unique()->all())->toBe(['petron_partner']);

    // A released partner request always carries its PO number and station (FR-FUL-004).
    $released = FuelRequest::query()->whereNotNull('verified_at')->get();
    expect($released->pluck('po_number')->filter()->unique())->toHaveCount($released->count())
        ->and($released->pluck('authorized_station_name')->unique()->all())->toBe(['Petron Valenzuela']);
});

it('records every shift of last week on a unit, the unit of its job when it had one', function (): void {
    $this->seed(Scenario::class);

    $monday = now('Asia/Manila')->startOfWeek()->subWeek();
    $shifts = OperatorShift::query()
        ->where('started_at', '>=', $monday->copy()->utc())
        ->where('started_at', '<', $monday->copy()->addWeek()->utc())
        ->get();

    expect($shifts)->not->toBeEmpty()
        ->and($shifts->whereNull('operational_asset_id')->count())->toBe(0)
        ->and($shifts->whereNotNull('dispatch_job_id')->count())->toBeGreaterThanOrEqual(4);

    foreach ($shifts->whereNotNull('dispatch_job_id') as $shift) {
        $job = DispatchJob::query()->findOrFail($shift->dispatch_job_id);

        expect($job->assetAssignments()->pluck('operational_asset_id')->all())->toContain($shift->operational_asset_id)
            ->and($job->personnelAssignments()->pluck('user_id')->all())->toContain($shift->user_id)
            ->and($job->scheduled_start->timezone('Asia/Manila')->toDateString())->toBe($shift->started_at->timezone('Asia/Manila')->toDateString());
    }
});
