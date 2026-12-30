<?php

namespace App\Platform\Safety\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Safety\Actions\AcknowledgeSosIncident;
use App\Platform\Safety\Actions\CancelSosIncident;
use App\Platform\Safety\Actions\ResolveSosIncident;
use App\Platform\Safety\Data\SosHistoryFilters;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Http\Requests\AcknowledgeSosIncidentRequest;
use App\Platform\Safety\Http\Requests\CancelSosIncidentRequest;
use App\Platform\Safety\Http\Requests\ResolveSosIncidentRequest;
use App\Platform\Safety\Http\Resources\SosIncidentResource;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Queries\SosHistoryQuery;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

final class SosResponderController extends Controller
{
    public function index(Request $request, SosHistoryQuery $history): JsonResponse
    {
        Gate::authorize('viewAny', SosIncident::class);
        $scope = $request->query('scope', 'active');
        $query = SosIncident::query()->with(['reporter', 'dispatchJob', 'operationalAsset', 'acknowledgedBy', 'resolvedBy', 'cancelledBy']);

        if ($scope === 'history') {
            return $this->history($history, $this->historyFilters($request));
        }

        if ($scope === 'all') {
            $query->latest('received_at');
        } else {
            $query->unresolved()->latest('received_at');
        }

        $incidents = $query->limit(100)->get();

        return response()->json(['data' => SosIncidentResource::collection($incidents)]);
    }

    private function historyFilters(Request $request): SosHistoryFilters
    {
        $includeOpen = $request->boolean('include_open');
        $input = $request->validate([
            'include_open' => ['nullable', 'boolean'],
            'search' => ['nullable', 'string', 'max:100'],
            'outcome' => ['nullable', 'string', Rule::in(['all', 'resolved', 'cancelled', ...($includeOpen ? ['active'] : [])])],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', Rule::when($request->filled('from'), ['after_or_equal:from'])],
            'page' => ['nullable', 'integer', 'min:1', 'max:100000'],
        ]);

        return new SosHistoryFilters(
            search: $input['search'] ?? null,
            outcome: $input['outcome'] ?? 'all',
            from: $input['from'] ?? null,
            to: $input['to'] ?? null,
            includeOpen: $includeOpen,
            page: (int) ($input['page'] ?? 1),
        );
    }

    private function history(SosHistoryQuery $history, SosHistoryFilters $filters): JsonResponse
    {
        $page = $history->paginate($filters);

        return response()->json([
            'data' => $history->rows($page->getCollection()),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                'from' => $page->firstItem(),
                'to' => $page->lastItem(),
            ],
            'counts' => $history->counts($filters),
        ]);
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
