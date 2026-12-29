<?php

namespace Database\Seeders\Acceptance\Scenario;

use App\Modules\Assignment\Actions\RespondToDispatchAssignment;
use App\Modules\Assignment\Enums\AssignmentResponse;
use App\Modules\Assignment\Models\DispatchAssetAssignment;
use App\Modules\Assignment\Models\DispatchPersonnelAssignment;
use App\Modules\Dispatch\Actions\CancelDispatchJob;
use App\Modules\Dispatch\Enums\BusinessLine;
use App\Modules\Dispatch\Enums\DelayContext;
use App\Modules\Dispatch\Enums\DelayReason;
use App\Modules\Dispatch\Enums\DispatchPriority;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Enums\ServiceRequestStatus;
use App\Modules\Dispatch\Models\Client;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Models\DispatchJobDelay;
use App\Modules\Dispatch\Models\ServiceRequest;
use App\Modules\Rental\Enums\RentalFulfillmentMode;
use App\Modules\Rental\Enums\RentalReservationStatus;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/** Today's board, the month calendar, last week's history and incoming work. */
trait SeedsScenarioDispatch
{
    /** @var list<array{string, string, string}> [client, site, work] */
    private const array SITES = [
        ['Megaworld Tower Builders Inc.', 'Uptown Bonifacio, Taguig City', 'Precast facade panel lift'],
        ['Ayala Land Estates Construction', 'Paseo de Roxas, Makati City', 'Rooftop chiller hoisting'],
        ['SMDC Residences Project Office', 'Mall of Asia Complex, Pasay City', 'Steel beam unloading'],
        ['DMCI Homes', 'C5 Road, Pasig City', 'Formwork and rebar bundle lift'],
        ['Ortigas Land Corp.', 'Ortigas East, Pasig City', 'Generator set placement'],
        ['Manila North Harbour Port Inc.', 'Pier 4, North Harbor, Manila', 'Container spare parts unloading'],
        ['Robinsons Land Corp.', 'EDSA cor. Ortigas Ave., Quezon City', 'Escalator truss delivery and lift'],
        ['EEI Corporation', 'Skyway Stage 3, Quezon City', 'Girder segment staging'],
    ];

    /** Minutes before the start at which a running job's crew accepted it. */
    private const int ACCEPTED_BEFORE_START = 20;

    private int $siteCursor = 0;

    private function seedDispatch(): void
    {
        $this->seedRunningJobs();
        $this->seedRejectedAndDraftJobs();
        $this->seedUpcomingJobs();
        $this->seedHistory();
        $this->seedIncomingWork();
        $this->fillCurrentMonth();
    }

    /** @param array<string, mixed> $overrides */
    private function job(string $reference, DispatchStatus $status, CarbonImmutable $start, int $hours = 4, array $overrides = []): DispatchJob
    {
        [$client, $site, $work] = self::SITES[$this->siteCursor++ % count(self::SITES)];

        return DispatchJob::query()->create(array_merge([
            'reference' => $reference,
            'client' => $client,
            'title' => $work,
            'site' => $site,
            'scheduled_start' => $start,
            'scheduled_end' => $start->addHours($hours),
            'priority' => DispatchPriority::Routine,
            'status' => $status,
            'requirements' => [],
            'created_by' => $this->manager->id,
        ], $overrides));
    }

    /** Rows are written as of `$assigned`, so every screen tells the same assignment time. */
    private function crew(
        DispatchJob $job,
        string $username,
        AssignmentResponse $response = AssignmentResponse::Accepted,
        ?CarbonImmutable $until = null,
        ?CarbonImmutable $assigned = null,
        ?CarbonImmutable $responded = null,
    ): DispatchPersonnelAssignment {
        $assigned ??= $this->ago(240);

        return $this->asOf($assigned, fn () => DispatchPersonnelAssignment::query()->create([
            'dispatch_job_id' => $job->id,
            'user_id' => $this->operators[$username]->id,
            'assignment_type' => $username === self::DRIVER_DVIR ? 'driver' : 'crane_operator',
            'response_status' => $response,
            'responded_at' => $response === AssignmentResponse::Pending ? null : ($responded ?? $this->ago(120)),
            'assigned_by' => $this->manager->id,
            'active_from' => $assigned,
            'active_until' => $until,
        ]));
    }

