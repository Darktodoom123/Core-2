import { FileBarChart } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button, InlineNotice } from '@/components/ui';
import {
    fuelFact,
    maintenanceFact,
    NOT_VISIBLE_FACT,
    permitsFact,
    utilizationFact,
} from '@/components/workspace/fleet/fleet-asset-facts';
import type {
    AssetFact,
    FactTone,
} from '@/components/workspace/fleet/fleet-asset-facts';
import type { AssetLocationAnswer } from '@/components/workspace/fleet/fleet-location-labels';
import { useFleetJson } from '@/components/workspace/fleet/use-fleet-json';
import type { FleetJson } from '@/components/workspace/fleet/use-fleet-json';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { AssetViewModel } from '@/types/workspace';
import type { AssetSnapshotViewModel } from '@/types/workspace-assets';

interface SnapshotBody {
    data: AssetSnapshotViewModel;
}

const toneClasses: Record<FactTone, string> = {
    default: 'text-ink',
    warning: 'text-warning-strong',
    danger: 'text-danger-strong',
};

function isSnapshot(body: unknown): body is SnapshotBody {
    const data = (body as { data?: Partial<AssetSnapshotViewModel> } | null)
        ?.data;

    return (
        typeof data?.week?.label === 'string' &&
        Array.isArray(data.restricted) &&
        data.fuel !== undefined &&
        data.utilization !== undefined &&
        data.next_job !== undefined
    );
}

function FactCell({
    label,
    tone = 'default',
    value,
    children,
}: {
    label: string;
    tone?: FactTone;
    value: ReactNode;
    children?: ReactNode;
}) {
    return (
        <div className="min-w-0 bg-surface px-3.5 py-3">
            <dt className="text-xs font-medium text-ink-soft">{label}</dt>
            <dd
                className={cn(
                    'mt-0.5 text-sm font-semibold break-words tabular-nums',
                    toneClasses[tone],
                )}
            >
                {value}
            </dd>
            {children}
        </div>
    );
}

function Note({ children }: { children: ReactNode }) {
    return (
        <dd className="mt-0.5 text-xs leading-5 break-words text-ink-soft tabular-nums">
            {children}
        </dd>
    );
}

function TextFact({ label, fact }: { label: string; fact: AssetFact }) {
    return (
        <FactCell label={label} tone={fact.tone} value={fact.value}>
            {fact.notes.map((note) => (
                <Note key={note}>{note}</Note>
            ))}
        </FactCell>
    );
}

function SnapshotFact({
    label,
    snapshot,
    read,
}: {
    label: string;
    snapshot: FleetJson<SnapshotBody>;
    read: (data: AssetSnapshotViewModel) => AssetFact;
}) {
    if (snapshot.status === 'ready') {
        return <TextFact label={label} fact={read(snapshot.data.data)} />;
    }

    return (
        <FactCell
            label={label}
            value={snapshot.status === 'loading' ? 'Loading…' : 'Not loaded'}
        />
    );
}

/** "Now" only for work that is under way. */
function openJobNote({
    state,
    label,
    job,
}: NonNullable<AssetViewModel['dispatch_occupancy']>): string {
    return state === 'on_job' || state === 'dispatched'
        ? `On ${job.reference} now`
        : `${label} ${job.reference}`;
}

function NextJobFact({
    asset,
    snapshot,
}: {
    asset: AssetViewModel;
    snapshot: FleetJson<SnapshotBody>;
}) {
    if (
        snapshot.status !== 'ready' ||
        snapshot.data.data.restricted.includes('next_job')
    ) {
        return (
            <SnapshotFact
                label="Next job"
                snapshot={snapshot}
                read={() => NOT_VISIBLE_FACT}
            />
        );
    }

    const job = snapshot.data.data.next_job;
    const openJobs = asset.dispatch_occupancy?.open_jobs_count ?? 0;

    if (job === null) {
        const occupancy = asset.dispatch_occupancy;

        return (
            <FactCell label="Next job" value="None scheduled">
                {openJobs > 0 && occupancy && (
                    <Note>{openJobNote(occupancy)}</Note>
                )}
            </FactCell>
        );
    }

    return (
        <FactCell
            label="Next job"
            value={
                <a
                    href={`/operations/dispatch-jobs/${job.id}`}
                    className="inline-flex min-h-6 items-center text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                >
                    {job.reference}
                </a>
            }
        >
            <Note>
                {formatWorkWindow(job.scheduled_start, job.scheduled_end)}
            </Note>
            <Note>
                {job.status.label} · {job.site ?? 'Site not recorded'}
            </Note>
            {openJobs > 1 && <Note>{openJobs} open jobs in all</Note>}
        </FactCell>
    );
}

export interface FleetFactGridProps {
    asset: AssetViewModel;
    location: AssetLocationAnswer;
    /** The readable address, or what is known of it. */
    place: string | null;
    weeklyReportHref?: string | null;
}

/**
 * Where the unit is, what it does next, when it is due and what it used this
 * week, without opening a tab. The server decides every figure and who may
 * see it.
 */
export function FleetFactGrid({
    asset,
    location,
    place,
    weeklyReportHref = null,
}: FleetFactGridProps) {
    const occupancy = asset.dispatch_occupancy;
    const snapshot = useFleetJson(
        `/operations/assets/${asset.id}/snapshot`,
        isSnapshot,
        occupancy
            ? `${occupancy.job.id}:${occupancy.job.status.value}:${occupancy.open_jobs_count}`
            : '',
    );

    return (
        <section
            aria-label={`${asset.code} at a glance`}
            aria-busy={snapshot.status === 'loading'}
            className="space-y-2.5"
        >
            <dl className="grid grid-cols-1 gap-px overflow-hidden rounded-xl border border-line bg-line @xs:grid-cols-2 @2xl:grid-cols-3">
                <FactCell
                    label="Where"
                    value={location.kind === 'none' ? 'Not recorded' : place}
                >
                    {location.kind !== 'none' && <Note>{location.source}</Note>}
                </FactCell>
                <NextJobFact asset={asset} snapshot={snapshot} />
                <TextFact
                    label="Next maintenance"
                    fact={maintenanceFact(asset)}
                />
                <TextFact label="Permits" fact={permitsFact(asset)} />
                <SnapshotFact
                    label="Fuel logged this week"
                    snapshot={snapshot}
                    read={fuelFact}
                />
                <SnapshotFact
                    label="Used this week"
                    snapshot={snapshot}
                    read={(data) =>
                        utilizationFact(
                            data,
                            asset.hos?.duty_status === 'operating' ||
                                asset.hos?.duty_status === 'driving',
                        )
                    }
                />
            </dl>

            {snapshot.status === 'error' && (
                <InlineNotice
                    tone="warning"
                    title="The next job and this week's figures could not be loaded."
                    action={
                        <Button
                            variant="secondary"
                            size="sm"
                            onClick={snapshot.retry}
                        >
                            Try again
                        </Button>
                    }
                />
            )}

            <div className="flex flex-wrap items-center justify-between gap-x-4 text-xs text-ink-soft">
                {snapshot.status === 'ready' && (
                    <span>Week of {snapshot.data.data.week.label}</span>
                )}
                {weeklyReportHref && (
                    <a
                        href={weeklyReportHref}
                        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-ink underline-offset-2 hover:underline focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-0"
                    >
                        <FileBarChart className="h-4 w-4" aria-hidden="true" />
                        Weekly report: fuel, personnel &amp; jobs
                    </a>
                )}
            </div>
        </section>
    );
}
