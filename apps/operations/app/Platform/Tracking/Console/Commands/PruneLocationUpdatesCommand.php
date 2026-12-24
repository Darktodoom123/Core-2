<?php

namespace App\Platform\Tracking\Console\Commands;

use App\Modules\HoursOfService\Models\OperatorDutyLog;
use App\Platform\Idempotency\Models\CommandLog;
use App\Platform\Tracking\Models\LocationUpdate;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Console\Command;
use Throwable;

final class PruneLocationUpdatesCommand extends Command
{
    /** @var list<string> */
    private const COORDINATE_BEARING_ACTIONS = [
        'location.store',
        'hos.start_shift',
        'hos.change_duty_status',
        'hos.certify_shift',
        'job_report.store',
    ];

    /** @var list<string> */
    private const COORDINATE_KEYS = [
        'latitude',
        'longitude',
        'accuracy_metres',
        'speed',
        'place',
    ];

    /** @var list<string> */
    private const EMBEDDED_TIMESTAMP_KEYS = [
        'captured_at',
        'location_observed_at',
        'occurred_at',
    ];

    protected $signature = 'location:prune';

    protected $description = 'Prune precise location coordinates older than 30 days while preserving non-coordinate audit metadata.';

    public function handle(): int
    {
        $cutoff = now()->subDays((int) config('hours_of_service.location_retention_days', 30));

        $affected = LocationUpdate::query()
            ->where('captured_at', '<', $cutoff)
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

        $this->info("Pruned coordinates for {$affected} location updates older than 30 days.");

        $dutyAffected = OperatorDutyLog::query()
            // Retention follows the captured observation/event, not the
            // delayed server receipt time. This prevents offline replay from
            // extending precise-coordinate retention beyond the existing
            // tracking policy.
            ->whereRaw('COALESCE(location_observed_at, occurred_at, created_at) < ?', [$cutoff])
            ->where(function ($query): void {
                $query->whereNotNull('latitude')->orWhereNotNull('longitude');
            })
            ->update([
                'latitude' => null,
                'longitude' => null,
                'accuracy_metres' => null,
                'location_freshness' => 'unavailable',
                'location_source' => 'retention_pruned',
            ]);

        $this->info("Pruned coordinates for {$dutyAffected} duty event snapshots older than the retention period.");

        $commandLogsCleared = CommandLog::query()
            ->whereIn('action_name', self::COORDINATE_BEARING_ACTIONS)
            ->whereNotNull('response_payload')
            ->where('created_at', '<', $cutoff)
            ->update([
                'response_payload' => null,
            ]);

        $commandLogsScrubbed = 0;

        CommandLog::query()
            ->select(['id', 'response_payload'])
            ->whereIn('action_name', self::COORDINATE_BEARING_ACTIONS)
            ->whereNotNull('response_payload')
            ->where('created_at', '>=', $cutoff)
            ->chunkById(200, function ($logs) use ($cutoff, &$commandLogsScrubbed): void {
                foreach ($logs as $log) {
                    $rawPayload = $log->getRawOriginal('response_payload');
                    $payload = is_string($rawPayload) ? json_decode($rawPayload, true) : $rawPayload;
                    if (! is_array($payload)) {
                        continue;
                    }

                    $changed = false;
                    $scrubbed = $this->scrubExpiredCoordinates($payload, $cutoff, $changed);
                    if (! $changed) {
                        continue;
                    }

                    $log->forceFill(['response_payload' => $scrubbed])->save();
                    $commandLogsScrubbed++;
                }
            });

        $this->info("Pruned cached payloads for {$commandLogsCleared} command logs and scrubbed coordinates from {$commandLogsScrubbed} recent delayed command logs.");

        return self::SUCCESS;
    }

    /**
     * Recursively scrub coordinate keys inside any object (and its descendants)
     * carrying an expired captured_at, location_observed_at, or occurred_at timestamp.
     *
     * @param  array<int|string, mixed>  $node
     * @return array<int|string, mixed>
     */
    private function scrubExpiredCoordinates(array $node, CarbonInterface $cutoff, bool &$changed, bool $forceScrub = false): array
    {
        $shouldScrub = $forceScrub || $this->nodeHasExpiredTimestamp($node, $cutoff);

        foreach ($node as $key => $value) {
            if ($shouldScrub && is_string($key) && in_array($key, self::COORDINATE_KEYS, true)) {
                if ($value !== null) {
                    $node[$key] = null;
                    $changed = true;
                }

                continue;
            }

            if (is_array($value)) {
                $node[$key] = $this->scrubExpiredCoordinates($value, $cutoff, $changed, $shouldScrub);
            }
        }

        return $node;
    }

    /** @param  array<int|string, mixed>  $node */
    private function nodeHasExpiredTimestamp(array $node, CarbonInterface $cutoff): bool
    {
        foreach (self::EMBEDDED_TIMESTAMP_KEYS as $timestampKey) {
            $value = $node[$timestampKey] ?? null;
            if (! is_string($value) || trim($value) === '') {
                continue;
            }

            try {
                if (CarbonImmutable::parse($value)->lessThan($cutoff)) {
                    return true;
                }
            } catch (Throwable) {
                // Ignore unparseable timestamp values
            }
        }

        return false;
    }
}
