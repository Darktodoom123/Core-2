<?php

namespace App\Modules\Fuel\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Fuel\Actions\CancelFuelRequest;
use App\Modules\Fuel\Actions\ExtendFuelPo;
use App\Modules\Fuel\Actions\RecordProxyFuelLog;
use App\Modules\Fuel\Actions\ReissueFuelPo;
use App\Modules\Fuel\Actions\ReviewFuelAnomaly;
use App\Modules\Fuel\Actions\ReviewFuelReceiptException;
use App\Modules\Fuel\Actions\ReviewFuelRequest;
use App\Modules\Fuel\Actions\TransitionFuelRequest;
use App\Modules\Fuel\Enums\FuelNoReceiptReason;
use App\Modules\Fuel\Enums\FuelRequestStatus;
use App\Modules\Fuel\Enums\FuelSource;
use App\Modules\Fuel\Models\FuelLog;
use App\Modules\Fuel\Models\FuelRequest;
use App\Modules\Fuel\Services\FuelStationCatalog;
use App\Platform\Attachments\Services\AttachmentFilePolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

final class FuelRequestController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize('viewAny', FuelRequest::class);

        return response()->json(['data' => FuelRequest::query()->visibleTo(request()->user())->latest()->paginate(25)]);
    }

    public function transition(Request $request, FuelRequest $fuelRequest, TransitionFuelRequest $action, FuelStationCatalog $catalog): RedirectResponse
    {
        $validated = $request->validate([
            'status' => ['required', Rule::enum(FuelRequestStatus::class)],
            'reason' => ['nullable', 'string', 'max:2000'],
            'fuel_source' => ['nullable', Rule::enum(FuelSource::class)],
            'authorized_station_code' => ['nullable', 'string', 'max:32'],
            'authorized_station_name' => ['nullable', 'string', 'max:255'],
            'external_po_number' => ['nullable', 'string', 'max:64'],
            'po_validity_hours' => ['nullable', 'integer', 'min:'.$catalog->minValidityHours(), 'max:'.$catalog->maxValidityHours()],
            'quantity_litres' => ['nullable', 'numeric', 'gt:0', 'max:100000'],
            'odometer_km' => ['nullable', 'integer', 'min:0', 'max:9999999'],
            'hour_meter' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'price_per_litre' => ['nullable', 'numeric', 'min:0', 'max:99999.99'],
            'total_cost' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'fuel_station' => ['nullable', 'string', 'max:255'],
            'remarks' => ['nullable', 'string', 'max:2000'],
            'receipt' => ['nullable', 'file', 'max:15360'],
            'receipt_number' => ['nullable', 'string', 'max:64'],
            'no_receipt_reason' => ['nullable', Rule::enum(FuelNoReceiptReason::class)],
            'no_receipt_note' => ['nullable', 'string', 'max:2000'],
            'dispensed_at' => ['nullable', 'date'],
        ]);

        if (($validated['receipt'] ?? null) instanceof UploadedFile) {
            try {
                AttachmentFilePolicy::validate($validated['receipt']);
            } catch (InvalidArgumentException $exception) {
                throw ValidationException::withMessages(['receipt' => $exception->getMessage()]);
            }
        }

        $status = FuelRequestStatus::from($validated['status']);
        $action->handle($request->user(), $fuelRequest, $status, $validated['reason'] ?? null, $validated);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => "Fuel request {$fuelRequest->reference} is now {$status->label()}.",
        ]);
    }

    public function review(Request $request, FuelRequest $fuelRequest, ReviewFuelRequest $action, FuelStationCatalog $catalog): RedirectResponse
    {
        $validated = $request->validate([
            'decision' => ['required', Rule::in([FuelRequestStatus::Approved->value, FuelRequestStatus::Rejected->value])],
            'reason' => ['nullable', 'required_if:decision,rejected', 'string', 'max:2000'],
            'fuel_source' => ['nullable', Rule::enum(FuelSource::class)],
            'authorized_station_code' => ['nullable', 'string', 'max:32'],
            'authorized_station_name' => ['nullable', 'string', 'max:255'],
            'external_po_number' => ['nullable', 'string', 'max:64'],
            'po_validity_hours' => ['nullable', 'integer', 'min:'.$catalog->minValidityHours(), 'max:'.$catalog->maxValidityHours()],
        ], [
            'reason.required_if' => 'Give the requester a reason for rejecting it.',
        ]);

        $fuel = $action->handle(
            $request->user(),
            $fuelRequest,
            FuelRequestStatus::from($validated['decision']),
            $validated['reason'] ?? null,
            $request->only([
                'fuel_source',
                'authorized_station_code',
                'authorized_station_name',
                'external_po_number',
                'po_validity_hours',
            ]),
        );

        $message = $fuel->status === FuelRequestStatus::Verified && $fuel->po_number !== null
            ? "Fuel request {$fuel->reference} approved and released ({$fuel->po_number})."
            : "Fuel request {$fuel->reference} was ".strtolower($fuel->status->label()).'.';

        return back()->with('flash', [
            'tone' => 'success',
            'message' => $message,
        ]);
    }

    public function cancel(Request $request, FuelRequest $fuelRequest, CancelFuelRequest $action): RedirectResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:2000'],
        ], [
            'reason.required' => 'Give a reason for cancelling this fuel authorization.',
        ]);

        $fuel = $action->handle($request->user(), $fuelRequest, $validated['reason']);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => $fuel->po_number !== null
                ? "Fuel authorization {$fuel->reference} ({$fuel->po_number}) was cancelled."
                : "Fuel request {$fuel->reference} was cancelled.",
        ]);
    }

    public function extendPo(Request $request, FuelRequest $fuelRequest, ExtendFuelPo $action, FuelStationCatalog $catalog): RedirectResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:2000'],
            'po_validity_hours' => ['nullable', 'integer', 'min:'.$catalog->minValidityHours(), 'max:'.$catalog->maxValidityHours()],
            'external_po_number' => ['nullable', 'string', 'max:64'],
        ], [
            'reason.required' => 'Give a reason for updating this PO.',
        ]);

        $payload = ['reason' => $validated['reason']];
        if ($request->exists('po_validity_hours')) {
            $payload['po_validity_hours'] = $validated['po_validity_hours'] ?? null;
        }
        if ($request->exists('external_po_number')) {
            $payload['external_po_number'] = $validated['external_po_number'] ?? null;
        }

        $fuel = $action->handle($request->user(), $fuelRequest, $payload);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => "PO {$fuel->po_number} for {$fuel->reference} was updated.",
        ]);
    }

    public function reissue(Request $request, FuelRequest $fuelRequest, ReissueFuelPo $action, FuelStationCatalog $catalog): RedirectResponse
    {
        $validated = $request->validate([
            'reason' => ['required', 'string', 'max:2000'],
            'decision_reason' => ['nullable', 'string', 'max:2000'],
            'fuel_source' => ['required', Rule::enum(FuelSource::class)],
            'authorized_station_code' => ['nullable', 'string', 'max:32'],
            'authorized_station_name' => ['nullable', 'string', 'max:255'],
            'external_po_number' => ['nullable', 'string', 'max:64'],
            'po_validity_hours' => ['nullable', 'integer', 'min:'.$catalog->minValidityHours(), 'max:'.$catalog->maxValidityHours()],
        ], [
            'reason.required' => 'Give a reason for reissuing this fuel authorization.',
        ]);

        $replacement = $action->handle($request->user(), $fuelRequest, $validated);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => $replacement->po_number !== null
                ? "Reissued as {$replacement->reference} ({$replacement->po_number})."
                : "Reissued as {$replacement->reference}.",
        ]);
    }

    public function receiptReview(Request $request, FuelLog $fuelLog, ReviewFuelReceiptException $action): RedirectResponse
    {
        $validated = $request->validate(['note' => ['nullable', 'string', 'max:2000']]);
        $action->handle($request->user(), $fuelLog, $validated['note'] ?? null);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => 'Receipt exception marked as reviewed.',
        ]);
    }

    public function anomalyReview(Request $request, FuelLog $fuelLog, ReviewFuelAnomaly $action): RedirectResponse
    {
        $validated = $request->validate(['note' => ['nullable', 'string', 'max:2000']]);
        $action->handle($request->user(), $fuelLog, $validated['note'] ?? null);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => 'Fuel anomaly marked as reviewed.',
        ]);
    }

    public function proxyLog(Request $request, FuelRequest $fuelRequest, RecordProxyFuelLog $action): RedirectResponse
    {
        Gate::authorize('recordProxy', $fuelRequest);

        $validated = $request->validate([
            'proxy_reason' => ['required', 'string', 'max:2000'],
            'quantity_litres' => ['required', 'numeric', 'gt:0', 'max:100000'],
            'odometer_km' => ['nullable', 'integer', 'min:0', 'max:9999999'],
            'hour_meter' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'price_per_litre' => ['nullable', 'numeric', 'min:0', 'max:99999.99'],
            'total_cost' => ['nullable', 'numeric', 'min:0', 'max:99999999.99'],
            'fuel_station' => ['nullable', 'string', 'max:255'],
            'remarks' => ['nullable', 'string', 'max:2000'],
            'receipt' => ['nullable', 'file', 'max:15360'],
            'receipt_number' => ['nullable', 'string', 'max:64'],
            'no_receipt_reason' => ['nullable', Rule::enum(FuelNoReceiptReason::class)],
            'no_receipt_note' => ['nullable', 'string', 'max:2000'],
            'dispensed_at' => ['nullable', 'date'],
            'receipt_path' => ['prohibited'],
        ], [
            'proxy_reason.required' => 'Give a reason for recording this refuel by office proxy.',
        ]);

        if (($validated['receipt'] ?? null) instanceof UploadedFile) {
            try {
                AttachmentFilePolicy::validate($validated['receipt']);
            } catch (InvalidArgumentException $exception) {
                throw ValidationException::withMessages(['receipt' => $exception->getMessage()]);
            }
        }

        $fuel = $action->handle($request->user(), $fuelRequest, (string) $validated['proxy_reason'], $validated);

        return back()->with('flash', [
            'tone' => 'success',
            'message' => "Fuel log recorded by office proxy for {$fuel->reference}.",
        ]);
    }
}
