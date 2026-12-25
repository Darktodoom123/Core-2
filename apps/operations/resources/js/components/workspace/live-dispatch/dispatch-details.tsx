import { Link, router } from '@inertiajs/react';
import {
    AlertTriangle,
    CalendarDays,
    ChevronRight,
    Clock,
    ClipboardList,
    MapPin,
    Plus,
    UserRound,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
    BreakGlassDialog,
    Button,
    DataPair,
    Panel,
    Skeleton,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { DispatchGptAdvisory } from '@/components/workspace/dispatch-gpt-advisory';
import { csrfHeaders } from '@/lib/csrf';
import { formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    DispatchJobViewModel,
    DispatchSourceViewModel,
    GptRecommendationViewModel,
    WorkspaceCapabilities,
} from '@/types/workspace';
import {
    DispatchLifecycleStepper,
    SourceRequirementsPanel,
} from './dispatch-lifecycle-stepper';
import { assignmentWorkspaceUrl } from './live-dispatch-helpers';
import type { DerivedConflict } from './live-dispatch-helpers';

export function DispatchDetails({
    job,
    conflicts = [],
    recommendations = [],
    capabilities,
    returnTo,
}: {
    job: DispatchJobViewModel;
    conflicts?: DerivedConflict[];
    recommendations?: GptRecommendationViewModel[];
    capabilities: WorkspaceCapabilities;
    returnTo: string;
}) {
    const assignments = [
        ...job.personnel_assignments.map((assignment) => ({
            id: `person-${assignment.id}`,
            primary: assignment.name,
            secondary: humanize(assignment.type),
            icon: UserRound,
        })),
        ...job.asset_assignments.map((assignment) => ({
            id: `asset-${assignment.id}`,
            primary: `${assignment.code} · ${assignment.name}`,
            secondary: humanize(assignment.type),
            icon: ClipboardList,
        })),
    ];

    const scheduleDuration = useMemo(() => {
        if (!job.scheduled_start || !job.scheduled_end) {
            return null;
        }

        const start = new Date(job.scheduled_start);
        const end = new Date(job.scheduled_end);
        const diffHours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);

        if (diffHours <= 0 || isNaN(diffHours)) {
            return null;
        }

        return diffHours % 1 === 0
            ? `${diffHours} hrs`
            : `${diffHours.toFixed(1)} hrs`;
    }, [job.scheduled_start, job.scheduled_end]);

    const [showEmergencyAbortModal, setShowEmergencyAbortModal] =
        useState(false);
    const [aborting, setAborting] = useState(false);
    const [abortError, setAbortError] = useState<string | null>(null);

    const isLiveJob = [
        'dispatched',
        'accepted',
        'en_route',
        'arrived',
        'working',
    ].includes(job.status.value);
    const canEmergencyAbort = isLiveJob;

    const blockingConflicts = conflicts.filter((c) => c.severity === 'danger');
    const approvalConflicts = conflicts.filter((c) => c.type === 'approval');
    const unassignedPrereq = conflicts.find((c) => c.type === 'unassigned');

    const handleEmergencyAbort = async (reason: string) => {
        setAborting(true);
        setAbortError(null);

        try {
            const response = await fetch(
                `/operations/admin/dispatch-jobs/${job.id}/emergency-abort`,
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        Accept: 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        ...csrfHeaders(),
                    },
                    body: JSON.stringify({ reason }),
                },
            );

            const data = await response.json();

            if (!response.ok) {
                setAbortError(
                    data.message || 'Failed to force-abort dispatch.',
                );
                setAborting(false);

                return;
            }

            setShowEmergencyAbortModal(false);
            setAborting(false);
            router.reload();
        } catch {
            setAbortError('Network error while processing emergency abort.');
            setAborting(false);
        }
    };

    return (
        <div className="mx-auto max-w-6xl space-y-5">
            {/* Header with record identity and operational state */}
            <div className="flex flex-col gap-4 border-b border-line pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <p className="text-xs font-semibold tracking-[0.08em] text-brand-strong uppercase">
                        Dispatch job
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2.5">
                        <h2 className="text-xl font-semibold tracking-[-0.02em] text-ink">
                            {job.title}
                        </h2>
                        <CanonicalStatusBadge status={job.status} />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                        <span className="font-semibold text-ink">
                            {job.reference}
                        </span>
                        <span className="text-ink-muted" aria-hidden="true">
                            ·
                        </span>
                        <span className="text-ink-soft">{job.client}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-ink-soft">
                            Source
                        </span>
                        <DispatchSourceBadge source={job.source} detailed />
                    </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                    <span className="text-xs font-medium text-ink-soft">
                        Priority
                    </span>
                    <CanonicalStatusBadge status={job.priority} />
                    <span
                        className="mx-1 hidden h-4 w-px bg-line sm:block"
                        aria-hidden="true"
                    />
                    <span
                        className="inline-flex min-h-7 items-center rounded-full border border-line bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-soft"
                        aria-label={'Dispatch version ' + job.version}
                    >
                        Version {job.version}
                    </span>

                    {canEmergencyAbort && (
                        <Button
                            size="sm"
                            variant="danger"
                            onClick={() => setShowEmergencyAbortModal(true)}
                            title="Force-abort stuck or hazardous dispatch"
                        >
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Emergency Abort
                        </Button>
                    )}
                </div>
            </div>

            {/* Lifecycle Progression Stepper */}
            <DispatchLifecycleStepper
                job={job}
                hasApprovals={approvalConflicts.length > 0}
            />

            {/* Emergency Abort Confirmation Modal (Class C BreakGlassDialog) */}
            <BreakGlassDialog
                open={showEmergencyAbortModal}
                onClose={() => {
                    if (!aborting) {
                        setShowEmergencyAbortModal(false);
                        setAbortError(null);
                    }
                }}
                title="Emergency force-abort"
                consequence={`Force-aborting immediately cancels ${job.reference}, releases assigned crew, and returns assigned equipment to Available.`}
                impactItems={[
                    `${job.reference} is ${job.status.label.toLowerCase()}`,
                    ...job.personnel_assignments.map(
                        (person) => `${person.name} is assigned on this job`,
                    ),
                    ...job.asset_assignments.map(
                        (asset) =>
                            `${asset.code} · ${asset.name} will return to Available`,
                    ),
                    'Writes a permanent emergency override entry to the audit trail',
                ]}
                confirmIdentifier={job.reference}
                identifierLabel={`Type ${job.reference} to confirm`}
                confirmLabel={aborting ? 'Force aborting…' : 'Force abort'}
                safeLabel="Keep running"
                auditNote="This is audited."
                busy={aborting}
                serverError={abortError}
                onConfirm={({ reason }) => void handleEmergencyAbort(reason)}
            />

            {/* Operational Conflict Alert Banner (Hard Blocking Conflicts) */}
            {blockingConflicts.length > 0 && (
                <div
                    className="flex flex-col gap-3 rounded-lg border border-danger/30 bg-danger-soft/40 p-4 sm:flex-row sm:items-center sm:justify-between"
                    role="alert"
                >
                    <div className="flex items-start gap-3">
                        <AlertTriangle
                            className="mt-0.5 h-5 w-5 shrink-0 text-danger"
                            aria-hidden="true"
                        />
                        <div>
                            <h3 className="font-semibold text-danger">
                                {blockingConflicts.length} active operational{' '}
                                {blockingConflicts.length === 1
                                    ? 'conflict'
                                    : 'conflicts'}{' '}
                                on this job
                            </h3>
                            <ul className="mt-1 space-y-0.5 text-xs text-ink-soft">
                                {blockingConflicts.map((c) => (
                                    <li key={c.id}>• {c.description}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <Link
                        href={assignmentWorkspaceUrl(job.id, returnTo)}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-danger/40 bg-surface px-3 py-1.5 text-xs font-semibold text-danger hover:bg-danger-soft"
                    >
                        Resolve in assignment workspace
                        <ChevronRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </Link>
                </div>
            )}

            {/* Pending Manager Approval Notice */}
            {approvalConflicts.length > 0 && (
                <div
                    className="flex flex-col gap-3 rounded-lg border border-warning/40 bg-warning-soft/40 p-4 sm:flex-row sm:items-center sm:justify-between"
                    role="status"
                >
                    <div className="flex items-start gap-3">
                        <Clock
                            className="mt-0.5 h-5 w-5 shrink-0 text-warning-strong"
                            aria-hidden="true"
                        />
                        <div>
                            <h3 className="font-semibold text-warning-strong">
                                Pending Manager Approval
                            </h3>
                            <ul className="mt-1 space-y-0.5 text-xs text-ink-soft">
                                {approvalConflicts.map((c) => (
                                    <li key={c.id}>• {c.description}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                    <Link
                        href="/?view=approvals"
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-warning/50 bg-surface px-3 py-1.5 text-xs font-semibold text-warning-strong hover:bg-warning-soft"
                    >
                        Review approvals
                        <ChevronRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </Link>
                </div>
            )}

            {/* Actionable Setup Guidance (Prerequisite on Drafts) */}
            {unassignedPrereq && blockingConflicts.length === 0 && (
                <div className="flex flex-col gap-3 rounded-lg border border-brand-strong/25 bg-brand-soft/30 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3">
                        <ClipboardList
                            className="mt-0.5 h-5 w-5 shrink-0 text-brand-strong"
                            aria-hidden="true"
                        />
                        <div>
                            <h3 className="font-semibold text-ink">
                                Prerequisite: Resource assignment needed
                            </h3>
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Assign qualified drivers, crane operators, and
                                operational assets to prepare this draft for
                                dispatch.
                            </p>
                        </div>
                    </div>
                    <Link
                        href={assignmentWorkspaceUrl(job.id, returnTo)}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-xs font-semibold text-ink shadow-xs hover:bg-brand-strong hover:text-white dark:hover:text-brand-contrast"
                    >
                        Assign resources
                        <ChevronRight
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                        />
                    </Link>
                </div>
            )}

            {/* 2-Column Responsive Operational Layout */}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(19rem,0.8fr)]">
                {/* Left Column: Primary Operational Data */}
                <div className="space-y-5">
                    {/* Dispatch Logistics & Schedule */}
                    <Panel className="p-4">
                        <div className="flex items-center justify-between border-b border-line pb-3">
                            <h3 className="font-semibold text-ink">
                                Dispatch context
                            </h3>
                            <span className="text-xs text-ink-soft">
                                Last updated: {formatDateTime(job.updated_at)}
                            </span>
                        </div>
                        <dl className="mt-3 divide-y divide-line">
                            <DataPair
                                label="Source"
                                value={
                                    job.source ? (
                                        <span className="inline-flex flex-wrap items-center gap-2">
                                            <DispatchSourceBadge
                                                source={job.source}
                                                detailed
                                            />
                                            {job.source.status && (
                                                <span className="text-xs text-ink-soft">
                                                    {job.source.status.label}
                                                </span>
                                            )}
                                        </span>
                                    ) : (
                                        'Direct dispatch'
                                    )
                                }
                            />
                            {job.source?.fulfillment_mode && (
                                <DataPair
                                    label="Fulfillment"
                                    value={humanize(
                                        job.source.fulfillment_mode,
                                    )}
                                />
                            )}
                            <DataPair
                                label="Schedule"
                                value={
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span>
                                            {formatDateTime(
                                                job.scheduled_start,
                                            )}{' '}
                                            –{' '}
                                            {formatDateTime(job.scheduled_end)}
                                        </span>
                                        {scheduleDuration && (
                                            <span className="inline-flex items-center gap-1 rounded bg-brand-soft px-1.5 py-0.5 text-xs font-medium text-brand-strong">
                                                <Clock
                                                    className="h-3 w-3"
                                                    aria-hidden="true"
                                                />
                                                {scheduleDuration}
                                            </span>
                                        )}
                                    </div>
                                }
                            />
                            <DataPair
                                label="Site"
                                value={
                                    <span className="inline-flex items-start gap-2">
                                        <MapPin
                                            className="mt-0.5 h-4 w-4 shrink-0 text-brand-strong"
                                            aria-hidden="true"
                                        />
                                        {job.site}
                                    </span>
                                }
                            />
                            {job.requirements &&
                                job.requirements.length > 0 && (
                                    <DataPair
                                        label="Requirements"
                                        value={
                                            <div className="flex flex-wrap gap-1.5">
                                                {job.requirements.map(
                                                    (req, idx) => (
                                                        <span
                                                            key={idx}
                                                            className="inline-flex items-center rounded-md border border-line bg-surface px-2 py-0.5 text-xs font-medium text-ink"
                                                        >
                                                            {req}
                                                        </span>
                                                    ),
                                                )}
                                            </div>
                                        }
                                    />
                                )}
                        </dl>
                        {job.site_notes?.trim() && (
                            <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-line bg-surface-subtle p-3 text-xs">
                                <ClipboardList
                                    className="mt-0.5 h-4 w-4 shrink-0 text-brand-strong"
                                    aria-hidden="true"
                                />
                                <div>
                                    <p className="font-semibold text-ink">
                                        Site Instructions
                                    </p>
                                    <p className="mt-0.5 leading-relaxed whitespace-pre-line text-ink-soft">
                                        {job.site_notes.trim()}
                                    </p>
                                </div>
                            </div>
                        )}
                    </Panel>

                    {/* Assigned Resources Panel */}
                    <Panel className="overflow-hidden">
                        <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-4 py-3">
                            <div>
                                <h3 className="font-semibold text-ink">
                                    Assigned resources
                                </h3>
                                <p className="mt-0.5 text-xs text-ink-soft">
                                    Current server-backed personnel and assets
                                </p>
                            </div>
                            {assignments.length > 0 && (
                                <Link
                                    href={assignmentWorkspaceUrl(
                                        job.id,
                                        returnTo,
                                    )}
                                    className="inline-flex min-h-7 items-center gap-1 rounded-xs text-xs font-semibold text-brand-link underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
                                >
                                    Manage assignments →
                                </Link>
                            )}
                        </div>
                        {assignments.length === 0 ? (
                            <div className="p-6 text-center">
                                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-surface-subtle text-ink-soft">
                                    <UserRound className="h-5 w-5" />
                                </div>
                                <p className="mt-2 text-sm font-semibold text-ink">
                                    No resources assigned
                                </p>
                                <p className="mt-1 text-xs text-ink-soft">
                                    {conflicts.length > 0
                                        ? 'Use Assign resources above to choose qualified personnel and assets.'
                                        : 'Assignments will appear after the authorized scheduling workflow completes.'}
                                </p>
                                {conflicts.length === 0 && (
                                    <Link
                                        href={assignmentWorkspaceUrl(
                                            job.id,
                                            returnTo,
                                        )}
                                        className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-xs font-medium text-ink shadow-2xs hover:bg-surface-subtle"
                                    >
                                        <Plus className="h-3.5 w-3.5" />
                                        Assign resources
                                    </Link>
                                )}
                            </div>
                        ) : (
                            <ul className="divide-y divide-line">
                                {assignments.map((assignment) => {
                                    const Icon = assignment.icon;

                                    return (
                                        <li
                                            key={assignment.id}
                                            className="flex items-center justify-between gap-3 px-4 py-3"
                                        >
                                            <div className="flex min-w-0 items-center gap-3">
                                                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-ink-soft">
                                                    <Icon
                                                        className="h-4 w-4"
                                                        aria-hidden="true"
                                                    />
                                                </div>
                                                <div className="min-w-0">
                                                    <p className="truncate text-sm font-medium text-ink">
                                                        {assignment.primary}
                                                    </p>
                                                    <p className="mt-0.5 text-xs text-ink-soft">
                                                        {assignment.secondary}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className="inline-flex items-center rounded-full bg-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-success-strong">
                                                Assigned
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </Panel>

                    {/* Source Requirements */}
                    <SourceRequirementsPanel job={job} />
                </div>

                {/* Right Column: AI Advisory & Guidance */}
                <div className="space-y-5">
                    <DispatchGptAdvisory
                        key={job.id}
                        job={job}
                        recommendations={recommendations}
                        capabilities={capabilities}
                    />

                    <div className="flex items-start gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-xs text-ink-soft">
                        <CalendarDays
                            className="mt-0.5 h-4 w-4 shrink-0 text-brand-strong"
                            aria-hidden="true"
                        />
                        <p className="leading-5">
                            Open the assignment workspace to review
                            server-authoritative availability, credentials,
                            maintenance blocks, readiness, and schedule
                            conflicts before confirming resources.
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function DispatchSourceBadge({
    source,
    detailed = false,
    className,
}: {
    source: DispatchSourceViewModel | null | undefined;
    detailed?: boolean;
    className?: string;
}) {
    const isManual =
        source?.type === 'manual' ||
        source?.provenance_indicator === 'manual_intake' ||
        Boolean(source?.manual_intake);

    if (!source || source.type === 'direct' || isManual) {
        return (
            <span
                className={cn(
                    'inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-ink-soft',
                    className,
                )}
                title="Direct operational intake"
            >
                <span className="bg-ink-muted h-1.5 w-1.5 rounded-full" />
                <span>
                    {isManual
                        ? 'Manual source · manual_intake'
                        : 'Direct intake'}
                </span>
            </span>
        );
    }

    const isRental = source.type === 'rental_reservation';

    const tone = isRental
        ? 'border-warning/30 bg-warning-soft text-warning-strong'
        : 'border-brand-strong/30 bg-brand-soft text-brand-strong';

    const label = isRental ? 'Rental' : 'Service';

    return (
        <span
            className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                tone,
                className,
            )}
        >
            <span>{label}</span>
            {detailed && source.reference ? ` · ${source.reference}` : ''}
        </span>
    );
}

export function DispatchListSkeleton() {
    return (
        <div
            className="space-y-px"
            role="status"
            aria-label="Loading dispatch jobs"
        >
            {[1, 2, 3, 4].map((item) => (
                <div key={item} className="border-b border-line px-4 py-4">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="mt-2.5 h-3.5 w-44" />
                    <Skeleton className="mt-2 h-3 w-32" />
                </div>
            ))}
        </div>
    );
}
