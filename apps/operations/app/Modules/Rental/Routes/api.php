<?php

use App\Modules\Rental\Http\Controllers\Api\V1\RentalHandoverApiController;
use App\Modules\Rental\Http\Controllers\RentalHandoverEvidenceController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->name('api.v1.')->group(function () {
    Route::middleware(['auth:sanctum', 'active', 'api-token', 'throttle:120,1'])->group(function () {
        Route::post('/rentals/{rentalReservation}/handover', [RentalHandoverApiController::class, 'submit'])->name('rentals.handover');
        Route::post('/rentals/{rentalReservation}/checkout', [RentalHandoverApiController::class, 'checkout'])->name('rentals.checkout');
        Route::post('/rentals/{rentalReservation}/return', [RentalHandoverApiController::class, 'returnReservation'])->name('rentals.return');

        Route::middleware('throttle:downloads')->group(function () {
            Route::get('/rentals/handover-evidences/{rentalHandoverEvidence}/signature', [RentalHandoverEvidenceController::class, 'signature'])
                ->name('rentals.handover-evidence.signature');
            Route::get('/rentals/handover-evidences/{rentalHandoverEvidence}/photos/{photoIndex}', [RentalHandoverEvidenceController::class, 'photo'])
                ->whereNumber('photoIndex')
                ->name('rentals.handover-evidence.photo');
        });
    });
});
