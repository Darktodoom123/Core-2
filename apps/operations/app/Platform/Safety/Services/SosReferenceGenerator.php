<?php

declare(strict_types=1);

namespace App\Platform\Safety\Services;

use App\Platform\Safety\Models\SosIncident;
use Illuminate\Support\Facades\DB;
use LogicException;

/**
 * Generates monotonic, human-readable SOS incident references (`SOS-YYYY-NNNN`)
 * using a row-locked per-year sequence table matching ManualDispatchReferenceGenerator.
 */
final class SosReferenceGenerator
{
    public function generate(): string
    {
        $timestamp = now();
        $year = $timestamp->year;

        DB::table('sos_reference_sequences')->insertOrIgnore([
            'reference_year' => $year,
            'next_number' => 1,
            'created_at' => $timestamp,
            'updated_at' => $timestamp,
        ]);

        $sequence = DB::table('sos_reference_sequences')
            ->where('reference_year', $year)
            ->lockForUpdate()
            ->first();

        if ($sequence === null) {
            throw new LogicException('The SOS incident reference sequence could not be initialized.');
        }

        $number = (int) $sequence->next_number;

        do {
            $reference = sprintf('SOS-%d-%04d', $year, $number);
            $number++;
        } while (SosIncident::query()->where('reference', $reference)->exists());

        DB::table('sos_reference_sequences')
            ->where('reference_year', $year)
            ->update([
                'next_number' => $number,
                'updated_at' => $timestamp,
            ]);

        return $reference;
    }
}
