<?php

namespace App\Modules\Dispatch\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Actions\DecideApprovalRequest;
use App\Modules\Dispatch\Enums\ApprovalStatus;
use App\Modules\Dispatch\Http\Requests\DecideApprovalRequestRequest;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\HoursOfService\Queries\OpenShiftsAfterReplacement;
use App\Platform\Audit\Actions\RecordAuditEvent;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

final class ApprovalRequestController extends Controller
{
    public function decide(
        DecideApprovalRequestRequest $request,
        ApprovalRequest $approvalRequest,
        DecideApprovalRequest $action,
        OpenShiftsAfterReplacement $openShifts,
    ): RedirectResponse {
        $status = ApprovalStatus::from($request->validated('status'));
        $reason = $request->validated('reason');

        $decided = $action->handle($request->user(), $approvalRequest, $status, $reason);
        $job = $status === ApprovalStatus::Approved && $decided->kind === 'reassignment_override' ? $decided->subject : null;
        $stillOnShift = $job instanceof DispatchJob
            ? $openShifts->for($job, $decided->requested_changes['end_personnel_ids'] ?? [], $request->user())
            : [];

        return back()->with('flash', [
            'tone' => 'success',
            'message' => "Approval request was {$status->value}.",
            ...($stillOnShift === [] ? [] : ['open_shifts' => $stillOnShift]),
        ]);
    }

    public function withdraw(
        Request $request,
        ApprovalRequest $approvalRequest,
        RecordAuditEvent $audit,
    ): RedirectResponse {
        $actor = $request->user();
        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:1000'],
        ]);
        $rawReason = $validated['reason'] ?? null;
        $reason = is_string($rawReason) && trim($rawReason) !== ''
            ? trim($rawReason)
            : 'Withdrawn by requester.';

        DB::transaction(function () use ($actor, $approvalRequest, $reason, $audit): void {
            /** @var ApprovalRequest $locked */
            $locked = ApprovalRequest::query()->lockForUpdate()->findOrFail($approvalRequest->id);
            Gate::forUser($actor)->authorize('withdraw', $locked);

            $before = ['status' => $locked->status->value];
            $locked->update([
                'status' => ApprovalStatus::Rejected,
                'decided_by' => $actor->id,
                'decided_at' => now(),
                'reason' => $reason,
            ]);

            $audit->handle(
                $actor,
                $locked,
                'approval.withdrawn',
                $before,
                ['status' => ApprovalStatus::Rejected->value],
                $reason,
            );
        });

        return back()->with('flash', [
            'tone' => 'info',
            'message' => 'Approval request was withdrawn.',
        ]);
    }
}
