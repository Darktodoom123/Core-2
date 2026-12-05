<?php

use App\Modules\Assignment\AssignmentServiceProvider;
use App\Modules\CraneEquipment\CraneEquipmentServiceProvider;
use App\Modules\Dispatch\DispatchServiceProvider;
use App\Modules\Dvir\DvirServiceProvider;
use App\Modules\Fleet\FleetServiceProvider;
use App\Modules\Fuel\FuelServiceProvider;
use App\Modules\HoursOfService\HoursOfServiceServiceProvider;
use App\Modules\Rental\RentalServiceProvider;
use App\Platform\Geocoding\GeocodingServiceProvider;
use App\Platform\Integrations\IntegrationsServiceProvider;
use App\Platform\PlatformServiceProvider;
use App\Platform\Safety\SafetyServiceProvider;
use App\Platform\Tracking\TrackingServiceProvider;
use App\Providers\AppServiceProvider;
use App\Shared\Assets\AssetsServiceProvider;

return [
    AppServiceProvider::class,
    FleetServiceProvider::class,
    DispatchServiceProvider::class,
    AssignmentServiceProvider::class,
    RentalServiceProvider::class,
    CraneEquipmentServiceProvider::class,
    FuelServiceProvider::class,
    HoursOfServiceServiceProvider::class,
    DvirServiceProvider::class,
    AssetsServiceProvider::class,
    PlatformServiceProvider::class,
    TrackingServiceProvider::class,
    SafetyServiceProvider::class,
    GeocodingServiceProvider::class,
    IntegrationsServiceProvider::class,
];
