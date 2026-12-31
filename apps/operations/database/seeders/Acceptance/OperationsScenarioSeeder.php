<?php

namespace Database\Seeders\Acceptance;

use App\Platform\Identity\Models\User;
use App\Shared\Assets\Models\OperationalAsset;
use Carbon\CarbonImmutable;
use Database\Seeders\Acceptance\Scenario\SeedsScenarioAlerts;
use Database\Seeders\Acceptance\Scenario\SeedsScenarioDispatch;
use Database\Seeders\Acceptance\Scenario\SeedsScenarioFuelAndHours;
use Database\Seeders\Acceptance\Scenario\SeedsScenarioResources;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;
use Illuminate\Filesystem\Filesystem;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\File;
use LogicException;

/**
 * A rich, "lived in" data set for exploratory browser testing, layered on top of
 * BrowserAcceptanceSeeder (same accounts and password). All times are relative to
 * now in Asia/Manila. Served by tests/Browser/web-server.php with BROWSER_SEEDER.
 */
final class OperationsScenarioSeeder extends Seeder
{
    use SeedsScenarioAlerts;
    use SeedsScenarioDispatch;
    use SeedsScenarioFuelAndHours;
    use SeedsScenarioResources;

    public const string OPERATOR_READY_1 = 'rolando.bautista';

    public const string OPERATOR_READY_2 = 'jayson.delacruz';

    public const string OPERATOR_READY_3 = 'markanthony.reyes';

    public const string OPERATOR_NO_CREDENTIALS = 'ernesto.villanueva';

    public const string OPERATOR_NO_PROFILE = 'dennis.aquino';

    public const string OPERATOR_EXPIRED_CERT = 'ramil.santos';

    public const string OPERATOR_ON_LEAVE = 'joel.mercado';

    public const string OPERATOR_EXPIRING_CERT = 'crisanto.garcia';

    public const string OPERATOR_TOWER = 'felix.navarro';

    public const string OPERATOR_NEAR_CAP = 'arturo.domingo';

    public const string OPERATOR_DISPATCHED = 'benjie.ramos';

    public const string OPERATOR_REJECTED = 'noel.castillo';

    public const string DRIVER_DVIR = 'leo.manalo';

    public const string OPERATOR_DELAYED = 'victor.salonga';

    public const string CRANE_READY = 'CRN-201';

    public const string CRANE_FUEL_OVER = 'CRN-202';

    public const string CRANE_EXPIRING_PERMIT = 'CRN-203';

    public const string CRANE_NO_INSPECTION = 'CRN-204';

    public const string TOWER_CRANE = 'TWR-501';

    public const string TRUCK_READY = 'TRK-301';

    public const string TRUCK_DVIR_FAILED = 'TRK-302';

    public const string TRUCK_PM_OVERDUE = 'TRK-303';

    public const string TRUCK_PM_DUE_SOON = 'TRK-304';

    public const string VEHICLE_MISSING_PERMITS = 'VEH-305';

    public const string EQUIPMENT_EXPIRED_PERMIT = 'EQP-602';

    public const string EQUIPMENT_NO_BASELINE = 'EQP-602';

    public const string JOB_WORKING = 'DSP-SCN-1001';

    public const string JOB_DISPATCHED = 'DSP-SCN-1002';

    public const string JOB_EN_ROUTE = 'DSP-SCN-1003';

    public const string JOB_DELAYED = 'DSP-SCN-1004';

    public const string JOB_REJECTED = 'DSP-SCN-1005';

    public const string JOB_DRAFT_TOMORROW = 'DSP-SCN-1006';

    public const string JOB_RESCHEDULED_YESTERDAY = 'DSP-SCN-1200';

    public const string SERVICE_REQUEST_1 = 'JO-SCN-0901';

    public const string SERVICE_REQUEST_2 = 'JO-SCN-0902';

    public const string RENTAL_DELIVERY = 'RN-SCN-0901';

    public const string FUEL_FLAGGED = 'FUEL-SCN-FLAGGED';

    public const string FUEL_VARIANCE = 'FUEL-SCN-VARIANCE';

    public const string FUEL_NO_RECEIPT = 'FUEL-SCN-NORECEIPT';

    private const string TIMEZONE = 'Asia/Manila';

    private CarbonImmutable $now;

    private User $manager;

    /** @var array<string, User> keyed by username */
    private array $operators = [];

    /** @var array<string, OperationalAsset> keyed by code */
    private array $assets = [];

    public function run(): void
    {
        if (! app()->environment(['local', 'testing'])) {
            throw new LogicException('Scenario fixtures may only be seeded in local or testing environments.');
        }

        $this->seedBaseWithoutFixtureFile();
        config(['sos.enabled' => true]);

        $this->now = CarbonImmutable::now(self::TIMEZONE);
        $this->manager = User::query()->where('username', 'browser.manager')->firstOrFail();
        $previousTestNow = Carbon::getTestNow();

        try {
            $this->calmBaseState();
            $this->seedOperators();
            $this->seedAssets();
            $this->seedDispatch();
            $this->seedFuel();
            $this->seedHours();
            $this->seedDvirFailure();
            $this->seedSosHistory();
            $this->seedNotificationsAndAudit();
            $this->seedRecommendations();
        } finally {
            Carbon::setTestNow($previousTestNow);
        }
    }

    /** The base seeder writes browser-fixtures.json for the e2e run; this run must not. */
    private function seedBaseWithoutFixtureFile(): void
    {
        $files = app('files');
        File::swap(new class extends Filesystem
        {
            public function put($path, $contents, $lock = false)
            {
                return basename($path) === 'browser-fixtures.json'
                    ? strlen($contents)
                    : parent::put($path, $contents, $lock);
            }
        });

        try {
            $this->call(BrowserAcceptanceSeeder::class);
        } finally {
            File::swap($files);
        }
    }

    /** A Manila wall-clock moment relative to today, in the storage timezone. */
    private function manila(int $days, int $hour, int $minute = 0): CarbonImmutable
    {
        return $this->now->addDays($days)->setTime($hour, $minute)->utc();
    }

    private function ago(int $minutes): CarbonImmutable
    {
        return $this->now->subMinutes($minutes)->utc();
    }

    /**
     * Runs app code as of another moment, with models guarded as they are over HTTP.
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    private function asOf(CarbonImmutable $moment, callable $callback): mixed
    {
        $previous = Carbon::getTestNow();
        Carbon::setTestNow($moment);
        Model::reguard();

        try {
            return $callback();
        } finally {
            Model::unguard();
            Carbon::setTestNow($previous);
        }
    }
}
