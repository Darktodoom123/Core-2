<?php

use App\Modules\Assignment\Http\Controllers\AssignmentController;
use App\Modules\Assignment\Http\Controllers\DispatchAvailabilityController;
use App\Modules\Assignment\Http\Controllers\DispatchResourceOperatorsController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->prefix('operations')->group(function (): void {
    Route::get('/dispatch-availability', DispatchAvailabilityController::class)->name('operations.dispatch-availability');
    Route::get('/dispatch-resources/operators', [DispatchResourceOperatorsController::class, 'index'])->name('operations.dispatch-resources.operators');
    Route::get('/dispatch-resources/operators/{user}/open-jobs', [DispatchResourceOperatorsController::class, 'openJobs'])
        ->where('user', '[0-9]{1,18}')
        ->name('operations.dispatch-resources.operators.open-jobs');
    Route::post('/dispatch-jobs/{dispatchJob}/assignments', [AssignmentController::class, 'assign']);
    Route::post('/dispatch-jobs/{dispatchJob}/reassign', [AssignmentController::class, 'reassign']);
});
