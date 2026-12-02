<?php

namespace App\Modules\Fuel\Services;

use App\Modules\Fuel\Enums\FuelSource;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Validation\ValidationException;

final class FuelStationCatalog
{
    public function defaultValidityHours(): int
    {
        return (int) config('fuel.po.default_validity_hours', 48);
    }

    public function minValidityHours(): int
    {
        return (int) config('fuel.po.min_validity_hours', 4);
    }

    public function maxValidityHours(): int
    {
        return (int) config('fuel.po.max_validity_hours', 168);
    }

    /**
     * @return list<array{code: string, name: string}>
     */
    public function stationsFor(FuelSource $source): array
    {
        $configured = config('fuel.stations.'.$source->value, []);
        if (! is_array($configured)) {
            return [];
        }

        $stations = [];
        foreach ($configured as $item) {
            if (! is_array($item)) {
                continue;
            }
            $code = is_string($item['code'] ?? null) ? trim($item['code']) : '';
            $name = is_string($item['name'] ?? null) ? trim($item['name']) : '';
            if ($code !== '' && $name !== '') {
                $stations[] = ['code' => $code, 'name' => $name];
            }
        }

        return $stations;
    }

    /**
     * @return array{code: string, name: string}|null
     */
    public function defaultStationFor(FuelSource $source): ?array
    {
        $stations = $this->stationsFor($source);

        return $stations[0] ?? null;
    }

    /**
     * @return array{code: string|null, name: string|null}
     */
    public function resolveStation(FuelSource $source, ?string $stationCode, ?string $stationName): array
    {
        $trimmedCode = $stationCode !== null ? trim($stationCode) : '';
        $trimmedName = $stationName !== null ? trim($stationName) : '';

        if ($trimmedCode !== '') {
            foreach ($this->stationsFor($source) as $preset) {
                if (strcasecmp($preset['code'], $trimmedCode) === 0) {
                    return [
                        'code' => $preset['code'],
                        'name' => $preset['name'],
                    ];
                }
            }

            throw ValidationException::withMessages([
                'authorized_station_code' => "Selected station preset is not valid for {$source->label()}.",
            ]);
        }

        return [
            'code' => null,
            'name' => $trimmedName !== '' ? $trimmedName : null,
        ];
    }

    public function smartDefaultForAsset(?OperationalAsset $asset): FuelSource
    {
        if ($asset === null) {
            return FuelSource::PetronPartner;
        }

        if ($asset->isStationary()) {
            return FuelSource::OnSiteBowser;
        }

        $kind = strtolower((string) $asset->kind);
        $subtype = strtolower((string) $asset->subtype);

        if (in_array($kind, OperationalAsset::FLEET_KINDS, true)) {
            return FuelSource::PetronPartner;
        }

        if (in_array($kind, ['crane', 'mobile_crane'], true)) {
            if (
                str_contains($subtype, 'rough')
                || str_contains($subtype, 'crawler')
                || str_contains($subtype, 'stationary')
                || str_contains($subtype, 'barge')
            ) {
                return FuelSource::OnSiteBowser;
            }

            if (
                $kind === 'mobile_crane'
                || str_contains($subtype, 'truck')
                || str_contains($subtype, 'all-terrain')
                || str_contains($subtype, 'all_terrain')
                || str_contains($subtype, 'mobile')
            ) {
                return FuelSource::PetronPartner;
            }

            if (in_array($asset->meter_type, ['hour_meter', 'engine_hours'], true)) {
                return FuelSource::OnSiteBowser;
            }

            return FuelSource::PetronPartner;
        }

        if (in_array($kind, ['equipment', 'generator', 'excavator', 'loader', 'hoist', 'rigging'], true)) {
            return FuelSource::OnSiteBowser;
        }

        if (in_array($asset->meter_type, ['hour_meter', 'engine_hours'], true)) {
            return FuelSource::OnSiteBowser;
        }

        return FuelSource::PetronPartner;
    }

    /**
     * @return array{
     *     partner: array{key: string, name: string},
     *     fuel_sources: list<array{value: string, label: string, short_label: string}>,
     *     stations: array<string, list<array{code: string, name: string}>>,
     *     po_validity: array{default_hours: int, min_hours: int, max_hours: int}
     * }
     */
    public function configPayload(): array
    {
        return [
            'partner' => [
                'key' => (string) config('fuel.partner.key', 'petron'),
                'name' => (string) config('fuel.partner.name', 'Petron'),
            ],
            'fuel_sources' => array_map(
                static fn (FuelSource $source): array => [
                    'value' => $source->value,
                    'label' => $source->label(),
                    'short_label' => $source->shortLabel(),
                ],
                FuelSource::cases(),
            ),
            'stations' => [
                FuelSource::PetronPartner->value => $this->stationsFor(FuelSource::PetronPartner),
                FuelSource::OnSiteBowser->value => $this->stationsFor(FuelSource::OnSiteBowser),
            ],
            'po_validity' => [
                'default_hours' => $this->defaultValidityHours(),
                'min_hours' => $this->minValidityHours(),
                'max_hours' => $this->maxValidityHours(),
            ],
        ];
    }
}
