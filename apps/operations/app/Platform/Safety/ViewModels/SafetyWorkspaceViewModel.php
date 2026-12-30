<?php

namespace App\Platform\Safety\ViewModels;

use App\Platform\Geocoding\Services\PlaceNameResolver;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Models\SosEmergencyContact;
use BackedEnum;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;

final class SafetyWorkspaceViewModel
{
    /**
     * @param  Collection<int, covariant Model>  $incidents
     * @return array<int, array<string, mixed>>
     */
    public static function activeSosIncidents(Collection $incidents, bool $canRespond): array
    {
        SosPresses::load($incidents);
        $places = self::sosPlaces($incidents);

        return $incidents->map(static function (Model $incident) use ($canRespond, $places): array {
            $presses = new SosPresses($incident);
            $reporter = self::sosRelation($incident, 'reporter');
            $acknowledgedBy = self::sosRelation($incident, 'acknowledgedBy');
            $resolvedBy = self::sosRelation($incident, 'resolvedBy');
            $cancelledBy = self::sosRelation($incident, 'cancelledBy');
            $dispatch = $presses->currentDispatch();
            $asset = $presses->currentAsset();
            $located = $presses->currentlyLocated();
            $location = self::sosRelation($incident, 'location');

            $status = self::sosEnumValue($incident, 'status');
            $categorised = $presses->currentlyCategorised();
            $category = self::sosEnumValue($categorised, 'category');
            $resolutionCode = $incident->getAttribute('resolution_code');

            return [
                'id' => (string) $incident->getKey(),
                'reference' => $incident->getAttribute('reference'),
                'category' => [
                    'value' => $category,
                    'label' => self::sosEnumLabel($categorised, 'category', $category),
                ],
                'status' => [
                    'value' => $status,
                    'label' => self::sosEnumLabel($incident, 'status', $status),
                ],
                'note' => $incident->getAttribute('worker_note'),
                'worker' => self::sosPerson($reporter),
                'received_at' => self::sosDate($incident, 'received_at'),
                'device_activated_at' => self::sosDate($incident, 'device_activated_at'),
                'escalation_due_at' => self::sosDate($incident, 'escalation_due_at'),
                'escalated_at' => self::sosDate($incident, 'escalated_at'),
                'acknowledged_at' => self::sosDate($incident, 'acknowledged_at'),
                'acknowledged_by' => $acknowledgedBy === null ? null : self::sosPerson($acknowledgedBy),
                'resolved_at' => self::sosDate($incident, 'resolved_at'),
                'resolved_by' => $resolvedBy === null ? null : self::sosPerson($resolvedBy),
                'resolution_code' => $resolutionCode,
                'resolution_code_label' => is_string($resolutionCode) && $resolutionCode !== ''
                    ? (SosResolutionCode::tryFrom($resolutionCode)?->label() ?? str_replace('_', ' ', ucfirst($resolutionCode)))
                    : null,
                'resolution_notes' => $incident->getAttribute('resolution_notes'),
                'cancelled_at' => self::sosDate($incident, 'cancelled_at'),
                'cancelled_by' => $cancelledBy === null ? null : self::sosPerson($cancelledBy),
                'cancellation_reason' => $incident->getAttribute('cancellation_reason'),
                'dispatch' => $dispatch === null ? null : [
                    'id' => (int) $dispatch->getKey(),
                    'reference' => (string) $dispatch->getAttribute('reference'),
                    'title' => (string) $dispatch->getAttribute('title'),
                    'site' => $dispatch->getAttribute('site'),
                    'units' => self::sosUnits($dispatch),
                ],
                'asset' => $asset === null ? null : [
                    'id' => (int) $asset->getKey(),
                    'code' => (string) $asset->getAttribute('code'),
                    'name' => (string) $asset->getAttribute('name'),
                ],
                'location' => self::sosLocation($location ?? $located, $places),
                'last_repeat_at' => $presses->lastRepeatAt(),
                'repeat_count' => $presses->repeatCount(),
                'presses' => $presses->list(),
                'location_pruned_at' => self::sosDate($located, 'location_pruned_at'),
                'delivery_attempts' => self::sosDeliveryAttempts($incident),
                'can_acknowledge' => $canRespond && in_array($status, ['active', 'escalated'], true),
                'can_resolve' => $canRespond && in_array($status, ['acknowledged', 'escalated'], true),
                'can_cancel' => $canRespond && in_array($status, ['active', 'escalated', 'acknowledged'], true),
            ];
        })->values()->all();
    }

    /**
     * Zero-phone read-only escalation contact roster for active SOS views (FR-SOS-003 / BR-SOS-007).
     * Never exposes `phone_e164` or `phone_hash`.
     *
     * @param  Collection<int, SosEmergencyContact>  $contacts
     * @return list<array{id: int, name: string, role_label: string, escalation_order: int}>
     */
    public static function escalationContacts(Collection $contacts): array
    {
        return array_values($contacts->map(static fn (SosEmergencyContact $contact): array => [
            'id' => (int) $contact->getKey(),
            'name' => (string) $contact->name,
            'role_label' => (string) $contact->role_label,
            'escalation_order' => (int) $contact->escalation_order,
        ])->all());
    }

