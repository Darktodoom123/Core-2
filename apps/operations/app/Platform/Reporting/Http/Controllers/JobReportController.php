<?php

namespace App\Platform\Reporting\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Reporting\Models\JobReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

class JobReportController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $reports = JobReport::query()
            ->visibleTo($request->user())
            ->with(['job', 'author', 'attachments'])
            ->latest('submitted_at')
            ->paginate(25);

        return response()->json($reports);
    }

    public function show(JobReport $jobReport, Request $request): JsonResponse
    {
        Gate::authorize('view', $jobReport);

        $jobReport->load(['job', 'author', 'attachments']);

        return response()->json(['data' => $jobReport]);
    }
}
