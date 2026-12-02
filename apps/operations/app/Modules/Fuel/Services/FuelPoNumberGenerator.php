<?php

namespace App\Modules\Fuel\Services;

use App\Modules\Fuel\Models\FuelRequest;
use Illuminate\Support\Facades\DB;
use LogicException;

final class FuelPoNumberGenerator
{
    public function generate(): string
    {
        $prefix = strtoupper((string) config('fuel.po.prefix', 'FPO'));
        $timestamp = now();
        $year = $timestamp->year;

        DB::table('fuel_po_sequences')->insertOrIgnore([
            'reference_year' => $year,
            'next_number' => 1,
            'created_at' => $timestamp,
            'updated_at' => $timestamp,
        ]);

        $sequence = DB::table('fuel_po_sequences')
            ->where('reference_year', $year)
            ->lockForUpdate()
            ->first();

        if ($sequence === null) {
            throw new LogicException('The fuel PO number sequence could not be initialized.');
        }

        $number = (int) $sequence->next_number;

        do {
            $candidate = sprintf('%s-%d-%04d', $prefix, $year, $number);
            $number++;
        } while (FuelRequest::query()->where('po_number', $candidate)->exists());

        DB::table('fuel_po_sequences')
            ->where('reference_year', $year)
            ->update([
                'next_number' => $number,
                'updated_at' => $timestamp,
            ]);

        return $candidate;
    }
}
