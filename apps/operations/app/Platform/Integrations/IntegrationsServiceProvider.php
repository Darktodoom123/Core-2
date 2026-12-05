<?php

declare(strict_types=1);

namespace App\Platform\Integrations;

use App\Platform\Integrations\Console\Commands\PruneIntegrationIdempotencyKeysCommand;
use App\Platform\Integrations\Contracts\ExternalIntegrationClientInterface;
use App\Platform\Integrations\Contracts\IntegrationActorResolverInterface;
use App\Platform\Integrations\Services\ConfigIntegrationActorResolver;
use App\Platform\Integrations\Services\HttpExternalIntegrationClient;
use App\Platform\Integrations\Services\IntegrationIdempotencyService;
use App\Platform\Integrations\Support\HmacRequestSigner;
use App\Platform\Integrations\Support\IntegrationPeerRegistry;
use App\Platform\Integrations\Support\IntegrationUrlGuard;
use App\Platform\Integrations\Testing\FakeExternalIntegrationClient;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\ServiceProvider;

final class IntegrationsServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->singleton(HmacRequestSigner::class);
        $this->app->singleton(IntegrationPeerRegistry::class);
        $this->app->singleton(IntegrationUrlGuard::class, static fn (): IntegrationUrlGuard => new IntegrationUrlGuard);
        $this->app->singleton(IntegrationIdempotencyService::class);
        $this->app->singleton(FakeExternalIntegrationClient::class);
        $this->app->singleton(IntegrationActorResolverInterface::class, ConfigIntegrationActorResolver::class);

        $this->app->bind(ExternalIntegrationClientInterface::class, static function (Application $app): ExternalIntegrationClientInterface {
            if ((bool) config('integrations.fake', false)) {
                return $app->make(FakeExternalIntegrationClient::class);
            }

            return $app->make(HttpExternalIntegrationClient::class);
        });
    }

    public function boot(): void
    {
        if ($this->app->runningInConsole()) {
            $this->commands([
                PruneIntegrationIdempotencyKeysCommand::class,
            ]);
        }
    }
}
