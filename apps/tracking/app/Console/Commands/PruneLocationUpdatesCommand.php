<?php

namespace Tracking\Console\Commands;

use Carbon\CarbonImmutable;
use Illuminate\Console\Command;
use Tracking\Models\LatestLocation;
use Tracking\Models\LocationSample;
use Tracking\Models\TrackingCommandReceipt;

final class PruneLocationUpdatesCommand extends Command
{
    protected $signature = 'location:prune';

    protected $description = 'Prune precise location coordinates older than 30 days while preserving non-coordinate audit metadata.';

    public function handle(): int
    {
        $cutoff = CarbonImmutable::now()->subDays(30);

        $affected = LocationSample::query()
            ->where(function ($query) use ($cutoff): void {
                $query->where('captured_at', '<', $cutoff)
                    ->orWhere(function ($q) use ($cutoff): void {
                        $q->whereNull('captured_at')->where('created_at', '<', $cutoff);
                    });
            })
            ->where(function ($query): void {
                $query->whereNotNull('latitude')
                    ->orWhereNotNull('longitude')
                    ->orWhereNotNull('accuracy_metres')
                    ->orWhereNotNull('speed');
            })
            ->update([
                'latitude' => null,
                'longitude' => null,
                'accuracy_metres' => null,
                'speed' => null,
            ]);

        $latestAffected = LatestLocation::query()
            ->where(function ($query) use ($cutoff): void {
                $query->where('captured_at', '<', $cutoff)
                    ->orWhere(function ($q) use ($cutoff): void {
                        $q->whereNull('captured_at')->where('created_at', '<', $cutoff);
                    });
            })
            ->where(function ($query): void {
                $query->whereNotNull('latitude')
                    ->orWhereNotNull('longitude')
                    ->orWhereNotNull('accuracy_metres')
                    ->orWhereNotNull('speed');
            })
            ->update([
                'latitude' => null,
                'longitude' => null,
                'accuracy_metres' => null,
                'speed' => null,
            ]);

        $receiptsAffected = TrackingCommandReceipt::query()
            ->whereNotNull('response_payload')
            ->where(function ($query) use ($cutoff): void {
                $query->where(function ($q) use ($cutoff): void {
                    $q->where('received_at', '<', $cutoff)
                        ->orWhere(function ($q2) use ($cutoff): void {
                            $q2->whereNull('received_at')->where('created_at', '<', $cutoff);
                        });
                })->orWhereExists(function ($sub) use ($cutoff): void {
                    $sub->selectRaw('1')
                        ->from('location_samples')
                        ->whereColumn('location_samples.id', 'tracking_command_receipts.location_sample_id')
                        ->where(function ($sq) use ($cutoff): void {
                            $sq->where('location_samples.captured_at', '<', $cutoff)
                                ->orWhere(function ($sq2) use ($cutoff): void {
                                    $sq2->whereNull('location_samples.captured_at')
                                        ->where('location_samples.created_at', '<', $cutoff);
                                });
                        });
                });
            })
            ->update([
                'response_payload' => null,
            ]);

        $this->info("Pruned coordinates for {$affected} location samples older than 30 days ({$latestAffected} projections pruned, {$receiptsAffected} command receipts redacted).");

        return self::SUCCESS;
    }
}
