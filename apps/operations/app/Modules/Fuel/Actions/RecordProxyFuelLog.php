<?php

namespace App\Modules\Fuel\Actions;

use App\Modules\Fuel\Models\FuelRequest;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Validation\ValidationException;

/**
 * Controlled office proxy logging (Option C): allows an Operations Manager with
 * scoped `fuel.record_proxy` to log a Verified request on an operator's behalf
 * when field logging is impossible (e.g. dead device), enforcing BR-FUL-014,
 * mandatory proxy_reason, and dedicated `fuel.proxy_logged` telemetry auditing.
 */
final class RecordProxyFuelLog
{
    public function __construct(
        private readonly TransitionFuelRequest $transition,
    ) {}

    /**
     * @param  array<string, mixed>  $logDetails
     */
    public function handle(User $actor, FuelRequest $fuel, string $proxyReason, array $logDetails = []): FuelRequest
    {
        if (! $actor->can(PermissionName::FuelRecordProxy->value)) {
            throw new AuthorizationException;
        }

        // BR-FUL-014: requesters and submitters cannot proxy-log their own fuel requests.
        if ($fuel->isSelfActor($actor)) {
            throw new AuthorizationException;
        }

        $trimmedReason = trim($proxyReason);
        if ($trimmedReason === '') {
            throw ValidationException::withMessages([
                'proxy_reason' => 'Give a reason for recording this refuel by office proxy.',
            ]);
        }

        if (mb_strlen($trimmedReason) > 2000) {
            throw ValidationException::withMessages([
                'proxy_reason' => 'The proxy reason may not be greater than 2000 characters.',
            ]);
        }

        return $this->transition->executeFuelLogging(
            actor: $actor,
            fuel: $fuel,
            reason: null,
            logDetails: $logDetails,
            isProxyRecorded: true,
            proxyReason: $trimmedReason,
        );
    }
}
