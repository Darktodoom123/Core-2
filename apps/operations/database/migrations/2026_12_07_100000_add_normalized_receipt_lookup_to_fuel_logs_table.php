<?php

use App\Modules\Fuel\Models\FuelLog;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->string('normalized_fuel_station', 255)->nullable()->after('fuel_station');
            $table->string('normalized_receipt_number', 64)->nullable()->after('receipt_number');
        });

        DB::table('fuel_logs')
            ->select(['id', 'fuel_station', 'receipt_number'])
            ->orderBy('id')
            ->chunkById(500, function (Collection $rows): void {
                foreach ($rows as $row) {
                    DB::table('fuel_logs')
                        ->where('id', $row->id)
                        ->update([
                            'normalized_fuel_station' => FuelLog::normalizeStation(
                                is_string($row->fuel_station) ? $row->fuel_station : null,
                            ),
                            'normalized_receipt_number' => FuelLog::normalizeReceiptNumber(
                                is_string($row->receipt_number) ? $row->receipt_number : null,
                            ),
                        ]);
                }
            });

        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->index(
                ['normalized_fuel_station', 'normalized_receipt_number'],
                'fuel_logs_norm_station_receipt_idx',
            );
        });
    }

    public function down(): void
    {
        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->dropIndex('fuel_logs_norm_station_receipt_idx');
        });

        Schema::table('fuel_logs', function (Blueprint $table): void {
            $table->dropColumn(['normalized_fuel_station', 'normalized_receipt_number']);
        });
    }
};
