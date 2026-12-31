<?php

use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Http\Controllers\AssetSnapshotController;
use App\Platform\Reporting\Http\Controllers\AssetUtilizationController;
use App\Platform\Reporting\Http\Controllers\AssetWeeklyReportController;
use App\Platform\Reporting\Http\Controllers\JobReportController;
use App\Platform\Reporting\Http\Controllers\JobReportDocumentController;
use App\Platform\Reporting\Http\Controllers\OperationsSummaryController;
use App\Platform\Reporting\Http\Controllers\ReportController;
use App\Platform\Reporting\Http\Controllers\ReportExportController;
use App\Platform\Workspace\ViewModels\OperationsWorkspaceViewModel;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

$redirectToExports = static function (Request $request): RedirectResponse {
    $user = $request->user();
    $hasReports = $user instanceof User
        && collect(OperationsWorkspaceViewModel::navigation($user))->contains('id', 'reports');

    return $hasReports
        ? redirect('/?view=reports&report=exports')
        : redirect('/?view=audit');
};

Route::middleware(['auth', 'active', 'verified', 'throttle:120,1'])->group(function () use ($redirectToExports): void {
    Route::middleware('throttle:exports')->group(function () use ($redirectToExports): void {
        Route::get('/reports/exports', $redirectToExports);
        Route::post('/reports/exports', [ReportExportController::class, 'store']);
        Route::get('/exports', $redirectToExports);
        Route::post('/exports', [ReportExportController::class, 'store']);
    });

    Route::prefix('operations')->group(function () use ($redirectToExports): void {
        Route::get('/job-reports', [JobReportController::class, 'index']);
        Route::middleware('throttle:exports')->group(function (): void {
            Route::get('/job-reports/packet.pdf', [JobReportDocumentController::class, 'packet'])->name('operations.job-reports.packet');
            Route::get('/job-reports/{jobReport}/pdf', [JobReportDocumentController::class, 'pdf'])->name('operations.job-reports.pdf');
            Route::get('/reports/asset-weekly/{asset}/download', [AssetWeeklyReportController::class, 'download'])->name('operations.reports.asset-weekly.download');
        });
        Route::get('/reports/asset-weekly', [AssetWeeklyReportController::class, 'show'])->name('operations.reports.asset-weekly');
        Route::get('/assets/{operationalAsset}/utilization', [AssetUtilizationController::class, 'show'])->name('operations.reports.asset-utilization');
        Route::get('/assets/{operationalAsset}/snapshot', [AssetSnapshotController::class, 'show'])->name('operations.reports.asset-snapshot');
        Route::get('/job-reports/{jobReport}', [JobReportController::class, 'show']);
        Route::get('/reports/daily-summary', [OperationsSummaryController::class, 'dailySummary']);
        Route::get('/reports/weekly-fuel-summary', [OperationsSummaryController::class, 'weeklyFuelSummary']);
        Route::get('/reports/overview', [ReportController::class, 'overview'])->name('operations.reports.overview');
        Route::get('/reports/dispatch', [ReportController::class, 'dispatch'])->name('operations.reports.dispatch');
        Route::get('/reports/operators', [ReportController::class, 'operators'])->name('operations.reports.operators');
        Route::get('/reports/utilization', [ReportController::class, 'utilization'])->name('operations.reports.utilization');
        Route::get('/reports/exports/estimate', [ReportExportController::class, 'estimate'])->middleware('throttle:export-estimates')->name('operations.reports.exports.estimate');

        Route::middleware('throttle:exports')->group(function () use ($redirectToExports): void {
            Route::get('/reports/exports', $redirectToExports);
            Route::post('/reports/exports', [ReportExportController::class, 'store'])->name('operations.reports.exports.store');
            Route::get('/exports', $redirectToExports);
            Route::post('/exports', [ReportExportController::class, 'store']);
            Route::get('/reports/exports/{export}/download', [ReportExportController::class, 'download'])
                ->name('operations.exports.download')
                ->middleware('signed:relative');
            Route::post('/reports/exports/{export}/retry', [ReportExportController::class, 'retry']);
        });
    });
});
