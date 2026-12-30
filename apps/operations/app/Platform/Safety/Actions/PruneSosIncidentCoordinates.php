<?php

namespace App\Platform\Safety\Actions;

use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use Illuminate\Support\Facades\DB;

final class PruneSosIncidentCoordinates
{
    public function __construct(private readonly RecordAuditEvent $audit) {}

    public function handle(): void
    {
        $this->pruneIncidents();
        if (SosIncidentRepeat::isReady()) {
            $this->pruneRepeats();
        }
    }

    private function pruneIncidents(): void
    {
        SosIncident::query()
            ->whereNull('location_pruned_at')
            ->whereNotNull('location_captured_at')
            ->where('location_captured_at', '<=', now()->subDays((int) config('sos.coordinate_retention_days', 30)))
            ->orderBy('id')
            ->limit((int) config('sos.sweep_batch_size', 1000))
            ->pluck('id')
            ->each(function (string $id): void {
                DB::transaction(function () use ($id): void {
                    $incident = SosIncident::query()->whereKey($id)->lockForUpdate()->first();
                    if ($incident === null || $incident->location_pruned_at !== null) {
                        return;
                    }
                    $incident->forceFill([
                        'latitude' => null,
                        'longitude' => null,
                        'accuracy_metres' => null,
                        'location_pruned_at' => now(),
                        'version' => $incident->version + 1,
                    ])->save();
                    $this->audit->handle(
                        $incident->reporter()->firstOrFail(),
                        $incident,
                        'safety.sos_coordinates_pruned',
                        ['has_location' => true, 'version' => $incident->version - 1],
                        $incident->auditSnapshot(),
                        'Coordinate retention window elapsed.',
                    );
                });
            });
    }

    private function pruneRepeats(): void
    {
        SosIncidentRepeat::query()
            ->whereNull('location_pruned_at')
            ->whereNotNull('location_captured_at')
            ->where('location_captured_at', '<=', now()->subDays((int) config('sos.coordinate_retention_days', 30)))
            ->orderBy('id')
            ->limit((int) config('sos.sweep_batch_size', 1000))
            ->pluck('id')
            ->each(function (int $id): void {
                DB::transaction(function () use ($id): void {
                    $repeat = SosIncidentRepeat::query()->with('incident.reporter')->whereKey($id)->lockForUpdate()->first();
                    if ($repeat === null || $repeat->location_pruned_at !== null) {
                        return;
                    }
                    $repeat->forceFill([
                        'latitude' => null,
                        'longitude' => null,
                        'accuracy_metres' => null,
                        'location_pruned_at' => now(),
                    ])->save();
                    $incident = $repeat->incident;
                    $this->audit->handle(
                        $incident->reporter,
                        $incident,
                        'safety.sos_coordinates_pruned',
                        ['repeat_command_id' => $repeat->command_id, 'repeat_has_location' => true],
                        ['repeat_command_id' => $repeat->command_id, 'repeat_has_location' => false],
                        'Coordinate retention window elapsed.',
                    );
                });
            });
    }
}
