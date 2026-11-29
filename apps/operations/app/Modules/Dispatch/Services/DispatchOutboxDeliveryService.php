<?php

namespace App\Modules\Dispatch\Services;

use App\Modules\Dispatch\Contracts\DispatchOutboxDeliveryHandler;
use App\Modules\Dispatch\Enums\DispatchOutboxStatus;
use App\Modules\Dispatch\Events\DispatchOutboxMessageDelivered;
use App\Modules\Dispatch\Models\DispatchOutboxMessage;
use Illuminate\Support\Facades\DB;

final class DispatchOutboxDeliveryService
{
    public function __construct(private readonly DispatchOutboxDeliveryHandler $handler) {}

    public function deliver(int $messageId): DispatchOutboxMessage
    {
        $claimed = false;

        $message = DB::transaction(function () use ($messageId, &$claimed): DispatchOutboxMessage {
            $message = DispatchOutboxMessage::query()->lockForUpdate()->findOrFail($messageId);

            if (! $message->statusEnum()->canClaimForDelivery()) {
                return $message;
            }

            $message->update([
                'status' => DispatchOutboxStatus::Processing->value,
                'attempts' => $message->attempts + 1,
                'last_error' => null,
            ]);
            $claimed = true;

            return $message->refresh();
        });

        if (! $claimed) {
            return $message;
        }

        try {
            $this->handler->handle($message);
        } catch (\Throwable $exception) {
            DB::transaction(function () use ($message, $exception): void {
                $locked = DispatchOutboxMessage::query()->lockForUpdate()->find($message->id);
                if ($locked instanceof DispatchOutboxMessage && $locked->statusEnum()->canTransitionTo(DispatchOutboxStatus::Failed)) {
                    $locked->update([
                        'status' => DispatchOutboxStatus::Failed->value,
                        'available_at' => now()->addSeconds(min(300, 2 ** max(0, $locked->attempts - 1))),
                        'last_error' => mb_substr($exception->getMessage(), 0, 2000),
                    ]);
                }
            });

            throw $exception;
        }

        return DB::transaction(function () use ($message): DispatchOutboxMessage {
            $delivered = DispatchOutboxMessage::query()->lockForUpdate()->findOrFail($message->id);
            if ($delivered->statusEnum()->canTransitionTo(DispatchOutboxStatus::Delivered)) {
                $delivered->update(['status' => DispatchOutboxStatus::Delivered->value, 'delivered_at' => now()]);
                $delivered->refresh();
                event(new DispatchOutboxMessageDelivered($delivered));
            }

            return $delivered;
        });
    }
}
