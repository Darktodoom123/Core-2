import { useId } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import type { FleetDvirQuery } from '@/components/workspace/fleet/use-fleet-dvir-log';
import { useFleetJson } from '@/components/workspace/fleet/use-fleet-json';

interface DefectCause {
    category: string;
    label: string;
    defects_count: number;
    critical_count: number;
    assets_count: number;
}

interface DefectCausesBody {
    data: DefectCause[];
    meta: { days: number; defects_count: number; inspections_count: number };
}

const TITLE = 'Defects by cause, last 90 days';

function isDefectCauses(body: unknown): body is DefectCausesBody {
    const answer = body as Partial<DefectCausesBody> | null;

    return (
        Array.isArray(answer?.data) &&
        typeof answer.meta?.inspections_count === 'number'
    );
}

/** The list's group, type and search; its result and period filters do not apply. */
function causesUrl({ scope, category, search }: FleetDvirQuery): string {
    const params = new URLSearchParams();
    const text = search.trim();

    if (scope !== 'all') {
        params.set('scope', scope);
    }

    if (category !== 'all') {
        params.set('category', category);
    }

    if (text !== '') {
        params.set('search', text);
    }

    const query = params.toString();

    return `/operations/dvir-defect-causes${query ? `?${query}` : ''}`;
}

function CausesTable({
    causes,
    labelledBy,
}: {
    causes: DefectCause[];
    labelledBy: string;
}) {
    const figure = 'px-2 py-2 text-right tabular-nums';

    return (
        <table aria-labelledby={labelledBy} className="w-full text-sm text-ink">
            <thead>
                <tr className="border-b border-line text-xs text-ink-soft">
                    <th scope="col" className="py-2 pr-2 text-left font-medium">
                        Cause
                    </th>
                    <th scope="col" className={`${figure} font-medium`}>
                        Defects
                    </th>
                    <th scope="col" className={`${figure} font-medium`}>
                        Critical
                    </th>
                    <th scope="col" className={`${figure} font-medium`}>
                        Units
                    </th>
                </tr>
            </thead>
            <tbody>
                {causes.map((cause) => (
                    <tr
                        key={cause.category}
                        className="border-b border-line last:border-b-0"
                    >
                        <th
                            scope="row"
                            className="py-2 pr-2 text-left font-semibold"
                        >
                            {cause.label}
                        </th>
                        <td className={figure}>{cause.defects_count}</td>
                        <td className={figure}>{cause.critical_count}</td>
                        <td className={figure}>{cause.assets_count}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

function emptyMessage({ meta }: DefectCausesBody): string {
    const count = meta.inspections_count;

    return count === 0
        ? 'No inspections recorded in the last 90 days, so there is nothing to count.'
        : `No defects reported in ${count} ${count === 1 ? 'inspection' : 'inspections'} in the last 90 days.`;
}

/** What breaks, by the category stored with each checklist item (FR-DVR-005). */
export function FleetDefectCauses({
    query,
    refreshKey,
}: {
    query: FleetDvirQuery;
    refreshKey?: string;
}) {
    const headingId = useId();
    const causes = useFleetJson(causesUrl(query), isDefectCauses, refreshKey);

    return (
        <div className="rounded-xl border border-line px-4 py-3">
            <h4 id={headingId} className="text-sm font-semibold text-ink">
                {TITLE}
            </h4>
            {causes.status === 'loading' && (
                <p className="mt-1 text-sm text-ink-soft">Loading defects…</p>
            )}
            {causes.status === 'error' && (
                <InlineNotice
                    tone="warning"
                    title="Defects by cause could not be loaded."
                    className="mt-2"
                    action={
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={causes.retry}
                        >
                            Try again
                        </Button>
                    }
                />
            )}
            {causes.status === 'ready' &&
                (causes.data.data.length > 0 ? (
                    <CausesTable
                        causes={causes.data.data}
                        labelledBy={headingId}
                    />
                ) : (
                    <p className="mt-1 text-sm text-ink-soft">
                        {emptyMessage(causes.data)}
                    </p>
                ))}
        </div>
    );
}
