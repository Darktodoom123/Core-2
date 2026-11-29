<?php

use App\Platform\Tracking\Http\Controllers\AssetLocationHistoryController;
use App\Platform\Tracking\Http\Controllers\LocationUpdateController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->prefix('operations')->group(function (): void {
    Route::get('/locations', [LocationUpdateController::class, 'index']);
    Route::get('/assets/{operationalAsset}/location-history', [AssetLocationHistoryController::class, 'index'])->name('operations.tracking.asset-location-history');
});
