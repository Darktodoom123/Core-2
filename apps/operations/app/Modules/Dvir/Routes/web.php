<?php

use App\Modules\Dvir\Http\Controllers\DvirPhotoController;
use Illuminate\Support\Facades\Route;

Route::middleware(['web', 'auth', 'active', 'verified', 'throttle:downloads'])
    ->prefix('operations')
    ->group(function (): void {
        Route::get('/dvir-photos/{photo}', [DvirPhotoController::class, 'show'])
            ->whereNumber('photo')
            ->name('operations.dvir.photos.show');
    });
