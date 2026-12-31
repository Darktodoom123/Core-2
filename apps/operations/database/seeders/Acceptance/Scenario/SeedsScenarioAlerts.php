<?php

namespace Database\Seeders\Acceptance\Scenario;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Actions\CreateDvirInspectionAction;
use App\Modules\Dvir\Enums\DvirCheckStatus;
use App\Modules\Dvir\Enums\DvirInspectionType;
use App\Modules\Dvir\Http\Requests\Api\V1\CreateDvirInspectionRequest;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Gpt\Enums\GptRecommendationStatus;
use App\Platform\Gpt\Models\GptRecommendation;
use App\Platform\Gpt\Services\BoundedContextBuilder;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchAssignmentNotification;
use App\Platform\Notifications\DispatchCompletionNotification;
use App\Platform\Notifications\DispatchDelayNotification;
use App\Platform\Notifications\DispatchScheduleChangeNotification;
use App\Platform\Notifications\Models\Notification;
use App\Platform\Notifications\OfficeAlertNotification;
use App\Platform\Safety\Actions\AcknowledgeSosIncident;
use App\Platform\Safety\Actions\CancelSosIncident;
use App\Platform\Safety\Actions\ResolveSosIncident;
use App\Platform\Safety\Actions\TriggerSosIncident;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Models\SosIncident;
use App\Shared\Assets\Models\UnitLink;
use Illuminate\Support\Str;

/** DVIR lockout, SOS history, notifications, audit trail and AI recommendations. */
trait SeedsScenarioAlerts
{
    /** Start calm: close the base SOS and leave no stray pending AI proposals. */
    private function calmBaseState(): void
    {
        // The base fixture has this person on shift on a crane, which needs a certificate.
        User::query()->where('name', 'Browser Crane Operator')->firstOrFail()->personnelCredentials()->create([
            'kind' => 'operator_certification',
            'credential_number' => 'SCN-BASE-OPR',
            'credential_type' => 'TESDA NC II Mobile Crane Operation',
            'status' => 'active',
            'issued_at' => now()->subYear(),
            'expires_at' => now()->addYears(2),
        ]);

        foreach (SosIncident::query()->unresolved()->get() as $incident) {
            $this->asOf($this->ago(0), function () use ($incident): void {
                app(AcknowledgeSosIncident::class)->handle($this->manager, $incident);
                app(ResolveSosIncident::class)->handle($this->manager, $incident, SosResolutionCode::AssetSecured, 'Boom sensor checked and reset.');
            });
        }

        GptRecommendation::query()
            ->where('status', GptRecommendationStatus::PendingReview->value)
            ->get()
            ->each(fn (GptRecommendation $recommendation) => $recommendation->update(['status' => GptRecommendationStatus::Stale]));
    }

    private function seedDvirFailure(): void
    {
        $driver = $this->operators[self::DRIVER_DVIR];
        $asset = $this->assets[self::TRUCK_DVIR_FAILED];
        UnitLink::query()->create(['operational_asset_id' => $asset->id, 'user_id' => $driver->id, 'linked_at' => $this->ago(100)]);

        $this->asOf($this->ago(90), function () use ($driver, $asset): void {
            $request = CreateDvirInspectionRequest::create('/', 'POST', [
                'inspection_type' => DvirInspectionType::PRE_TRIP->value,
                'operational_asset_id' => $asset->id,
                'has_defects' => true,
                'signature_captured' => true,
                'starting_odometer_km' => 91000,
                'remarks' => 'Puddle under the unit after start-up.',
                'checks' => [[
                    'category' => 'Hydraulics',
                    'label' => 'Hydraulic hoses and fittings',
                    'status' => DvirCheckStatus::CRITICAL->value,
                    'notes' => 'Active hydraulic oil leak at the main line.',
                ]],
            ]);
            $request->setContainer(app())->setRedirector(app('redirect'));
            $request->setUserResolver(fn () => $driver);
            $request->validateResolved();

            app(CreateDvirInspectionAction::class)->execute($request, $driver);
        });
    }

    private function seedSosHistory(): void
    {
        foreach ([
            [21, self::OPERATOR_READY_1, SosIncidentCategory::VehicularAccident, 'Minor bump at the gate.', SosResolutionCode::WorkerSafe],
            [14, self::OPERATOR_READY_2, SosIncidentCategory::SiteAccident, 'Rigger slipped near the outrigger.', SosResolutionCode::MedicalAssistance],
            [8, self::OPERATOR_TOWER, SosIncidentCategory::OtherImmediateDanger, 'Sudden strong wind during a lift.', SosResolutionCode::AssetSecured],
            [4, self::OPERATOR_READY_3, SosIncidentCategory::Unclassified, 'Button held by mistake.', null],
        ] as [$daysAgo, $username, $category, $note, $resolution]) {
            $moment = $this->manila(-$daysAgo, 10, 15);
            $incident = $this->asOf($moment, fn () => app(TriggerSosIncident::class)->handle($this->operators[$username], [
                'category' => $category,
                'worker_note' => $note,
                'device_activated_at' => now()->toIso8601String(),
                'latitude' => 14.5547,
                'longitude' => 121.0244,
                'accuracy_metres' => 8,
            ], (string) Str::uuid())->incident);

            $this->asOf($moment->addMinutes(2), function () use ($incident, $resolution): void {
                if ($resolution === null) {
                    app(CancelSosIncident::class)->handle($this->manager, $incident, 'False alarm confirmed by phone.');

                    return;
                }

                app(AcknowledgeSosIncident::class)->handle($this->manager, $incident);
                app(ResolveSosIncident::class)->handle($this->manager, $incident, $resolution, 'Checked with the crew; work resumed safely.');
            });
        }
    }

