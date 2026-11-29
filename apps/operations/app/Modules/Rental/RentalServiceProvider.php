<?php

namespace App\Modules\Rental;

use App\Modules\Rental\Models\RentalHandoverEvidence;
use App\Modules\Rental\Policies\RentalHandoverEvidencePolicy;
use App\Modules\Rental\Services\RentalAssetUsageConflictChecker;
use App\Shared\Assets\Contracts\AssetUsageConflictChecker;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

final class RentalServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(RentalAssetUsageConflictChecker::class, AssetUsageConflictChecker::TAG);
    }

    public function boot(): void
    {
        Gate::policy(RentalHandoverEvidence::class, RentalHandoverEvidencePolicy::class);
    }
}
