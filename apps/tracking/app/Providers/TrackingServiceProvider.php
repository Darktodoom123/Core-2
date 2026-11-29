<?php

namespace Tracking\Providers;

use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Tracking\Console\Commands\ConsumeTelemetryStreamCommand;
use Tracking\Console\Commands\PruneLocationUpdatesCommand;

final class TrackingServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        //
    }

    public function boot(): void
    {
        RateLimiter::for('tracking-internal', static function (Request $request): Limit {
            $perMinute = max(1, (int) config('services.tracking.internal_rate_limit', 1500));
            $service = strtolower(trim((string) $request->header('X-Service-Name', 'anon')));
            $ip = (string) ($request->ip() ?? 'unknown');

            return Limit::perMinute($perMinute)->by(($service !== '' ? $service : 'anon').'|'.$ip);
        });

        RateLimiter::for('tracking-readiness', static function (Request $request): Limit {
            $perMinute = max(1, (int) config('services.tracking.readiness_rate_limit', 60));

            return Limit::perMinute($perMinute)->by((string) ($request->ip() ?? 'unknown'));
        });

        if ($this->app->runningInConsole()) {
            $this->commands([
                PruneLocationUpdatesCommand::class,
                ConsumeTelemetryStreamCommand::class,
            ]);
        }
    }
}
