<?php

use App\Modules\Assignment\Http\Controllers\Api\V1\AssignmentResponseController;
use App\Modules\Assignment\Http\Controllers\Api\V1\EquipmentHandoverController;
use App\Modules\Assignment\Http\Controllers\Api\V1\UnitLinkController;
use App\Modules\Assignment\Http\Controllers\Api\V2\AssignmentOfferV2Controller;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->name('api.v1.')->middleware(['auth:sanctum', 'active', 'api-token', 'throttle:120,1'])->group(function (): void {
    Route::post('/dispatch-jobs/{dispatchJob}/assignments/{assignment}/response', [AssignmentResponseController::class, 'store'])
        ->name('dispatch-jobs.assignments.response');
    Route::post('/dispatch-jobs/{dispatchJob}/handover/initiate', [EquipmentHandoverController::class, 'initiate'])
        ->name('dispatch-jobs.handover.initiate');
    // Claims are rate limited hard: the PIN is four digits.
    Route::post('/dispatch-jobs/{dispatchJob}/handover/claim', [EquipmentHandoverController::class, 'claim'])
        ->middleware('throttle:handover-claims')
        ->name('dispatch-jobs.handover.claim');
    Route::post('/equipment-handovers/claim', [EquipmentHandoverController::class, 'claimByUnit'])
        ->middleware('throttle:handover-claims')
        ->name('equipment-handovers.claim');
    Route::get('/unit-link', [UnitLinkController::class, 'show'])->name('unit-link.show');
    Route::post('/unit-link', [UnitLinkController::class, 'store'])->name('unit-link.store');
    Route::post('/unit-link/release', [UnitLinkController::class, 'release'])->name('unit-link.release');
});

Route::prefix('v2')->name('api.v2.')->middleware(['auth:sanctum', 'active', 'api-token', 'throttle:120,1'])->group(function (): void {
    Route::post('/dispatch-jobs/{dispatchJob}/offers', [AssignmentOfferV2Controller::class, 'propose'])
        ->name('dispatch-jobs.offers.propose');
    Route::post('/dispatch-jobs/{dispatchJob}/offers/{offer}/offer', [AssignmentOfferV2Controller::class, 'offer'])
        ->name('dispatch-jobs.offers.offer');
    Route::post('/dispatch-jobs/{dispatchJob}/offers/{offer}/accept', [AssignmentOfferV2Controller::class, 'accept'])
        ->name('dispatch-jobs.offers.accept');
    Route::post('/dispatch-jobs/{dispatchJob}/offers/{offer}/reject', [AssignmentOfferV2Controller::class, 'reject'])
        ->name('dispatch-jobs.offers.reject');
    Route::post('/dispatch-jobs/{dispatchJob}/offers/{offer}/withdraw', [AssignmentOfferV2Controller::class, 'withdraw'])
        ->name('dispatch-jobs.offers.withdraw');
    Route::post('/dispatch-jobs/{dispatchJob}/offers/{offer}/expire', [AssignmentOfferV2Controller::class, 'expire'])
        ->name('dispatch-jobs.offers.expire');
    Route::post('/dispatch-jobs/{dispatchJob}/lead', [AssignmentOfferV2Controller::class, 'designateLead'])
        ->name('dispatch-jobs.lead.designate');
});
