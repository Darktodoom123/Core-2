<?php

use App\Platform\Audit\Http\Controllers\AuditEventIndexController;
use App\Platform\Workspace\Http\Controllers\AdminOverrideController;
use App\Platform\Workspace\Http\Controllers\DispatchDeskIncomingController;
use App\Platform\Workspace\Http\Controllers\DispatchDeskJobsController;
use App\Platform\Workspace\Http\Controllers\SystemHealthController;
use App\Platform\Workspace\Http\Controllers\WorkspaceSearchController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])
    ->get('/operations/search', WorkspaceSearchController::class)
    ->name('operations.search');

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])
    ->get('/operations/dispatch-desk/jobs', DispatchDeskJobsController::class)
    ->name('operations.dispatch-desk.jobs');

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])
    ->get('/operations/dispatch-desk/incoming', DispatchDeskIncomingController::class)
    ->name('operations.dispatch-desk.incoming');

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])
    ->get('/operations/audit-events', AuditEventIndexController::class)
    ->name('operations.audit-events.index');

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->prefix('operations/admin')->group(function (): void {
    Route::post('/dispatch-jobs/{dispatchJob}/emergency-abort', [AdminOverrideController::class, 'emergencyAbortDispatch']);
    Route::post('/assets/{asset}/safety-lockdown', [AdminOverrideController::class, 'safetyLockdownAsset']);
    Route::post('/assets/{asset}/release-unit-link', [AdminOverrideController::class, 'releaseUnitLink'])
        ->name('operations.admin.assets.release-unit-link');
    Route::get('/health', SystemHealthController::class);
});
