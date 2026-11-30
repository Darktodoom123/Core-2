<?php

namespace App\Modules\Fleet;

use App\Modules\Fleet\Services\FleetAssetComplianceConflictChecker;
use App\Shared\Assets\Contracts\AssetUsageConflictChecker;
use Illuminate\Support\ServiceProvider;

/**
 * Fleet owns vehicle-specific capability evolution.
 *
 * Generic asset persistence, inspection, and maintenance remain in the shared
 * asset kernel while fleet and crane/equipment still use one table.
 */
final class FleetServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(FleetAssetComplianceConflictChecker::class, AssetUsageConflictChecker::TAG);
    }
}
