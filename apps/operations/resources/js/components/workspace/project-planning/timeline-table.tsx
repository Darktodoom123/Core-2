import { useId } from 'react';
import type { ProjectPlanViewModel } from '@/types/workspace';
import { shortDate } from './shared';

interface TimelineTableRow {
    key: string;
    coverage: string;
    item: string;
    kind: string;
    from: string;
    to: string;
    status: string;
}

export interface TimelineTableProps {
    plans: ProjectPlanViewModel[];
}

function rowsFor(plans: ProjectPlanViewModel[]): TimelineTableRow[] {
    return plans.flatMap((plan) =>
        plan.phases.flatMap((phase) => [
            {
                key: `phase-${phase.id}`,
                coverage: plan.name,
                item: phase.name,
                kind: `Phase · ${phase.shifts.length} shifts`,
                from: phase.starts_at,
                to: phase.ends_at,
                status: plan.status === 'approved' ? 'Confirmed' : 'Draft',
            },
            ...phase.allocations.map((allocation) => ({
                key: `allocation-${allocation.id}`,
                coverage: plan.name,
                item: allocation.code,
                kind:
                    allocation.kind === 'maintenance'
                        ? 'Maintenance'
                        : 'Reserved',
                from: allocation.starts_at,
                to: allocation.ends_at,
                status: allocation.status,
            })),
        ]),
    );
}

/**
 * Text alternative to the coverage timeline: every phase and allocation with
 * its dates, so the schedule can be read without the bar chart.
 */
export function TimelineTable({ plans }: TimelineTableProps) {
    const captionId = useId();
    const rows = rowsFor(plans);

    return (
        <div
            role="region"
            aria-labelledby={captionId}
            tabIndex={0}
            className="overflow-x-auto"
        >
            <table className="w-full min-w-[640px] text-left text-sm">
                <caption id={captionId} className="sr-only">
                    Coverage phases and allocations
                </caption>
                <thead className="border-b border-line bg-surface-subtle text-xs font-medium text-ink-soft">
                    <tr>
                        <th scope="col" className="p-3">
                            Coverage
                        </th>
                        <th scope="col" className="p-3">
                            Phase or asset
                        </th>
                        <th scope="col" className="p-3">
                            Type
                        </th>
                        <th scope="col" className="p-3">
                            From
                        </th>
                        <th scope="col" className="p-3">
                            To
                        </th>
                        <th scope="col" className="p-3">
                            Status
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.key} className="border-b border-line/60">
                            <td className="p-3">{row.coverage}</td>
                            <th scope="row" className="p-3 font-medium">
                                {row.item}
                            </th>
                            <td className="p-3">{row.kind}</td>
                            <td className="p-3">{shortDate(row.from)}</td>
                            <td className="p-3">{shortDate(row.to)}</td>
                            <td className="p-3 capitalize">{row.status}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
            {!rows.length && (
                <p className="p-6 text-center text-sm text-ink-soft">
                    No phases or allocations in these coverage records.
                </p>
            )}
        </div>
    );
}
