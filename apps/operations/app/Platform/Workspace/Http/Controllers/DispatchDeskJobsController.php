<?php

namespace App\Platform\Workspace\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Workspace\Http\Requests\DispatchDeskJobsRequest;
use App\Platform\Workspace\Queries\DispatchAttentionRules;
use App\Platform\Workspace\Queries\DispatchDeskJobsQuery;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Illuminate\Http\JsonResponse;

final class DispatchDeskJobsController extends Controller
{
    public function __invoke(DispatchDeskJobsRequest $request, DispatchDeskJobsQuery $query, DispatchAttentionRules $attention): JsonResponse
    {
        $filters = $request->filters();
        $page = $query->paginate($request->user(), $filters);
        $jobs = $page->getCollection();
        $causes = $attention->causesFor($request->user(), array_values($jobs->modelKeys()));
        $countFilters = [...$filters, 'attention' => false, 'needs_assignment' => false, 'stage' => null];

        return response()->json([
            'jobs' => array_map(
                static fn (array $job): array => [...$job, 'attention_causes' => $causes[$job['id']] ?? []],
                OperationsWorkspaceViewModel::jobs($jobs),
            ),
            'total' => $page->total(),
            'current_page' => $page->currentPage(),
            // The calendar asks once for its whole window and says when it is not all there.
            'last_page' => $filters['calendar'] ? 1 : $page->lastPage(),
            'truncated' => $filters['calendar'] && $page->total() > $page->perPage(),
            'per_page' => $page->perPage(),
            'attention_total' => $query->attentionCount($request->user(), $countFilters),
            'needs_assignment_total' => $query->needsAssignmentCount($request->user(), $countFilters),
            'stage_counts' => $query->stageCounts($request->user(), $countFilters),
            'desk_counts' => $query->counts($request->user()),
        ]);
    }
}
