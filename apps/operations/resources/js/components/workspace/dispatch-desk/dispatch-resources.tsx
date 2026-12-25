import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    Check,
    CheckCircle2,
    Clock3,
    Info,
    Search,
    ShieldCheck,
    Truck,
    Users,
    X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    Button,
    buttonVariants,
    ReadinessChip,
    StatusBadge,
} from '@/components/ui';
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
import {
    formatDeskDate,
    HISTORY_STATUSES,
    jobOverlapsDate,
} from './dispatch-desk-helpers';
import { OperatorDetailModal } from './operator-detail-modal';

function capitalize(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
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
            return 'border border-line bg-surface-subtle text-ink';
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

function isStaleHosShift(
    hos: DispatchResourceHosSummaryViewModel | null | undefined,
): boolean {
    return Boolean(hos && (hos.is_stale || hos.hours_elapsed >= 24));
}

function hosTone(hos: DispatchResourceHosSummaryViewModel): {
    pill: string;
    bar: string;
    label: string;
} {
    if (isStaleHosShift(hos)) {
        return {
            pill: 'bg-danger-soft text-danger-strong',
            bar: 'bg-danger',
            label: 'Unclosed shift (>24 h)',
        };
    }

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
        pill: 'text-ink',
        bar: 'bg-info',
        label: 'Within limit',
    };
}

function isOnLeaveStatus(status: string | null | undefined): boolean {
    return (
        status !== null &&
        status !== undefined &&
        ['on_leave', 'vacation', 'sick_leave', 'unavailable'].includes(status)
    );
}

function operatorGroupOf(row: ResourceRow): 'blocked' | 'ready' | 'leave' {
    if (row.hasOverlap) {
        return 'blocked';
    }

    const user = row.user;

    if (!user) {
        return row.warning ? 'blocked' : 'ready';
    }

    const creds = user.credential_summaries ?? [];
    const hasExpiredOrRevoked = creds.some(
        (c) =>
            c.validity_status === 'expired' || c.validity_status === 'revoked',
    );
    const inactive = !user.is_active || Boolean(user.suspended_at);

    if (inactive || hasExpiredOrRevoked) {
        return 'blocked';
    }

    if (isOnLeaveStatus(user.availability_status)) {
        return 'leave';
    }

    return 'ready';
}

function operatorBlockerLabel(row: ResourceRow): string {
    if (row.hasOverlap) {
        return 'Overlap';
    }

    const user = row.user;

    if (!user) {
        return 'Needs attention';
    }

    if (!user.is_active || user.suspended_at) {
        return 'Account unavailable';
    }

    const creds = user.credential_summaries ?? [];

    if (
        creds.some(
            (c) =>
                c.validity_status === 'expired' ||
                c.validity_status === 'revoked',
        )
    ) {
        return 'Expired cert';
    }

    if (isOnLeaveStatus(user.availability_status)) {
        return row.status;
    }

    return 'Needs attention';
}

