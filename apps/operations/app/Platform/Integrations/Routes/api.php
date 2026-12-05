<?php

declare(strict_types=1);

use App\Platform\Integrations\Http\Controllers\V1\IntegrationPingController;
use Illuminate\Support\Facades\Route;

Route::prefix('integrations/v1')
    ->name('api.integrations.v1.')
    ->middleware(['integration.headers', 'throttle:integrations-ingress'])
    ->group(function (): void {
        Route::middleware(['integration.signature:ping', 'integration.throttle'])->group(function (): void {
            Route::get('/ping', [IntegrationPingController::class, 'show'])->name('ping.show');
            Route::post('/ping', [IntegrationPingController::class, 'store'])->name('ping.store');
        });
    });
