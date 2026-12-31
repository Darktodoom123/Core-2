<?php

namespace Database\Seeders\Acceptance\Scenario;

use App\Modules\Fleet\Models\AssetDocument;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\PersonnelCredential;
use App\Platform\Identity\Models\User;
use App\Platform\Identity\Support\Username;
use App\Shared\Assets\Enums\AssetStatus;
use App\Shared\Assets\Models\MaintenanceWorkOrder;
use App\Shared\Assets\Models\OperationalAsset;
use Illuminate\Support\Facades\Hash;

/** Operators, fleet, workshop inspections, permits and preventive maintenance. */
trait SeedsScenarioResources
{
    private function seedOperators(): void
    {
        $mobile = 'TESDA NC II – Mobile Crane Operation';
        $licence = 'LTO Professional Driver License';
        // [username, name, availability (null = no profile), certificate, certificate days left]
        $people = [
            [self::OPERATOR_READY_1, 'Rolando Bautista', 'available', $mobile, 700],
            [self::OPERATOR_READY_2, 'Jayson dela Cruz', 'available', $mobile, 640],
            [self::OPERATOR_READY_3, 'Mark Anthony Reyes', 'available', $mobile, 500],
            [self::OPERATOR_NO_CREDENTIALS, 'Ernesto Villanueva', 'available', null, 0],
            [self::OPERATOR_NO_PROFILE, 'Dennis Aquino', null, $mobile, 420],
            [self::OPERATOR_EXPIRED_CERT, 'Ramil Santos', 'available', $mobile, -20],
            [self::OPERATOR_ON_LEAVE, 'Joel Mercado', 'on_leave', $mobile, 380],
            [self::OPERATOR_EXPIRING_CERT, 'Crisanto Garcia', 'available', $mobile, 12],
            [self::OPERATOR_TOWER, 'Felix Navarro', 'available', 'TESDA NC II – Tower Crane Operation', 450],
            [self::OPERATOR_NEAR_CAP, 'Arturo Domingo', 'assigned', $mobile, 300],
            [self::OPERATOR_DISPATCHED, 'Benjie Ramos', 'assigned', $mobile, 320],
            [self::OPERATOR_REJECTED, 'Noel Castillo', 'available', $mobile, 280],
            [self::DRIVER_DVIR, 'Leo Manalo', 'available', $mobile, 260],
            [self::OPERATOR_DELAYED, 'Victor Salonga', 'assigned', $mobile, 240],
        ];

        foreach ($people as $index => [$username, $name, $availability, $certificate, $daysLeft]) {
            $user = new User([
                'name' => $name,
                'username' => Username::fromEmail($username.'@example.com'),
                'email' => $username.'@example.com',
                'password' => Hash::make('password'),
            ]);
            $user->forceFill(['email_verified_at' => now(), 'is_active' => true])->save();
            $user->syncRoles([RoleName::CraneOperator->value]);
            $this->operators[$username] = $user;

            if ($availability !== null) {
                $user->personnelProfile()->create([
                    'employee_number' => sprintf('ALB-OPS-%03d', 101 + $index),
                    'availability_status' => $availability,
                    'emergency_contact_name' => 'Family contact on file',
                    'emergency_contact_phone' => sprintf('+63 917 555 %04d', 3101 + $index),
                ]);
            }

            if ($certificate === null) {
                continue;
            }

            foreach ([['operator_certification', $certificate, 'TESDA', $daysLeft], ['driver_license', $licence, 'LTO', 800]] as [$kind, $type, $issuer, $left]) {
                PersonnelCredential::query()->create([
                    'user_id' => $user->id,
                    'kind' => $kind,
                    'credential_number' => sprintf('%s-SCN-%04d', $issuer, 5000 + $index),
                    'credential_type' => $type,
                    'issuing_authority' => $issuer,
                    'issued_at' => $this->now->subYears(2)->toDateString(),
                    'expires_at' => $this->now->addDays($left)->toDateString(),
                    'status' => 'active',
                    'verified_by' => $this->manager->id,
                    'verified_at' => now()->subYear(),
                ]);
            }
        }
    }