    private function seedNotificationsAndAudit(): void
    {
        $kinds = [
            [DispatchAssignmentNotification::class, 'dispatch.assigned', 'Crew assigned to %s.', [self::JOB_DISPATCHED, self::JOB_EN_ROUTE, 'DSP-SCN-1202']],
            [DispatchCompletionNotification::class, 'dispatch.completed', '%s was completed.', ['DSP-SCN-1100', 'DSP-SCN-1101', 'DSP-SCN-1102', 'DSP-SCN-1103', 'DSP-SCN-1104', 'DSP-SCN-1105']],
            [DispatchDelayNotification::class, 'dispatch.delayed', 'A delay was reported on %s.', [self::JOB_DELAYED]],
            [DispatchScheduleChangeNotification::class, 'dispatch.schedule_changed', 'The schedule of %s changed.', [self::JOB_RESCHEDULED_YESTERDAY]],
            [OfficeAlertNotification::class, 'fuel.submitted', 'New fuel request linked to %s.', [self::JOB_WORKING, self::JOB_EN_ROUTE]],
            [OfficeAlertNotification::class, 'safety.hos_cap_reached', 'An operator on %s reached the 10-hour limit.', ['DSP-SCN-1106', 'DSP-SCN-1107']],
            [OfficeAlertNotification::class, 'inspection.dvir_lockout', 'A unit booked for %s was locked out by DVIR.', [self::JOB_EN_ROUTE]],
        ];
        $jobs = DispatchJob::query()->whereIn('reference', array_merge(...array_column($kinds, 3)))->get()->keyBy('reference');

        for ($index = 0; $index < 42; $index++) {
            [$type, $event, $message, $references] = $kinds[$index % count($kinds)];
            $job = $jobs[$references[intdiv($index, count($kinds)) % count($references)]];
            $at = $this->ago(30 + $index * 170);
            (new Notification)->forceFill([
                'id' => (string) Str::uuid(),
                'type' => $type,
                'notifiable_type' => $this->manager->getMorphClass(),
                'notifiable_id' => $this->manager->id,
                'dispatch_job_id' => $job->id,
                'data' => [
                    'event' => $event,
                    'message' => sprintf($message, $job->reference),
                    'dispatch_job_id' => $job->id,
                    'reference' => $job->reference,
                ],
                'read_at' => $index > 14 ? $at->addHour() : null,
                'created_at' => $at,
                'updated_at' => $at,
            ])->save();
        }

        $job = DispatchJob::query()->where('reference', self::JOB_RESCHEDULED_YESTERDAY)->firstOrFail();
        $this->asOf($this->manila(-1, 15, 30), fn () => app(RecordAuditEvent::class)->handle(
            $this->manager,
            $job,
            'dispatch.rescheduled',
            ['scheduled_start' => $job->scheduled_start->subDay()->toIso8601String(), 'version' => 1],
            ['scheduled_start' => $job->scheduled_start->toIso8601String(), 'version' => 2],
            'Client asked to move the lift by one day.',
        ));
    }

    private function seedRecommendations(): void
    {
        $job = DispatchJob::query()->where('reference', self::JOB_DRAFT_TOMORROW)->firstOrFail();
        $operator = $this->operators[self::OPERATOR_READY_1];
        $crane = $this->assets[self::CRANE_READY];
        $hash = app(BoundedContextBuilder::class)->buildForDispatchJob($job)['context_hash'];

        foreach ([
            GptRecommendationStatus::PendingReview,
            GptRecommendationStatus::Accepted,
            GptRecommendationStatus::Accepted,
            GptRecommendationStatus::Rejected,
        ] as $index => $status) {
            $pending = $status === GptRecommendationStatus::PendingReview;
            GptRecommendation::query()->create([
                'subject_type' => $job->getMorphClass(),
                'subject_id' => $job->id,
                'requested_by' => $this->manager->id,
                'purpose' => 'dispatch_assignment',
                'context_hash' => $hash,
                'input_references' => ['job_reference' => $job->reference],
                'recommendation' => [
                    'summary' => "Assign {$operator->name} with {$crane->code} to this lift.",
                    'reasons' => ['Valid certificate and available tomorrow.', 'Crane passed its workshop inspection.'],
                    'assumptions' => ['Availability stays unchanged until confirmed.'],
                    'conflicts' => [],
                    'proposed_personnel' => [['user_id' => $operator->id, 'name' => $operator->name, 'role' => 'crane_operator', 'assignment_type' => 'crane_operator']],
                    'proposed_assets' => [['operational_asset_id' => $crane->id, 'asset_code' => $crane->code, 'name' => $crane->name, 'assignment_type' => 'crane']],
                    'job_version' => $job->version,
                ],
                'conflicts' => [],
                'model' => 'gpt-5-mini',
                'status' => $status,
                'prompt_summary' => 'Scenario dispatch context.',
                'response_summary' => 'Scenario recommendation.',
                'usage' => ['prompt_tokens' => 120, 'completion_tokens' => 80, 'total_tokens' => 200],
                'cost_usd' => 0.0004,
                'generated_at' => $this->ago($pending ? 5 : 1500 * $index),
                'latency_ms' => 900,
                'decided_by' => $pending ? null : $this->manager->id,
                'decided_at' => $pending ? null : $this->ago(1400 * $index),
                'expires_at' => $pending ? $this->now->addDay()->utc() : null,
                'purge_at' => $this->now->addDays(30)->utc(),
            ]);
        }
    }
}
