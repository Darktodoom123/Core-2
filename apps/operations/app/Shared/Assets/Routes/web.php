<?php

use App\Modules\Dvir\Http\Controllers\Web\AssetDvirHistoryController;
use App\Modules\Dvir\Http\Controllers\Web\DvirDefectCausesController;
use App\Modules\Dvir\Http\Controllers\Web\FleetDvirHistoryController;
use App\Shared\Assets\Http\Controllers\AssetDocumentController;
use App\Shared\Assets\Http\Controllers\FleetInspectionHistoryController;
use App\Shared\Assets\Http\Controllers\FleetMaintenanceHistoryController;
use App\Shared\Assets\Http\Controllers\InspectionController;
use App\Shared\Assets\Http\Controllers\MaintenanceWorkOrderController;
use App\Shared\Assets\Http\Controllers\OperationalAssetController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->prefix('operations')->group(function (): void {
    Route::get('/assets', [OperationalAssetController::class, 'index']);
    Route::post('/assets/{operationalAsset}/status', [OperationalAssetController::class, 'status']);
    Route::post('/assets/{operationalAsset}/inspections', [InspectionController::class, 'store']);
    Route::get('/assets/{operationalAsset}/dvir-history', [AssetDvirHistoryController::class, 'index'])->name('operations.fleet.dvir-history.index');
    Route::get('/dvir-history', [FleetDvirHistoryController::class, 'index'])->name('operations.fleet.dvir-history.fleet');
    Route::get('/dvir-defect-causes', [DvirDefectCausesController::class, 'index'])->name('operations.fleet.dvir-defect-causes');
    Route::get('/inspection-history', [FleetInspectionHistoryController::class, 'index'])->name('operations.fleet.inspection-history');
    Route::get('/maintenance-history', [FleetMaintenanceHistoryController::class, 'index'])->name('operations.fleet.maintenance-history');
    Route::post('/assets/{operationalAsset}/documents', [AssetDocumentController::class, 'store'])->name('operations.fleet.documents.store');
    Route::patch('/assets/{operationalAsset}/documents/{document}', [AssetDocumentController::class, 'update'])->name('operations.fleet.documents.update');
    Route::post('/assets/{operationalAsset}/documents/{document}/replace', [AssetDocumentController::class, 'replace'])->name('operations.fleet.documents.replace');
    Route::delete('/assets/{operationalAsset}/documents/{document}', [AssetDocumentController::class, 'destroy'])->name('operations.fleet.documents.destroy');
    Route::post('/assets/{operationalAsset}/documents/{document}/restore', [AssetDocumentController::class, 'restore'])->withTrashed()->name('operations.fleet.documents.restore');
    Route::post('/assets/{operationalAsset}/maintenance', [MaintenanceWorkOrderController::class, 'store']);
    Route::post('/maintenance/{maintenanceWorkOrder}/complete', [MaintenanceWorkOrderController::class, 'complete']);
    Route::post('/maintenance/{maintenanceWorkOrder}/release', [MaintenanceWorkOrderController::class, 'release']);
});
