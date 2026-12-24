<?php

namespace App\Modules\Assignment\Services;

use App\Modules\Assignment\Models\EquipmentHandover;
use App\Shared\Assets\Contracts\PendingHandoverCanceller;

final class EquipmentHandoverCanceller implements PendingHandoverCanceller
{
    public function cancelForAsset(string $assetCode): int
    {
        return EquipmentHandover::cancelPendingForAsset($assetCode);
    }
}
