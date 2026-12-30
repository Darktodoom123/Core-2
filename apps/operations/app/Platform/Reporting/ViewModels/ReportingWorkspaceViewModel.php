<?php

namespace App\Platform\Reporting\ViewModels;

use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\HoursOfService\Enums\DutyStatus;
use App\Modules\HoursOfService\Enums\StandbyReason;
use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Geocoding\Services\PlaceNameResolver;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Models\JobReport;
use App\Platform\Reporting\Models\ReportExport;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\URL;

final class ReportingWorkspaceViewModel
{
    /**
     * @param  Collection<int, ReportExport>  $exports
     * @return array<int, array<string, mixed>>
     */
    public static function reportExports(Collection $exports, User $actor): array
    {
        $gate = Gate::forUser($actor);

        return $exports->map(static function (ReportExport $export) use ($gate): array {
            $canDownload = $export->isDownloadable() && $gate->allows('download', $export);
            $canRetry = $gate->allows('retry', $export);

            return [
                'id' => (string) $export->getKey(),
                'export_type' => [
                    'value' => $export->export_type->value,
                    'label' => $export->export_type->label(),
                ],
                'format' => strtoupper($export->format),
                'status' => [
                    'value' => $export->status->value,
                    'label' => $export->status->label(),
                ],
                'filters' => $export->filters,
                'period_label' => $export->periodLabel(),
                'file_size_bytes' => $export->file_size_bytes,
                'row_count' => $export->row_count,
                'error_message' => $export->error_message,
                'expires_at' => $export->expires_at?->toIso8601String(),
                'created_at' => $export->created_at?->toIso8601String(),
                'completed_at' => $export->completed_at?->toIso8601String(),
                'is_downloadable' => $export->isDownloadable(),
                'can_download' => $canDownload,
                'is_expired' => $export->isExpired(),
                'download_url' => $canDownload
                    ? URL::temporarySignedRoute(
                        'operations.exports.download',
                        $export->download_expires_at ?? $export->expires_at ?? now()->addDay(),
                        ['export' => $export->getKey()],
                        absolute: false,
                    )
                    : null,
                'can_retry' => $canRetry,
                'retry_url' => $canRetry ? "/operations/reports/exports/{$export->getKey()}/retry" : null,
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int, JobReport>  $reports
     * @return array<int, array<string, mixed>>
     */
    public static function jobReports(Collection $reports): array
    {
        $jobIds = $reports->pluck('dispatch_job_id')->filter()->unique()->values()->all();

        $delayLogsByJob = [];
        if (! empty($jobIds)) {
            $dutyLogs = OperatorDutyLog::query()
                ->whereHas('shift', fn ($q) => $q->whereIn('dispatch_job_id', $jobIds))
                ->where(fn ($q) => $q->where('duty_status', DutyStatus::STANDBY->value)->orWhereNotNull('standby_reason'))
                ->with('shift:id,dispatch_job_id')
                ->orderBy('started_at')
                ->get();

            foreach ($dutyLogs as $log) {
                $jobId = (int) $log->shift->dispatch_job_id;
                if ($jobId > 0) {
                    $delayLogsByJob[$jobId][] = [
                        'id' => (int) $log->id,
                        'duty_status' => $log->duty_status->value,
                        'standby_reason' => $log->standby_reason instanceof StandbyReason ? $log->standby_reason->value : ($log->duty_status === DutyStatus::STANDBY ? 'standby' : ''),
                        'is_demurrage_billable' => (bool) $log->is_demurrage_billable,
                        'started_at' => $log->started_at->toIso8601String(),
                        'ended_at' => $log->ended_at?->toIso8601String(),
                        'duration_minutes' => $log->duration_minutes,
                    ];
                }
            }
        }

        $missingDvirJobIds = [];
        $missingFuelJobIds = [];
        foreach ($reports as $r) {
            $jid = (int) $r->dispatch_job_id;
            if ($jid <= 0) {
                continue;
            }
            if (! ($r->relationLoaded('job') && $r->job->relationLoaded('dvirInspections'))) {
                $missingDvirJobIds[] = $jid;
            }
            if (! ($r->relationLoaded('job') && $r->job->relationLoaded('fuelRequests'))) {
                $missingFuelJobIds[] = $jid;
            }
        }

        $dvirsByJob = [];
        if (! empty($missingDvirJobIds)) {
            $dvirs = DvirInspection::query()
                ->whereIn('dispatch_job_id', array_unique($missingDvirJobIds))
                ->get(['id', 'dispatch_job_id', 'inspection_type', 'has_defects', 'critical_defects_count']);
            foreach ($dvirs as $d) {
                $dvirsByJob[(int) $d->dispatch_job_id][] = [
                    'id' => (int) $d->id,
                    'reference' => sprintf('DVIR-%06d', $d->id),
                    'has_defects' => (bool) $d->has_defects,
                    'critical_defects_count' => (int) $d->critical_defects_count,
                ];
            }
        }

        $fuelByJob = [];
        if (! empty($missingFuelJobIds)) {
            $fuels = FuelRequest::query()
                ->whereIn('dispatch_job_id', array_unique($missingFuelJobIds))
                ->get(['id', 'dispatch_job_id', 'reference', 'quantity_litres']);
            foreach ($fuels as $f) {
                $fuelByJob[(int) $f->dispatch_job_id][] = [
                    'id' => (int) $f->id,
                    'reference' => (string) $f->reference,
                    'quantity_litres' => (string) $f->quantity_litres,
                ];
            }
        }

        $places = app(PlaceNameResolver::class)->describeMany(
            $reports->map(static fn (JobReport $report): array => [$report->latitude, $report->longitude]),
        );

        $meterFlags = self::meterFlagsForReports($reports);

        return $reports->map(static function (JobReport $report) use ($delayLogsByJob, $dvirsByJob, $fuelByJob, $places, $meterFlags): array {
            $dvirsList = $report->relationLoaded('job') && $report->job->relationLoaded('dvirInspections')
                ? $report->job->dvirInspections->map(static fn ($d): array => [
                    'id' => (int) $d->id,
                    'reference' => sprintf('DVIR-%06d', $d->id),
                    'has_defects' => (bool) $d->has_defects,
                    'critical_defects_count' => (int) $d->critical_defects_count,
                ])->values()->all()
                : ($dvirsByJob[(int) $report->dispatch_job_id] ?? []);

            $fuelsList = $report->relationLoaded('job') && $report->job->relationLoaded('fuelRequests')
                ? $report->job->fuelRequests->map(static fn ($f): array => [
                    'id' => (int) $f->id,
                    'reference' => (string) $f->reference,
                    'quantity_litres' => (string) $f->quantity_litres,
                ])->values()->all()
                : ($fuelByJob[(int) $report->dispatch_job_id] ?? []);

            return [
                'id' => (int) $report->getKey(),
                'dispatch_job_id' => (int) $report->dispatch_job_id,
                'job' => $report->relationLoaded('job') ? [
                    'id' => (int) $report->job->getKey(),
                    'reference' => $report->job->reference,
                    'title' => $report->job->title,
                ] : null,
                'author' => $report->relationLoaded('author') && $report->author !== null ? [
                    'id' => (int) $report->author->getKey(),
                    'name' => $report->author->name,
                ] : null,
                'work_summary' => $report->work_summary,
                'remarks' => $report->remarks,
                'ending_meter_value' => $report->ending_meter_value !== null ? (float) $report->ending_meter_value : null,
                'meter_type' => $report->meter_type,
                'meter_flag' => $meterFlags[(int) $report->getKey()] ?? null,
                'latitude' => $report->latitude !== null ? (float) $report->latitude : null,
                'longitude' => $report->longitude !== null ? (float) $report->longitude : null,
                'place' => self::placeFrom($places, $report->latitude, $report->longitude),
                'started_at' => $report->started_at?->toIso8601String(),
                'ended_at' => $report->ended_at?->toIso8601String(),
                'submitted_at' => $report->submitted_at?->toIso8601String(),
                'signer_name' => $report->signer_name,
                'signer_role' => $report->signer_role,
                'signed_at' => $report->signed_at?->toIso8601String(),
                'delay_logs' => $delayLogsByJob[(int) $report->dispatch_job_id] ?? [],
                'cross_references' => [
                    'associated_dvirs' => $dvirsList,
                    'associated_fuel_requests' => $fuelsList,
                ],
                'attachments' => $report->relationLoaded('attachments')
                    ? $report->attachments->map(static fn (Attachment $attachment): array => [
                        'id' => (int) $attachment->getKey(),
                        'kind' => $attachment->kind,
                        'original_filename' => $attachment->original_filename,
                        'mime_type' => $attachment->mime_type,
                        'size_bytes' => (int) $attachment->size_bytes,
                        'checksum_sha256' => $attachment->checksum_sha256,
                        'download_url' => "/operations/attachments/{$attachment->getKey()}/download",
                    ])->values()->all()
                    : [],
            ];
        })->values()->all();
    }

    /**
     * Batch-loads active "meter below current" audit flags for a set of job
     * reports. A flag stays active only while the report's current
     * ending_meter_value matches the flagged reported_meter_value, so a valid
     * resubmission clears the warning automatically.
     *
     * @param  Collection<int, JobReport>  $reports
     * @return array<int, array{
     *     asset_id: int,
     *     asset_code: string,
     *     asset_name: string,
     *     reported_meter_value: float,
     *     current_meter_value: float,
     *     meter_type: string|null,
     *     flagged_at: string|null
     * }>
     */
    public static function meterFlagsForReports(Collection $reports): array
    {
        $reportById = [];
        foreach ($reports as $report) {
            if ($report->ending_meter_value === null) {
                continue;
            }
            $reportById[(int) $report->getKey()] = $report;
        }

        if ($reportById === []) {
            return [];
        }

        $events = AuditEvent::query()
            ->where('action', 'job_report.meter_below_current')
            ->where('subject_type', (new JobReport)->getMorphClass())
            ->whereIn('subject_id', array_map('strval', array_keys($reportById)))
            ->orderByDesc('occurred_at')
            ->orderByDesc('id')
            ->get(['subject_id', 'after', 'occurred_at']);

        if ($events->isEmpty()) {
            return [];
        }

        $matchedEvents = [];
        $neededAssetIds = [];
        $loadedAssetsById = [];

        foreach ($reportById as $report) {
            if (! $report->relationLoaded('job')) {
                continue;
            }
            $job = $report->getRelation('job');
            if ($job instanceof DispatchJob && $job->relationLoaded('assetAssignments')) {
                foreach ($job->assetAssignments as $assignment) {
                    if (! $assignment->relationLoaded('asset')) {
                        continue;
                    }
                    $asset = $assignment->getRelation('asset');
                    if ($asset instanceof OperationalAsset) {
                        $loadedAssetsById[(int) $asset->getKey()] = $asset;
                    }
                }
            }
        }

        foreach ($events as $event) {
            $reportId = (int) $event->subject_id;
            if (isset($matchedEvents[$reportId]) || ! isset($reportById[$reportId])) {
                continue;
            }
            $after = is_array($event->after) ? $event->after : [];
            if (! isset($after['asset_id'], $after['asset_meter_value'], $after['reported_meter_value'])) {
                continue;
            }
            if (! is_numeric($after['asset_id']) || ! is_numeric($after['asset_meter_value']) || ! is_numeric($after['reported_meter_value'])) {
                continue;
            }

            $reported = (float) $after['reported_meter_value'];
            $currentReportMeter = (float) $reportById[$reportId]->ending_meter_value;

            // Only keep the flag when the report still carries the flagged reading.
            if (abs($currentReportMeter - $reported) >= 0.001) {
                continue;
            }

            $assetId = (int) $after['asset_id'];
            $matchedEvents[$reportId] = [
                'asset_id' => $assetId,
                'reported_meter_value' => $reported,
                'asset_meter_value' => (float) $after['asset_meter_value'],
                'flagged_at' => $event->occurred_at?->toIso8601String(),
            ];
            if (! isset($loadedAssetsById[$assetId])) {
                $neededAssetIds[$assetId] = $assetId;
            }
        }

        if ($matchedEvents === []) {
            return [];
        }

        if ($neededAssetIds !== []) {
            OperationalAsset::withTrashed()
                ->whereIn('id', array_values($neededAssetIds))
                ->get(['id', 'code', 'name', 'meter_type', 'meter_value'])
                ->each(static function (OperationalAsset $asset) use (&$loadedAssetsById): void {
                    $loadedAssetsById[(int) $asset->getKey()] = $asset;
                });
        }

        $flags = [];
        foreach ($matchedEvents as $reportId => $match) {
            $asset = $loadedAssetsById[$match['asset_id']] ?? null;
            $report = $reportById[$reportId];

            $flags[$reportId] = [
                'asset_id' => $match['asset_id'],
                'asset_code' => $asset instanceof OperationalAsset ? $asset->code : "Asset #{$match['asset_id']}",
                'asset_name' => $asset instanceof OperationalAsset ? $asset->name : '',
                'reported_meter_value' => $match['reported_meter_value'],
                'current_meter_value' => $asset instanceof OperationalAsset && $asset->meter_value !== null
                    ? (float) $asset->meter_value
                    : $match['asset_meter_value'],
                'meter_type' => $asset instanceof OperationalAsset && $asset->meter_type !== ''
                    ? $asset->meter_type
                    : $report->meter_type,
                'flagged_at' => $match['flagged_at'],
            ];
        }

        return $flags;
    }

    /**
     * @param  array<string, array<string, mixed>>  $places
     * @return array<string, mixed>|null
     */
    private static function placeFrom(array $places, mixed $latitude, mixed $longitude): ?array
    {
        if (! is_numeric($latitude) || ! is_numeric($longitude)) {
            return null;
        }

        return $places[PlaceNameResolver::key((float) $latitude, (float) $longitude)] ?? null;
    }
}
