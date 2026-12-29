<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Http\Requests\DispatchAvailabilityRequest;
use App\Modules\Assignment\Queries\AssetCandidateQuery;
use App\Modules\Assignment\Queries\PersonnelCandidateQuery;
use App\Modules\Assignment\Services\DispatchResourceEligibility;
use App\Modules\Dispatch\Enums\DispatchStatus;
use App\Modules\Dispatch\Models\DispatchJob;
use Illuminate\Http\JsonResponse;

/**
 * Counts of who and what the assign pickers would offer in a window, for
 * someone choosing a time (FR-ASG-003). It reserves and stores nothing.
 */
final class DispatchAvailabilityController extends Controller
{
    /** No saved dispatch has this id. Null or 0 would match rentals without a dispatch in the shared checks. */
    private const int UNSAVED_JOB_ID = -1;

    public function __invoke(
        DispatchAvailabilityRequest $request,
        PersonnelCandidateQuery $personnel,
        AssetCandidateQuery $assets,
        DispatchResourceEligibility $eligibility,
    ): JsonResponse {
        $job = $this->jobInWindow($request);
        $assetCounts = [];
        foreach ($assets->availability($job) as $type => $count) {
            $assetCounts[$type] = ['label' => $eligibility->assetAssignmentLabel($type), ...$count];
        }

        return response()->json(['data' => [
            'starts_at' => $request->startsAt()->toIso8601String(),
            'ends_at' => $request->endsAt()->toIso8601String(),
            'personnel' => $personnel->availability($job),
            'assets' => $assetCounts,
        ]]);
    }

    /** The dispatch being moved, or a blank one, placed in the asked window and never saved. */
    private function jobInWindow(DispatchAvailabilityRequest $request): DispatchJob
    {
        $excludedId = $request->excludedJobId();
        $job = $excludedId === null
            ? (new DispatchJob)->forceFill(['id' => self::UNSAVED_JOB_ID, 'status' => DispatchStatus::Draft])
            : DispatchJob::query()->visibleTo($request->user())->findOrFail($excludedId);

        return $job->forceFill([
            'scheduled_start' => $request->startsAt(),
            'scheduled_end' => $request->endsAt(),
        ]);
    }
}