    private function unit(DispatchJob $job, string $code, ?CarbonImmutable $until = null, ?CarbonImmutable $assigned = null): void
    {
        $kind = $this->assets[$code]->kind;
        $assigned ??= $this->ago(240);

        $this->asOf($assigned, fn () => DispatchAssetAssignment::query()->create([
            'dispatch_job_id' => $job->id,
            'operational_asset_id' => $this->assets[$code]->id,
            'assignment_type' => $kind === 'mobile_crane' ? 'crane' : $kind,
            'assigned_by' => $this->manager->id,
            'active_from' => $assigned,
            'active_until' => $until,
        ]));
    }

    private function seedRunningJobs(): void
    {
        foreach ([
            [self::JOB_WORKING, DispatchStatus::Working, self::OPERATOR_NEAR_CAP, self::CRANE_EXPIRING_PERMIT, 540],
            [self::JOB_DISPATCHED, DispatchStatus::Dispatched, self::OPERATOR_DISPATCHED, self::CRANE_FUEL_OVER, 30],
            [self::JOB_EN_ROUTE, DispatchStatus::EnRoute, self::DRIVER_DVIR, self::TRUCK_PM_DUE_SOON, 60],
            [self::JOB_DELAYED, DispatchStatus::Working, self::OPERATOR_DELAYED, 'CRN-205', 180],
        ] as [$reference, $status, $username, $code, $startedAgo]) {
            $job = $this->job($reference, $status, $this->ago($startedAgo), intdiv($startedAgo, 60) + 3);
            $job->forceFill(['activated_at' => $this->ago($startedAgo + 30)])->save();
            $assigned = $this->ago($startedAgo + 60);
            $this->crew($job, $username, assigned: $assigned, responded: $this->ago($startedAgo + self::ACCEPTED_BEFORE_START));
            $this->unit($job, $code, assigned: $assigned);
            $this->fieldSteps($job, $this->operators[$username], $startedAgo);
        }

        $delayed = DispatchJob::query()->where('reference', self::JOB_DELAYED)->firstOrFail();
        $reporter = $this->operators[self::OPERATOR_DELAYED];
        $this->asOf($this->ago(50), function () use ($delayed, $reporter): void {
            $delay = DispatchJobDelay::query()->create([
                'workspace_key' => 'operations',
                'dispatch_job_id' => $delayed->id,
                'reported_by' => $reporter->id,
                'context' => DelayContext::OnSite,
                'reason' => DelayReason::AwaitingClearance,
                'reason_label' => DelayReason::AwaitingClearance->label(),
                'estimated_minutes' => 90,
                'notes' => 'Site engineer has not yet signed the lift permit.',
                'job_version' => $delayed->version ?? 1,
                'reported_at' => now(),
                'command_id' => (string) Str::uuid(),
            ]);
            app(RecordAuditEvent::class)->handle($reporter, $delayed, 'dispatch.delay_reported', null, [
                'delay_id' => $delay->id,
                'reason' => DelayReason::AwaitingClearance->value,
                'estimated_minutes' => 90,
            ]);
        });
    }

    /** The field steps a running job has passed, as the phone would have recorded them. */
    private function fieldSteps(DispatchJob $job, User $operator, int $startedAgo): void
    {
        $steps = [
            [DispatchStatus::Dispatched, 30], [DispatchStatus::Accepted, self::ACCEPTED_BEFORE_START], [DispatchStatus::EnRoute, 10],
            [DispatchStatus::Arrived, -15], [DispatchStatus::Working, -25],
        ];
        $before = DispatchStatus::Scheduled;

        foreach ($steps as [$status, $minutesBeforeStart]) {
            $activated = $status === DispatchStatus::Dispatched;
            $this->asOf($this->ago($startedAgo + $minutesBeforeStart), fn () => app(RecordAuditEvent::class)->handle(
                $activated ? $this->manager : $operator,
                $job,
                $activated ? 'dispatch.activated' : 'dispatch.status_updated',
                ['status' => $before->value],
                ['status' => $status->value],
            ));
            if ($status === $job->status) {
                return;
            }
            $before = $status;
        }
    }

