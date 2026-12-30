<?php

namespace App\Platform\Reporting\Jobs;

use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportStatus;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Platform\Reporting\Exports\ReportExportLimits;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Reporting\Support\CsvFormulaGuard;
use App\Platform\Storage\Contracts\StorageFallbackServiceInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Mpdf\Config\ConfigVariables;
use Mpdf\Config\FontVariables;
use Mpdf\Mpdf;
use Mpdf\Output\Destination;
use Throwable;

class GenerateReportExportJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 2;

    /** @var list<int> */
    public array $backoff = [10, 30];

    public int $timeout = 300;

    /** @var list<array{0: string, 1: string|int|float|null}> totals printed with the rows, set while the job runs */
    private array $summary = [];

    private ?string $dateBasis = null;

    public function __construct(
        public readonly string $exportId
    ) {
        $this->queue = 'reports';
        $this->onQueue('reports');
    }

    public function handle(RecordAuditEvent $recordAudit, ReportExportCatalog $catalog): void
    {
        $isRetryAttempt = $this->job !== null && $this->attempts() > 1;
        $export = DB::transaction(function () use ($isRetryAttempt): ?ReportExport {
            $lockedExport = ReportExport::query()->lockForUpdate()->find($this->exportId);
            if (! $lockedExport instanceof ReportExport) {
                return null;
            }

            $canClaim = $lockedExport->status === ReportExportStatus::Queued
                || ($isRetryAttempt && $lockedExport->status === ReportExportStatus::Processing);

            if (! $canClaim) {
                return null;
            }

            $lockedExport->update([
                'status' => ReportExportStatus::Processing,
                'started_at' => now(),
                'generation_attempts' => $lockedExport->generation_attempts + 1,
            ]);

            return $lockedExport->fresh();
        });

        if (! $export instanceof ReportExport) {
            return;
        }

        $temporaryPath = null;
        $relativePath = null;

        try {
            $user = $export->user;
            $catalog->authorize($user, $export->export_type);
            $dataset = $catalog->dataset($export->export_type);
            $format = strtolower($export->format);
            $filename = $export->export_type->filenamePrefix().'-'.$export->id.'.'.$format;
            $relativePath = 'exports/'.$filename;

            $temporaryPath = 'exports/.'.$filename.'.part';
            $headers = $dataset->headers();
            $filters = $export->resolvedFilters();
            $rows = $dataset->rows($user, $filters);
            $this->summary = $dataset->summary($user, $filters);
            $this->dateBasis = $dataset->dateBasisLabel();

            $rowCount = match ($format) {
                'csv' => $this->writeCsv($temporaryPath, $headers, $rows),
                'pdf' => $this->writePdf($temporaryPath, $export, $headers, $rows),
                default => throw new \InvalidArgumentException('Unsupported export format.'),
            };
            $this->promote($temporaryPath, $relativePath);
            $temporaryPath = null;

            $targetDisk = $this->targetDisk();
            $fileSize = Storage::disk($targetDisk)->size($relativePath);
            $checksum = $this->checksum($relativePath);
            if ($checksum === false) {
                throw new \RuntimeException('Unable to calculate export checksum.');
            }

            $completed = DB::transaction(function () use ($relativePath, $fileSize, $format, $checksum, $rowCount): ?ReportExport {
                $lockedExport = ReportExport::query()->lockForUpdate()->find($this->exportId);
                if (! $lockedExport instanceof ReportExport || ! $lockedExport->status->canTransitionTo(ReportExportStatus::Completed)) {
                    return null;
                }

                $lockedExport->update([
                    'status' => ReportExportStatus::Completed,
                    'request_fingerprint' => null,
                    'file_path' => $relativePath,
                    'file_size_bytes' => $fileSize,
                    'mime_type' => $format === 'pdf' ? 'application/pdf' : 'text/csv; charset=UTF-8',
                    'checksum_sha256' => $checksum,
                    'row_count' => $rowCount,
                    'completed_at' => now(),
                ]);

                return $lockedExport->fresh();
            });

            if ($completed instanceof ReportExport) {
                $recordAudit->handle(
                    actor: $user,
                    subject: $completed,
                    action: 'report_export.completed',
                    after: [
                        'file_path' => $relativePath,
                        'row_count' => $rowCount,
                        'file_size_bytes' => $fileSize,
                    ]
                );
            } elseif (Storage::disk($targetDisk)->exists($relativePath)) {
                Storage::disk($targetDisk)->delete($relativePath);
            }
        } catch (Throwable $e) {
            $targetDisk = $this->targetDisk();
            if ($temporaryPath !== null && Storage::disk($targetDisk)->exists($temporaryPath)) {
                Storage::disk($targetDisk)->delete($temporaryPath);
            }
            if ($relativePath !== null && Storage::disk($targetDisk)->exists($relativePath)) {
                Storage::disk($targetDisk)->delete($relativePath);
            }

            $isNonRetryable = $e instanceof \LengthException
                || $e instanceof AuthorizationException
                || $e instanceof \InvalidArgumentException;
            $isFinalAttempt = $this->job === null || $this->attempts() >= $this->tries || $isNonRetryable;

            if ($isFinalAttempt) {
                $errorMessage = $this->safeErrorMessage($e);
                $failed = DB::transaction(function () use ($errorMessage): ?ReportExport {
                    $lockedExport = ReportExport::query()->lockForUpdate()->find($this->exportId);
                    if (! $lockedExport instanceof ReportExport || ! $lockedExport->status->canTransitionTo(ReportExportStatus::Failed)) {
                        return null;
                    }

                    $lockedExport->update([
                        'status' => ReportExportStatus::Failed,
                        'request_fingerprint' => null,
                        'error_message' => $errorMessage,
                    ]);

                    return $lockedExport->fresh();
                });

                if ($failed instanceof ReportExport) {
                    $recordAudit->handle(
                        actor: $failed->user,
                        subject: $failed,
                        action: 'report_export.failed',
                        after: [
                            'reason' => class_basename($e),
                        ]
                    );
                }

                if ($this->job !== null && $isNonRetryable) {
                    $this->fail($e);
                }
            } else {
                DB::transaction(function (): void {
                    $lockedExport = ReportExport::query()->lockForUpdate()->find($this->exportId);
                    if (
                        $lockedExport instanceof ReportExport
                        && $lockedExport->status === ReportExportStatus::Processing
                        && $lockedExport->status->canTransitionTo(ReportExportStatus::Queued)
                    ) {
                        $lockedExport->update([
                            'status' => ReportExportStatus::Queued,
                        ]);
                    }
                });
            }

            throw $e;
        }
    }

    public function failed(Throwable $e): void
    {
        $errorMessage = $this->safeErrorMessage($e);
        $partPath = null;

        $failed = DB::transaction(function () use ($errorMessage, &$partPath): ?ReportExport {
            $lockedExport = ReportExport::query()->lockForUpdate()->find($this->exportId);
            if (
                ! $lockedExport instanceof ReportExport
                || ! in_array($lockedExport->status, [ReportExportStatus::Queued, ReportExportStatus::Processing], true)
                || ! $lockedExport->status->canTransitionTo(ReportExportStatus::Failed)
            ) {
                return null;
            }

            $filename = $lockedExport->export_type->filenamePrefix().'-'.$lockedExport->id.'.'.strtolower($lockedExport->format);
            $partPath = 'exports/.'.$filename.'.part';

            $lockedExport->update([
                'status' => ReportExportStatus::Failed,
                'request_fingerprint' => null,
                'error_message' => $errorMessage,
            ]);

            return $lockedExport->fresh();
        });

        if ($partPath !== null) {
            try {
                $targetDisk = $this->targetDisk();
                if (Storage::disk($targetDisk)->exists($partPath)) {
                    Storage::disk($targetDisk)->delete($partPath);
                }
            } catch (Throwable) {
                // Best-effort cleanup of orphaned partial export artifacts.
            }
        }

        if ($failed instanceof ReportExport) {
            app(RecordAuditEvent::class)->handle(
                actor: $failed->user,
                subject: $failed,
                action: 'report_export.failed',
                after: [
                    'reason' => class_basename($e),
                ]
            );
        }
    }

    private function safeErrorMessage(Throwable $e): string
    {
        return $e instanceof \LengthException
            ? $e->getMessage()
            : 'Export generation failed. Please retry or contact support.';
    }

    /** @param list<string> $headers
     * @param  iterable<list<string|int|float|null>>  $rows
     */
    protected function writeCsv(string $temporaryPath, array $headers, iterable $rows): int
    {
        $stream = tmpfile();
        if ($stream === false) {
            throw new \RuntimeException('Unable to open private export stream.');
        }

        fputcsv($stream, array_map([$this, 'sanitizeCsvValue'], $headers));
        $rowCount = 0;
        foreach ($rows as $row) {
            if (++$rowCount > ReportExportLimits::CSV_ROWS) {
                fclose($stream);
                throw new \LengthException('The export exceeds the 10,000 row limit.');
            }
            fputcsv($stream, array_map([$this, 'sanitizeCsvValue'], $row));
        }
        if ($this->summary !== []) {
            fwrite($stream, "\n");
            foreach ($this->summary as $total) {
                fputcsv($stream, array_map([$this, 'sanitizeCsvValue'], $total));
            }
        }

        rewind($stream);
        Storage::disk($this->targetDisk())->put($temporaryPath, $stream);
        fclose($stream);

        return $rowCount;
    }

    /** @param list<string> $headers
     * @param  iterable<list<string|int|float|null>>  $rows
     */
    protected function writePdf(string $temporaryPath, ReportExport $export, array $headers, iterable $rows): int
    {
        $boundedRows = [];
        foreach ($rows as $row) {
            if (count($boundedRows) >= ReportExportLimits::PDF_ROWS) {
                throw new \LengthException('PDF exports are limited to 1,000 rows. Use CSV for larger exports.');
            }
            $boundedRows[] = $row;
        }

        $rendererTempDir = $this->pdfTemporaryDirectory($export);

        try {
            Storage::disk($this->targetDisk())->put($temporaryPath, $this->generatePdfContent($export, $headers, $boundedRows, $rendererTempDir));
        } finally {
            File::deleteDirectory($rendererTempDir);
        }

        return count($boundedRows);
    }

    /**
     * mPDF creates and mutates font-cache data under its temporary directory.
     * A per-export directory prevents concurrent workers from racing on that
     * cache while keeping all renderer artifacts in local temporary storage.
     */
    protected function pdfTemporaryDirectory(ReportExport $export): string
    {
        try {
            $directory = Storage::disk('private')->path('export-tmp/'.$export->id);
        } catch (Throwable) {
            $directory = storage_path('app/temp/mpdf_cache/export-tmp/'.$export->id);
        }
        File::ensureDirectoryExists($directory, 0700, true);

        return $directory;
    }

    /**
     * Render only server-authored, escaped text. No remote assets, templates,
     * paths, or user-provided HTML are accepted by this writer.
     *
     * @param  list<string>  $headers
     * @param  list<list<mixed>>  $rows
     */
    protected function generatePdfContent(ReportExport $export, array $headers, array $rows, string $tempDir): string
    {
        $defaultConfig = (new ConfigVariables)->getDefaults();
        $fontConfig = (new FontVariables)->getDefaults();

        $pdf = new Mpdf([
            'mode' => 'utf-8',
            // Wide datasets read better in landscape.
            'format' => count($headers) > 8 ? 'A4-L' : 'A4',
            'tempDir' => $tempDir,
            'fontDir' => $defaultConfig['fontDir'],
            'fontdata' => $fontConfig['fontdata'],
            'default_font' => 'dejavusanscondensed',
        ]);

        $pdf->WriteHTML($this->buildPdfHtml($export, $headers, $rows));

        return $pdf->Output('', Destination::STRING_RETURN);
    }

    /**
     * Render only server-authored markup. Dataset values are text nodes, never
     * trusted HTML, stylesheets, paths, or assets supplied by a requester.
     *
     * @param  list<string>  $headers
     * @param  list<list<mixed>>  $rows
     */
    protected function buildPdfHtml(ReportExport $export, array $headers, array $rows): string
    {

        $headerHtml = implode('', array_map(
            fn (string $header): string => '<th>'.$this->escapeHtml($header).'</th>',
            $headers,
        ));
        $rowHtml = implode('', array_map(function (array $row): string {
            return '<tr>'.implode('', array_map(
                fn (mixed $value): string => '<td>'.$this->escapeHtml($value).'</td>',
                $row,
            )).'</tr>';
        }, $rows));

        $html = '<!doctype html><html><head><meta charset="utf-8"><style>'
            .'body{font-family:sans-serif;font-size:8pt;color:#16181d}h1{font-size:15pt;margin:0 0 2pt}'
            .'.meta{color:#5b6170;margin:0 0 8pt}table{border-collapse:collapse;width:100%}'
            .'th,td{border-bottom:0.5pt solid #d0d3d9;padding:3pt 4pt;text-align:left;vertical-align:top}'
            .'th{background:#16181d;color:#fff;font-size:7pt;text-transform:uppercase}'
            .'tr:nth-child(even) td{background:#f5f6f8}table.totals{width:auto;margin:0 0 10pt}</style></head><body>'
            .'<h1>'.$this->escapeHtml($export->export_type->label()).'</h1>'
            .'<p class="meta">Generated '.$this->escapeHtml(now()->toIso8601String()).' · '.count($rows).' rows</p>'
            .$this->pdfPeriodHtml($export)
            .$this->pdfSummaryHtml()
            .'<table><thead><tr>'.$headerHtml.'</tr></thead><tbody>'.$rowHtml.'</tbody></table>'
            .'</body></html>';

        return $html;
    }

    private function pdfPeriodHtml(ReportExport $export): string
    {
        if ($this->dateBasis === null) {
            return '';
        }

        return '<p class="meta">Period: '.$this->escapeHtml($export->periodLabel()).' (Manila) · Dates used: '.$this->escapeHtml($this->dateBasis).'</p>';
    }

    private function pdfSummaryHtml(): string
    {
        if ($this->summary === []) {
            return '';
        }

        return '<table class="totals"><tbody>'.implode('', array_map(
            fn (array $total): string => '<tr><td>'.$this->escapeHtml($total[0]).'</td><td>'.$this->escapeHtml($total[1]).'</td></tr>',
            $this->summary,
        )).'</tbody></table>';
    }

    private function sanitizeCsvValue(mixed $value): string
    {
        return CsvFormulaGuard::sanitize($value);
    }

    private function escapeHtml(mixed $value): string
    {
        return htmlspecialchars((string) ($value ?? ''), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    }

    protected function promote(string $temporaryPath, string $relativePath): void
    {
        Storage::disk($this->targetDisk())->move($temporaryPath, $relativePath);
    }

    protected function checksum(string $relativePath): string|false
    {
        $disk = $this->targetDisk();
        $stream = Storage::disk($disk)->readStream($relativePath);
        if ($stream === null || ! is_resource($stream)) {
            return false;
        }

        $ctx = hash_init('sha256');
        hash_update_stream($ctx, $stream);
        fclose($stream);

        return hash_final($ctx);
    }

    protected function targetDisk(): string
    {
        $desiredDisk = (string) config('filesystems.protected_disk', 'r2-private');

        return app(StorageFallbackServiceInterface::class)->resolveProtectedDisk($desiredDisk);
    }
}