    /**
     * Units out on the worker's job: the phone rarely names the one involved.
     *
     * @return list<array{id: int, code: string, name: string}>
     */
    private static function sosUnits(Model $dispatch): array
    {
        if (! $dispatch->relationLoaded('assetAssignments')) {
            return [];
        }

        $units = [];
        foreach ($dispatch->getRelationValue('assetAssignments') as $assignment) {
            $unit = self::sosRelation($assignment, 'asset');
            if ($unit !== null) {
                $units[(int) $unit->getKey()] = [
                    'id' => (int) $unit->getKey(),
                    'code' => (string) $unit->getAttribute('code'),
                    'name' => (string) $unit->getAttribute('name'),
                ];
            }
        }

        return array_values($units);
    }

    private static function sosRelation(Model $model, string $relation): ?Model
    {
        if (! $model->relationLoaded($relation)) {
            return null;
        }

        $value = $model->getRelationValue($relation);

        return $value instanceof Model ? $value : null;
    }

    /** @return array{id: int, name: string, phone: mixed} */
    private static function sosPerson(?Model $person): array
    {
        return [
            'id' => $person === null ? 0 : (int) $person->getKey(),
            'name' => $person === null ? 'Unknown worker' : (string) $person->getAttribute('name'),
            'phone' => $person?->getAttribute('phone'),
        ];
    }

    private static function sosEnumValue(Model $model, string $attribute): string
    {
        $value = $model->getAttribute($attribute);

        return $value instanceof BackedEnum ? (string) $value->value : (string) $value;
    }

    private static function sosEnumLabel(Model $model, string $attribute, string $value): string
    {
        $enum = $model->getAttribute($attribute);

        return is_object($enum) && method_exists($enum, 'label')
            ? (string) $enum->label()
            : str_replace('_', ' ', ucfirst($value));
    }

    private static function sosDate(Model $model, string $attribute): ?string
    {
        $value = $model->getAttribute($attribute);

        return $value instanceof CarbonInterface ? $value->toIso8601String() : (is_string($value) ? $value : null);
    }

    /**
     * The place names of every shown position, read once for the whole list.
     *
     * @param  Collection<int, covariant Model>  $incidents
     * @return array<string, array<string, string|null>>
     */
    private static function sosPlaces(Collection $incidents): array
    {
        return app(PlaceNameResolver::class)->describeMany($incidents->map(static function (Model $incident): array {
            $model = self::sosRelation($incident, 'location') ?? (new SosPresses($incident))->currentlyLocated();

            return [$model->getAttribute('latitude'), $model->getAttribute('longitude')];
        }));
    }

    /**
     * @param  array<string, array<string, string|null>>  $places
     * @return array<string, mixed>|null
     */
    private static function sosLocation(Model $model, array $places): ?array
    {
        $latitude = $model->getAttribute('latitude');
        $longitude = $model->getAttribute('longitude');

        if ($latitude === null || $longitude === null) {
            return null;
        }

        $capturedAt = $model->getAttribute('location_captured_at') ?? $model->getAttribute('captured_at');
        $capturedAt = $capturedAt instanceof CarbonInterface ? $capturedAt->toIso8601String() : (is_string($capturedAt) ? $capturedAt : null);
        $age = $capturedAt === null ? null : (int) abs(now()->diffInSeconds(Carbon::parse($capturedAt)));

        return [
            'latitude' => (float) $latitude,
            'longitude' => (float) $longitude,
            'accuracy_metres' => $model->getAttribute('accuracy_metres') === null ? null : (float) $model->getAttribute('accuracy_metres'),
            'captured_at' => $capturedAt,
            'freshness_status' => $age === null || $age > 1800 ? 'offline' : ($age >= 900 ? 'stale' : ($age > 180 ? 'delayed' : 'fresh')),
            'context' => $model->getAttribute('location_context'),
            'place' => $places[PlaceNameResolver::key((float) $latitude, (float) $longitude)] ?? null,
        ];
    }

    /** @return array<int, array<string, mixed>> */
    private static function sosDeliveryAttempts(Model $incident): array
    {
        if (! $incident->relationLoaded('deliveryAttempts')) {
            return [];
        }

        $attempts = $incident->getRelationValue('deliveryAttempts');

        if (! $attempts instanceof Collection) {
            return [];
        }

        /** @var Collection<int, Model> $attempts */
        return $attempts->map(static fn (Model $attempt): array => [
            'channel' => (string) $attempt->getAttribute('channel'),
            'target' => (string) ($attempt->getAttribute('target_type') ?? 'responder'),
            'status' => self::sosEnumValue($attempt, match (true) {
                $attempt->getAttribute('attempt_status') !== null => 'attempt_status',
                $attempt->getAttribute('status') !== null => 'status',
                default => 'state',
            }),
            'attempted_at' => self::sosDate($attempt, 'attempted_at'),
            'delivered_at' => self::sosDate($attempt, 'delivered_at'),
            'failure_code' => $attempt->getAttribute('failure_code'),
        ])->values()->all();
    }
}
