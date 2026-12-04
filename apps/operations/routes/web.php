<?php

use App\Http\Controllers\ReadinessController;
use App\Platform\Security\Http\Controllers\CspReportController;
use Illuminate\Support\Facades\Route;

Route::get('ready', ReadinessController::class)->name('readiness');
Route::post('security/csp-report', CspReportController::class)
    ->middleware(['throttle:30,1,csp-report'])
    ->name('security.csp-report');

require app_path('Platform/Identity/Routes/web.php');
require app_path('Modules/Dispatch/Routes/web.php');
require app_path('Modules/Rental/Routes/web.php');
require app_path('Modules/Assignment/Routes/web.php');
require app_path('Modules/Fleet/Routes/web.php');
require app_path('Modules/CraneEquipment/Routes/web.php');
require app_path('Modules/Fuel/Routes/web.php');
require app_path('Shared/Assets/Routes/web.php');
require app_path('Platform/Attachments/Routes/web.php');
require app_path('Platform/Notifications/Routes/web.php');
require app_path('Platform/Reporting/Routes/web.php');
require app_path('Platform/Tracking/Routes/web.php');
require app_path('Platform/Gpt/Routes/web.php');
require app_path('Platform/Workspace/Routes/web.php');
require app_path('Platform/Safety/Routes/web.php');
require app_path('Platform/Geocoding/Routes/web.php');
