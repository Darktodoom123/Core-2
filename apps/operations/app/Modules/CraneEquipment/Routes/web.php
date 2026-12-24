<?php

use App\Modules\CraneEquipment\Http\Controllers\AssetCatalogController;
use App\Modules\CraneEquipment\Http\Controllers\Web\TowerCraneShiftLogController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->prefix('operations/equipment')->name('equipment.')->group(function (): void {
    Route::get('/assets', [AssetCatalogController::class, 'index'])->name('assets.index');
    Route::get('/assets/{operationalAsset}', [AssetCatalogController::class, 'show'])->name('assets.show');
    Route::get('/assets/{operationalAsset}/tower-crane-shift-logs', [TowerCraneShiftLogController::class, 'index'])
        ->whereNumber('operationalAsset')
        ->name('assets.tower-crane-shift-logs.index');
});
