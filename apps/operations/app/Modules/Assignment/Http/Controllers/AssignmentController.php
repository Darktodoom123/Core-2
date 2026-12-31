<?php

namespace App\Modules\Assignment\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Actions\AssignDispatchResources;
use App\Modules\Assignment\Actions\ReassignDispatchResources;
use App\Modules\Assignment\Http\Requests\AssignDispatchResourcesRequest;
use App\Modules\Assignment\Http\Requests\ReassignDispatchResourcesRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Queries\OpenShiftsAfterReplacement;
use App\Platform\Gpt\Actions\SaveReviewedSuggestion;
use App\Platform\Gpt\Services\BlockerAdviceAttribution;
use Illuminate\Http\RedirectResponse;

final class AssignmentController extends Controller
{
    public function assign(AssignDispatchResourcesRequest $request, DispatchJob $dispatchJob, AssignDispatchResources $action, SaveReviewedSuggestion $saveReviewed, BlockerAdviceAttribution $attribution): RedirectResponse
    {
        $adviceId = $request->integer('advice_id') ?: null;
        $optionId = $request->integer('option_id') ?: null;
        $personnel = $request->validated('personnel', []);
        $assets = $request->validated('assets', []);
        $version = $request->validated('version') !== null ? (int) $request->validated('version') : null;
        $craneTypeConfirmations = $request->validated('crane_type_confirmations', []);

        if ($adviceId !== null && $optionId === null && $version !== null) {
            $saveReviewed->handle($request->user(), $dispatchJob, $personnel, $assets, $version, $adviceId, $craneTypeConfirmations);
        } else {
            $proposal = $attribution->before($request->user(), $dispatchJob, $adviceId, $optionId);
            try {
                $action->handle($request->user(), $dispatchJob, $personnel, $assets, $version, $craneTypeConfirmations);
                $attribution->after($request->user(), $dispatchJob, $proposal, 'assign', $personnel, $assets);
            } finally {
                $attribution->release();
            }
        }

        return to_route('dispatch-jobs.show', $dispatchJob)->with('flash', [
            'tone' => 'success',
            'message' => "Resources were assigned to {$dispatchJob->reference}.",
        ]);
    }

    public function reassign(
        ReassignDispatchResourcesRequest $request,
        DispatchJob $dispatchJob,
        ReassignDispatchResources $action,
        BlockerAdviceAttribution $attribution,
        OpenShiftsAfterReplacement $openShifts,
    ): RedirectResponse {
        $proposal = $attribution->before($request->user(), $dispatchJob, $request->integer('advice_id') ?: null, $request->integer('option_id') ?: null);
        try {
            $result = $action->handle(
                $request->user(),
                $dispatchJob,
                $request->validated('end_personnel_assignment_ids', []),
                $request->validated('end_asset_assignment_ids', []),
                $request->validated('personnel', []),
                $request->validated('assets', []),
                $request->validated('reason'),
                (int) $request->validated('version'),
                $request->validated('crane_type_confirmations', []),
            );
            $attribution->after($request->user(), $dispatchJob, $proposal, 'reassign', $request->validated('personnel', []), $request->validated('assets', []), $request->validated('end_personnel_assignment_ids', []), $request->validated('end_asset_assignment_ids', []), ! $result->approvalRequested());
        } finally {
            $attribution->release();
        }

        $stillOnShift = $result->approvalRequested() ? [] : $openShifts->for($dispatchJob, $request->validated('end_personnel_assignment_ids', []), $request->user());

        return to_route('dispatch-jobs.show', $dispatchJob)->with('flash', [
            'tone' => 'success',
            'message' => $result->approvalRequested()
                ? "The reassignment for {$dispatchJob->reference} was sent for independent approval."
                : 'Assignments were updated for '.$dispatchJob->reference.'.',
            ...($stillOnShift === [] ? [] : ['open_shifts' => $stillOnShift]),
        ]);
    }
}
