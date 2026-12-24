<?php

namespace App\Shared\Assets\Contracts;

/**
 * Cancels pending operator-to-relief equipment handovers when an asset is
 * locked out, keeping Shared/Assets decoupled from the Assignment module.
 */
interface PendingHandoverCanceller
{
    public function cancelForAsset(string $assetCode): int;
}
