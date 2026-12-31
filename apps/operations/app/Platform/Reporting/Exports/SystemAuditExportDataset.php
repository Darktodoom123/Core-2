<?php

namespace App\Platform\Reporting\Exports;

use App\Platform\Audit\Models\AuditEvent;
use App\Platform\Identity\Enums\PermissionName;
use App\Platform\Identity\Enums\RoleName;
use App\Platform\Identity\Models\User;
use App\Platform\Reporting\Enums\ReportExportType;
use Generator;
use Illuminate\Database\Eloquent\Builder;

final class SystemAuditExportDataset extends AbstractReportExportDataset
{
    public function type(): ReportExportType
    {
        return ReportExportType::SystemAudit;
    }

    public function authorize(User $actor): bool
    {
        return $actor->hasRole(RoleName::SystemAdministrator->value)
            && $actor->can(PermissionName::AuditView->value);
    }

    public function dateBasisLabel(): string
    {
        return 'Time of the event';
    }

    public function headers(): array
    {
        return ['Event ID', 'Actor ID', 'Action', 'Subject Type', 'Subject ID', 'Occurred At (Manila)', 'Actor', 'Request ID'];
    }

    public function count(User $actor, array $filters): int
    {
        return $this->query($actor, $filters)->count();
    }

    public function rows(User $actor, array $filters): Generator
    {
        foreach ($this->query($actor, $filters)->with('actor:id,name')->orderBy('id')->lazyById(500) as $event) {
            yield [
                $event->id, $event->actor_id, $event->action, $event->subject_type, $event->subject_id, self::manila($event->occurred_at),
                $event->actor === null ? 'System' : $event->actor->name, $event->request_id,
            ];
        }
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return Builder<AuditEvent>
     */
    private function query(User $actor, array $filters): Builder
    {
        return $this->applyDateFilters(AuditEvent::query(), $filters, 'occurred_at');
    }
}
