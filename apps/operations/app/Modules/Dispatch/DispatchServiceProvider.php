<?php

namespace App\Modules\Dispatch;

use App\Modules\Dispatch\Console\Commands\DispatchV2RolloutStatusCommand;
use App\Modules\Dispatch\Console\Commands\ProcessDispatchOutboxCommand;
use App\Modules\Dispatch\Contracts\DispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Contracts\DispatchOutboxRecorder;
use App\Modules\Dispatch\Contracts\DispatchScheduleReader;
use App\Modules\Dispatch\Models\ApprovalRequest;
use App\Modules\Dispatch\Models\DispatchExecutionAttempt;
use App\Modules\Dispatch\Models\DispatchJob;
use App\Modules\Dispatch\Planning\Services\ProjectAssetConflictChecker;
use App\Modules\Dispatch\Policies\ApprovalRequestPolicy;
use App\Modules\Dispatch\Policies\DispatchExecutionAttemptPolicy;
use App\Modules\Dispatch\Policies\DispatchJobPolicy;
use App\Modules\Dispatch\Services\DispatchOutboxIntentRecorder;
use App\Modules\Dispatch\Services\EloquentDispatchScheduleReader;
use App\Modules\Dispatch\Services\EventDispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Services\NullDispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Services\RedisStreamDispatchOutboxDeliveryHandler;
use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Audit\Contracts\AuditEventRecorder;
use App\Shared\Assets\Contracts\AssetUsageConflictChecker;
use Illuminate\Contracts\Foundation\Application;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\ServiceProvider;

final class DispatchServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->tag(ProjectAssetConflictChecker::class, AssetUsageConflictChecker::TAG);
        $this->app->singleton(DispatchScheduleReader::class, EloquentDispatchScheduleReader::class);
        $this->app->bind(AuditEventRecorder::class, RecordAuditEvent::class);
        $this->app->bind(DispatchOutboxRecorder::class, DispatchOutboxIntentRecorder::class);
        $this->app->bind(DispatchOutboxDeliveryHandler::class, static function (Application $app): DispatchOutboxDeliveryHandler {
            $driver = strtolower(trim((string) config('dispatch.outbox.driver', 'event')));

            return match ($driver) {
                'null' => $app->make(NullDispatchOutboxDeliveryHandler::class),
                'redis_stream' => $app->make(RedisStreamDispatchOutboxDeliveryHandler::class),
                '', 'event' => $app->make(EventDispatchOutboxDeliveryHandler::class),
                default => (static function () use ($app, $driver): DispatchOutboxDeliveryHandler {
                    Log::warning('Unknown dispatch outbox driver configured; falling back to event driver.', [
                        'driver' => $driver,
                    ]);

                    return $app->make(EventDispatchOutboxDeliveryHandler::class);
                })(),
            };
        });
    }

    public function boot(): void
    {
        $this->commands([
            DispatchV2RolloutStatusCommand::class,
            ProcessDispatchOutboxCommand::class,
        ]);
        Gate::policy(ApprovalRequest::class, ApprovalRequestPolicy::class);
        Gate::policy(DispatchExecutionAttempt::class, DispatchExecutionAttemptPolicy::class);
        Gate::policy(DispatchJob::class, DispatchJobPolicy::class);
    }
}