    private function seedAssets(): void
    {
        // code => [name, kind, status, meter type, meter value, baseline, burn unit, rated tonnes]
        $fleet = [
            self::CRANE_READY => ['Tadano GR-500 50t mobile crane', 'mobile_crane', AssetStatus::Available, 'hour_meter', 4200, 18, 'L/hr', 50],
            self::CRANE_FUEL_OVER => ['XCMG QY25K 25t mobile crane', 'mobile_crane', AssetStatus::Assigned, 'hour_meter', 3100, 14, 'L/hr', 25],
            self::CRANE_EXPIRING_PERMIT => ['Kato NK-500 50t mobile crane', 'mobile_crane', AssetStatus::Working, 'hour_meter', 6800, 19, 'L/hr', 50],
            self::CRANE_NO_INSPECTION => ['Sany STC250 25t mobile crane', 'mobile_crane', AssetStatus::Available, 'hour_meter', 1500, 15, 'L/hr', 25],
            'CRN-205' => ['Liebherr LTM 1100 100t crane', 'crane', AssetStatus::Working, 'hour_meter', 2900, 24, 'L/hr', 100],
            self::TOWER_CRANE => ['Potain MC 85 B tower crane', 'tower_crane', AssetStatus::Available, 'hour_meter', 900, null, null, 5],
            self::TRUCK_READY => ['Isuzu Giga boom truck', 'truck', AssetStatus::Available, 'odometer', 58000, 3.5, 'km/L', 10],
            self::TRUCK_DVIR_FAILED => ['Hino 700 prime mover', 'truck', AssetStatus::Available, 'odometer', 91000, 2.8, 'km/L', 30],
            self::TRUCK_PM_OVERDUE => ['Fuso Super Great lowbed', 'truck', AssetStatus::Available, 'odometer', 120000, 3, 'km/L', 40],
            self::TRUCK_PM_DUE_SOON => ['Isuzu Forward cargo truck', 'truck', AssetStatus::Assigned, 'odometer', 44000, 5, 'km/L', 8],
            self::VEHICLE_MISSING_PERMITS => ['Toyota Hilux service vehicle', 'vehicle', AssetStatus::Available, 'odometer', 33000, 10, 'km/L', 1],
            'EQP-601' => ['Komatsu PC200 excavator', 'equipment', AssetStatus::Available, 'hour_meter', 5100, 15, 'L/hr', 20],
            self::EQUIPMENT_NO_BASELINE => ['Toyota 8FD30 forklift', 'equipment', AssetStatus::Available, 'hour_meter', 2200, null, 'L/hr', 3],
        ];

        $serial = 0;
        foreach ($fleet as $code => [$name, $kind, $status, $meterType, $meter, $baseline, $unit, $tonnes]) {
            $serial++;
            $asset = OperationalAsset::query()->create([
                'code' => $code,
                'name' => $name,
                'kind' => $kind,
                'status' => $status,
                'location' => 'Alibaton yard, Valenzuela City',
                'registration_number' => in_array($kind, ['truck', 'vehicle'], true) ? sprintf('NCR %04d', 7200 + $serial) : null,
                'serial_number' => sprintf('SN-SCN-%05d', 8800 + $serial),
                'rated_capacity' => $tonnes,
                'capacity_unit' => 't',
                'meter_type' => $meterType,
                'meter_value' => $meter,
                'baseline_burn_rate' => $baseline,
                'burn_rate_unit' => $unit,
            ]);
            $this->assets[$code] = $asset;

            if ($code !== self::CRANE_NO_INSPECTION) {
                $asset->inspections()->create([
                    'technician_id' => $this->manager->id,
                    'type' => 'safety',
                    'result' => 'passed',
                    'checklist' => ['brakes_and_lights' => true, 'hydraulics' => true, 'wire_rope' => true],
                    'findings' => 'Workshop inspection passed.',
                    'completed_at' => $this->manila(-3, 16),
                ]);
            }

            if ($code === self::VEHICLE_MISSING_PERMITS) {
                continue;
            }

            foreach ((array) config('fleet.required_permits.'.$kind, []) as $category) {
                $days = match (true) {
                    $code === self::CRANE_EXPIRING_PERMIT && $category === 'insurance' => 10,
                    $code === self::EQUIPMENT_EXPIRED_PERMIT && $category === 'insurance' => -8,
                    default => 240,
                };
                AssetDocument::query()->create([
                    'operational_asset_id' => $asset->id,
                    'category' => $category,
                    'document_type' => $category,
                    'title' => ucwords(str_replace('_', ' ', (string) $category)).' – '.$code,
                    'document_number' => strtoupper(substr((string) $category, 0, 3)).'-'.$code,
                    'issuing_authority' => 'Accredited issuer',
                    'issued_at' => $this->now->subMonths(10)->toDateString(),
                    'expires_at' => $this->now->addDays($days)->toDateString(),
                    'status' => 'active',
                    'created_by' => $this->manager->id,
                    'updated_by' => $this->manager->id,
                ]);
            }
        }

        foreach ([self::CRANE_READY => 60, self::TRUCK_PM_OVERDUE => -6, self::TRUCK_PM_DUE_SOON => 5] as $code => $dueInDays) {
            MaintenanceWorkOrder::query()->create([
                'operational_asset_id' => $this->assets[$code]->id,
                'technician_id' => $this->manager->id,
                'status' => 'ready_for_service',
                'defect' => 'Scheduled preventive maintenance',
                'dispatch_blocking' => false,
                'completed_at' => $this->manila(-90, 15),
                'released_at' => $this->manila(-90, 16),
                'next_due_at' => $this->manila($dueInDays, 9),
                'remarks' => 'Oil, filters and lubrication done.',
            ]);
        }
    }
}