    private function seedRejectedAndDraftJobs(): void
    {
        $todayLate = $this->now->setTime(23, 0);
        $later = $this->now->addHours(3)->min($todayLate)->max($this->now->addMinutes(10))->utc();
        $rejected = $this->job(self::JOB_REJECTED, DispatchStatus::Scheduled, $later, 3);
        $assignment = $this->crew($rejected, self::OPERATOR_REJECTED, AssignmentResponse::Pending);
        $this->unit($rejected, self::CRANE_READY);
        $this->asOf($this->ago(20), fn () => app(RespondToDispatchAssignment::class)->handle(
            $this->operators[self::OPERATOR_REJECTED],
            $rejected->refresh(),
            $assignment->refresh(),
            AssignmentResponse::Rejected,
            'I have a medical check-up this afternoon and cannot reach the site in time.',
            $rejected->version,
        ));

        $this->job(self::JOB_DRAFT_TOMORROW, DispatchStatus::Draft, $this->manila(1, 8), 6, [
            'priority' => DispatchPriority::Priority,
            'requirements' => ['Certified crane operator', '50T mobile crane'],
        ]);
    }

    private function seedUpcomingJobs(): void
    {
        // Nobody and nothing "ready" is booked tomorrow; crewed work starts on day 2.
        $crews = [
            [self::OPERATOR_EXPIRING_CERT, self::CRANE_FUEL_OVER],
            [self::OPERATOR_DISPATCHED, self::TRUCK_PM_DUE_SOON],
            [self::OPERATOR_DELAYED, self::CRANE_EXPIRING_PERMIT],
        ];

        for ($index = 0; $index < 16; $index++) {
            $day = 2 + intdiv($index * 12, 16);
            $job = $this->job(sprintf('DSP-SCN-12%02d', $index), DispatchStatus::Scheduled, $this->manila($day, $index % 2 === 0 ? 7 : 13));
            // One crewed job every other slot; consecutive crewed days use different crews.
            if ($index % 2 === 0 && $day < 8) {
                [$username, $code] = $crews[intdiv($index, 2) % count($crews)];
                $this->crew($job, $username, $index % 4 === 0 ? AssignmentResponse::Accepted : AssignmentResponse::Pending);
                $this->unit($job, $code);
            }
        }

        foreach ([['DSP-SCN-1301', 4, 'Client postponed the pour; lift no longer needed.'], ['DSP-SCN-1302', 6, 'Duplicate booking raised by the client.']] as [$reference, $day, $reason]) {
            $job = $this->job($reference, DispatchStatus::Scheduled, $this->manila($day, 9));
            $this->asOf($this->ago(180), fn () => app(CancelDispatchJob::class)->handle($this->manager, $job->refresh(), $reason, $job->version));
        }
    }

    private function seedHistory(): void
    {
        $monday = $this->now->startOfWeek()->subWeek();

        for ($index = 0; $index < 10; $index++) {
            $start = $monday->addDays($index % 6)->setTime($index < 6 ? 7 : 13, 0)->utc();
            $late = $index % 3 === 1;
            $finished = $start->addHours(4)->addMinutes($late ? 75 : -20);
            $reference = sprintf('DSP-SCN-11%02d', $index);
            $job = $this->job($reference, DispatchStatus::Completed, $start, 4, [
                'completed_at' => $finished,
            ]);
            $job->forceFill(['completed_at' => $finished, 'activated_at' => $start->subHour()])->save();
            $username = [self::OPERATOR_READY_1, self::OPERATOR_READY_2, self::OPERATOR_READY_3][$index % 3];
            $assigned = $start->subHours(3);
            $this->crew($job, $username, until: $finished, assigned: $assigned, responded: $start->subHours(2));
            $this->unit($job, [self::CRANE_READY, self::TRUCK_READY, 'EQP-601'][$index % 3], $finished, $assigned);
            $this->report($job, $username, $start, $finished);

            if ($late) {
                DispatchJobDelay::query()->create([
                    'workspace_key' => 'operations',
                    'dispatch_job_id' => $job->id,
                    'reported_by' => $this->operators[$username]->id,
                    'context' => DelayContext::Transit,
                    'reason' => DelayReason::Traffic,
                    'reason_label' => DelayReason::Traffic->label(),
                    'estimated_minutes' => 60,
                    'notes' => 'Heavy traffic on EDSA.',
                    'job_version' => 1,
                    'reported_at' => $start->addMinutes(20),
                    'command_id' => (string) Str::uuid(),
                ]);
            }
        }
    }

