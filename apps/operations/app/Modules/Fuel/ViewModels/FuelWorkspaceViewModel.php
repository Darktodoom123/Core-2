<?php

namespace App\Modules\Fuel\ViewModels;

use App\Modules\Fuel\Enums\FuelNoReceiptReason;
use App\Modules\Fuel\Enums\FuelUrgency;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelStationCatalog;
use App\Modules\Fuel\Support\BurnRateComparison;
use App\Platform\Attachments\Models\Attachment;
use App\Platform\Reporting\Fuel\AssetBurnRate;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;

final class FuelWorkspaceViewModel
{
    /**
     * @param  Collection<int, FuelRequest>  $requests
     * @return array<int, array<string, mixed>>
     */
    public static function collection(Collection $requests): array
    {
        return $requests->map(static fn (FuelRequest $request): array => self::single($request))->values()->all();
    }

    /**
     * @return array<string, mixed>
     */
    public static function single(FuelRequest $request): array
    {
        $catalog = app(FuelStationCatalog::class);
        // BR-FUL-031: the expected rate reads in the same unit as the refuels beside it.
        [$expectedRate, $rateUnit] = BurnRateComparison::shown(
            is_numeric($request->asset?->baseline_burn_rate) ? (float) $request->asset->baseline_burn_rate : null,
            $request->asset?->burn_rate_unit,
        );

        return [
            'id' => (int) $request->getKey(),
            'reference' => $request->reference,
            // Only the mobile API stamps a client request id (preserved across reissues via supersededFrom).
            'submitted_via' => ($request->getAttribute('client_request_id') !== null
                || ($request->relationLoaded('supersededFrom') && $request->supersededFrom?->getAttribute('client_request_id') !== null))
                ? 'field_app'
                : 'web',
            'requester' => [
                'id' => (int) $request->requester->getKey(),
                'name' => $request->requester->name,
            ],
            'submitted_by_id' => $request->submitted_by !== null ? (int) $request->submitted_by : null,
            'job' => $request->job === null ? null : [
                'id' => (int) $request->job->getKey(),
                'reference' => $request->job->reference,
                'title' => $request->job->title,
            ],
            'shift' => $request->shift === null ? null : [
                'id' => (int) $request->shift->getKey(),
                'operator_name' => $request->shift->relationLoaded('user') ? $request->shift->user->name : null,
            ],
            'asset' => $request->asset === null ? null : [
                'id' => (int) $request->asset->getKey(),
                'code' => $request->asset->code,
                'name' => $request->asset->name,
                'kind' => $request->asset->kind,
                'subtype' => $request->asset->subtype,
                'registration_number' => $request->asset->registration_number,
                'manufacturer' => $request->asset->manufacturer,
                'model' => $request->asset->model,
                'meter_type' => $request->asset->meter_type,
                'meter_value' => $request->asset->meter_value !== null ? (string) $request->asset->meter_value : null,
                'baseline_burn_rate' => $expectedRate !== null ? (string) $expectedRate : null,
                'burn_rate_unit' => $rateUnit,
            ],
            'quantity_litres' => (string) $request->quantity_litres,
            'fuel_type' => $request->fuel_type,
            'purpose' => $request->purpose,
            'urgency' => [
                'value' => $request->urgency,
                'label' => FuelUrgency::tryFrom($request->urgency)?->label() ?? ucfirst($request->urgency),
            ],
            'needed_by' => $request->needed_by?->toIso8601String(),
            'current_fuel_level_percent' => $request->current_fuel_level_percent,
            'withdrawn_at' => $request->withdrawn_at?->toIso8601String(),
            'withdrawal_reason' => $request->withdrawal_reason,
            'status' => [
                'value' => $request->status->value,
                'label' => $request->status->label(),
            ],
            'decision_reason' => $request->decision_reason,
            'fuel_source' => $request->fuel_source === null ? null : [
                'value' => $request->fuel_source->value,
                'label' => $request->fuel_source->label(),
                'short_label' => $request->fuel_source->shortLabel(),
            ],
            'authorized_station_code' => $request->authorized_station_code,
            'authorized_station_name' => $request->authorized_station_name,
            'po_number' => $request->po_number,
            'external_po_number' => $request->external_po_number,
            'po_issued_at' => $request->po_issued_at?->toIso8601String(),
            'po_expires_at' => $request->po_expires_at?->toIso8601String(),
            'po_validity_hours' => $request->po_validity_hours,
            'is_po_expired' => $request->isPoExpired(),
            'approved_by_name' => $request->relationLoaded('approver') ? $request->approver?->name : null,
            'verified_by_name' => $request->relationLoaded('verifier') ? $request->verifier?->name : null,
            'po_issued_by_name' => $request->relationLoaded('poIssuer') ? $request->poIssuer?->name : null,
            'cancelled_at' => $request->cancelled_at?->toIso8601String(),
            'cancellation_reason' => $request->cancellation_reason,
            'superseded_from_request_id' => $request->superseded_from_request_id,
            'superseded_from_po_number' => $request->relationLoaded('supersededFrom') ? $request->supersededFrom?->po_number : null,
            'superseded_by_request_id' => $request->relationLoaded('supersededBy') ? $request->supersededBy?->id : null,
            'superseded_by_reference' => $request->relationLoaded('supersededBy') ? $request->supersededBy?->reference : null,
            'superseded_by_po_number' => $request->relationLoaded('supersededBy') ? $request->supersededBy?->po_number : null,
            'smart_default_fuel_source' => $catalog->smartDefaultForAsset($request->asset)->value,
            'created_at' => $request->created_at?->toIso8601String(),
            'submitted_at' => $request->created_at?->toIso8601String(),
            'reviewed_at' => $request->reviewed_at?->toIso8601String(),
            'approved_at' => $request->approved_at?->toIso8601String(),
            'verified_at' => $request->verified_at?->toIso8601String(),
            'logs' => $request->relationLoaded('logs')
                ? $request->logs->map(static function (FuelLog $log) use ($request): array {
                    $log->setRelation('request', $request);

                    return self::log($log);
                })->values()->all()
                : [],
        ];
    }

