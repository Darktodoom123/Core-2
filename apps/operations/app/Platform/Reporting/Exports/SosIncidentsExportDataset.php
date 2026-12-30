<?php

declare(strict_types=1);

namespace App\Platform\Reporting\Exports;

use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use App\Platform\Safety\Enums\SosIncidentStatus;
use App\Platform\Safety\Enums\SosResolutionCode;
use App\Platform\Safety\Models\SosIncident;
use Generator;
use Illuminate\Database\Eloquent\Builder;

/**
 * SOS incidents and how fast they were answered. The file never holds a location, a phone number or
 * the free text people typed, because it leaves the system.
 */
final class SosIncidentsExportDataset extends AbstractReportExportDataset
{
    private const COLUMNS = [
        'id', 'reference', 'category', 'status', 'reporter_id', 'dispatch_job_id', 'operational_asset_id', 'received_at', 'acknowledged_by',
        'acknowledged_at', 'escalated_at', 'resolved_by', 'resolved_at', 'resolution_code', 'cancelled_at',
    ];

    public function type(): ReportExportType
    {
        return ReportExportType::SosIncidents;
    }

    public function authorize(User $actor): bool
    {
        return $actor->can(PermissionName::SosView->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Time the SOS was received';
    }

    public function headers(): array
    {
        return [
            'Reference', 'Category', 'Status', 'Reported By', 'Dispatch Reference', 'Asset Code', 'Received At', 'Acknowledged At', 'Acknowledged By',
            'Minutes to Acknowledge', 'Escalated At', 'Resolved At', 'Resolved By', 'Resolution', 'Cancelled At',
        ];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        $incidents = $this->query($filters)
            ->select(self::COLUMNS)
            ->with(['reporter:id,name', 'acknowledgedBy:id,name', 'resolvedBy:id,name', 'dispatchJob:id,reference', 'operationalAsset:id,code'])
            ->orderBy('received_at')
            ->orderBy('id');

        foreach ($incidents->lazy(500) as $incident) {
            yield [
                $incident->reference, $incident->category->label(), ucfirst($incident->status->value), $incident->reporter?->name,
                $incident->dispatchJob?->reference, $incident->operationalAsset?->code, self::manila($incident->received_at),
                self::manila($incident->acknowledged_at), $incident->acknowledgedBy?->name,
                $incident->acknowledged_at === null ? null : round($incident->received_at->diffInSeconds($incident->acknowledged_at) / 60, 1),
                self::manila($incident->escalated_at), self::manila($incident->resolved_at), $incident->resolvedBy?->name,
                SosResolutionCode::tryFrom((string) $incident->getAttribute('resolution_code'))?->label(), self::manila($incident->cancelled_at),
            ];
        }
    }

    public function summary(User $actor, array $filters): array
    {
        return [
            ['Incidents', $this->query($filters)->count()],
            ['Escalated', $this->query($filters)->whereNotNull('escalated_at')->count()],
            ['Resolved', $this->query($filters)->where('status', SosIncidentStatus::Resolved->value)->count()],
            ['Cancelled', $this->query($filters)->where('status', SosIncidentStatus::Cancelled->value)->count()],
            ['Not closed yet', $this->query($filters)->whereNotIn('status', [SosIncidentStatus::Resolved->value, SosIncidentStatus::Cancelled->value])->count()],
        ];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<SosIncident>
     */
    private function query(array $filters): Builder
    {
        return $this->applyDateFilters(SosIncident::query(), $filters, 'received_at');
    }
}
