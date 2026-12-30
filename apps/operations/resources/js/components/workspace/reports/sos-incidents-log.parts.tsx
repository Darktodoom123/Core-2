import { Link } from '@inertiajs/react';
import { AlertTriangle, ArrowUpRight, ShieldCheck } from 'lucide-react';
import { describeSosRepeat, describeUnit } from '@/components/sos/sos-helpers';
import { DetailPanel, buttonVariants } from '@/components/ui';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import { formatDateTime, humanize } from '@/lib/formatters';
import type { SosIncidentViewModel } from '@/types/workspace';

function outcomeState(
    incident: SosIncidentViewModel,
): 'active' | 'resolved' | 'cancelled' {
    if (incident.status.value === 'resolved' || incident.resolved_at) {
        return 'resolved';
    }

    if (incident.status.value === 'cancelled' || incident.cancelled_at) {
        return 'cancelled';
    }

    return 'active';
}

/** The unit the phone named; one that is only on the same job is called that. */
function unitLine(incident: SosIncidentViewModel): string {
    const onJob = (incident.dispatch?.units ?? []).map((unit) => unit.code);
    const unit =
        incident.asset?.code ??
        (onJob.length > 0
            ? `${onJob.join(', ')} on the job`
            : 'No unit linked');

    return [unit, incident.dispatch?.reference].filter(Boolean).join(' · ');
}

function locationLine(incident: SosIncidentViewModel): string {
    if (incident.location?.place?.primary) {
        return incident.location.place.primary;
    }

    if (incident.location?.context) {
        return incident.location.context;
    }

    if (incident.dispatch?.site) {
        return incident.dispatch.site;
    }

    if (incident.location_pruned_at) {
        return 'GPS pruned (30d retention)';
    }

    return 'Location not recorded';
}

export function SosLogTable({
    incidents,
    selected,
    busy,
    onSelect,
}: {
    incidents: SosIncidentViewModel[];
    selected: SosIncidentViewModel | null;
    busy: boolean;
    onSelect: (id: string) => void;
}) {
    return (
        <div aria-busy={busy || undefined}>
            <Table
                aria-label="SOS incidents"
                density="compact"
                stack
                containerClassName="rounded-none border-0"
            >
                <TableHeader>
                    <TableRow hoverable={false}>
                        <TableHead className="pl-4 sm:pl-5">State</TableHead>
                        <TableHead>Triggered</TableHead>
                        <TableHead>Operator &amp; unit</TableHead>
                        {!selected && (
                            <TableHead>Category &amp; site</TableHead>
                        )}
                        <TableHead>Outcome</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {incidents.map((incident) => {
                        const state = outcomeState(incident);
                        const isSelected = incident.id === selected?.id;

                        return (
                            <TableRow
                                key={incident.id}
                                selected={isSelected}
                                className="cursor-pointer align-top"
                                onClick={() => onSelect(incident.id)}
                            >
                                <TableCell
                                    label="State"
                                    className="pl-4 sm:pl-5"
                                >
                                    {state === 'active' ? (
                                        <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
                                            <AlertTriangle
                                                className="h-3 w-3"
                                                aria-hidden="true"
                                            />
                                            {incident.status.label}
                                        </span>
                                    ) : state === 'resolved' ? (
                                        <span className="text-xs font-medium text-ink">
                                            Resolved
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center rounded-full bg-pill-neutral px-2 py-0.5 text-xs font-medium text-ink-soft">
                                            False alarm
                                        </span>
                                    )}
                                </TableCell>
                                <TableCell
                                    label="Triggered"
                                    className="text-xs whitespace-nowrap text-ink tabular-nums"
                                >
                                    <button
                                        type="button"
                                        aria-current={
                                            isSelected ? 'true' : undefined
                                        }
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            onSelect(incident.id);
                                        }}
                                        className="block min-h-9 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-focus-ring"
                                    >
                                        <span className="block font-medium text-ink">
                                            {formatDateTime(
                                                incident.received_at,
                                                'Time not recorded',
                                            )}
                                        </span>
                                        <span className="block font-mono text-[11px] text-ink-soft">
                                            {incident.reference ??
                                                incident.id.slice(0, 8)}
                                        </span>
                                    </button>
                                </TableCell>
                                <TableCell
                                    label="Operator & unit"
                                    className="text-sm"
                                >
                                    <span className="block font-semibold text-ink">
                                        {incident.worker.name}
                                    </span>
                                    <span className="block text-xs text-ink-soft">
                                        {unitLine(incident)}
                                    </span>
                                    {incident.last_repeat_at && (
                                        <span className="block text-xs font-medium text-ink">
                                            {describeSosRepeat(incident)}
                                        </span>
                                    )}
                                </TableCell>
                                {!selected && (
                                    <TableCell
                                        label="Category & site"
                                        className="text-xs"
                                    >
                                        <span className="block font-medium text-ink">
                                            {humanize(incident.category.value)}
                                        </span>
                                        <span className="block text-ink-soft">
                                            {locationLine(incident)}
                                        </span>
                                    </TableCell>
                                )}
                                <TableCell
                                    label="Outcome"
                                    className="text-xs text-ink-soft"
                                >
                                    {state === 'resolved'
                                        ? (incident.resolution_code_label ??
                                          (incident.resolution_code
                                              ? humanize(
                                                    incident.resolution_code,
                                                )
                                              : 'Resolved'))
                                        : state === 'cancelled'
                                          ? 'Cancelled'
                                          : incident.acknowledged_by
                                            ? `Owned by ${incident.acknowledged_by.name}`
                                            : 'Awaiting acknowledgement'}
                                </TableCell>
                            </TableRow>
                        );
                    })}
                </TableBody>
            </Table>
        </div>
    );
}

