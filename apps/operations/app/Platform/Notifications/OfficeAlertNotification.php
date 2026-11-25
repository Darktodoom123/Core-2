<?php

namespace App\Platform\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Notification;

/**
 * Notification-center entry for office staff when a field event needs their
 * attention (a DVIR lockout, a declined assignment, an HoS cap). The `event`
 * key drives the web category and the record the entry opens.
 */
final class OfficeAlertNotification extends Notification
{
    use Queueable;

    /**
     * @param  array<string, scalar|null>  $context  ids and codes the web uses to deep-link
     */
    public function __construct(
        public readonly string $event,
        public readonly string $message,
        public readonly array $context = [],
    ) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['database'];
    }

    /** @return array<string, mixed> */
    public function toArray(object $notifiable): array
    {
        return ['event' => $this->event, 'message' => $this->message, ...$this->context];
    }
}
