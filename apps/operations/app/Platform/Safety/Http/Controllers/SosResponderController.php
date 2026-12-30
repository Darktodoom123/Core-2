<?php

namespace App\Platform\Safety\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Safety\Actions\AcknowledgeSosIncident;
use App\Platform\Safety\Actions\CancelSosIncident;
use App\Platform\Safety\Actions\ResolveSosIncident;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Http\Requests\AcknowledgeSosIncidentRequest;
use App\Platform\Safety\Http\Requests\CancelSosIncidentRequest;
use App\Platform\Safety\Http\Requests\ResolveSosIncidentRequest;
use App\Platform\Safety\Http\Resources\SosIncidentResource;
use App\Platform\Safety\Models\SosIncident;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

final class SosResponderController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', SosIncident::class);
        $scope = $request->query('scope', 'active');
        $query = SosIncident::query()->with(['reporter', 'dispatchJob', 'operationalAsset', 'acknowledgedBy', 'resolvedBy', 'cancelledBy']);

        if ($scope === 'history') {
            $query->whereIn('status', [SosIncidentStatus::Resolved->value, SosIncidentStatus::Cancelled->value])
                ->orderByRaw('COALESCE(resolved_at, cancelled_at, received_at) DESC');
        } elseif ($scope === 'all') {
            $query->latest('received_at');
        } else {
            $query->unresolved()->latest('received_at');
        }

        $incidents = $query->limit(100)->get();

        return response()->json(['data' => SosIncidentResource::collection($incidents)]);
    }

    public function show(Request $request, SosIncident $sosIncident): JsonResponse
    {
        Gate::authorize('view', $sosIncident);

        return response()->json(['data' => new SosIncidentResource($sosIncident->load(['reporter', 'dispatchJob', 'operationalAsset', 'acknowledgedBy', 'resolvedBy', 'cancelledBy']))]);
    }

    public function acknowledge(AcknowledgeSosIncidentRequest $request, SosIncident $sosIncident, AcknowledgeSosIncident $action): JsonResponse|RedirectResponse
    {
        $updated = $action->handle($request->user(), $sosIncident)->load(['dispatchJob', 'operationalAsset', 'acknowledgedBy']);

        return $this->respond($request, $updated, 'Emergency acknowledged.');
    }

    public function resolve(ResolveSosIncidentRequest $request, SosIncident $sosIncident, ResolveSosIncident $action): JsonResponse|RedirectResponse
    {
        $updated = $action->handle(
            $request->user(),
            $sosIncident,
            SosResolutionCode::from((string) $request->validated('resolution_code')),
            (string) $request->validated('resolution_notes'),
            $this->seenRepeats($request),
        )->load(['dispatchJob', 'operationalAsset', 'acknowledgedBy']);

        return $this->respond($request, $updated, 'Emergency resolved.');
    }

    public function cancel(CancelSosIncidentRequest $request, SosIncident $sosIncident, CancelSosIncident $action): JsonResponse|RedirectResponse
    {
        $updated = $action->handle($request->user(), $sosIncident, (string) $request->validated('cancellation_reason'), $this->seenRepeats($request))
            ->load(['dispatchJob', 'operationalAsset', 'acknowledgedBy']);

        return $this->respond($request, $updated, 'False alarm recorded.');
    }

    /** The number of repeated presses on the screen when the dialog was opened (BR-SOS-009). */
    private function seenRepeats(Request $request): ?int
    {
        $seen = $request->validate(['repeat_count' => ['nullable', 'integer', 'min:0']])['repeat_count'] ?? null;

        return $seen === null ? null : (int) $seen;
    }

    private function respond(Request $request, SosIncident $incident, string $message): JsonResponse|RedirectResponse
    {
        if ($request->wantsJson()) {
            return response()->json(['data' => new SosIncidentResource($incident)]);
        }

        return redirect()->back()->with('flash', [
            'tone' => 'success',
            'message' => $message,
        ]);
    }
}
