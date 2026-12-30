<?php

namespace App\Platform\Safety\Data;

use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;

final readonly class SosTriggerResult
{
    public function __construct(
        public SosIncident $incident,
        public bool $created,
        public bool $reusedActiveIncident = false,
        public ?SosIncidentRepeat $repeat = null,
        public bool $isRetry = false,
    ) {}
}