    private function report(DispatchJob $job, string $username, CarbonImmutable $start, CarbonImmutable $finished): void
    {
        JobReport::query()->create([
            'dispatch_job_id' => $job->id,
            'author_id' => $this->operators[$username]->id,
            'started_at' => $start,
            'ended_at' => $finished,
            'work_summary' => $job->title.' completed at '.$job->site.'.',
            'remarks' => 'Area cleared and client representative informed.',
            'recorded_at' => $finished,
            'submitted_at' => $finished->addMinutes(10),
            'signer_name' => 'Site representative',
            'signer_role' => 'Project engineer',
            'signed_at' => $finished->addMinutes(8),
        ]);
    }

    private function seedIncomingWork(): void
    {
        $client = Client::query()->firstOrCreate(['code' => 'C1-CL-0901'], [
            'company_name' => 'Filinvest Alabang Developments',
            'contact_person' => 'Engr. Maricel Santos',
            'phone' => '+63 917 555 0901',
            'email' => 'maricel.santos@example.com',
            'address' => 'Filinvest City, Muntinlupa City',
            'status' => 'active',
        ]);

        foreach ([
            [self::SERVICE_REQUEST_1, 'Precast balcony slab lifting – Tower 2', 'Filinvest City, Muntinlupa City', 2, DispatchPriority::Priority],
            [self::SERVICE_REQUEST_2, 'Transformer replacement lift', 'Meralco Substation, Balintawak, Quezon City', 3, DispatchPriority::Routine],
        ] as [$reference, $project, $location, $days, $priority]) {
            ServiceRequest::query()->create([
                'reference' => $reference,
                'client_id' => $client->id,
                'created_by' => $this->manager->id,
                'business_line' => BusinessLine::Service,
                'project_name' => $project,
                'service_type' => 'crane_lift',
                'location' => $location,
                'site_notes' => 'Gate pass required; toolbox talk before lift.',
                'scheduled_date' => $this->manila($days, 8),
                'priority' => $priority,
                'status' => ServiceRequestStatus::Submitted,
                'requirements' => ['Mobile crane', 'Certified crane operator'],
            ]);
        }

        $rental = RentalReservation::query()->create([
            'reference' => self::RENTAL_DELIVERY,
            'client_id' => $client->id,
            'created_by' => $this->manager->id,
            'approved_by' => $this->manager->id,
            'status' => RentalReservationStatus::Reserved,
            'start_date' => $this->now->addDays(5)->toDateString(),
            'end_date' => $this->now->addDays(18)->toDateString(),
            'delivery_location' => 'Filinvest City, Muntinlupa City',
            'fulfillment_mode' => RentalFulfillmentMode::Delivery,
            'notes' => 'Deliver with fuel topped up.',
            'total_cents' => 6_300_000,
        ]);
        $rental->items()->create([
            'operational_asset_id' => $this->assets['EQP-601']->id,
            'quantity' => 1,
            'rate_cents' => 450_000,
            'line_total_cents' => 6_300_000,
        ]);
    }

    /** Keeps the current month above one 25-row calendar page whatever today's date is. */
    private function fillCurrentMonth(): void
    {
        $monthStart = $this->now->startOfMonth();
        $existing = DispatchJob::query()
            ->whereBetween('scheduled_start', [$monthStart->utc(), $this->now->endOfMonth()->utc()])
            ->count();

        for ($index = 0; $index < max(0, 34 - $existing); $index++) {
            $day = $monthStart->addDays(($index * 3) % $this->now->daysInMonth);
            $start = $day->setTime(8 + $index % 6, 0)->utc();
            $past = $day->lt($this->now->startOfDay());
            // Tomorrow stays free of crewed work: these filler jobs carry no crew.
            $job = $this->job(sprintf('DSP-SCN-14%02d', $index), $past ? DispatchStatus::Completed : DispatchStatus::Scheduled, $start);

            if ($past) {
                $job->forceFill(['completed_at' => $start->addHours(4), 'activated_at' => $start->subHour()])->save();
                $this->report($job, self::OPERATOR_TOWER, $start, $start->addHours(4));
            }
        }
    }
}
