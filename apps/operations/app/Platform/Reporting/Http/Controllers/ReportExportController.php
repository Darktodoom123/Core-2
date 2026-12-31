<?php

namespace App\Platform\Reporting\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Reporting\Actions\CreateReportExportAction;
use App\Platform\Reporting\Actions\RetryReportExportAction;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Reporting\Exports\ReportExportCatalog;
use App\Platform\Reporting\Exports\ReportExportLimits;
use App\Platform\Reporting\Http\Requests\EstimateReportExportRequest;
use App\Platform\Reporting\Http\Requests\StoreReportExportRequest;
use App\Platform\Reporting\Models\ReportExport;
use App\Platform\Storage\Contracts\StorageFallbackServiceInterface;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

class ReportExportController extends Controller
{
    public function store(StoreReportExportRequest $request, CreateReportExportAction $createAction): RedirectResponse
    {
        $validated = $request->validated();
        $user = $request->user();

        $type = ReportExportType::from($validated['export_type']);
        $format = $validated['format'];

        $export = $createAction->execute($user, $type, $format, $request->filters());

        return back(fallback: route('operations', ['section' => 'reports']))->with('flash', [
            'tone' => 'success',
            'message' => $export->wasRecentlyCreated
                ? 'Export task requested. Your file is generating in the background.'
                : 'An identical export is already queued or generating.',
            'report_export_id' => (string) $export->getKey(),
        ]);
    }

    /** How many rows an export would have, so the form can say when it is too large for a file. */
    public function estimate(EstimateReportExportRequest $request, ReportExportCatalog $catalog, ReportExportLimits $limits): JsonResponse
    {
        $type = ReportExportType::from($request->validated('export_type'));
        $catalog->authorize($request->user(), $type);

        return response()->json($limits->estimate($request->user(), $type, $request->filters()), 200, ['Cache-Control' => 'no-store, private']);
    }

    public function download(Request $request, ReportExport $export, RecordAuditEvent $recordAudit): StreamedResponse|RedirectResponse
    {
        Gate::authorize('download', $export);

        $targetDisk = (string) config('filesystems.protected_disk', 'r2-private');
        $resolvedDisk = app(StorageFallbackServiceInterface::class)->resolveProtectedDisk($targetDisk);
        $activeDisk = Storage::disk($resolvedDisk)->exists((string) $export->file_path)
            ? $resolvedDisk
            : (Storage::disk('private')->exists((string) $export->file_path)
                ? 'private'
                : (Storage::disk('local')->exists((string) $export->file_path) ? 'local' : null));

        if (! $export->file_path || $activeDisk === null) {
            return back()->with('flash', [
                'tone' => 'error',
                'message' => 'The requested export file is no longer available or has expired.',
            ]);
        }

        $recordAudit->handle(
            actor: $request->user(),
            subject: $export,
            action: 'report_export.downloaded',
            after: [
                'file_path' => $export->file_path,
                'file_size_bytes' => $export->file_size_bytes,
            ]
        );

        if ($request->boolean('temporary_url')) {
            try {
                $url = Storage::disk($activeDisk)->temporaryUrl($export->file_path, now()->addMinutes(15));

                return redirect()->away($url);
            } catch (Throwable) {
                // Fallback to standard streamed download
            }
        }

        $filename = basename($export->file_path);

        return Storage::disk($activeDisk)->download($export->file_path, $filename, [
            'Content-Type' => $export->format === 'pdf' ? 'application/pdf' : 'text/csv; charset=UTF-8',
        ]);
    }

    public function retry(Request $request, ReportExport $export, RetryReportExportAction $retryAction): RedirectResponse
    {
        Gate::authorize('retry', $export);

        $result = $retryAction->execute($request->user(), $export);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => $result['queued']
                ? 'Export task retried and queued for generation.'
                : 'Export task is already queued for generation.',
        ]);
    }
}
