<?php

namespace App\Platform\Safety\Contracts;

use App\Platform\Safety\Models\SosIncidentRecipient;
use App\Platform\Safety\Models\SosIncidentRepeat;

interface SosResponderDelivery
{
    public function deliver(SosIncidentRecipient $recipient): void;

    public function deliverRepeat(SosIncidentRecipient $recipient, SosIncidentRepeat $repeat): void;
}
