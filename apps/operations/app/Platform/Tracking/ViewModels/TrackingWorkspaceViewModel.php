<?php

namespace App\Platform\Tracking\ViewModels;

use App\Platform\Geocoding\Services\PlaceNameResolver;
use App\Platform\Tracking\Data\LatestLocationDto;
use App\Platform\Tracking\Models\LocationUpdate;
use App\Shared\Assets\Enums\AssetCategory;
use Illuminate\Support\Collection;

final class TrackingWorkspaceViewModel
{
    /**
     * @param  Collection<int, LatestLocationDto>|Collection<int, LocationUpdate>|Collection<int, mixed>  $locations
     * @return array<int, array<string, mixed>>
     */
    public static function locations(Collection $locations): array
    {
        // Nearest addresses for every unit in one cache query; misses are
        // looked up in the background and arrive on the next refresh.
        $places = app(PlaceNameResolver::class)->describeMany(
            $locations->map(static fn ($location): array => [data_get($location, 'latitude'), data_get($location, 'longitude')]),
        );

        return array_map(
            static fn (array $row): array => $row + ['place' => self::placeFrom($places, $row['latitude'] ?? null, $row['longitude'] ?? null)],
            self::locationRows($locations),
        );
    }

    /**
     * @param  array<string, array<string, mixed>>  $places
     * @return array<string, mixed>|null
     */
    private static function placeFrom(array $places, mixed $latitude, mixed $longitude): ?array
    {
        if (! is_numeric($latitude) || ! is_numeric($longitude)) {
            return null;
        }

        return $places[PlaceNameResolver::key((float) $latitude, (float) $longitude)] ?? null;
    }

    /**
     * @param  Collection<int, LatestLocationDto>|Collection<int, LocationUpdate>|Collection<int, mixed>  $locations
     * @return array<int, array<string, mixed>>
     */
    private static function locationRows(Collection $locations): array
    {
        return $locations->map(static function ($location): array {
            if ($location instanceof LatestLocationDto) {
                return $location->toViewModel();
            }

            return [
                'id' => (int) $location->getKey(),
                'user' => [
                    'id' => (int) $location->user->getKey(),
                    'name' => $location->user->name,
                ],
                'asset' => $location->asset === null ? null : [
                    'id' => (int) $location->asset->getKey(),
                    'code' => $location->asset->code,
                    'name' => $location->asset->name,
                    'kind' => $location->asset->kind,
                    'subtype' => $location->asset->subtype,
                    'category' => AssetCategory::fromAsset($location->asset->kind, $location->asset->subtype)->value,
                    'location' => $location->asset->location,
                ],
                'job' => $location->job === null ? null : [
                    'id' => (int) $location->job->getKey(),
                    'reference' => $location->job->reference,
                    'title' => $location->job->title,
                    'site' => $location->job->site,
                    'latest_delay' => ($latestDelay = $location->job->relationLoaded('latestDelay') ? $location->job->latestDelay : null) !== null ? [
                        'id' => (int) $latestDelay->getKey(),
                        'context' => [
                            'value' => $latestDelay->context->value,
                            'label' => $latestDelay->context->label(),
                        ],
                        'reason' => $latestDelay->reason->value,
                        'reason_label' => $latestDelay->reason_label ?? $latestDelay->reason->label(),
                        'estimated_minutes' => $latestDelay->estimated_minutes,
                        'notes' => $latestDelay->notes,
                        'reported_at' => $latestDelay->reported_at->toIso8601String(),
                        'created_at' => $latestDelay->created_at->toIso8601String(),
                        'operational_asset_id' => $latestDelay->operational_asset_id,
                    ] : null,
                ],
                'latitude' => $location->latitude !== null ? (float) $location->latitude : null,
                'longitude' => $location->longitude !== null ? (float) $location->longitude : null,
                'accuracy_metres' => $location->accuracy_metres !== null ? (float) $location->accuracy_metres : null,
                'speed' => $location->speed !== null ? (float) $location->speed : null,
                'remarks' => $location->remarks,
                'source' => $location->source,
                'sharing_enabled' => (bool) $location->sharing_enabled,
                'captured_at' => $location->captured_at?->toIso8601String(),
                'received_at' => $location->received_at?->toIso8601String(),
                'freshness_status' => $location->freshness_status,
            ];
        })->values()->all();
    }
}
