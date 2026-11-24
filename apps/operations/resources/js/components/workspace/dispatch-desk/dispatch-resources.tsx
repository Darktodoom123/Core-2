import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    CheckCircle2,
    Clock3,
    Info,
    Search,
    ShieldCheck,
    Truck,
    Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { buttonVariants, StatusBadge } from '@/components/ui';
import { SegmentedTabs } from '@/components/ui/surface';
import { localDateKey } from '@/lib/date-utils';
import { formatWorkWindow, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetViewModel,
    DispatchJobViewModel,
    DispatchResourceCredentialSummaryViewModel,
    DispatchResourceHosSummaryViewModel,
    DispatchResourceUserViewModel,
} from '@/types/workspace';
import { DateWordsInput } from './desk-toolbar';
import { HISTORY_STATUSES, jobOverlapsDate } from './dispatch-desk-helpers';

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function initialsOf(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);

    if (parts.length === 0) {
        return 'OP';
    }

    if (parts.length === 1) {
        return parts[0].slice(0, 2).toUpperCase();
    }

    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatExpiryDate(dateString: string | null): string {
    if (!dateString) {
        return 'No expiry';
    }

    const parsed = new Date(dateString);

    if (Number.isNaN(parsed.getTime())) {
        return dateString;
    }

    return new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    }).format(parsed);
}

function credentialTone(
    status: DispatchResourceCredentialSummaryViewModel['validity_status'],
): string {
    switch (status) {
        case 'expired':
        case 'revoked':
            return 'bg-danger-soft text-danger-strong';
        case 'expiring_soon':
            return 'bg-warning-soft text-warning-strong';
        case 'valid':
        case 'no_expiration':
            return 'bg-success-soft text-success-strong';
        default:
            return 'bg-pill-neutral text-ink-soft';
    }
}

function credentialStatusLabel(
    status: DispatchResourceCredentialSummaryViewModel['validity_status'],
): string {
    switch (status) {
        case 'valid':
            return 'Valid';
        case 'expiring_soon':
            return 'Expiring soon';
        case 'expired':
            return 'Expired';
        case 'revoked':
            return 'Revoked';
        case 'no_expiration':
            return 'Active';
        default:
            return humanize(status);
    }
}

function hosTone(hos: DispatchResourceHosSummaryViewModel): {
    pill: string;
    bar: string;
    label: string;
} {
    if (hos.dole_limit_reached || hos.fatigue_status === 'violation') {
        return {
            pill: 'bg-danger-soft text-danger-strong',
            bar: 'bg-danger',
            label: '10h limit reached',
        };
    }

    if (hos.dole_warning || hos.fatigue_status === 'warning') {
        return {
            pill: 'bg-warning-soft text-warning-strong',
            bar: 'bg-warning',
            label: 'Past 9h warning',
        };
    }

    return {
        pill: 'bg-success-soft text-success-strong',
        bar: 'bg-success',
        label: 'Within limit',
    };
}

export function resourceCommitments(
    jobs: DispatchJobViewModel[],
    kind: 'people' | 'assets',
    id: number,
    date: string,
) {
    return jobs.filter(
        (job) =>
            !HISTORY_STATUSES.some((status) => status === job.status.value) &&
            (!job.scheduled_start ||
                !job.scheduled_end ||
                jobOverlapsDate(job, date)) &&
            (kind === 'people'
                ? job.personnel_assignments.some(
                      (assignment) => assignment.user_id === id,
                  )
                : job.asset_assignments.some(
                      (assignment) => assignment.operational_asset_id === id,
                  )),
    );
}

export function hasResourceOverlap(jobs: DispatchJobViewModel[]) {
    return jobs.some((first, index) =>
        jobs.slice(index + 1).some((second) => {
            if (
                !first.scheduled_start ||
                !first.scheduled_end ||
                !second.scheduled_start ||
                !second.scheduled_end
            ) {
                return false;
            }

            return (
                new Date(first.scheduled_start).getTime() <
                    new Date(second.scheduled_end).getTime() &&
                new Date(second.scheduled_start).getTime() <
                    new Date(first.scheduled_end).getTime()
            );
        }),
    );
}

interface ResourceRow {
    id: number;
    name: string;
    detail: string;
    status: string;
    unrecorded: boolean;
    warning: boolean;
    commitments: DispatchJobViewModel[];
    hasOverlap: boolean;
    user?: DispatchResourceUserViewModel;
    asset?: AssetViewModel;
}

