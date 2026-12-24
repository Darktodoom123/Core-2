<?php

namespace App\Platform\Reporting\Actions;

use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Attachments\Actions\UploadAttachmentAction;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Notifications\DispatchCompletionNotification;
use App\Platform\Notifications\Jobs\SendQueuedNotificationJob;
use App\Platform\Reporting\Data\JobReportSaveResult;
use App\Platform\Reporting\Models\JobReport;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonInterface;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Saves a job's one completion record: what the crew did, the ending meter
 * and the site sign-off. Sending it again for the same job updates the
 * record. There is no review step; the operator completes the job.
 */
class SubmitJobReport
{
    private const RECORD_FIELDS = [
        'started_at',
        'ended_at',
        'ending_meter_value',
        'meter_type',
        'latitude',
        'longitude',
        'work_summary',
        'remarks',
        'signer_name',
        'signer_role',
        'signed_at',
    ];

    public function __construct(
        private readonly UploadAttachmentAction $uploadAttachmentAction,
        private readonly RecordAuditEvent $recordAuditEvent,
    ) {}

    /**
     * A version recorded on a device before the stored one is not applied, so
     * an offline command replayed late cannot undo a newer correction; it is
     * kept in the audit trail instead. Without `recorded_at` (older clients)
     * the save counts as recorded now.
     *
     * Files upload after the record commits, so no storage I/O runs inside the
     * transaction. Managers are told first, so a failed upload cannot hide a
     * saved record. A file already on the record is not attached again.
     *
     * @param  array{dispatch_job_id: int, recorded_at?: string|null, started_at?: string|null, ended_at?: string|null, ending_meter_value?: float|int|null, meter_type?: string|null, latitude?: float|null, longitude?: float|null, work_summary: string, remarks?: string|null, signer_name?: string|null, signer_role?: string|null, signed_at?: string|null, attachments?: array<int, mixed>}  $data
     */
    public function execute(User $author, array $data): JobReportSaveResult
    {
        $recordedAt = $this->recordedAt($data['recorded_at'] ?? null);

        $result = DB::transaction(function () use ($author, $data, $recordedAt): JobReportSaveResult {
            // Locking the job serializes saves, so a job never gets two records.
            $job = DispatchJob::query()->lockForUpdate()->findOrFail($data['dispatch_job_id']);
            if (! in_array($job->status, [DispatchStatus::Working, DispatchStatus::Completed], true)) {
                throw ValidationException::withMessages([
                    'dispatch_job_id' => 'Completion records can only be submitted while a dispatch is working or completed.',
                ]);
            }
            $report = JobReport::query()->where('dispatch_job_id', $job->id)->first();

            if ($report !== null && $report->recorded_at !== null && $recordedAt->lt($report->recorded_at)) {
                $this->recordAuditEvent->handle($author, $report, 'job_report.stale_version_ignored', $this->snapshot($report), [
                    ...array_intersect_key($data, array_flip(self::RECORD_FIELDS)),
                    'recorded_at' => $recordedAt->toIso8601String(),
                ], 'A newer version of this completion record was already saved.');

                return new JobReportSaveResult($report, created: false, applied: false);
            }

            $created = $report === null;
            $before = $created ? null : $this->snapshot($report);

            $report ??= new JobReport(['dispatch_job_id' => $job->id, 'author_id' => $author->id]);
            $report->fill([
                ...array_intersect_key($data, array_flip(self::RECORD_FIELDS)),
                'recorded_at' => $recordedAt,
                'submitted_at' => now(),
            ]);
            $report->save();

            $this->applyEndingMeter($author, $job, $report);
            $this->recordAuditEvent->handle(
                $author,
                $report,
                $created ? 'job_report.submitted' : 'job_report.updated',
                $before,
                $this->snapshot($report),
            );

            return new JobReportSaveResult($report, $created, applied: true);
        });

        if ($result->created) {
            $this->notifyManagers($result->report);
        }

        $this->attachNewFiles($author, $result->report, $data['attachments'] ?? []);

        return $result;
    }

