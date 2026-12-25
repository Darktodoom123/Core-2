import {
    AlertTriangle,
    Check,
    CheckCircle2,
    FileText,
    ShieldCheck,
    Truck,
    Users,
} from 'lucide-react';
import { useMemo } from 'react';
import { Panel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { DispatchJobViewModel } from '@/types/workspace';
import { DispatchSourceBadge } from './dispatch-source-badge';

export function SourceRequirementsPanel({
    job,
}: {
    job: DispatchJobViewModel;
}) {
    const source = job.source;
    const isManual =
        !source ||
        source.type === 'direct' ||
        source.type === 'manual' ||
        Boolean(source.manual_intake);
    const isService = source?.type === 'service_request';
    const isRental = source?.type === 'rental_reservation';

    // Manual direct dispatches have no upstream order requirements; provenance is already in the header & context.
    if (isManual) {
        return null;
    }

    return (
        <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle px-4 py-3">
                <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-ink">
                        Source context &amp; requirements
                    </h3>
                    <DispatchSourceBadge source={source} detailed />
                </div>
            </div>

            <div className="space-y-4 p-4">
                {/* 1. SERVICE REQUEST SPECIFICS */}
                {isService && (
                    <div className="grid gap-3 text-xs sm:grid-cols-2">
                        <div className="rounded-lg border border-line bg-surface p-3">
                            <p className="text-[10px] font-semibold text-ink-soft uppercase">
                                Project &amp; Service Type
                            </p>
                            <p className="mt-1 text-sm font-semibold text-ink">
                                {source?.project_name || job.title}
                            </p>
                            <p className="mt-0.5 text-ink-soft">
                                {source?.service_type ||
                                    'General crane & transport service'}
                            </p>
                        </div>
                        <div className="rounded-lg border border-line bg-surface p-3">
                            <p className="text-[10px] font-semibold text-ink-soft uppercase">
                                Site Context &amp; Access
                            </p>
                            <p className="mt-1 font-medium text-ink">
                                {source?.location || job.site}
                            </p>
                            <p className="mt-0.5 text-ink-soft">
                                {job.site_notes ||
                                    'No access restrictions recorded.'}
                            </p>
                        </div>
                    </div>
                )}

                {/* 3. RENTAL RESERVATION SPECIFICS */}
                {isRental && (
                    <div className="space-y-3 text-xs">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="rounded-lg border border-line bg-surface p-3">
                                <p className="text-[10px] font-semibold text-ink-soft uppercase">
                                    Reservation Window
                                </p>
                                <p className="mt-1 font-semibold text-ink">
                                    {source?.start_date || 'Start TBD'} →{' '}
                                    {source?.end_date || 'End TBD'}
                                </p>
                                <p className="mt-0.5 text-ink-soft">
                                    Delivery Fulfillment Mode:{' '}
                                    {humanize(
                                        source?.fulfillment_mode || 'delivery',
                                    )}
                                </p>
                            </div>
                            <div className="rounded-lg border border-line bg-surface p-3">
                                <p className="text-[10px] font-semibold text-ink-soft uppercase">
                                    Operator Assignment Context
                                </p>
                                <p className="mt-1 font-semibold text-ink">
                                    {source?.operator_required !== false
                                        ? 'Dedicated Crane Operator Required'
                                        : 'Bare Rental / Customer Operated'}
                                </p>
                                <p className="mt-0.5 text-ink-soft">
                                    Qualified personnel must be verified before
                                    activation.
                                </p>
                            </div>
                        </div>

                        <div className="rounded-lg border border-warning/30 bg-warning-soft/30 p-3">
                            <p className="text-[10px] font-semibold text-warning-strong uppercase">
                                Rental Condition Requirements
                            </p>
                            <ul className="mt-1.5 list-disc space-y-1 pl-4 text-ink-soft">
                                <li>
                                    Pre-delivery mechanical &amp; safety
                                    inspection passed
                                </li>
                                <li>
                                    Fuel level verified at 100% full before
                                    release
                                </li>
                                <li>
                                    Maintenance &amp; test certificates attached
                                    to job
                                </li>
                            </ul>
                        </div>
                    </div>
                )}

                {/* Technical Requirements Checklist (all sources) */}
                {job.requirements && job.requirements.length > 0 && (
                    <div className="rounded-lg border border-line bg-surface p-3.5">
                        <div className="flex items-center justify-between">
                            <h4 className="text-xs font-semibold text-ink">
                                Technical operational checklist
                            </h4>
                            <span className="text-[11px] font-medium text-ink-soft">
                                {job.requirements.length} item
                                {job.requirements.length === 1 ? '' : 's'}{' '}
                                required
                            </span>
                        </div>
                        <ul className="mt-2 grid gap-1.5 text-xs sm:grid-cols-2">
                            {job.requirements.map((req, index) => (
                                <li
                                    key={index}
                                    className="flex items-center gap-2 rounded-md bg-surface-subtle px-2.5 py-2 text-ink"
                                >
                                    <span
                                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-brand-strong"
                                        aria-hidden="true"
                                    />
                                    <span className="leading-tight">{req}</span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>
        </Panel>
    );
}

export function DispatchLifecycleStepper({
    job,
    hasApprovals,
}: {
    job: DispatchJobViewModel;
    hasApprovals: boolean;
}) {
    const personnelCount = job.personnel_assignments.length;
    const assetCount = job.asset_assignments.length;
    const totalAssigned = personnelCount + assetCount;
    const hasAssignments = totalAssigned > 0;

    const isCancelled = job.status.value === 'cancelled';
    const isCompleted = job.status.value === 'completed';
    const isFieldActive = [
        'dispatched',
        'accepted',
        'en_route',
        'arrived',
        'working',
    ].includes(job.status.value);
    const isPendingApproval = job.status.value === 'pending_approval';
    const isScheduled = job.status.value === 'scheduled';
    const isDraft = job.status.value === 'draft';
    const isPriorityOrEmergency =
        job.priority.value === 'priority' || job.priority.value === 'emergency';

    const approvalNeeded = isPriorityOrEmergency || hasApprovals;

    // Single deterministic active step index (0 to 4)
    const activeStepIndex = useMemo(() => {
        if (isCompleted) {
            return 4;
        }

        if (isFieldActive || isScheduled) {
            return 3;
        }

        if (
            isPendingApproval ||
            (isDraft && hasAssignments && approvalNeeded)
        ) {
            return 2;
        }

        if (isDraft && !hasAssignments) {
            return 1;
        }

        if (isDraft && hasAssignments && !approvalNeeded) {
            return 3;
        }

        return 1;
    }, [
        isCompleted,
        isFieldActive,
        isScheduled,
        isPendingApproval,
        isDraft,
        hasAssignments,
        approvalNeeded,
    ]);

    const assignmentsSub = useMemo(() => {
        if (personnelCount > 0 && assetCount > 0) {
            return `${personnelCount} crew · ${assetCount} asset${assetCount === 1 ? '' : 's'}`;
        }

        if (personnelCount > 0) {
            return `${personnelCount} crew assigned`;
        }

        if (assetCount > 0) {
            return `${assetCount} asset${assetCount === 1 ? '' : 's'} assigned`;
        }

        if (activeStepIndex > 1) {
            return 'Direct dispatch';
        }

        return activeStepIndex === 1
            ? 'Assign crew & equipment'
            : 'Awaiting allocation';
    }, [personnelCount, assetCount, activeStepIndex]);

    const approvalSub = useMemo(() => {
        if (!approvalNeeded) {
            return activeStepIndex > 2
                ? 'Routine · Auto-approved'
                : 'Routine · Standard';
        }

        if (isPendingApproval) {
            return 'Awaiting review';
        }

        if (activeStepIndex > 2) {
            return 'Manager approved';
        }

        return 'Required before dispatch';
    }, [approvalNeeded, isPendingApproval, activeStepIndex]);

    const currentStageLabel = useMemo(() => {
        if (isCompleted) {
            return 'Stage 5 of 5: Completed';
        }

        if (isFieldActive) {
            return `Stage 4 of 5: Live Field Progression (${job.status.label})`;
        }

        if (isScheduled) {
            return 'Stage 4 of 5: Scheduled & Ready';
        }

        if (isPendingApproval) {
            return 'Stage 3 of 5: Pending Manager Approval';
        }

        if (isDraft && hasAssignments && approvalNeeded) {
            return 'Stage 3 of 5: Manager Approval Required';
        }

        if (isDraft && hasAssignments && !approvalNeeded) {
            return 'Stage 4 of 5: Ready for Dispatch';
        }

        return 'Stage 2 of 5: Resource Allocation';
    }, [
        isCompleted,
        isFieldActive,
        isScheduled,
        isPendingApproval,
        isDraft,
        hasAssignments,
        approvalNeeded,
        job.status.label,
    ]);

    if (isCancelled) {
        return (
            <div className="flex items-center gap-2.5 rounded-xl border border-danger/30 bg-danger-soft/40 p-4 text-xs font-medium text-danger-strong shadow-2xs">
                <AlertTriangle className="h-4 w-4 shrink-0 text-danger" />
                <span>
                    This dispatch job has been cancelled. Field execution and
                    assignment lifecycles are terminated.
                </span>
            </div>
        );
    }

    const steps = [
        {
            id: 'scope',
            label: 'Scope & Intake',
            sub: 'Job details defined',
            isDone: true,
            isCurrent: false,
            icon: FileText,
        },
        {
            id: 'assignments',
            label: 'Resource allocation',
            sub: assignmentsSub,
            isDone: activeStepIndex > 1 || totalAssigned > 0,
            isCurrent: activeStepIndex === 1,
            icon: Users,
        },
        {
            id: 'approval',
            label: 'Approval gate',
            sub: approvalSub,
            isDone:
                activeStepIndex > 2 ||
                (!approvalNeeded && (activeStepIndex > 1 || totalAssigned > 0)),
            isCurrent: activeStepIndex === 2,
            icon: ShieldCheck,
        },
        {
            id: 'dispatch',
            label: 'Dispatch & Field',
            sub: isCompleted
                ? 'Field execution finished'
                : isFieldActive
                  ? `Live · ${job.status.label}`
                  : isScheduled
                    ? 'Scheduled · Ready'
                    : activeStepIndex === 3
                      ? 'Ready for dispatch'
                      : 'Pending activation',
            isDone: isCompleted,
            isCurrent: activeStepIndex === 3,
            icon: Truck,
        },
        {
            id: 'completed',
            label: 'Completion',
            sub: isCompleted ? 'Finalized & closed' : 'Pending completion',
            isDone: isCompleted,
            isCurrent: activeStepIndex === 4,
            icon: CheckCircle2,
        },
    ];

    return (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-2xs sm:p-5">
            {/* Header with Title and Current Status */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3.5">
                <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold tracking-wider text-ink-soft uppercase">
                        Lifecycle Progression
                    </span>
                    <span className="text-ink-muted" aria-hidden="true">
                        ·
                    </span>
                    <span className="text-xs font-semibold text-ink">
                        {currentStageLabel}
                    </span>
                </div>
                <CanonicalStatusBadge status={job.status} />
            </div>

            {/* Segmented Linear Progress Visual Track */}
            <div
                className="mt-3.5 hidden grid-cols-5 gap-1.5 sm:grid"
                aria-hidden="true"
            >
                {steps.map((step) => (
                    <div
                        key={`track-${step.id}`}
                        className={cn(
                            'h-1 rounded-full transition-all duration-300',
                            step.isDone && !step.isCurrent
                                ? 'bg-success'
                                : step.isCurrent
                                  ? 'bg-brand'
                                  : 'bg-line',
                        )}
                    />
                ))}
            </div>

            {/* Accessible Interactive Stepper */}
            <nav
                aria-label="Dispatch lifecycle progression"
                className="mt-3.5 sm:mt-3"
            >
                <ol className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                    {steps.map((step, idx) => {
                        const Icon = step.icon;

                        return (
                            <li
                                key={step.id}
                                aria-current={
                                    step.isCurrent ? 'step' : undefined
                                }
                                className={cn(
                                    'relative flex flex-col justify-between rounded-xl border p-3.5 transition-all duration-150',
                                    step.isCurrent
                                        ? 'border-brand-strong/40 bg-brand-soft/30 shadow-xs ring-2 ring-brand-strong/20'
                                        : step.isDone
                                          ? 'border-line bg-surface-subtle/50 text-ink'
                                          : 'border-line/70 bg-surface/50 text-ink-soft',
                                )}
                            >
                                <span className="sr-only">
                                    {step.isDone
                                        ? 'Completed: '
                                        : step.isCurrent
                                          ? 'Current: '
                                          : 'Upcoming: '}
                                    Step {idx + 1} of 5 - {step.label}
                                </span>

                                <div className="flex items-center justify-between gap-2">
                                    <span
                                        className={cn(
                                            'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold transition-transform',
                                            step.isCurrent
                                                ? 'bg-brand text-brand-contrast shadow-2xs'
                                                : step.isDone
                                                  ? 'border border-success/30 bg-success-soft text-success-strong'
                                                  : 'text-ink-muted border border-line bg-surface',
                                        )}
                                        aria-hidden="true"
                                    >
                                        {step.isDone && !step.isCurrent ? (
                                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                                        ) : (
                                            idx + 1
                                        )}
                                    </span>

                                    <div
                                        className={cn(
                                            'flex h-7 w-7 items-center justify-center rounded-lg transition-colors',
                                            step.isCurrent
                                                ? 'bg-brand/15 text-brand-strong'
                                                : step.isDone
                                                  ? 'bg-success-soft/60 text-success-strong'
                                                  : 'text-ink-muted bg-surface-subtle',
                                        )}
                                        aria-hidden="true"
                                    >
                                        <Icon className="h-4 w-4 shrink-0" />
                                    </div>
                                </div>

                                <div className="mt-3 min-w-0">
                                    <p
                                        className={cn(
                                            'truncate text-xs font-semibold',
                                            step.isCurrent
                                                ? 'font-bold text-ink'
                                                : step.isDone
                                                  ? 'text-ink'
                                                  : 'text-ink-soft',
                                        )}
                                    >
                                        {step.label}
                                    </p>
                                    <p
                                        className={cn(
                                            'mt-0.5 truncate text-[11px]',
                                            step.isCurrent
                                                ? 'font-semibold text-brand-strong'
                                                : step.isDone
                                                  ? 'text-ink-soft'
                                                  : 'text-muted',
                                        )}
                                    >
                                        {step.sub}
                                    </p>
                                </div>
                            </li>
                        );
                    })}
                </ol>
            </nav>
        </div>
    );
}
