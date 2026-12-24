<?php

use App\Modules\HoursOfService\Http\Controllers\Web\ForceCloseShiftController;
use App\Modules\HoursOfService\Http\Controllers\Web\OperatorCurrentShiftController;
use App\Modules\HoursOfService\Http\Controllers\Web\ShiftHistoryController;
use Illuminate\Support\Facades\Route;

Route::middleware(['web', 'auth', 'active', 'verified', 'throttle:120,1'])
    ->prefix('operations')
    ->group(function (): void {
        Route::get('/operators/{user}/current-shift', OperatorCurrentShiftController::class)
            ->whereNumber('user')
            ->name('operations.operators.current-shift');
        Route::get('/hos-shifts', ShiftHistoryController::class)
            ->name('operations.hos-shifts.index');
        Route::post('/hos-shifts/{operatorShift}/force-close', ForceCloseShiftController::class)
            ->whereNumber('operatorShift')
            ->name('operations.hos-shifts.force-close');
    });