    /**
     * One fuel log row; the log needs its `request` relation (and reads that request's unit).
     *
     * @return array<string, mixed>
     */
    public static function log(FuelLog $log): array
    {
        $receiptState = $log->receiptState();

        return [
            'id' => (int) $log->getKey(),
            'quantity_litres' => (string) $log->quantity_litres,
            'odometer_km' => $log->odometer_km,
            'hour_meter' => $log->hour_meter !== null ? (string) $log->hour_meter : null,
            'price_per_litre' => $log->price_per_litre !== null ? (string) $log->price_per_litre : null,
            'total_cost' => $log->total_cost !== null ? (string) $log->total_cost : null,
            'fuel_station' => $log->fuel_station,
            'remarks' => $log->remarks,
            'variance_litres' => $log->variance_litres !== null ? (string) $log->variance_litres : null,
            'variance_percentage' => $log->variance_percentage !== null ? (string) $log->variance_percentage : null,
            'effective_burn_rate' => $log->effective_burn_rate !== null ? (string) $log->effective_burn_rate : null,
            'burn_rate_unit' => $log->burn_rate_unit,
            'display_burn_rate' => $log->displayBurnRate(),
            'display_burn_rate_unit' => $log->displayBurnRateUnit(),
            'over_expected' => AssetBurnRate::overExpected($log, $log->request->asset),
            'is_anomaly' => (bool) $log->is_anomaly,
            'anomaly_reason' => $log->anomaly_reason,
            'requires_anomaly_review' => $log->requiresAnomalyReview(),
            'anomaly_reviewed_at' => $log->anomaly_reviewed_at?->toIso8601String(),
            'anomaly_review_note' => $log->anomaly_review_note,
            'anomaly_reviewed_by' => $log->relationLoaded('anomalyReviewer') && $log->anomalyReviewer !== null ? [
                'id' => (int) $log->anomalyReviewer->getKey(),
                'name' => $log->anomalyReviewer->name,
            ] : null,
            'receipt_path' => $log->receipt_path,
            'receipt_url' => self::resolveReceiptUrl($log),
            'receipt_mime_type' => self::resolveReceiptMimeType($log),
            'receipt_number' => $log->receipt_number,
            'receipt_state' => [
                'value' => $receiptState->value,
                'label' => $receiptState->label(),
            ],
            'no_receipt_reason' => $log->no_receipt_reason === null ? null : [
                'value' => $log->no_receipt_reason,
                'label' => FuelNoReceiptReason::tryFrom($log->no_receipt_reason)?->label() ?? $log->no_receipt_reason,
            ],
            'no_receipt_note' => $log->no_receipt_note,
            'requires_receipt_review' => $log->requiresReceiptReview(),
            'receipt_reviewed_at' => $log->receipt_reviewed_at?->toIso8601String(),
            'receipt_review_note' => $log->receipt_review_note,
            'recorded_by' => $log->relationLoaded('recorder') ? [
                'id' => (int) $log->recorder->getKey(),
                'name' => $log->recorder->name,
            ] : null,
            'is_proxy_recorded' => (bool) $log->is_proxy_recorded,
            'proxy_reason' => $log->proxy_reason,
            'recorded_at' => $log->recorded_at?->toIso8601String(),
            'dispensed_at' => $log->dispensed_at?->toIso8601String(),
            'pumped_at' => $log->pumpedAt()?->toIso8601String(),
        ];
    }

    public static function resolveReceiptUrl(FuelLog $log): ?string
    {
        if (empty($log->receipt_path)) {
            return null;
        }

        if (str_starts_with($log->receipt_path, 'http://') || str_starts_with($log->receipt_path, 'https://')) {
            return $log->receipt_path;
        }

        if ($log->relationLoaded('attachments') && $log->attachments->isNotEmpty()) {
            $attachment = $log->attachments->firstWhere('path', $log->receipt_path) ?? $log->attachments->first();

            return "/operations/attachments/{$attachment->id}/download";
        }

        $attachment = Attachment::query()
            ->where('owner_type', $log->getMorphClass())
            ->where('owner_id', $log->id)
            ->first();

        if ($attachment !== null) {
            return "/operations/attachments/{$attachment->id}/download";
        }

        $disk = (string) config('attachments.disk', 'private');
        try {
            return Storage::disk($disk)->url($log->receipt_path);
        } catch (\Throwable) {
            return "/storage/{$log->receipt_path}";
        }
    }

    public static function resolveReceiptMimeType(FuelLog $log): ?string
    {
        if (empty($log->receipt_path)) {
            return null;
        }

        if ($log->relationLoaded('attachments') && $log->attachments->isNotEmpty()) {
            $attachment = $log->attachments->firstWhere('path', $log->receipt_path) ?? $log->attachments->first();

            return $attachment->mime_type;
        }

        return null;
    }
}
