<?php

declare(strict_types=1);

namespace App\Platform\Integrations\Contracts;

use App\Platform\Integrations\Data\IntegrationOutboundRequest;
use App\Platform\Integrations\Data\IntegrationOutboundResponse;

interface ExternalIntegrationClientInterface
{
    public function send(IntegrationOutboundRequest $request): IntegrationOutboundResponse;
}