export function SosLogDetail({
    selected,
    onClose,
}: {
    selected: SosIncidentViewModel;
    onClose: () => void;
}) {
    return (
        <DetailPanel
            mode="docked"
            aria-label="SOS incident record details"
            referenceId={selected.reference ?? `SOS ${selected.id.slice(0, 8)}`}
            title={selected.worker.name}
            closeLabel="Close SOS record details"
            onClose={onClose}
            className="lg:w-full"
        >
            <div className="space-y-4 text-sm">
                <dl className="space-y-2 text-xs">
                    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                        <dt className="text-ink-soft">Category</dt>
                        <dd className="font-medium text-ink">
                            {humanize(selected.category.value)}
                        </dd>
                    </div>
                    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                        <dt className="text-ink-soft">Received</dt>
                        <dd className="text-ink tabular-nums">
                            {formatDateTime(
                                selected.received_at,
                                'Not recorded',
                            )}
                        </dd>
                    </div>
                    {selected.last_repeat_at && (
                        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                            <dt className="text-ink-soft">Pressed again</dt>
                            <dd className="text-ink tabular-nums">
                                {`${selected.repeat_count ?? 1}×, last ${formatDateTime(selected.last_repeat_at)}`}
                            </dd>
                        </div>
                    )}
                    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                        <dt className="text-ink-soft">Unit</dt>
                        <dd className="text-ink">{describeUnit(selected)}</dd>
                    </div>
                    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                        <dt className="text-ink-soft">Location</dt>
                        <dd className="text-ink">{locationLine(selected)}</dd>
                    </div>
                    {selected.acknowledged_by && (
                        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                            <dt className="text-ink-soft">Acknowledged</dt>
                            <dd className="text-ink">
                                {selected.acknowledged_by.name}
                                {selected.acknowledged_at
                                    ? ` · ${formatDateTime(selected.acknowledged_at)}`
                                    : ''}
                            </dd>
                        </div>
                    )}
                    {selected.resolved_at && (
                        <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                            <dt className="text-ink-soft">Resolved</dt>
                            <dd className="inline-flex items-center gap-1 text-ink">
                                <ShieldCheck
                                    className="h-3.5 w-3.5 shrink-0 text-success-strong"
                                    aria-hidden="true"
                                />
                                <span>
                                    {selected.resolved_by?.name ?? 'Responder'}{' '}
                                    · {formatDateTime(selected.resolved_at)}
                                </span>
                            </dd>
                        </div>
                    )}
                </dl>

                {selected.note && (
                    <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                        <p className="font-semibold text-ink-soft">
                            Field note
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-ink">
                            {selected.note}
                        </p>
                    </div>
                )}

                {selected.resolution_notes && (
                    <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                        <p className="font-semibold text-ink-soft">
                            Closure notes
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-ink">
                            {selected.resolution_notes}
                        </p>
                    </div>
                )}

                {selected.cancellation_reason && (
                    <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                        <p className="font-semibold text-ink-soft">
                            False alarm reason
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-ink">
                            {selected.cancellation_reason}
                        </p>
                    </div>
                )}

                <div className="border-t border-line pt-3">
                    <Link
                        href={`/?view=sos&sos_incident=${encodeURIComponent(selected.id)}`}
                        className={buttonVariants({
                            variant: 'secondary',
                            size: 'sm',
                            className: 'w-full',
                        })}
                    >
                        Open full SOS record
                        <ArrowUpRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </Link>
                </div>
            </div>
        </DetailPanel>
    );
}
