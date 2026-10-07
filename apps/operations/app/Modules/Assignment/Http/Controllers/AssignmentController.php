<?php

namespace App\Modules\Assignment\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Actions\AssignDispatchResources;
use App\Modules\Assignment\Actions\ReassignDispatchResources;
use App\Modules\Assignment\Http\Requests\AssignDispatchResourcesRequest;
use App\Modules\Assignment\Http\Requests\ReassignDispatchResourcesRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Platform\Gpt\Services\BlockerAdviceAttribution;
use Illuminate\Http\RedirectResponse;

final class AssignmentController extends Controller
{
    public function assign(AssignDispatchResourcesRequest $request, DispatchJob $dispatchJob, AssignDispatchResources $action, BlockerAdviceAttribution $attribution): RedirectResponse
    {
        $version = $request->validated('version') !== null ? (int) $request->validated('version') : null;
        $proposal = $attribution->before($request->user(), $dispatchJob, $request->integer('advice_id') ?: null, $request->integer('option_id') ?: null);

        $action->handle(
            $request->user(),
            $dispatchJob,
            $request->validated('personnel', []),
            $request->validated('assets', []),
            $version,
        );
        $attribution->after($request->user(), $dispatchJob, $proposal, 'assign', $request->validated('personnel', []), $request->validated('assets', []));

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
    ): RedirectResponse {
        $proposal = $attribution->before($request->user(), $dispatchJob, $request->integer('advice_id') ?: null, $request->integer('option_id') ?: null);
        $result = $action->handle(
            $request->user(),
            $dispatchJob,
            $request->validated('end_personnel_assignment_ids', []),
            $request->validated('end_asset_assignment_ids', []),
            $request->validated('personnel', []),
            $request->validated('assets', []),
            $request->validated('reason'),
            (int) $request->validated('version'),
        );
        $attribution->after($request->user(), $dispatchJob, $proposal, 'reassign', $request->validated('personnel', []), $request->validated('assets', []), $request->validated('end_personnel_assignment_ids', []), $request->validated('end_asset_assignment_ids', []), ! $result->approvalRequested());

        return to_route('dispatch-jobs.show', $dispatchJob)->with('flash', [
            'tone' => 'success',
            'message' => $result->approvalRequested()
                ? "The reassignment for {$dispatchJob->reference} was sent for independent approval."
                : 'Assignments were updated for '.$dispatchJob->reference.'.',
        ]);
    }
}
