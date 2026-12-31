<?php

namespace App\Shared\Assets\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Support\FleetHistoryAssetFilter;
use App\Shared\Support\KeysetPage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Fleet-wide maintenance work order log (FR-AST-004): open, blocking and released orders, newest first. */
final class FleetMaintenanceHistoryController extends Controller
{
    private const STATES = ['all', 'open', 'blocking', 'released', 'override'];

    public function index(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $state = $request->query('state', 'all');
        abort_unless(is_string($state) && in_array($state, self::STATES, true), 422);

        $query = MaintenanceWorkOrder::query()
            ->with(['asset', 'technician:id,name', 'releaseVerifier:id,name'])
            ->whereIn('operational_asset_id', FleetHistoryAssetFilter::visibleAssetIds($user, $request));

        match ($state) {
            'open' => $query->whereNull('released_at'),
            'blocking' => $query->whereNull('released_at')->where('dispatch_blocking', true),
            'released' => $query->whereNotNull('released_at'),
            'override' => $query->whereNotNull('release_override_reason'),
            default => null,
        };
        FleetHistoryAssetFilter::applyDays($query, $request, 'created_at', FleetHistoryAssetFilter::MAINTENANCE_DAY);

        return response()->json(KeysetPage::respond(
            $query,
            $request,
            'created_at',
            static fn (MaintenanceWorkOrder $order): array => [
                'id' => (int) $order->id,
                'defect' => $order->defect,
                'status' => $order->status,
                'created_at' => $order->created_at?->toIso8601String(),
                'dispatch_blocking' => (bool) $order->dispatch_blocking,
                'completed_at' => $order->completed_at?->toIso8601String(),
                'released_at' => $order->released_at?->toIso8601String(),
                'work_performed' => $order->work_performed ?? [],
                'parts' => $order->parts ?? [],
                'remarks' => $order->remarks,
                'technician_name' => $order->technician?->name,
                'release_verified_by_name' => $order->releaseVerifier?->name,
                'release_override_reason' => $order->release_override_reason,
                'asset' => FleetHistoryAssetFilter::assetRef($order->asset),
            ],
        ));
    }
}