export function DispatchResources({
    users,
    assets,
    jobs,
    initialDate,
    returnTo,
    refreshing,
    selectedJob,
    onSelectJob,
    controlledKind,
    fullPage = false,
}: {
    users: DispatchResourceUserViewModel[];
    assets: AssetViewModel[];
    jobs: DispatchJobViewModel[];
    initialDate: string;
    returnTo: string;
    refreshing: boolean;
    selectedJob?: DispatchJobViewModel | null;
    onSelectJob?: (id: number) => void;
    /** Optional externally-controlled resource tab (used by M15 Assign). */
    controlledKind?: 'people' | 'assets';
    /** On its own page (Assign) renders the Penpot M15 table + docked 400px inspector. */
    fullPage?: boolean;
}) {
    const [internalKind, setInternalKind] = useState<'people' | 'assets'>(
        'people',
    );
    const kind = controlledKind ?? internalKind;
    const [query, setQuery] = useState('');
    const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
    const jobDate = selectedJob?.scheduled_start
        ? localDateKey(new Date(selectedJob.scheduled_start))
        : null;
    const defaultDate = jobDate ?? initialDate;
    const dateContext = `${selectedJob?.id ?? 'none'}:${defaultDate}`;
    const [dateSelection, setDateSelection] = useState<{
        context: string;
        value: string;
    } | null>(null);
    const date =
        dateSelection?.context === dateContext
            ? dateSelection.value
            : defaultDate;

    const rows = useMemo<ResourceRow[]>(() => {
        const people = users
            .filter(
                (user) =>
                    ['driver', 'crane_operator', 'field_foreman'].includes(
                        user.role ?? '',
                    ) ||
                    user.availability_status !== null ||
                    user.has_credentials,
            )
            .map((user) => {
                const creds = user.credential_summaries ?? [];
                const hasExpiredCred = creds.some(
                    (c) => c.validity_status === 'expired',
                );
                const hosReached = Boolean(
                    user.hos_summary?.dole_limit_reached,
                );

                return {
                    id: user.id,
                    name: user.name,
                    detail:
                        user.role_label ?? humanize(user.role ?? 'Personnel'),
                    status:
                        !user.is_active || user.suspended_at
                            ? 'Account unavailable'
                            : user.availability_status
                              ? capitalize(humanize(user.availability_status))
                              : 'Availability not recorded',
                    unrecorded:
                        Boolean(user.is_active) &&
                        !user.suspended_at &&
                        !user.availability_status,
                    warning:
                        !user.is_active ||
                        Boolean(user.suspended_at) ||
                        hasExpiredCred ||
                        hosReached ||
                        Boolean(
                            user.availability_status &&
                            user.availability_status !== 'available',
                        ),
                    user,
                };
            });
        const equipment = assets.map((asset) => ({
            id: asset.id,
            name: `${asset.code} · ${asset.name}`,
            detail: humanize(asset.subtype ?? asset.kind),
            status:
                asset.blocking_work_orders_count > 0
                    ? 'Maintenance blocks dispatch'
                    : !asset.is_dispatchable
                      ? ['available', 'ready_for_service'].includes(
                            asset.status.value,
                        )
                          ? `Inspection clearance required · Recorded status: ${asset.status.label}`
                          : `${asset.status.label} · Not available for assignment`
                      : `Recorded status: ${asset.status.label}`,
            unrecorded: false,
            warning:
                !asset.is_dispatchable || asset.blocking_work_orders_count > 0,
            asset,
        }));
        const term = query.trim().toLowerCase();

        const mapped = (kind === 'people' ? people : equipment)
            .filter((row) =>
                `${row.name} ${row.detail} ${row.status}`
                    .toLowerCase()
                    .includes(term),
            )
            .map((row) => {
                const commitments = resourceCommitments(
                    jobs,
                    kind,
                    row.id,
                    date,
                );
                const hasOverlap = hasResourceOverlap(commitments);

                return {
                    ...row,
                    commitments,
                    hasOverlap,
                };
            });

        if (!fullPage) {
            return mapped;
        }

        return [...mapped].sort((left, right) => {
            const leftNeedsAttention = left.warning || left.hasOverlap ? 0 : 1;
            const rightNeedsAttention =
                right.warning || right.hasOverlap ? 0 : 1;

            return leftNeedsAttention - rightNeedsAttention;
        });
    }, [assets, users, jobs, kind, query, date, fullPage]);

    const selectedRow = useMemo(() => {
        if (!fullPage || rows.length === 0) {
            return null;
        }

        const matched = rows.find(
            (row) => `${kind}:${row.id}` === selectedRowKey,
        );

        return matched ?? rows[0];
    }, [fullPage, rows, kind, selectedRowKey]);

    const firstOpenDraft = useMemo(
        () =>
            jobs.find((job) =>
                ['draft', 'scheduled', 'pending_approval'].includes(
                    job.status.value,
                ),
            ) ?? null,
        [jobs],
    );

    if (fullPage) {
        return (
            <section
                id="dispatch-resources"
                aria-labelledby="dispatch-resources-heading"
                aria-busy={refreshing}
                className="space-y-4"
            >
                <h2 id="dispatch-resources-heading" className="sr-only">
                    {kind === 'people' ? 'Operators' : 'Equipment'}
                </h2>

                <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
                    {/* Left Penpot M15 card: toolbar + 3-column calm-light table */}
                    <div
                        data-surface-card="true"
                        className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
                    >
                        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3 sm:px-5">
                            {!controlledKind && (
                                <SegmentedTabs<'people' | 'assets'>
                                    label="Resource type"
                                    mode="group"
                                    value={kind}
                                    onChange={setInternalKind}
                                    options={[
                                        { value: 'people', label: 'Operators' },
                                        { value: 'assets', label: 'Equipment' },
                                    ]}
                                />
                            )}
                            <label className="relative min-w-[14rem] flex-1 sm:max-w-sm">
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <input
                                    aria-label="Search people and assets"
                                    type="search"
                                    value={query}
                                    onChange={(event) =>
                                        setQuery(event.target.value)
                                    }
                                    placeholder={
                                        kind === 'people'
                                            ? 'Search operator name, role, or status'
                                            : 'Search unit code, name, or type'
                                    }
                                    className="min-h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                />
                            </label>
                            <div className="ml-auto flex flex-wrap items-center gap-3">
                                <DateWordsInput
                                    value={date}
                                    label="Resource date"
                                    className="flex min-h-9"
                                    onChange={(value) =>
                                        setDateSelection({
                                            context: dateContext,
                                            value,
                                        })
                                    }
                                />
                                <p
                                    className="text-xs font-medium text-ink-soft tabular-nums"
                                    role="status"
                                >
                                    {refreshing ? (
                                        'Refreshing…'
                                    ) : (
                                        <>
                                            {rows.length}{' '}
                                            {kind === 'people'
                                                ? rows.length === 1
                                                    ? 'operator'
                                                    : 'operators'
                                                : rows.length === 1
                                                  ? 'unit'
                                                  : 'units'}
                                        </>
                                    )}
                                </p>
                            </div>
                        </div>

                        {rows.length === 0 ? (
                            <p className="p-6 text-sm text-ink-soft">
                                {refreshing
                                    ? 'Loading resources…'
                                    : query
                                      ? 'No matches. Try another name, role, or asset code.'
                                      : `No ${kind === 'people' ? 'personnel' : 'asset'} records are loaded for your access.`}
                            </p>
                        ) : (
                            <div
                                tabIndex={0}
                                role="region"
                                aria-label="Resource results"
                                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-line bg-surface text-[11px] font-semibold tracking-[0.06em] text-ink-soft uppercase">
                                            <th className="px-4 py-2.5 sm:px-5">
                                                {kind === 'people'
                                                    ? 'Operator'
                                                    : 'Unit'}
                                            </th>
                                            <th className="px-4 py-2.5">
                                                {kind === 'people'
                                                    ? 'Qualifications'
                                                    : 'Readiness'}
                                            </th>
                                            <th className="px-4 py-2.5 sm:px-5">
                                                {kind === 'people'
                                                    ? 'HoS & today'
                                                    : 'Today'}
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-line">
                                        {rows.map((row) => {
                                            const isSelected =
                                                selectedRow?.id === row.id;
                                            const creds =
                                                row.user
                                                    ?.credential_summaries ??
                                                [];
                                            const hos =
                                                row.user?.hos_summary ?? null;

                                            return (
                                                <tr
                                                    key={row.id}
                                                    onClick={() =>
                                                        setSelectedRowKey(
                                                            `${kind}:${row.id}`,
                                                        )
                                                    }
                                                    className={cn(
                                                        'cursor-pointer transition-colors',
                                                        isSelected
                                                            ? 'bg-row-selected shadow-[inset_3px_0_0_var(--color-brand)]'
                                                            : 'hover:bg-surface-subtle/60',
                                                    )}
                                                >
                                                    <td className="px-4 py-3 align-top sm:px-5">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                setSelectedRowKey(
                                                                    `${kind}:${row.id}`,
                                                                )
                                                            }
                                                            aria-pressed={
                                                                isSelected
                                                            }
                                                            className="flex w-full items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                        >
                                                            {kind ===
                                                                'people' && (
                                                                <span
                                                                    aria-hidden="true"
                                                                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-xs font-bold text-brand-strong"
                                                                >
                                                                    {initialsOf(
                                                                        row.name,
                                                                    )}
                                                                </span>
                                                            )}
                                                            <span className="min-w-0 flex-1">
                                                                <span className="flex flex-wrap items-center gap-1.5">
                                                                    <span className="font-semibold text-ink">
                                                                        {
                                                                            row.name
                                                                        }
                                                                    </span>
                                                                    {kind ===
                                                                        'people' && (
                                                                        <span
                                                                            className={cn(
                                                                                'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                                                row.hasOverlap
                                                                                    ? 'bg-danger-soft text-danger-strong'
                                                                                    : row.warning
                                                                                      ? 'bg-warning-soft text-warning-strong'
                                                                                      : row.unrecorded
                                                                                        ? 'border border-dashed border-border-control bg-pill-neutral text-ink-soft'
                                                                                        : 'bg-success-soft text-success-strong',
                                                                            )}
                                                                        >
                                                                            {row.hasOverlap
                                                                                ? 'Overlap'
                                                                                : row.warning
                                                                                  ? 'Needs attention'
                                                                                  : row.unrecorded
                                                                                    ? 'Not recorded'
                                                                                    : 'Ready'}
                                                                        </span>
                                                                    )}
                                                                </span>
                                                                <span className="mt-0.5 block text-xs text-ink-soft">
                                                                    {row.detail}
                                                                </span>
                                                            </span>
                                                        </button>
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        {kind === 'people' ? (
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                {creds.length >
                                                                0 ? (
                                                                    creds
                                                                        .slice(
                                                                            0,
                                                                            2,
                                                                        )
                                                                        .map(
                                                                            (
                                                                                cred,
                                                                                idx,
                                                                            ) => (
                                                                                <span
                                                                                    key={`${cred.kind}-${idx}`}
                                                                                    className={cn(
                                                                                        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                                                        credentialTone(
                                                                                            cred.validity_status,
                                                                                        ),
                                                                                    )}
                                                                                >
                                                                                    {
                                                                                        cred.label
                                                                                    }
                                                                                </span>
                                                                            ),
                                                                        )
                                                                ) : row.user
                                                                      ?.has_credentials ? (
                                                                    <span className="inline-flex items-center rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success-strong">
                                                                        Credentials
                                                                        on file
                                                                    </span>
                                                                ) : (
                                                                    <span className="inline-flex items-center rounded-full bg-pill-neutral px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                                                                        None
                                                                        recorded
                                                                    </span>
                                                                )}
                                                                {creds.length >
                                                                    2 && (
                                                                    <span className="text-[11px] font-medium text-ink-soft">
                                                                        +
                                                                        {creds.length -
                                                                            2}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        ) : (
                                                            <div className="flex flex-wrap items-center gap-1.5">
                                                                <span
                                                                    className={cn(
                                                                        'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                                        row.hasOverlap
                                                                            ? 'bg-danger-soft text-danger-strong'
                                                                            : row.warning
                                                                              ? 'bg-warning-soft text-warning-strong'
                                                                              : 'bg-success-soft text-success-strong',
                                                                    )}
                                                                >
                                                                    {row.hasOverlap
                                                                        ? 'Overlap'
                                                                        : row.warning
                                                                          ? 'Needs attention'
                                                                          : 'Ready'}
                                                                </span>
                                                                <span className="text-xs text-ink-soft">
                                                                    {row.status}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 align-top sm:px-5">
                                                        <div className="space-y-1">
                                                            {kind ===
                                                                'people' &&
                                                                (hos ? (
                                                                    <span
                                                                        className={cn(
                                                                            'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                                                                            hosTone(
                                                                                hos,
                                                                            )
                                                                                .pill,
                                                                        )}
                                                                    >
                                                                        {
                                                                            hos.hours_elapsed
                                                                        }
                                                                        h /{' '}
                                                                        {
                                                                            hos.limit_cap_hours
                                                                        }
                                                                        h
                                                                    </span>
                                                                ) : (
                                                                    <span className="inline-flex items-center rounded-full bg-pill-neutral px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                                                                        Off
                                                                        shift
                                                                    </span>
                                                                ))}
                                                            {row.hasOverlap && (
                                                                <p className="text-xs font-semibold text-danger-strong">
                                                                    Overlapping
                                                                    assignments
                                                                </p>
                                                            )}
                                                            {row.commitments
                                                                .length ===
                                                            0 ? (
                                                                <p className="text-xs text-ink-soft">
                                                                    Free on{' '}
                                                                    {date}
                                                                </p>
                                                            ) : (
                                                                <p className="text-xs font-medium text-ink">
                                                                    {row.commitments
                                                                        .map(
                                                                            (
                                                                                j,
                                                                            ) =>
                                                                                j.reference,
                                                                        )
                                                                        .join(
                                                                            ', ',
                                                                        )}
                                                                </p>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>

                    {/* Right Penpot M15 400px docked inspector card */}
                    {selectedRow && (
                        <aside
                            aria-label={
                                kind === 'people'
                                    ? `${selectedRow.name} details`
                                    : `${selectedRow.name} unit details`
                            }
                            data-surface-card="true"
                            className="elevation-2 min-w-0 space-y-5 rounded-xl border border-line bg-surface p-5 xl:sticky xl:top-4"
                        >
                            <div className="flex items-start gap-3">
                                {kind === 'people' ? (
                                    <span
                                        aria-hidden="true"
                                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-bold text-brand-strong"
                                    >
                                        {initialsOf(selectedRow.name)}
                                    </span>
                                ) : (
                                    <span
                                        aria-hidden="true"
                                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-surface-subtle text-ink"
                                    >
                                        <Truck className="h-5 w-5" />
                                    </span>
                                )}
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h3 className="text-base font-semibold text-ink">
                                            {selectedRow.name}
                                        </h3>
                                        {selectedRow.unrecorded &&
                                        !selectedRow.hasOverlap ? (
                                            <StatusBadge status="unknown" />
                                        ) : (
                                            <span
                                                className={cn(
                                                    'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                    selectedRow.hasOverlap
                                                        ? 'bg-danger-soft text-danger-strong'
                                                        : selectedRow.warning
                                                          ? 'bg-warning-soft text-warning-strong'
                                                          : 'bg-success-soft text-success-strong',
                                                )}
                                            >
                                                {selectedRow.hasOverlap
                                                    ? 'Overlap'
                                                    : selectedRow.warning
                                                      ? 'Needs attention'
                                                      : 'Eligible'}
                                            </span>
                                        )}
                                    </div>
                                    <p className="mt-0.5 text-xs text-ink-soft">
                                        {selectedRow.detail} ·{' '}
                                        {selectedRow.status}
                                    </p>
                                </div>
                            </div>

                            {kind === 'people' && selectedRow.user && (
                                <>
                                    {/* Qualifications (strictly non-PII) */}
                                    <div className="space-y-2.5 border-t border-line pt-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <h4 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                                Qualifications
                                            </h4>
                                            <span className="text-xs text-ink-soft tabular-nums">
                                                {
                                                    (
                                                        selectedRow.user
                                                            .credential_summaries ??
                                                        []
                                                    ).length
                                                }{' '}
                                                on file
                                            </span>
                                        </div>

                                        {(
                                            selectedRow.user
                                                .credential_summaries ?? []
                                        ).length > 0 ? (
                                            <ul className="space-y-2">
                                                {(
                                                    selectedRow.user
                                                        .credential_summaries ??
                                                    []
                                                ).map((cred, index) => (
                                                    <li
                                                        key={`${cred.kind}-${index}`}
                                                        className="flex items-start justify-between gap-2 rounded-lg border border-line bg-surface-subtle/50 px-3 py-2"
                                                    >
                                                        <div className="min-w-0">
                                                            <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                                                                {cred.verified ? (
                                                                    <ShieldCheck
                                                                        className="h-3.5 w-3.5 shrink-0 text-success"
                                                                        aria-hidden="true"
                                                                    />
                                                                ) : (
                                                                    <CheckCircle2
                                                                        className="h-3.5 w-3.5 shrink-0 text-ink-soft"
                                                                        aria-hidden="true"
                                                                    />
                                                                )}
                                                                <span className="truncate">
                                                                    {cred.label}
                                                                </span>
                                                            </p>
                                                            <p className="mt-0.5 text-[11px] text-ink-soft">
                                                                Expires{' '}
                                                                {formatExpiryDate(
                                                                    cred.expires_at,
                                                                )}
                                                            </p>
                                                        </div>
                                                        <span
                                                            className={cn(
                                                                'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                                                                credentialTone(
                                                                    cred.validity_status,
                                                                ),
                                                            )}
                                                        >
                                                            {credentialStatusLabel(
                                                                cred.validity_status,
                                                            )}
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        ) : (
                                            <p className="text-xs text-ink-soft">
                                                {selectedRow.user
                                                    .has_credentials
                                                    ? 'Credentials are recorded on this profile.'
                                                    : 'No active qualifications recorded for this operator.'}
                                            </p>
                                        )}

                                        {/* Penpot M15 soft-blue privacy boundary callout */}
                                        <div className="flex items-start gap-2 rounded-lg border border-info/20 bg-info-soft px-3 py-2 text-xs text-info-strong">
                                            <Info
                                                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>
                                                Read-only view · License IDs and
                                                credential edits stay in
                                                Administration.
                                            </span>
                                        </div>
                                    </div>

                                    {/* DOLE-OSHC 10h operating meter */}
                                    <div className="space-y-2 border-t border-line pt-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <h4 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                                <Clock3
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                DOLE-OSHC hours (10h cap)
                                            </h4>
                                            {selectedRow.user.hos_summary && (
                                                <span
                                                    className={cn(
                                                        'rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                                                        hosTone(
                                                            selectedRow.user
                                                                .hos_summary,
                                                        ).pill,
                                                    )}
                                                >
                                                    {
                                                        selectedRow.user
                                                            .hos_summary
                                                            .hours_elapsed
                                                    }
                                                    h /{' '}
                                                    {
                                                        selectedRow.user
                                                            .hos_summary
                                                            .limit_cap_hours
                                                    }
                                                    h
                                                </span>
                                            )}
                                        </div>
                                        {selectedRow.user.hos_summary ? (
                                            <>
                                                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-inset">
                                                    <div
                                                        className={cn(
                                                            'h-full rounded-full transition-all',
                                                            hosTone(
                                                                selectedRow.user
                                                                    .hos_summary,
                                                            ).bar,
                                                        )}
                                                        style={{
                                                            width: `${Math.min(
                                                                100,
                                                                Math.round(
                                                                    (selectedRow
                                                                        .user
                                                                        .hos_summary
                                                                        .hours_elapsed /
                                                                        selectedRow
                                                                            .user
                                                                            .hos_summary
                                                                            .limit_cap_hours) *
                                                                        100,
                                                                ),
                                                            )}%`,
                                                        }}
                                                    />
                                                </div>
                                                <p className="text-xs text-ink-soft">
                                                    {
                                                        selectedRow.user
                                                            .hos_summary
                                                            .current_duty_status
                                                    }{' '}
                                                    ·{' '}
                                                    {
                                                        hosTone(
                                                            selectedRow.user
                                                                .hos_summary,
                                                        ).label
                                                    }{' '}
                                                    (warning at{' '}
                                                    {
                                                        selectedRow.user
                                                            .hos_summary
                                                            .limit_warning_hours
                                                    }
                                                    h)
                                                </p>
                                            </>
                                        ) : (
                                            <p className="text-xs text-ink-soft">
                                                No active shift recorded right
                                                now.
                                            </p>
                                        )}
                                    </div>
                                </>
                            )}

                            {kind === 'assets' && selectedRow.asset && (
                                <div className="space-y-2 border-t border-line pt-4">
                                    <h4 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                        Dispatch readiness
                                    </h4>
                                    {selectedRow.asset.dispatchability?.blockers
                                        ?.length ? (
                                        <ul className="space-y-1.5">
                                            {selectedRow.asset.dispatchability.blockers.map(
                                                (blocker) => (
                                                    <li
                                                        key={blocker.code}
                                                        className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-warning-strong"
                                                    >
                                                        <AlertTriangle
                                                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <span>
                                                            <strong className="font-semibold">
                                                                {blocker.label}:
                                                            </strong>{' '}
                                                            {blocker.detail}
                                                        </span>
                                                    </li>
                                                ),
                                            )}
                                        </ul>
                                    ) : (
                                        <p className="text-xs text-success-strong">
                                            Cleared for dispatch — no open
                                            maintenance, inspection, or permit
                                            blocks.
                                        </p>
                                    )}
                                </div>
                            )}

                            {/* Commitments on chosen date */}
                            <div className="space-y-2 border-t border-line pt-4">
                                <h4 className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                                    Commitments on {date}
                                </h4>
                                {selectedRow.commitments.length === 0 ? (
                                    <p className="text-xs text-ink-soft">
                                        No dispatches assigned on this date.
                                    </p>
                                ) : (
                                    <ul className="space-y-2">
                                        {selectedRow.commitments.map((job) => (
                                            <li
                                                key={job.id}
                                                className="rounded-lg border border-line bg-surface-subtle/50 px-3 py-2 text-xs"
                                            >
                                                <Link
                                                    className="font-semibold text-ink hover:underline"
                                                    href={`/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: returnTo })}`}
                                                >
                                                    {job.reference} · {job.site}
                                                </Link>
                                                <p className="mt-0.5 text-ink-soft">
                                                    {job.scheduled_start &&
                                                    job.scheduled_end
                                                        ? formatWorkWindow(
                                                              job.scheduled_start,
                                                              job.scheduled_end,
                                                          )
                                                        : 'Schedule incomplete'}
                                                </p>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>

                            {/* Primary inspector CTA */}
                            <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
                                {kind === 'people' ? (
                                    <Link
                                        href={
                                            firstOpenDraft
                                                ? `/operations/dispatch-jobs/${firstOpenDraft.id}?${new URLSearchParams({ return_to: returnTo })}#crew-candidates`
                                                : '/?view=dispatch'
                                        }
                                        className={buttonVariants({
                                            variant: 'primary',
                                            size: 'md',
                                            className: 'w-full',
                                        })}
                                    >
                                        Assign to a job
                                        <ArrowUpRight
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                ) : (
                                    <Link
                                        href={`/?view=assets&asset_search=${encodeURIComponent(selectedRow.asset?.code ?? '')}`}
                                        className={buttonVariants({
                                            variant: 'secondary',
                                            size: 'md',
                                            className: 'w-full',
                                        })}
                                    >
                                        Open in Fleet
                                        <ArrowUpRight
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                )}
                            </div>
                        </aside>
                    )}
                </div>
            </section>
        );
    }

    return (
        <section
            id="dispatch-resources"
            aria-labelledby="dispatch-resources-heading"
            aria-busy={refreshing}
            className="border-b border-line bg-surface px-5 py-5 lg:px-7"
        >
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2
                        id="dispatch-resources-heading"
                        className="text-lg font-semibold text-ink"
                    >
                        People &amp; assets
                    </h2>
                    <p className="mt-1 max-w-3xl text-sm text-ink-soft">
                        Who and what is committed on the selected date. Open a
                        dispatch to assign.
                    </p>
                </div>
                <div className="text-xs text-ink-soft">
                    <span aria-hidden="true">Resource date</span>
                    <DateWordsInput
                        value={date}
                        label="Resource date"
                        className="mt-1 flex min-h-11"
                        onChange={(value) =>
                            setDateSelection({
                                context: dateContext,
                                value,
                            })
                        }
                    />
                </div>
            </div>
            {jobDate && date !== jobDate && (
                <p className="mt-2 text-xs font-medium text-warning-strong">
                    This resource date differs from the selected dispatch date.
                </p>
            )}
            {selectedJob ? (
                <div className="mt-3 rounded-lg border border-line bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink">
                                {selectedJob.reference} · {selectedJob.title}
                            </p>
                            <p className="text-xs text-ink-soft">
                                {['completed', 'cancelled'].includes(
                                    selectedJob.status.value,
                                )
                                    ? 'Historical dispatch context'
                                    : 'Active dispatch context'}
                            </p>
                        </div>
                        {!['completed', 'cancelled'].includes(
                            selectedJob.status.value,
                        ) && (
                            <Link
                                href={`/operations/dispatch-jobs/${selectedJob.id}?${new URLSearchParams({ return_to: returnTo })}#assignment-summary`}
                                className={buttonVariants({
                                    variant: 'primary',
                                    size: 'sm',
                                })}
                            >
                                <Users
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Assign resources to this job →
                            </Link>
                        )}
                    </div>
                </div>
            ) : jobs.filter((j) => j.status.value === 'draft').length > 0 &&
              onSelectJob ? (
                <div className="mt-3 rounded-lg border border-line bg-surface-subtle p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                            <p className="text-sm font-semibold text-ink">
                                Assign to a dispatch
                            </p>
                            <p className="text-xs text-ink-soft">
                                Pick a draft job to review qualification match
                                and assign crew.
                            </p>
                        </div>
                        <select
                            aria-label="Select dispatch for resource assignment"
                            defaultValue=""
                            onChange={(e) => {
                                const id = Number(e.target.value);

                                if (id) {
                                    onSelectJob(id);
                                }
                            }}
                            className="min-h-9 w-full max-w-full min-w-0 truncate rounded-lg border border-border-control bg-surface px-2.5 text-xs font-medium text-ink focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring sm:w-auto"
                        >
                            <option value="" disabled>
                                Choose a draft dispatch…
                            </option>
                            {jobs
                                .filter((j) => j.status.value === 'draft')
                                .map((j) => (
                                    <option key={j.id} value={j.id}>
                                        {j.reference} · {j.title}
                                    </option>
                                ))}
                        </select>
                    </div>
                </div>
            ) : null}
            <div className="mt-4 flex flex-wrap items-center gap-3">
                <SegmentedTabs<'people' | 'assets'>
                    label="Resource type"
                    mode="group"
                    value={kind}
                    onChange={setInternalKind}
                    options={[
                        { value: 'people', label: 'People', icon: Users },
                        { value: 'assets', label: 'Assets', icon: Truck },
                    ]}
                />
                <label className="relative basis-full sm:max-w-sm sm:flex-1 sm:basis-auto">
                    <Search
                        className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        aria-label="Search people and assets"
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search name, role, or asset"
                        className="min-h-10 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    />
                </label>
                <p className="text-xs text-ink-soft" role="status">
                    {refreshing ? (
                        'Refreshing resources…'
                    ) : (
                        <>
                            <span className="tabular-nums">{rows.length}</span>{' '}
                            matching {kind}
                        </>
                    )}
                </p>
            </div>
            <details className="mt-3 text-xs text-ink-soft">
                <summary className="cursor-pointer py-3 font-medium text-ink lg:py-1">
                    What this list covers
                </summary>
                <p className="mt-1 max-w-3xl">
                    Only loaded, permitted records are shown. No listed
                    commitment does not confirm availability; reservations and
                    safety are checked during assignment.
                </p>
            </details>
            <div
                tabIndex={0}
                role="region"
                aria-label="Resource results"
                className="mt-3 max-h-96 overflow-y-auto rounded-lg border border-line focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
                {rows.length === 0 ? (
                    <p className="p-5 text-sm text-ink-soft">
                        {refreshing
                            ? 'Loading resources…'
                            : query
                              ? 'No matches. Try another name, role, or asset code.'
                              : `No ${kind === 'people' ? 'personnel' : 'asset'} records are loaded for your access.`}
                    </p>
                ) : (
                    <ul className="divide-y divide-line">
                        {rows.map((row) => (
                            <li key={row.id} className="grid gap-2 px-4 py-3">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <p className="text-sm font-semibold break-words text-ink">
                                            {row.name}
                                        </p>
                                    </div>
                                    <p className="mt-1 text-xs text-ink-soft">
                                        {row.detail}
                                        <span aria-hidden="true"> · </span>
                                        <span
                                            className={cn(
                                                row.warning &&
                                                    'font-medium text-warning-strong',
                                            )}
                                        >
                                            {row.status}
                                        </span>
                                    </p>
                                </div>
                                <div className="min-w-0 text-xs text-ink-soft">
                                    {row.hasOverlap && (
                                        <p className="mb-1 font-semibold text-danger-strong">
                                            Overlapping assignments
                                        </p>
                                    )}
                                    {row.commitments.length === 0 ? (
                                        <p>
                                            <span aria-hidden="true">—</span>
                                            <span className="sr-only">
                                                No commitments in loaded
                                                dispatches
                                            </span>
                                        </p>
                                    ) : (
                                        <ul className="space-y-2">
                                            {row.commitments.map((job) => (
                                                <li key={job.id}>
                                                    <Link
                                                        className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-brand underline-offset-2"
                                                        href={`/operations/dispatch-jobs/${job.id}?${new URLSearchParams({ return_to: returnTo })}`}
                                                    >
                                                        {job.reference} ·{' '}
                                                        {job.site}
                                                    </Link>
                                                    <p>
                                                        {job.scheduled_start &&
                                                        job.scheduled_end
                                                            ? formatWorkWindow(
                                                                  job.scheduled_start,
                                                                  job.scheduled_end,
                                                              )
                                                            : 'Schedule incomplete — review commitment'}
                                                    </p>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}
