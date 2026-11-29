<?php

declare(strict_types=1);

namespace App\Platform\Tracking\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Platform\Tracking\Contracts\TrackingClientInterface;
use App\Platform\Tracking\Exceptions\TrackingServiceUnavailableException;
use App\Platform\Tracking\Http\Requests\AssetLocationHistoryRequest;
use App\Platform\Tracking\Services\AssetTripHistoryBuilder;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Log;

final class AssetLocationHistoryController extends Controller
{
    /** The Tracking history endpoint caps each request at this many rows. */
    private const HISTORY_LIMIT = 1000;

    /** Tracking stores UTC timestamps; this format avoids '+' and 'T' in query strings. */
    private const DATE_FORMAT = 'Y-m-d H:i:s';

    public function index(
        AssetLocationHistoryRequest $request,
        OperationalAsset $operationalAsset,
        TrackingClientInterface $tracking,
        AssetTripHistoryBuilder $builder,
    ): JsonResponse {
        $day = $request->businessDay();

        try {
            $samples = $tracking->queryLocationHistory([
                'operational_asset_id' => $operationalAsset->id,
                'date_from' => $day->startOfDay()->utc()->format(self::DATE_FORMAT),
                'date_to' => $day->endOfDay()->utc()->format(self::DATE_FORMAT),
                'order_by' => 'captured_at',
                'order_direction' => 'asc',
                'limit' => self::HISTORY_LIMIT,
            ]);
        } catch (TrackingServiceUnavailableException $exception) {
            Log::warning('Asset trip history unavailable', [
                'asset_id' => $operationalAsset->id,
                'date' => $day->format('Y-m-d'),
                'error' => $exception->getMessage(),
            ]);

            return response()->json([
                'message' => 'Trip history is unavailable because the tracking service is not responding. Try again in a few minutes.',
                'error' => 'tracking_unavailable',
            ], 503, ['Retry-After' => '5']);
        }

        return response()->json([
            'data' => [
                'asset_id' => $operationalAsset->id,
                'date' => $day->format('Y-m-d'),
                'timezone' => AssetLocationHistoryRequest::BUSINESS_TIMEZONE,
                'retention_days' => AssetLocationHistoryRequest::retentionDays(),
                ...$builder->build($samples, self::HISTORY_LIMIT),
            ],
        ]);
    }
}
