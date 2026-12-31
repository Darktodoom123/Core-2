<?php

namespace App\Platform\Reporting\Actions;

use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Platform\Reporting\Exports\ReportExportLimits;
use App\Platform\Reporting\Jobs\GenerateReportExportJob;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Reporting\Support\ReportPeriod;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

class CreateReportExportAction
{
    private const int STUCK_PROCESSING_AFTER_SECONDS = 360;

    public function __construct(
        private readonly RecordAuditEvent $recordAudit,
        private readonly ReportExportCatalog $catalog,
        private readonly ReportExportLimits $limits,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     */
    public function execute(User $user, ReportExportType $type, string $format, array $filters = []): ReportExport
    {
        $this->catalog->authorize($user, $type);
        $format = strtolower($format);
        if ($type->coversPeriod()) {
            $filters = ReportPeriod::fillDays($filters, now());
        }
        $this->limits->assertFits($user, $type, $format, $filters);
        ksort($filters);
        $fingerprint = hash('sha256', json_encode([
            'user_id' => $user->id,
            'export_type' => $type->value,
            'format' => $format,
            'filters' => $filters,
        ], JSON_THROW_ON_ERROR));

        try {
            return DB::transaction(function () use ($user, $type, $format, $filters, $fingerprint): ReportExport {
                $existing = ReportExport::query()
                    ->where('request_fingerprint', $fingerprint)
                    ->lockForUpdate()
                    ->first();

                if ($existing !== null) {
                    $stuckProcessing = $existing->status === ReportExportStatus::Processing
                        && $existing->started_at !== null
                        && $existing->started_at->lte(now()->subSeconds(self::STUCK_PROCESSING_AFTER_SECONDS));

                    $isActivelyInFlight = in_array($existing->status, [ReportExportStatus::Queued, ReportExportStatus::Processing], true)
                        && ! $existing->isExpired()
                        && ! $stuckProcessing;

                    if ($isActivelyInFlight) {
                        return $existing;
                    }

                    $updates = ['request_fingerprint' => null];
                    if ($stuckProcessing) {
                        $updates['status'] = ReportExportStatus::Failed;
                        $updates['error_message'] = 'Export generation timed out. Please retry or request a new export.';
                    }

                    $existing->update($updates);
                    if ($stuckProcessing) {
                        $this->recordAudit->handle(
                            actor: $user,
                            subject: $existing,
                            action: 'report_export.failed',
                            after: [
                                'reason' => 'stale_processing_timeout',
                            ]
                        );
                    }
                }

                $export = ReportExport::query()->create([
                    'user_id' => $user->id,
                    'export_type' => $type,
                    'format' => $format,
                    'status' => ReportExportStatus::Queued,
                    'filters' => $filters,
                    'authorization_snapshot' => [
                        'user_id' => $user->id,
                        'permissions' => $user->getAllPermissions()->pluck('name')->sort()->values()->all(),
                    ],
                    'request_fingerprint' => $fingerprint,
                    // Legacy readers use expires_at until all consumers adopt download_expires_at.
                    'expires_at' => now()->addDay(),
                    'download_expires_at' => now()->addDay(),
                    'purge_at' => now()->addDays(7),
                ]);

                $this->recordAudit->handle(
                    actor: $user,
                    subject: $export,
                    action: 'report_export.requested',
                    after: [
                        'export_type' => $type->value,
                        'format' => $format,
                        'filters' => $filters,
                    ]
                );

                GenerateReportExportJob::dispatch($export->id)->onQueue('reports');

                return $export;
            });
        } catch (QueryException $e) {
            $existing = ReportExport::query()
                ->where('request_fingerprint', $fingerprint)
                ->first();

            if ($existing !== null) {
                return $existing;
            }

            throw $e;
        }
    }
}
