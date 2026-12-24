<?php

use App\Modules\Fuel\Http\Controllers\FuelPoSlipController;
use App\Modules\Fuel\Http\Controllers\FuelRequestController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->prefix('operations')->group(function (): void {
    Route::get('/fuel-requests', [FuelRequestController::class, 'index']);
    Route::post('/fuel-requests/{fuelRequest}/status', [FuelRequestController::class, 'transition']);
    Route::post('/fuel-requests/{fuelRequest}/review', [FuelRequestController::class, 'review']);
    Route::post('/fuel-requests/{fuelRequest}/cancel', [FuelRequestController::class, 'cancel']);
    Route::patch('/fuel-requests/{fuelRequest}/po-expiry', [FuelRequestController::class, 'extendPo']);
    Route::post('/fuel-requests/{fuelRequest}/reissue', [FuelRequestController::class, 'reissue']);
    Route::post('/fuel-requests/{fuelRequest}/proxy-log', [FuelRequestController::class, 'proxyLog'])
        ->name('operations.fuel-requests.proxy-log');
    Route::post('/fuel-logs/{fuelLog}/receipt-review', [FuelRequestController::class, 'receiptReview']);
    Route::post('/fuel-logs/{fuelLog}/anomaly-review', [FuelRequestController::class, 'anomalyReview'])
        ->name('operations.fuel-logs.anomaly-review');
    Route::get('/fuel-requests/{fuelRequest}/po-slip', [FuelPoSlipController::class, 'show'])
        ->middleware('throttle:exports')
        ->name('operations.fuel-requests.po-slip');
});
