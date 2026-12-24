<?php

use App\Modules\CraneEquipment\Http\Controllers\Api\V1\TowerCraneShiftLogController;
use App\Modules\CraneEquipment\Http\Controllers\AssetCatalogController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1/equipment')->name('api.v1.equipment.')->middleware(['auth:sanctum', 'active', 'api-token', 'throttle:120,1'])->group(function (): void {
    Route::get('/assets', [AssetCatalogController::class, 'index'])->name('assets.index');
    Route::get('/assets/{operationalAsset}', [AssetCatalogController::class, 'show'])->name('assets.show');
});

Route::prefix('v1')->name('api.v1.')->middleware(['auth:sanctum', 'active', 'api-token', 'throttle:120,1'])->group(function (): void {
    Route::get('/tower-crane-shift-logs', [TowerCraneShiftLogController::class, 'index'])->name('tower-crane-shift-logs.index');
    Route::post('/tower-crane-shift-logs', [TowerCraneShiftLogController::class, 'store'])->name('tower-crane-shift-logs.store');
});