function formatQualificationLine(user?: DispatchResourceUserViewModel): {
    text: string;
    tone: 'danger' | 'warning' | 'default';
} {
    if (!user) {
        return { text: 'None recorded', tone: 'default' };
    }

    const creds = user.credential_summaries ?? [];

    if (creds.length === 0) {
        return {
            text: user.has_credentials
                ? 'Credentials on file'
                : 'None recorded',
            tone: 'default',
        };
    }

    const expired = creds.find(
        (c) =>
            c.validity_status === 'expired' || c.validity_status === 'revoked',
    );

    if (expired) {
        return {
            text: `${expired.label} · ${credentialStatusLabel(expired.validity_status)}${expired.expires_at ? ` ${formatExpiryDate(expired.expires_at)}` : ''}`,
            tone: 'danger',
        };
    }

    const expiring = creds.find((c) => c.validity_status === 'expiring_soon');

    if (expiring) {
        return {
            text: `${expiring.label} · Expires ${formatExpiryDate(expiring.expires_at)}`,
            tone: 'warning',
        };
    }

    const first = creds[0];
    const extra =
        creds.length > 1
            ? ` · +${creds.length - 1} HR ${creds.length === 2 ? 'qual' : 'quals'}`
            : first.expires_at
              ? ` · Valid ${formatExpiryDate(first.expires_at)}`
              : '';

    return { text: `${first.label}${extra}`, tone: 'default' };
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

export interface DispatchResourcesProps {
    users: DispatchResourceUserViewModel[];
    assets: AssetViewModel[];
    jobs: DispatchJobViewModel[];
    initialDate: string;
    initialQuery?: string;
    returnTo: string;
    refreshing: boolean;
    selectedJob?: DispatchJobViewModel | null;
    onSelectJob?: (id: number) => void;
    /** Optional externally-controlled resource tab (used by M15 Assign). */
    controlledKind?: 'people' | 'assets';
    /** On its own page (Assign) renders the Penpot M15 table + docked 400px inspector. */
    fullPage?: boolean;
}

export function DispatchResources({
    users,
    assets,
    jobs,
    initialDate,
    initialQuery = '',
    returnTo,
    refreshing,
    selectedJob,
    onSelectJob,
    controlledKind,
    fullPage = false,
}: DispatchResourcesProps) {
    const [internalKind, setInternalKind] = useState<'people' | 'assets'>(
        'people',
    );
    const kind = controlledKind ?? internalKind;
    const [query, setQuery] = useState(initialQuery);
    const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);

    if (initialQuery !== prevInitialQuery) {
        setPrevInitialQuery(initialQuery);
        setQuery(initialQuery);
    }

    const [quickFilter, setQuickFilter] = useState<
        'all' | 'attention' | 'free'
    >('all');
    const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);
    const [inspectorDismissed, setInspectorDismissed] = useState(false);
    const [openFullOperator, setOpenFullOperator] = useState(false);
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

    const allRows = useMemo<ResourceRow[]>(() => {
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
                    (c) =>
                        c.validity_status === 'expired' ||
                        c.validity_status === 'revoked',
                );
                const hosReached = Boolean(
                    user.hos_summary?.dole_limit_reached,
                );

                return {
                    id: user.id,
                    name: user.name,
                    detail:
                        user.role_label ?? humanize(user.role ?? 'Operator'),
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

        const mapped = (kind === 'people' ? people : equipment).map((row) => {
            const commitments = resourceCommitments(jobs, kind, row.id, date);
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
            const rank = (row: ResourceRow) => {
                const group = operatorGroupOf(row);

                return group === 'blocked' ? 0 : group === 'ready' ? 1 : 2;
            };

            return rank(left) - rank(right);
        });
    }, [assets, users, jobs, kind, date, fullPage]);

    const attentionCount = useMemo(
        () =>
            allRows.filter((row) => operatorGroupOf(row) === 'blocked').length,
        [allRows],
    );
    const freeAllDayCount = useMemo(
        () =>
            allRows.filter(
                (row) =>
                    operatorGroupOf(row) === 'ready' &&
                    row.commitments.length === 0,
            ).length,
        [allRows],
    );

    const rows = useMemo<ResourceRow[]>(() => {
        const term = query.trim().toLowerCase();

        return allRows.filter((row) => {
            if (
                fullPage &&
                kind === 'people' &&
                quickFilter === 'attention' &&
                operatorGroupOf(row) !== 'blocked'
            ) {
                return false;
            }

            if (
                fullPage &&
                kind === 'people' &&
                quickFilter === 'free' &&
                (operatorGroupOf(row) !== 'ready' || row.commitments.length > 0)
            ) {
                return false;
            }

            if (!term) {
                return true;
            }

            return `${row.name} #EMP-${row.id} ${row.detail} ${row.status}`
                .toLowerCase()
                .includes(term);
        });
    }, [allRows, fullPage, kind, query, quickFilter]);

    const selectedRow = useMemo(() => {
        if (!fullPage || rows.length === 0 || inspectorDismissed) {
            return null;
        }

        const matched = rows.find(
            (row) => `${kind}:${row.id}` === selectedRowKey,
        );

        return matched ?? rows[0];
    }, [fullPage, rows, kind, selectedRowKey, inspectorDismissed]);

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
        const peopleGroups = [
            {
                id: 'blocked' as const,
                label: 'Needs attention (blocked)',
                dotClass: 'bg-danger',
                rows: rows.filter((row) => operatorGroupOf(row) === 'blocked'),
            },
            {
                id: 'ready' as const,
                label: 'Ready to assign',
                dotClass: 'bg-success',
                rows: rows.filter((row) => operatorGroupOf(row) === 'ready'),
            },
            {
                id: 'leave' as const,
                label: 'On leave / vacation',
                dotClass: 'bg-ink-soft',
                rows: rows.filter((row) => operatorGroupOf(row) === 'leave'),
            },
        ].filter((group) => group.rows.length > 0);

        const selectRow = (row: ResourceRow) => {
            setInspectorDismissed(false);
            setSelectedRowKey(`${kind}:${row.id}`);
        };

        const selectedGroup = selectedRow
            ? operatorGroupOf(selectedRow)
            : 'ready';
        const selectedCreds = selectedRow?.user?.credential_summaries ?? [];
        const selectedValidCredCount = selectedCreds.filter(
            (c) =>
                c.validity_status === 'valid' ||
                c.validity_status === 'no_expiration',
        ).length;
        const selectedHos = selectedRow?.user?.hos_summary ?? null;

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

                <div
                    className={cn(
                        'grid min-w-0 items-start gap-4',
                        selectedRow && 'xl:grid-cols-[minmax(0,1fr)_400px]',
                    )}
                >
                    {/* Left Penpot M15 card: sunken toolbar + 4-column grouped calm-light table */}
                    <div
                        data-surface-card="true"
                        className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
                    >
                        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface-subtle px-4 py-2.5">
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
                            <label className="relative min-w-[12rem] flex-1 sm:max-w-[14rem]">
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
                                            ? 'Search person, ID…'
                                            : 'Search unit code, name…'
                                    }
                                    className="min-h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                />
                            </label>
                            {kind === 'people' && (
                                <div
                                    role="group"
                                    aria-label="Operator quick filters"
                                    className="flex flex-wrap items-center gap-2"
                                >
                                    <button
                                        type="button"
                                        aria-pressed={
                                            quickFilter === 'attention'
                                        }
                                        onClick={() =>
                                            setQuickFilter((current) =>
                                                current === 'attention'
                                                    ? 'all'
                                                    : 'attention',
                                            )
                                        }
                                        className={cn(
                                            'inline-flex min-h-9 items-center rounded-lg border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                            quickFilter === 'attention'
                                                ? 'border-ink bg-ink text-surface'
                                                : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                                        )}
                                    >
                                        Needs attention ({attentionCount})
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={quickFilter === 'free'}
                                        onClick={() =>
                                            setQuickFilter((current) =>
                                                current === 'free'
                                                    ? 'all'
                                                    : 'free',
                                            )
                                        }
                                        className={cn(
                                            'inline-flex min-h-9 items-center rounded-lg border px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                            quickFilter === 'free'
                                                ? 'border-ink bg-ink text-surface'
                                                : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                                        )}
                                    >
                                        Free all day ({freeAllDayCount})
                                    </button>
                                </div>
                            )}
                            <div className="ml-auto flex flex-wrap items-center gap-2.5">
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
                                    : query || quickFilter !== 'all'
                                      ? 'No matches. Try another search or clear the filter.'
                                      : `No ${kind === 'people' ? 'operator' : 'asset'} records are loaded for your access.`}
                            </p>
                        ) : kind === 'people' ? (
                            <div
                                tabIndex={0}
                                role="region"
                                aria-label="Resource results"
                                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-line bg-surface text-xs font-bold text-ink-soft">
                                            <th className="w-[156px] px-4 py-2.5">
                                                Status &amp; blocker
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Person &amp; role
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Qualifications &amp; licence
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Leave &amp; schedule
                                            </th>
                                        </tr>
                                    </thead>
                                    {peopleGroups.map((group) => (
                                        <tbody key={group.id}>
                                            <tr className="border-b border-divider bg-surface-subtle">
                                                <td
                                                    colSpan={4}
                                                    className="px-4 py-2"
                                                >
                                                    <span className="inline-flex items-center gap-2 text-[13px] font-bold text-ink">
                                                        <span
                                                            aria-hidden="true"
                                                            className={cn(
                                                                'h-2.5 w-2.5 rounded-full',
                                                                group.dotClass,
                                                            )}
                                                        />
                                                        {group.label}
                                                        <span className="font-semibold text-ink-soft tabular-nums">
                                                            {group.rows.length}
                                                        </span>
                                                    </span>
                                                </td>
                                            </tr>
                                            {group.rows.map((row) => {
                                                const isSelected =
                                                    selectedRow?.id === row.id;
                                                const qual =
                                                    formatQualificationLine(
                                                        row.user,
                                                    );
                                                const hos =
                                                    row.user?.hos_summary ??
                                                    null;
                                                const scheduleLine =
                                                    group.id === 'blocked'
                                                        ? {
                                                              text: row.hasOverlap
                                                                  ? 'Overlapping jobs'
                                                                  : 'Blocked',
                                                              tone: 'muted' as const,
                                                          }
                                                        : group.id === 'leave'
                                                          ? {
                                                                text: `${row.status} · ${formatDeskDate(date)}`,
                                                                tone: 'ink' as const,
                                                            }
                                                          : isStaleHosShift(hos)
                                                            ? {
                                                                  text: 'Unclosed shift (>24 h)',
                                                                  tone: 'danger' as const,
                                                              }
                                                            : hos?.dole_limit_reached
                                                              ? {
                                                                    text: '10 h cap · Next shift',
                                                                    tone: 'danger' as const,
                                                                }
                                                              : hos?.dole_warning
                                                                ? {
                                                                      text: `${hos.hours_elapsed} h today · Near cap`,
                                                                      tone: 'warning' as const,
                                                                  }
                                                                : row
                                                                        .commitments
                                                                        .length >
                                                                    0
                                                                  ? {
                                                                        text: row.commitments
                                                                            .map(
                                                                                (
                                                                                    j,
                                                                                ) =>
                                                                                    j.reference,
                                                                            )
                                                                            .join(
                                                                                ', ',
                                                                            ),
                                                                        tone: 'ink' as const,
                                                                    }
                                                                  : {
                                                                        text: `Free ${formatDeskDate(date)}`,
                                                                        tone: 'muted' as const,
                                                                    };

                                                return (
                                                    <tr
                                                        key={row.id}
                                                        onClick={() =>
                                                            selectRow(row)
                                                        }
                                                        className={cn(
                                                            'cursor-pointer border-b border-divider transition-colors',
                                                            isSelected
                                                                ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                                                                : 'bg-surface hover:bg-surface-subtle/60',
                                                        )}
                                                    >
                                                        <td className="px-4 py-3 align-middle">
                                                            {group.id ===
                                                            'blocked' ? (
                                                                <ReadinessChip
                                                                    tone="danger"
                                                                    label={operatorBlockerLabel(
                                                                        row,
                                                                    )}
                                                                />
                                                            ) : group.id ===
                                                              'leave' ? (
                                                                <ReadinessChip
                                                                    tone="neutral"
                                                                    label={
                                                                        row.status
                                                                    }
                                                                />
                                                            ) : row.unrecorded ? (
                                                                <StatusBadge status="unknown" />
                                                            ) : (
                                                                <ReadinessChip
                                                                    tone="ready"
                                                                    label="Ready"
                                                                />
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 align-middle">
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    selectRow(
                                                                        row,
                                                                    )
                                                                }
                                                                aria-pressed={
                                                                    isSelected
                                                                }
                                                                className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                            >
                                                                <span className="block text-xs font-semibold text-ink-soft tabular-nums">
                                                                    #EMP-
                                                                    {row.id} ·
                                                                    Operator
                                                                </span>
                                                                <span className="mt-0.5 block text-sm font-semibold text-ink">
                                                                    {row.name}
                                                                </span>
                                                            </button>
                                                        </td>
                                                        <td className="px-4 py-3 align-middle">
                                                            {qual.tone ===
                                                            'danger' ? (
                                                                <ReadinessChip
                                                                    tone="danger"
                                                                    label={
                                                                        qual.text
                                                                    }
                                                                />
                                                            ) : qual.tone ===
                                                              'warning' ? (
                                                                <ReadinessChip
                                                                    tone="warning"
                                                                    label={
                                                                        qual.text
                                                                    }
                                                                />
                                                            ) : (
                                                                <span
                                                                    className={cn(
                                                                        'text-[13px]',
                                                                        isSelected
                                                                            ? 'font-medium text-ink'
                                                                            : 'text-ink-soft',
                                                                    )}
                                                                >
                                                                    {qual.text}
                                                                </span>
                                                            )}
                                                        </td>
                                                        <td className="px-4 py-3 align-middle">
                                                            {scheduleLine.tone ===
                                                            'danger' ? (
                                                                <ReadinessChip
                                                                    tone="danger"
                                                                    label={
                                                                        scheduleLine.text
                                                                    }
                                                                    className="tabular-nums"
                                                                />
                                                            ) : scheduleLine.tone ===
                                                              'warning' ? (
                                                                <ReadinessChip
                                                                    tone="warning"
                                                                    label={
                                                                        scheduleLine.text
                                                                    }
                                                                    className="tabular-nums"
                                                                />
                                                            ) : (
                                                                <span
                                                                    className={cn(
                                                                        'text-[13px] tabular-nums',
                                                                        scheduleLine.tone ===
                                                                            'ink' ||
                                                                            isSelected
                                                                            ? 'font-medium text-ink'
                                                                            : 'text-ink-soft',
                                                                    )}
                                                                >
                                                                    {
                                                                        scheduleLine.text
                                                                    }
                                                                </span>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    ))}
                                </table>
                            </div>
                        ) : (
                            <div
                                tabIndex={0}
                                role="region"
                                aria-label="Resource results"
                                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                            >
                                <table className="w-full border-collapse text-left text-sm">
                                    <thead>
                                        <tr className="border-b border-line bg-surface text-xs font-bold text-ink-soft">
                                            <th className="px-4 py-2.5 sm:px-5">
                                                Unit
                                            </th>
                                            <th className="px-4 py-2.5">
                                                Readiness
                                            </th>
                                            <th className="px-4 py-2.5 sm:px-5">
                                                Today
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-divider">
                                        {rows.map((row) => {
                                            const isSelected =
                                                selectedRow?.id === row.id;

                                            return (
                                                <tr
                                                    key={row.id}
                                                    onClick={() =>
                                                        selectRow(row)
                                                    }
                                                    className={cn(
                                                        'cursor-pointer transition-colors',
                                                        isSelected
                                                            ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                                                            : 'hover:bg-surface-subtle/60',
                                                    )}
                                                >
                                                    <td className="px-4 py-3 align-top sm:px-5">
                                                        <button
                                                            type="button"
                                                            onClick={() =>
                                                                selectRow(row)
                                                            }
                                                            aria-pressed={
                                                                isSelected
                                                            }
                                                            className="block w-full text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                                        >
                                                            <span className="font-semibold text-ink">
                                                                {row.name}
                                                            </span>
                                                            <span className="mt-0.5 block text-xs text-ink-soft">
                                                                {row.detail}
                                                            </span>
                                                        </button>
                                                    </td>
                                                    <td className="px-4 py-3 align-top">
                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                            {row.hasOverlap ? (
                                                                <ReadinessChip
                                                                    tone="danger"
                                                                    label="Overlap"
                                                                />
                                                            ) : row.warning ? (
                                                                <ReadinessChip
                                                                    tone="warning"
                                                                    label="Needs attention"
                                                                />
                                                            ) : (
                                                                <ReadinessChip
                                                                    tone="ready"
                                                                    label="Ready"
                                                                />
                                                            )}
                                                            <span className="text-xs text-ink-soft">
                                                                {row.status}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="px-4 py-3 align-top sm:px-5">
                                                        {row.commitments
                                                            .length === 0 ? (
                                                            <p className="text-xs text-ink-soft">
                                                                Free on {date}
                                                            </p>
                                                        ) : (
                                                            <p className="text-xs font-medium text-ink">
                                                                {row.commitments
                                                                    .map(
                                                                        (j) =>
                                                                            j.reference,
                                                                    )
                                                                    .join(', ')}
                                                            </p>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        {kind === 'people' && (
                            <p className="border-t border-divider px-4 py-3 text-xs text-ink-soft">
                                {allRows.length} field{' '}
                                {allRows.length === 1
                                    ? 'operator'
                                    : 'operators'}{' '}
                                for {formatDeskDate(date)} · Credentials and
                                availability are updated by a System
                                Administrator.
                            </p>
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
                            className="elevation-2 min-w-0 space-y-4 rounded-xl border border-line bg-surface p-5 xl:sticky xl:top-4"
                        >
                            <div className="flex items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-ink-soft">
                                        {kind === 'people'
                                            ? 'Operator · Field app'
                                            : selectedRow.detail}
                                    </p>
                                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                                        {kind === 'people' && (
                                            <span className="text-ink-soft tabular-nums">
                                                #EMP-{selectedRow.id}
                                            </span>
                                        )}
                                        {selectedGroup === 'blocked' ? (
                                            <span className="inline-flex items-center rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
                                                {operatorBlockerLabel(
                                                    selectedRow,
                                                )}
                                            </span>
                                        ) : selectedGroup === 'leave' ? (
                                            <span className="inline-flex items-center rounded-full bg-pill-neutral px-2 py-0.5 text-xs font-semibold text-ink-soft">
                                                {selectedRow.status}
                                            </span>
                                        ) : selectedRow.unrecorded ? (
                                            <StatusBadge status="unknown" />
                                        ) : (
                                            <span className="text-success-strong">
                                                Ready on {formatDeskDate(date)}
                                            </span>
                                        )}
                                    </div>
                                    <h3 className="mt-1.5 text-xl leading-6 font-bold text-ink">
                                        {selectedRow.name}
                                    </h3>
                                    <p className="mt-1 text-[13px] text-ink-soft">
                                        {kind === 'people'
                                            ? 'Read-only · Managed by System Administrator'
                                            : selectedRow.status}
                                    </p>
                                </div>
                                <Button
                                    type="button"
                                    variant="quiet"
                                    size="iconSm"
                                    aria-label="Close details"
                                    onClick={() => setInspectorDismissed(true)}
                                    className="shrink-0 text-ink-soft"
                                >
                                    <X className="h-4 w-4" aria-hidden="true" />
                                </Button>
                            </div>

                            {/* Action bar under title (M15) */}
                            <div className="flex flex-wrap items-center gap-2 border-b border-divider pb-4">
                                {kind === 'people' ? (
                                    <>
                                        <Link
                                            href={
                                                firstOpenDraft
                                                    ? `/operations/dispatch-jobs/${firstOpenDraft.id}?${new URLSearchParams({ return_to: returnTo })}#crew-candidates`
                                                    : '/?view=dispatch'
                                            }
                                            className={buttonVariants({
                                                variant: 'primary',
                                                size: 'md',
                                                className: 'flex-1',
                                            })}
                                        >
                                            <Users
                                                className="h-4 w-4"
                                                aria-hidden="true"
                                            />
                                            Assign to a job
                                        </Link>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setOpenFullOperator(true)
                                            }
                                            className={buttonVariants({
                                                variant: 'secondary',
                                                size: 'md',
                                            })}
                                        >
                                            Open full
                                        </button>
                                        <Link
                                            href="/?view=reports&report=hours"
                                            className={buttonVariants({
                                                variant: 'secondary',
                                                size: 'md',
                                            })}
                                        >
                                            Hours
                                        </Link>
                                    </>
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

                            {kind === 'people' && selectedRow.user && (
                                <>
                                    {/* Assignment readiness summary card */}
                                    <div className="space-y-3 rounded-lg bg-surface-subtle p-3.5">
                                        <h4 className="text-xs font-bold text-ink-soft">
                                            Assignment readiness
                                        </h4>
                                        <ul className="space-y-2.5 text-xs">
                                            <li className="flex items-start gap-2">
                                                {selectedGroup === 'blocked' ? (
                                                    <AlertTriangle
                                                        className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Check
                                                        className="mt-0.5 h-4 w-4 shrink-0 text-success-strong"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-semibold text-ink">
                                                        Qualifications &amp;
                                                        licences (
                                                        {selectedValidCredCount}{' '}
                                                        valid)
                                                    </p>
                                                    <p className="text-ink-soft">
                                                        {
                                                            formatQualificationLine(
                                                                selectedRow.user,
                                                            ).text
                                                        }
                                                    </p>
                                                </div>
                                            </li>
                                            <li className="flex items-start gap-2">
                                                {selectedGroup === 'leave' ? (
                                                    <AlertTriangle
                                                        className="mt-0.5 h-4 w-4 shrink-0 text-warning-strong"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Check
                                                        className="mt-0.5 h-4 w-4 shrink-0 text-success-strong"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-semibold text-ink">
                                                        Leave &amp; shift status
                                                    </p>
                                                    <p className="text-ink-soft">
                                                        {selectedRow.status} on{' '}
                                                        {formatDeskDate(date)}
                                                    </p>
                                                </div>
                                            </li>
                                            <li className="flex items-start gap-2">
                                                {selectedRow.hasOverlap ||
                                                selectedHos?.dole_limit_reached ? (
                                                    <AlertTriangle
                                                        className="mt-0.5 h-4 w-4 shrink-0 text-danger"
                                                        aria-hidden="true"
                                                    />
                                                ) : (
                                                    <Check
                                                        className="mt-0.5 h-4 w-4 shrink-0 text-success-strong"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-semibold text-ink">
                                                        Hours &amp; commitments
                                                    </p>
                                                    <p className="text-ink-soft tabular-nums">
                                                        {selectedHos
                                                            ? isStaleHosShift(
                                                                  selectedHos,
                                                              )
                                                                ? 'Unclosed shift (>24 h) · '
                                                                : `${selectedHos.hours_elapsed} h / ${selectedHos.limit_cap_hours} h today · `
                                                            : 'Off shift · '}
                                                        {
                                                            selectedRow
                                                                .commitments
                                                                .length
                                                        }{' '}
                                                        {selectedRow.commitments
                                                            .length === 1
                                                            ? 'job'
                                                            : 'jobs'}{' '}
                                                        {formatDeskDate(date)}
                                                    </p>
                                                </div>
                                            </li>
                                        </ul>
                                    </div>

                                    {/* DOLE-OSHC 10h operating meter (blue normal bar) */}
                                    <div className="space-y-2 rounded-xl bg-surface-subtle p-3.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <h4 className="flex items-center gap-1.5 text-xs font-bold text-ink-soft">
                                                <Clock3
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                Today&apos;s hours (DOLE-OSHC)
                                            </h4>
                                            {selectedHos && (
                                                <span
                                                    className={cn(
                                                        'text-base font-bold tabular-nums',
                                                        selectedHos.dole_limit_reached
                                                            ? 'text-danger-strong'
                                                            : selectedHos.dole_warning
                                                              ? 'text-warning-strong'
                                                              : 'text-ink',
                                                    )}
                                                >
                                                    {isStaleHosShift(
                                                        selectedHos,
                                                    )
                                                        ? '>24 h (unclosed)'
                                                        : `${selectedHos.hours_elapsed} / ${selectedHos.limit_cap_hours} h`}
                                                </span>
                                            )}
                                        </div>
                                        {selectedHos ? (
                                            <>
                                                <meter
                                                    min={0}
                                                    max={
                                                        selectedHos.limit_cap_hours
                                                    }
                                                    low={
                                                        selectedHos.limit_warning_hours
                                                    }
                                                    high={
                                                        selectedHos.limit_cap_hours
                                                    }
                                                    optimum={0}
                                                    value={Math.min(
                                                        selectedHos.hours_elapsed,
                                                        selectedHos.limit_cap_hours,
                                                    )}
                                                    aria-label={
                                                        isStaleHosShift(
                                                            selectedHos,
                                                        )
                                                            ? `Unclosed shift exceeding 24 hours (${selectedHos.limit_cap_hours} hour daily cap)`
                                                            : `${selectedHos.hours_elapsed} of ${selectedHos.limit_cap_hours} hours`
                                                    }
                                                    className="sr-only"
                                                />
                                                <div
                                                    aria-hidden="true"
                                                    className="h-2.5 w-full overflow-hidden rounded-full bg-line"
                                                >
                                                    <div
                                                        className={cn(
                                                            'h-full rounded-full transition-all',
                                                            hosTone(selectedHos)
                                                                .bar,
                                                        )}
                                                        style={{
                                                            width: `${Math.min(
                                                                100,
                                                                Math.round(
                                                                    (selectedHos.hours_elapsed /
                                                                        selectedHos.limit_cap_hours) *
                                                                        100,
                                                                ),
                                                            )}%`,
                                                        }}
                                                    />
                                                </div>
                                                <p className="text-xs text-ink-soft">
                                                    {
                                                        selectedHos.current_duty_status
                                                    }{' '}
                                                    ·{' '}
                                                    {hosTone(selectedHos).label}{' '}
                                                    ·{' '}
                                                    {
                                                        selectedHos.limit_warning_hours
                                                    }{' '}
                                                    h warning,{' '}
                                                    {
                                                        selectedHos.limit_cap_hours
                                                    }{' '}
                                                    h daily cap
                                                </p>
                                            </>
                                        ) : (
                                            <p className="text-xs text-ink-soft">
                                                No active shift recorded right
                                                now. 9 h warning, 10 h daily
                                                cap.
                                            </p>
                                        )}
                                    </div>

                                    {/* Operator facts & credentials (strictly non-PII) */}
                                    <div className="space-y-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <h4 className="text-xs font-bold text-ink-soft">
                                                Operator facts
                                            </h4>
                                            <span className="text-xs text-ink-soft tabular-nums">
                                                {selectedCreds.length} on file
                                            </span>
                                        </div>

                                        {selectedCreds.length > 0 ? (
                                            <ul className="space-y-2">
                                                {selectedCreds.map(
                                                    (cred, index) => (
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
                                                                        {
                                                                            cred.label
                                                                        }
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
                                                    ),
                                                )}
                                            </ul>
                                        ) : (
                                            <p className="text-xs text-ink-soft">
                                                {selectedRow.user
                                                    .has_credentials
                                                    ? 'Credentials are recorded on this profile.'
                                                    : 'No active qualifications recorded for this operator.'}
                                            </p>
                                        )}

                                        {/* Soft-blue privacy boundary callout */}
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
                                </>
                            )}

                            {kind === 'assets' && selectedRow.asset && (
                                <div className="space-y-2 border-t border-divider pt-4">
                                    <h4 className="text-xs font-bold text-ink-soft">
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
                            <div className="space-y-2 border-t border-divider pt-4">
                                <h4 className="text-xs font-bold text-ink-soft">
                                    Commitments on {formatDeskDate(date)}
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
                        </aside>
                    )}
                </div>

                {kind === 'people' && (
                    <OperatorDetailModal
                        row={selectedRow}
                        date={date}
                        returnTo={returnTo}
                        open={openFullOperator && Boolean(selectedRow)}
                        onClose={() => setOpenFullOperator(false)}
                    />
                )}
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
