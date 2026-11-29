<?php

namespace App\Modules\Dvir;

use App\Modules\Dvir\Models\DvirInspection;
use App\Modules\Dvir\Models\DvirInspectionPhoto;
use App\Modules\Dvir\Policies\DvirInspectionPolicy;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

class DvirServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Bind singletons or queries if required
    }

    public function boot(): void
    {
        Gate::policy(DvirInspection::class, DvirInspectionPolicy::class);
        Gate::policy(DvirInspectionPhoto::class, DvirInspectionPolicy::class);

        $this->loadRoutesFrom(__DIR__.'/Routes/web.php');
    }
}
