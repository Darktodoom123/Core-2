<?php

namespace App\Modules\HoursOfService;

use Illuminate\Support\ServiceProvider;

class HoursOfServiceServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // Bind singletons or queries if required
    }

    public function boot(): void
    {
        $this->loadRoutesFrom(__DIR__.'/Routes/web.php');
    }
}
