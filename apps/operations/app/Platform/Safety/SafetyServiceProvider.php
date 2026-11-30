<?php

namespace App\Platform\Safety;

use App\Platform\Safety\Contracts\SosEscalationDelivery;
use App\Platform\Safety\Contracts\SosResponderDelivery;
use App\Platform\Safety\Models\SosEmergencyContact;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Policies\SosIncidentPolicy;
use App\Platform\Safety\Services\DatabaseSosResponderDelivery;
use App\Platform\Safety\Services\LogSosEscalationDelivery;
use App\Platform\Safety\Services\NullSosEscalationDelivery;
use App\Platform\Safety\Services\WebhookSosEscalationDelivery;
use Illuminate\Contracts\Container\Container;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\ServiceProvider;

final class SafetyServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->bind(SosResponderDelivery::class, DatabaseSosResponderDelivery::class);
        $this->app->bind(SosEscalationDelivery::class, function (Container $app): SosEscalationDelivery {
            $driver = strtolower(trim((string) config('sos.escalation_driver', 'null')));

            return match ($driver) {
                '', 'null' => $app->make(NullSosEscalationDelivery::class),
                'log' => $app->make(LogSosEscalationDelivery::class),
                'webhook' => $app->make(WebhookSosEscalationDelivery::class),
                default => $this->fallbackToNullEscalationDelivery($app, $driver),
            };
        });
    }

    public function boot(): void
    {
        Gate::policy(SosIncident::class, SosIncidentPolicy::class);
        Gate::define('configure', fn ($user, string $model): bool => $model === SosEmergencyContact::class
            && $user->operationalRole()?->value === 'system_administrator'
            && $user->can('sos.configure'));
    }

    private function fallbackToNullEscalationDelivery(Container $app, string $driver): NullSosEscalationDelivery
    {
        Log::warning('Unknown SOS escalation driver configured; falling back to null delivery.', [
            'driver' => $driver,
        ]);

        return $app->make(NullSosEscalationDelivery::class);
    }
}
