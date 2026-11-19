<?php

use App\Platform\Reporting\Http\Controllers\AssetUtilizationController;
use App\Platform\Reporting\Http\Controllers\AssetWeeklyReportController;
use App\Platform\Reporting\Http\Controllers\JobReportController;
use App\Platform\Reporting\Http\Controllers\JobReportDocumentController;
use App\Platform\Reporting\Http\Controllers\OperationsSummaryController;
use App\Platform\Reporting\Http\Controllers\ReportExportController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->group(function (): void {
    Route::middleware('throttle:exports')->group(function (): void {
        Route::get('/reports/exports', fn () => redirect()->route('operations', ['section' => 'exports']));
        Route::post('/reports/exports', [ReportExportController::class, 'store']);
        Route::get('/exports', fn () => redirect()->route('operations', ['section' => 'exports']));
        Route::post('/exports', [ReportExportController::class, 'store']);
    });

    Route::prefix('operations')->group(function (): void {
        Route::get('/job-reports', [JobReportController::class, 'index']);
        Route::middleware('throttle:exports')->group(function (): void {
            Route::get('/job-reports/packet.pdf', [JobReportDocumentController::class, 'packet'])->name('operations.job-reports.packet');
            Route::get('/job-reports/{jobReport}/pdf', [JobReportDocumentController::class, 'pdf'])->name('operations.job-reports.pdf');
            Route::get('/reports/asset-weekly/{asset}/download', [AssetWeeklyReportController::class, 'download'])->name('operations.reports.asset-weekly.download');
        });
        Route::get('/reports/asset-weekly', [AssetWeeklyReportController::class, 'show'])->name('operations.reports.asset-weekly');
        Route::get('/assets/{operationalAsset}/utilization', [AssetUtilizationController::class, 'show'])->name('operations.reports.asset-utilization');
        Route::get('/job-reports/{jobReport}', [JobReportController::class, 'show']);
        Route::get('/reports/daily-summary', [OperationsSummaryController::class, 'dailySummary']);
        Route::get('/reports/weekly-fuel-summary', [OperationsSummaryController::class, 'weeklyFuelSummary']);

        Route::middleware('throttle:exports')->group(function (): void {
            Route::get('/reports/exports', fn () => redirect()->route('operations', ['section' => 'exports']));
            Route::post('/reports/exports', [ReportExportController::class, 'store'])->name('operations.reports.exports.store');
            Route::get('/exports', fn () => redirect()->route('operations', ['section' => 'exports']));
            Route::post('/exports', [ReportExportController::class, 'store']);
            Route::get('/reports/exports/{export}/download', [ReportExportController::class, 'download'])
                ->name('operations.exports.download')
                ->middleware('signed:relative');
            Route::post('/reports/exports/{export}/retry', [ReportExportController::class, 'retry']);
        });
    });
});
