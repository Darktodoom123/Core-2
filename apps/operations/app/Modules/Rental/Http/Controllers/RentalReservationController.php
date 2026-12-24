<?php

namespace App\Modules\Rental\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Dispatch\Support\DispatchScheduleUrl;
use App\Modules\Rental\Actions\ApproveRentalReservation;
use App\Modules\Rental\Actions\AssignRentalOperator;
use App\Modules\Rental\Actions\CancelRentalReservation;
use App\Modules\Rental\Actions\CheckoutRental;
use App\Modules\Rental\Actions\CreateRentalDispatchHandoff;
use App\Modules\Rental\Actions\CreateRentalReservation;
use App\Modules\Rental\Actions\ReturnRental;
use App\Modules\Rental\Http\Requests\AssignRentalOperatorRequest;
use App\Modules\Rental\Http\Requests\CancelRentalReservationRequest;
use App\Modules\Rental\Http\Requests\RentalConditionRequest;
use App\Modules\Rental\Http\Requests\StoreRentalReservationRequest;
use App\Modules\Rental\Models\RentalReservation;
use App\Platform\Identity\Enums\PermissionName;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;

final class RentalReservationController extends Controller
{
    public function index(): JsonResponse
    {
        Gate::authorize(PermissionName::RentalView->value);

        return response()->json(['data' => RentalReservation::query()->with(['client', 'items.asset', 'items.operatorAssignments.user:id,name', 'checkout', 'returnRecord'])->latest()->paginate(50)]);
    }

    public function store(StoreRentalReservationRequest $request, CreateRentalReservation $action): JsonResponse
    {
        $reservation = $action->handle($request->user(), $request->validated());

        return response()->json(['data' => $reservation], 201);
    }

    public function approve(RentalReservation $rentalReservation, ApproveRentalReservation $action): JsonResponse
    {
        return response()->json(['data' => $action->handle($rentalReservation, request()->user())]);
    }

    public function createDispatch(Request $request, RentalReservation $rentalReservation, CreateRentalDispatchHandoff $action): JsonResponse|RedirectResponse
    {
        $scheduleDate = $request->validate([
            'schedule_date' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
        ])['schedule_date'] ?? null;
        $job = $action->handle($rentalReservation, $request->user());

        if ($request->expectsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['data' => $job], 201);
        }

        $flash = [
            'tone' => 'success',
            'message' => "Rental {$rentalReservation->reference} was linked to dispatch {$job->reference}.",
        ];

        if ($request->boolean('open_schedule')) {
            return redirect(DispatchScheduleUrl::for($job, $scheduleDate))->with('flash', $flash);
        }

        return back()->with('flash', $flash);
    }

    public function assignOperator(RentalReservation $rentalReservation, AssignRentalOperatorRequest $request, AssignRentalOperator $action): JsonResponse
    {
        return response()->json(['data' => $action->handle($request->user(), $rentalReservation, $request->toAttributes())]);
    }

    public function checkout(RentalReservation $rentalReservation, RentalConditionRequest $request, CheckoutRental $action): JsonResponse|RedirectResponse
    {
        $reservation = $action->handle($rentalReservation, $request->user(), $request->validated());

        if ($request->expectsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['data' => $reservation]);
        }

        return back()->with('flash', [
            'tone' => 'success',
            'message' => "Rental {$rentalReservation->reference} checked out successfully.",
        ]);
    }

    public function returnReservation(RentalReservation $rentalReservation, RentalConditionRequest $request, ReturnRental $action): JsonResponse|RedirectResponse
    {
        $reservation = $action->handle($rentalReservation, $request->user(), $request->validated());

        if ($request->expectsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['data' => $reservation]);
        }

        return back()->with('flash', [
            'tone' => 'success',
            'message' => "Rental {$rentalReservation->reference} returned successfully.",
        ]);
    }

    public function cancel(RentalReservation $rentalReservation, CancelRentalReservationRequest $request, CancelRentalReservation $action): JsonResponse|RedirectResponse
    {
        $reservation = $action->handle($request->user(), $rentalReservation, (string) $request->validated('reason'));

        if ($request->expectsJson() && ! $request->header('X-Inertia')) {
            return response()->json(['data' => $reservation]);
        }

        return back()->with('flash', [
            'tone' => 'success',
            'message' => "Rental {$rentalReservation->reference} cancelled successfully.",
        ]);
    }
}
