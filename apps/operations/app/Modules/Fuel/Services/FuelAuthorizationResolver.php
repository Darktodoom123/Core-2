<?php

namespace App\Modules\Fuel\Services;

use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelRequest;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Validation\ValidationException;

final class FuelAuthorizationResolver
{
    public const string EXTERNAL_PO_REGEX = '/^[A-Za-z0-9][A-Za-z0-9\-\/_ .]{0,63}$/';

    public function __construct(
        private readonly FuelStationCatalog $catalog,
    ) {}

    /**
     * Validate and resolve authorization metadata (fuel source, station, external PO, validity hours).
     *
     * @param  array<string, mixed>  $payload
     * @return array{
     *     fuel_source: FuelSource,
     *     authorized_station_code: string|null,
     *     authorized_station_name: string|null,
     *     external_po_number: string|null,
     *     po_validity_hours: int
     * }
     */
    public function resolve(
        array $payload,
        ?OperationalAsset $asset,
        ?string $reason,
        ?int $ignoreRequestId = null,
        bool $requireExplicitSource = false,
    ): array {
        $hasExplicitSource = array_key_exists('fuel_source', $payload)
            && $payload['fuel_source'] !== null
            && trim((string) $payload['fuel_source']) !== '';

        if ($hasExplicitSource) {
            $rawSource = trim((string) $payload['fuel_source']);
            $source = FuelSource::tryFrom($rawSource);
            if ($source === null) {
                throw ValidationException::withMessages([
                    'fuel_source' => 'Choose a valid fuel source.',
                ]);
            }
        } elseif ($requireExplicitSource) {
            throw ValidationException::withMessages([
                'fuel_source' => 'Choose a fuel source.',
            ]);
        } else {
            $source = $this->catalog->smartDefaultForAsset($asset);
        }

        if ($source === FuelSource::OtherRetail && ($reason === null || trim($reason) === '')) {
            throw ValidationException::withMessages([
                'reason' => 'Give a reason when approving a non-Petron retail station.',
            ]);
        }

        $stationCodeInput = is_string($payload['authorized_station_code'] ?? null)
            ? $payload['authorized_station_code']
            : null;
        $stationNameInput = is_string($payload['authorized_station_name'] ?? null)
            ? $payload['authorized_station_name']
            : null;

        $station = $this->catalog->resolveStation($source, $stationCodeInput, $stationNameInput);

        if ($source === FuelSource::PetronPartner || $source === FuelSource::OnSiteBowser) {
            if ($station['name'] === null) {
                if ($hasExplicitSource) {
                    throw ValidationException::withMessages([
                        'authorized_station_name' => $source === FuelSource::PetronPartner
                            ? 'Select an authorized Petron branch or enter a station name.'
                            : 'Select an authorized bowser preset or enter a bowser location.',
                    ]);
                }

                $defaultStation = $this->catalog->defaultStationFor($source);
                if ($defaultStation !== null) {
                    $station = [
                        'code' => $defaultStation['code'],
                        'name' => $defaultStation['name'],
                    ];
                }
            }
        }

        $externalPo = $this->normalizeAndAssertExternalPo(
            $payload['external_po_number'] ?? null,
            $ignoreRequestId,
        );

        $validityHours = $this->resolveValidityHours($payload['po_validity_hours'] ?? null);

        return [
            'fuel_source' => $source,
            'authorized_station_code' => $station['code'],
            'authorized_station_name' => $station['name'],
            'external_po_number' => $externalPo,
            'po_validity_hours' => $validityHours,
        ];
    }

    public function normalizeAndAssertExternalPo(mixed $value, ?int $ignoreRequestId = null): ?string
    {
        if ($value === null) {
            return null;
        }

        if (! is_string($value) && ! is_numeric($value)) {
            throw ValidationException::withMessages([
                'external_po_number' => 'External PO number must be text.',
            ]);
        }

        $trimmed = trim((string) $value);
        if ($trimmed === '') {
            return null;
        }

        if (mb_strlen($trimmed) > 64 || preg_match(self::EXTERNAL_PO_REGEX, $trimmed) !== 1) {
            throw ValidationException::withMessages([
                'external_po_number' => 'External PO number may only contain letters, numbers, spaces, hyphens, slashes, underscores, and periods (max 64 characters).',
            ]);
        }

        $duplicateExists = FuelRequest::query()
            ->when($ignoreRequestId !== null, fn ($q) => $q->whereKeyNot($ignoreRequestId))
            ->whereNotNull('external_po_number')
            ->whereNotIn('status', [
                FuelRequestStatus::Rejected->value,
                FuelRequestStatus::Withdrawn->value,
                FuelRequestStatus::Cancelled->value,
            ])
            ->whereRaw('UPPER(TRIM(external_po_number)) = ?', [mb_strtoupper($trimmed)])
            ->exists();

        if ($duplicateExists) {
            throw ValidationException::withMessages([
                'external_po_number' => 'This external PO number is already assigned to another active fuel request.',
            ]);
        }

        return $trimmed;
    }

    public function resolveValidityHours(mixed $value): int
    {
        if ($value === null || $value === '') {
            return $this->catalog->defaultValidityHours();
        }

        if (! is_int($value) && ! (is_string($value) && ctype_digit(trim($value)))) {
            throw ValidationException::withMessages([
                'po_validity_hours' => 'PO validity must be a whole number of hours.',
            ]);
        }

        $hours = (int) $value;
        $min = $this->catalog->minValidityHours();
        $max = $this->catalog->maxValidityHours();

        if ($hours < $min || $hours > $max) {
            throw ValidationException::withMessages([
                'po_validity_hours' => "PO validity must be between {$min} and {$max} hours.",
            ]);
        }

        return $hours;
    }

    /**
     * Execute a database callback while converting concurrent active external PO
     * unique-index violations into a clean 422 validation error.
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public function runWithExternalPoConflictGuard(callable $callback): mixed
    {
        try {
            return $callback();
        } catch (UniqueConstraintViolationException|QueryException $exception) {
            if ($this->isExternalPoUniqueViolation($exception)) {
                throw ValidationException::withMessages([
                    'external_po_number' => 'This external PO number is already assigned to another active fuel request.',
                ]);
            }

            throw $exception;
        }
    }

    private function isExternalPoUniqueViolation(QueryException $exception): bool
    {
        $sqlState = is_array($exception->errorInfo) ? (string) ($exception->errorInfo[0] ?? '') : '';
        $message = $exception->getMessage();
        $isUniqueViolation = $exception instanceof UniqueConstraintViolationException
            || $sqlState === '23505'
            || ($sqlState === '23000' && (str_contains($message, 'UNIQUE constraint failed') || str_contains($message, 'Duplicate entry')));

        if (! $isUniqueViolation) {
            return false;
        }

        return str_contains($message, 'fuel_requests_active_external_po_unique')
            || str_contains($message, 'external_po_number');
    }
}
