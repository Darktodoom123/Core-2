<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Reporting\Http\Requests\DispatchReportRequest;
use App\Platform\Reporting\Http\Requests\OperatorReportRequest;
use App\Platform\Reporting\Http\Requests\OverviewReportRequest;
use App\Platform\Reporting\Http\Requests\UtilizationReportRequest;
use App\Platform\Reporting\Reports\DispatchOutcomeReport;
use App\Platform\Reporting\Reports\OperatorSummaryReport;
use App\Platform\Reporting\Reports\OverviewReport;
use App\Platform\Reporting\Reports\UtilizationReport;
use Illuminate\Http\JsonResponse;

/** The read-only reports of the Reports page (SRS S.6). */
final class ReportController extends Controller
{
    public function overview(OverviewReportRequest $request, OverviewReport $report, RecordAuditEvent $audit): JsonResponse
    {
        $period = $request->period();
        $data = $report->build($request->user(), $period);
        $audit->handle(
            actor: $request->user(),
            subject: $request->user(),
            action: 'reports.overview_viewed',
            after: ['from' => $period->from->toDateString(), 'to' => $period->to->toDateString()],
        );

        return $this->respond($data);
    }

    public function dispatch(DispatchReportRequest $request, DispatchOutcomeReport $report): JsonResponse
    {
        return $this->respond($report->build($request->user(), $request->period(), $request->outcome(), $request->page()));
    }

    public function operators(OperatorReportRequest $request, OperatorSummaryReport $report): JsonResponse
    {
        return $this->respond($report->build($request->period(), $request->page(), $request->first()));
    }

    public function utilization(UtilizationReportRequest $request, UtilizationReport $report): JsonResponse
    {
        return $this->respond($report->build($request->user(), $request->period(), $request->scope(), $request->sort(), $request->page()));
    }

    /** @param array<string, mixed> $data */
    private function respond(array $data): JsonResponse
    {
        return response()->json(['data' => $data], 200, ['Cache-Control' => 'no-store, private']);
    }
}
