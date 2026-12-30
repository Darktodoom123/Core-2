<?php

namespace App\Platform\Safety\Actions;

use App\Platform\Audit\Actions\RecordAuditEvent;
use App\Platform\Identity\Models\User;
use App\Platform\Safety\Enums\SosIncidentCategory;
use App\Platform\Safety\Events\SosIncidentChanged;
use App\Platform\Safety\Models\SosIncident;
use App\Platform\Safety\Models\SosIncidentRepeat;
use App\Platform\Safety\Services\SosIncidentContextResolver;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

final class ClassifySosIncident
{
    public function __construct(
        private readonly SosIncidentContextResolver $context,
        private readonly RecordAuditEvent $audit,
    ) {}

    public function handle(User $actor, SosIncident $incident, SosIncidentCategory $category, ?int $assetId = null, ?string $workerNote = null): SosIncident
    {
        $updated = DB::transaction(function () use ($actor, $incident, $category, $assetId, $workerNote): SosIncident {
            $incident = SosIncident::query()->whereKey($incident->id)->lockForUpdate()->firstOrFail();
            if ($incident->status->isTerminal()) {
                throw ValidationException::withMessages(['status' => 'A terminal SOS incident cannot be reclassified.']);
            }
            if ($category === SosIncidentCategory::Unclassified && $incident->category !== SosIncidentCategory::Unclassified) {
                throw ValidationException::withMessages(['category' => 'A classified SOS incident cannot be changed back to unclassified.']);
            }

            $before = $incident->auditSnapshot();
            $assetId = $category === SosIncidentCategory::Unclassified
                ? $incident->operational_asset_id
                : ($assetId ?? $incident->operational_asset_id);
            $this->context->resolve($actor, $incident->dispatch_job_id, $assetId);
            if ($category === SosIncidentCategory::CriticalAssetMalfunction && $assetId === null) {
                throw ValidationException::withMessages(['operational_asset_id' => 'A currently assigned asset is required for this category.']);
            }

            $updates = [
                'category' => $category,
                'operational_asset_id' => in_array($category, [SosIncidentCategory::CriticalAssetMalfunction, SosIncidentCategory::Unclassified], true) ? $assetId : null,
                'version' => $incident->version + 1,
            ];

            if ($workerNote !== null) {
                $updates['worker_note'] = $workerNote;
            }

            $incident->forceFill($updates)->save();
            $newest = SosIncidentRepeat::isReady() ? $incident->repeats()->latest('id')->first() : null;
            $newest?->fill([
                ...($category === SosIncidentCategory::Unclassified ? [] : ['category' => $category]),
                ...($workerNote === null ? [] : ['worker_note' => $workerNote]),
            ])->save();
            $this->audit->handle($actor, $incident, 'safety.sos_classified', $before, $incident->auditSnapshot());

            return $incident->fresh();
        }, 3);

        DB::afterCommit(fn () => SosIncidentChanged::dispatch($updated, 'classified'));

        return $updated;
    }
}