    /** The device's save time, never later than now; now when the client sent none. */
    private function recordedAt(?string $value): CarbonInterface
    {
        $now = now();

        if ($value === null) {
            return $now;
        }

        $recordedAt = Carbon::parse($value);

        return $recordedAt->gt($now) ? $now : $recordedAt;
    }

    /**
     * Skips any file whose checksum is already on the record, so resending
     * after a partial upload does not duplicate evidence.
     *
     * @param  array<int, mixed>  $files
     */
    private function attachNewFiles(User $author, JobReport $report, array $files): void
    {
        $attached = $report->attachments()->pluck('checksum_sha256')->flip()->all();

        foreach ($files as $file) {
            if (! $file instanceof UploadedFile) {
                continue;
            }

            $checksum = hash_file('sha256', $file->getRealPath());
            if ($checksum === false || isset($attached[$checksum])) {
                continue;
            }

            $this->uploadAttachmentAction->execute($author, $report, $file, 'report_attachment');
            $attached[$checksum] = true;
        }
    }

    /**
     * A higher reading moves each assigned asset's meter forward. A lower one
     * stays on the record and is flagged, since a meter cannot run backwards.
     */
    private function applyEndingMeter(User $author, DispatchJob $job, JobReport $report): void
    {
        if ($report->ending_meter_value === null || $report->meter_type === 'none') {
            return;
        }

        $assetIds = $job->assetAssignments()
            ->whereNull('active_until')
            ->pluck('operational_asset_id')
            ->map(static fn (mixed $id): int => (int) $id)
            ->unique()
            ->sort()
            ->values()
            ->all();

        if ($assetIds === []) {
            return;
        }

        $assets = OperationalAsset::query()
            ->whereIn('id', $assetIds)
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        $reportFamily = $this->meterFamily($report->meter_type);
        if ($reportFamily === null) {
            $distinctAssetFamilies = $assets
                ->map(fn (OperationalAsset $asset): ?string => $this->meterFamily($asset->meter_type))
                ->filter()
                ->unique();
            if ($distinctAssetFamilies->count() > 1) {
                return;
            }
        }

        $reading = (float) $report->ending_meter_value;

        foreach ($assets as $asset) {
            if ($asset->meter_type === 'none') {
                continue;
            }

            $assetFamily = $this->meterFamily($asset->meter_type);
            if ($reportFamily !== null && $assetFamily !== null && $assetFamily !== $reportFamily) {
                continue;
            }

            $current = $asset->meter_value === null ? null : (float) $asset->meter_value;

            if ($current !== null && $reading < $current) {
                $this->recordAuditEvent->handle($author, $report, 'job_report.meter_below_current', null, [
                    'asset_id' => $asset->id,
                    'asset_meter_value' => $current,
                    'reported_meter_value' => $reading,
                ]);

                continue;
            }

            if ($current === null || $reading > $current) {
                $asset->update(['meter_value' => $reading]);
                $this->recordAuditEvent->handle(
                    $author,
                    $asset,
                    'asset.meter_updated_from_report',
                    ['meter_value' => $current],
                    ['meter_value' => $reading, 'job_report_id' => $report->id],
                );
            }
        }
    }

    private function meterFamily(?string $meterType): ?string
    {
        return match ($meterType) {
            'odometer_km', 'odometer' => 'distance',
            'engine_hours', 'hour_meter' => 'hours',
            default => null,
        };
    }

    private function notifyManagers(JobReport $report): void
    {
        $managers = User::query()
            ->where('is_active', true)
            ->role(RoleName::OperationsManager->value)
            ->get();

        foreach ($managers as $manager) {
            SendQueuedNotificationJob::dispatch($manager, new DispatchCompletionNotification($report->job, $report));
        }
    }

    /** @return array<string, mixed> */
    private function snapshot(JobReport $report): array
    {
        return [
            'dispatch_job_id' => $report->dispatch_job_id,
            'ending_meter_value' => $report->ending_meter_value,
            'meter_type' => $report->meter_type,
            'signer_name' => $report->signer_name,
            'recorded_at' => $report->recorded_at?->toIso8601String(),
            'submitted_at' => $report->submitted_at?->toIso8601String(),
        ];
    }
}
