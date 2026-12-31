<?php

namespace App\Platform\Notifications\Enums;

/** The four groups the notification screen shows (FR-NTF-001). */
enum NotificationCategory: string
{
    case Safety = 'safety';
    case Dispatch = 'dispatch';
    case Fuel = 'fuel';
    case System = 'system';
}
