import { Link, useForm } from '@inertiajs/react';
import { AlertTriangle, ChevronRight, ShieldCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button, EmptyState, Panel } from '@/components/ui';
import { formatDateTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
    assignmentWorkspaceUrl,
    attentionActionLabel,
    conflictFilterForType,
    conflictFilterLabels,
    conflictSeverityLabel,
} from './live-dispatch-helpers';
import type {
    ConflictTypeFilter,
    DerivedConflict,
} from './live-dispatch-helpers';

export function ConflictReviewList({
    conflicts,
    filter,
    returnTo,
    onOpenDispatch,
}: {
    conflicts: DerivedConflict[];
    filter: ConflictTypeFilter;
    returnTo: string;
    onOpenDispatch: (jobId: number) => void;
}) {
    const filtered = useMemo(() => {
        if (filter === 'all') {
            return conflicts;
        }

        return conflicts.filter(
            (conflict) => conflictFilterForType(conflict.type) === filter,
        );
    }, [conflicts, filter]);

    if (filtered.length === 0) {
        return (
            <Panel
                id="conflict-results"
                role="tabpanel"
                aria-labelledby={`conflict-tab-${filter}`}
                className="p-6"
            >
                <EmptyState
                    icon={ShieldCheck}
                    title={
                        filter === 'all'
                            ? 'No operational attention items'
                            : `${conflictFilterLabels[filter]} checks are clear`
                    }
                    message="There are no active items in this queue. New issues will appear here when the workspace detects them."
                />
            </Panel>
        );
    }

    const blockingCount = filtered.filter(
        (conflict) => conflict.severity === 'danger',
    ).length;
    const reviewCount = filtered.filter(
        (conflict) => conflict.severity === 'warning',
    ).length;
    const actionCount = filtered.filter(
        (conflict) => conflict.severity === 'info',
    ).length;

    return (
        <div className="space-y-4">
            <div
                className="flex flex-wrap gap-2"
                aria-label="Attention summary"
            >
                {(
                    [
                        ['Blocking', blockingCount, 'danger'],
                        ['Review', reviewCount, 'warning'],
                        ['Action needed', actionCount, 'info'],
                    ] as const
                )
                    .filter(([, count]) => count > 0)
                    .map(([label, count, tone]) => (
                        <ConflictSummaryCard
                            key={label}
                            label={label}
                            count={count}
                            detail={
                                label === 'Blocking'
                                    ? 'Stops safe dispatch progression'
                                    : label === 'Review'
                                      ? 'Needs an operational decision'
                                      : 'Needs operational follow-up'
                            }
                            tone={tone}
                        />
                    ))}
            </div>

            <Panel
                id="conflict-results"
                role="tabpanel"
                aria-labelledby={`conflict-tab-${filter}`}
                className="overflow-hidden p-0"
            >
                <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line bg-surface-subtle px-4 py-4 md:px-5">
                    <div>
                        <h3 className="text-base font-semibold text-ink">
                            {filtered.length}{' '}
                            {filtered.length === 1 ? 'item' : 'items'} to review
                        </h3>
                        <p className="mt-1 text-xs text-ink-soft">
                            {filter === 'all'
                                ? 'Blocking items are first; then review approvals, responses, and assignment gaps.'
                                : `Showing ${conflictFilterLabels[filter].toLowerCase()} that need attention.`}
                        </p>
                    </div>
                    <span className="rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink-soft">
                        {conflictFilterLabels[filter]}
                    </span>
                </div>

                <div className="divide-y divide-line">
                    {filtered.map((conflict) => {
                        const actionLabel = attentionActionLabel(conflict.type);
                        const opensWorkspace = conflict.type === 'advisory';
                        const actionHref = opensWorkspace
                            ? '/?view=dispatch'
                            : conflict.jobId
                              ? assignmentWorkspaceUrl(conflict.jobId, returnTo)
                              : '/?view=dispatch';

                        return (
                            <article
                                key={conflict.id}
                                data-conflict-row="true"
                                data-attention-severity={conflict.severity}
                                data-attention-scheduled-at={
                                    conflict.scheduledAt ?? ''
                                }
                                data-attention-priority={
                                    conflict.priorityValue ?? ''
                                }
                                data-attention-id={conflict.id}
                                className="p-4 md:p-5"
                            >
                                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                                    <div className="flex min-w-0 items-start gap-3.5">
                                        <div
                                            className={cn(
                                                'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                                                conflict.severity ===
                                                    'danger' &&
                                                    'bg-danger-soft text-danger',
                                                conflict.severity ===
                                                    'warning' &&
                                                    'bg-warning-soft text-warning-strong',
                                                conflict.severity === 'info' &&
                                                    'bg-info-soft text-info-strong',
                                            )}
                                        >
                                            <AlertTriangle
                                                className="h-5 w-5"
                                                aria-hidden="true"
                                            />
                                        </div>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="text-[11px] font-semibold tracking-[0.1em] text-ink-soft uppercase">
                                                    {
                                                        conflictFilterLabels[
                                                            conflictFilterForType(
                                                                conflict.type,
                                                            )
                                                        ]
                                                    }
                                                </span>
                                                <span
                                                    className={cn(
                                                        'rounded-full px-2.5 py-0.5 text-xs font-semibold',
                                                        conflict.severity ===
                                                            'danger' &&
                                                            'bg-danger-soft text-danger',
                                                        conflict.severity ===
                                                            'warning' &&
                                                            'bg-warning-soft text-warning-strong',
                                                        conflict.severity ===
                                                            'info' &&
                                                            'bg-info-soft text-info-strong',
                                                    )}
                                                >
                                                    {conflictSeverityLabel(
                                                        conflict.severity,
                                                    )}
                                                </span>
                                            </div>
                                            <h4 className="mt-1 text-sm font-semibold text-ink">
                                                {conflict.title}
                                            </h4>
                                            <p className="mt-1 text-sm leading-relaxed text-ink-soft">
                                                {conflict.description}
                                            </p>
                                            <p className="mt-2 text-xs font-medium text-ink">
                                                Next action:{' '}
                                                <span className="font-normal text-ink-soft">
                                                    {conflict.actionRequired}
                                                </span>
                                            </p>
                                            <dl className="mt-3 grid gap-x-4 gap-y-1 text-xs text-ink-soft sm:grid-cols-2 xl:grid-cols-4">
                                                {conflict.jobReference && (
                                                    <div>
                                                        <dt className="inline font-semibold text-ink">
                                                            Record:
                                                        </dt>{' '}
                                                        <dd className="inline">
                                                            {
                                                                conflict.jobReference
                                                            }
                                                            {conflict.jobTitle
                                                                ? ` · ${conflict.jobTitle}`
                                                                : ''}
                                                        </dd>
                                                    </div>
                                                )}
                                                {conflict.client && (
                                                    <div>
                                                        <dt className="inline font-semibold text-ink">
                                                            Client:
                                                        </dt>{' '}
                                                        <dd className="inline">
                                                            {conflict.client}
                                                        </dd>
                                                    </div>
                                                )}
                                                {conflict.source && (
                                                    <div>
                                                        <dt className="inline font-semibold text-ink">
                                                            Source:
                                                        </dt>{' '}
                                                        <dd className="inline">
                                                            {conflict.source}
                                                        </dd>
                                                    </div>
                                                )}
                                                {conflict.scheduledAt && (
                                                    <div>
                                                        <dt className="inline font-semibold text-ink">
                                                            Schedule:
                                                        </dt>{' '}
                                                        <dd className="inline">
                                                            {formatDateTime(
                                                                conflict.scheduledAt,
                                                            )}
                                                            {conflict.scheduledEnd
                                                                ? ` – ${formatDateTime(conflict.scheduledEnd)}`
                                                                : ''}
                                                        </dd>
                                                    </div>
                                                )}
                                                {conflict.site && (
                                                    <div>
                                                        <dt className="inline font-semibold text-ink">
                                                            Site:
                                                        </dt>{' '}
                                                        <dd className="inline">
                                                            {conflict.site}
                                                        </dd>
                                                    </div>
                                                )}
                                                {conflict.priority && (
                                                    <div>
                                                        <dt className="inline font-semibold text-ink">
                                                            Priority:
                                                        </dt>{' '}
                                                        <dd className="inline">
                                                            {conflict.priority}
                                                        </dd>
                                                    </div>
                                                )}
                                                {conflict.missingResourceTypes &&
                                                    conflict
                                                        .missingResourceTypes
                                                        .length > 0 && (
                                                        <div>
                                                            <dt className="inline font-semibold text-ink">
                                                                Missing:
                                                            </dt>{' '}
                                                            <dd className="inline">
                                                                {conflict.missingResourceTypes.join(
                                                                    ', ',
                                                                )}
                                                            </dd>
                                                        </div>
                                                    )}
                                                {conflict.assignedResources &&
                                                    conflict.assignedResources
                                                        .length > 0 && (
                                                        <div>
                                                            <dt className="inline font-semibold text-ink">
                                                                Assigned:
                                                            </dt>{' '}
                                                            <dd className="inline">
                                                                {conflict.assignedResources.join(
                                                                    ', ',
                                                                )}
                                                            </dd>
                                                        </div>
                                                    )}
                                                {conflict.freshness && (
                                                    <div>
                                                        <dt className="inline font-semibold text-ink">
                                                            Updated:
                                                        </dt>{' '}
                                                        <dd className="inline">
                                                            {formatDateTime(
                                                                conflict.freshness,
                                                            )}
                                                        </dd>
                                                    </div>
                                                )}
                                            </dl>
                                        </div>
                                    </div>

                                    <div className="flex w-full shrink-0 flex-col gap-2 lg:w-auto lg:items-end">
                                        {conflict.type === 'approval' &&
                                            conflict.approvalId &&
                                            (conflict.canDecide ? (
                                                <ApprovalConflictActions
                                                    approvalId={
                                                        conflict.approvalId
                                                    }
                                                />
                                            ) : (
                                                <p className="w-full rounded-md bg-danger-soft px-3 py-2 text-xs font-medium text-danger lg:max-w-xs">
                                                    {conflict.decisionBlocker}
                                                </p>
                                            ))}

                                        {conflict.jobId && (
                                            <Link
                                                href={actionHref}
                                                onClick={
                                                    opensWorkspace
                                                        ? (event) => {
                                                              event.preventDefault();
                                                              onOpenDispatch(
                                                                  conflict.jobId!,
                                                              );
                                                          }
                                                        : undefined
                                                }
                                                aria-label={`${actionLabel} for ${conflict.jobReference ?? conflict.title}`}
                                                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-brand-strong/40 focus-visible:outline-none lg:w-auto"
                                            >
                                                {actionLabel}
                                                <ChevronRight
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                            </Link>
                                        )}
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>
            </Panel>
        </div>
    );
}

function ConflictSummaryCard({
    label,
    count,
    detail,
    tone,
}: {
    label: string;
    count: number;
    detail: string;
    tone: 'danger' | 'warning' | 'info';
}) {
    return (
        <div className="flex min-w-44 items-start gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
            <span
                className={cn(
                    'mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full',
                    tone === 'danger' && 'bg-danger',
                    tone === 'warning' && 'bg-warning',
                    tone === 'info' && 'bg-info',
                )}
                aria-hidden="true"
            />
            <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                    <span className="text-xl font-semibold tracking-[-0.03em] text-ink">
                        {count}
                    </span>
                    <span className="text-xs font-semibold text-ink">
                        {label}
                    </span>
                </div>
                <p className="mt-0.5 text-[11px] leading-4 text-ink-soft">
                    {detail}
                </p>
            </div>
        </div>
    );
}

function ApprovalConflictActions({ approvalId }: { approvalId: number }) {
    const form = useForm<{
        status: 'approved' | 'rejected';
        reason: string;
        approval?: string;
        version?: string;
        personnel?: string;
        assets?: string;
    }>({
        status: 'approved',
        reason: '',
    });
    const [pendingDecision, setPendingDecision] = useState<
        'approved' | 'rejected' | null
    >(null);
    const reasonId = `conflict-approval-${approvalId}-reason`;
    const errorId = `${reasonId}-error`;
    const approvalError =
        form.errors.approval ??
        form.errors.version ??
        form.errors.personnel ??
        form.errors.assets ??
        null;

    const decide = (status: 'approved' | 'rejected') => {
        form.transform((data) => ({ ...data, status }));
        form.post(`/operations/approval-requests/${approvalId}/decision`, {
            preserveScroll: true,
            onStart: () => setPendingDecision(status),
            onFinish: () => setPendingDecision(null),
        });
    };

    return (
        <div className="w-full rounded-lg border border-line bg-surface-subtle p-3 md:max-w-md md:min-w-80">
            {approvalError && (
                <div
                    className="mb-3 rounded-lg border border-danger bg-danger-soft px-3 py-3 text-xs text-danger"
                    role="alert"
                    aria-live="assertive"
                    aria-atomic="true"
                >
                    {approvalError}
                </div>
            )}
            <label
                htmlFor={reasonId}
                className="text-xs font-semibold text-ink"
            >
                Decision reason
            </label>
            <p className="mt-1 text-xs leading-5 text-ink-soft">
                Required for approval or rejection and recorded in the audit
                history.
            </p>
            <textarea
                id={reasonId}
                value={form.data.reason}
                onChange={(event) => form.setData('reason', event.target.value)}
                rows={3}
                required
                maxLength={2000}
                aria-invalid={form.errors.reason ? 'true' : undefined}
                aria-describedby={form.errors.reason ? errorId : undefined}
                className={cn(
                    'mt-2 w-full resize-y rounded-lg border bg-surface px-3 py-2 text-sm',
                    form.errors.reason ? 'border-danger' : 'border-line-strong',
                )}
            />
            {form.errors.reason && (
                <p
                    id={errorId}
                    className="mt-1 text-xs text-danger"
                    role="alert"
                    aria-live="assertive"
                    aria-atomic="true"
                >
                    {form.errors.reason}
                </p>
            )}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button
                    size="sm"
                    variant="secondary"
                    type="button"
                    disabled={
                        form.processing || form.data.reason.trim().length === 0
                    }
                    onClick={() => decide('rejected')}
                >
                    {form.processing && pendingDecision === 'rejected'
                        ? 'Rejecting…'
                        : 'Reject request'}
                </Button>
                <Button
                    size="sm"
                    variant="primary"
                    type="button"
                    disabled={
                        form.processing || form.data.reason.trim().length === 0
                    }
                    onClick={() => decide('approved')}
                >
                    {form.processing && pendingDecision === 'approved'
                        ? 'Approving…'
                        : 'Approve request'}
                </Button>
            </div>
        </div>
    );
}
