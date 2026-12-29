<?php

declare(strict_types=1);

namespace App\Modules\Assignment\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Assignment\Http\Requests\OperatorRosterRequest;
use App\Modules\Assignment\Queries\OpenJobsForOperator;
use App\Modules\Assignment\Queries\OperatorRosterQuery;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class DispatchResourceOperatorsController extends Controller
{
    public function index(OperatorRosterRequest $request, OperatorRosterQuery $roster): JsonResponse
    {
        return response()->json($roster->page($request->filters()));
    }

    public function openJobs(Request $request, int $user, OpenJobsForOperator $jobs): JsonResponse
    {
        /** @var User $viewer */
        $viewer = $request->user();
        abort_unless($viewer->can(PermissionName::AssignmentsCreate->value) && OperatorRosterQuery::canView($viewer), 403);

        $operator = User::query()->role(RoleName::CraneOperator->value)->findOrFail($user, ['id', 'name', 'is_active', 'suspended_at']);

        return response()->json($jobs->list($viewer, $operator));
    }
}
