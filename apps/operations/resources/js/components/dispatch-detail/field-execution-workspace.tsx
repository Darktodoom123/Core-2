import { router } from '@inertiajs/react';
import { AlertTriangle, CalendarDays, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button, DataPair, Panel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatDateTime } from '@/lib/formatters';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    DispatchDetailPageProps,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { CompletionRecordPanel } from './completion-record-panel';
import { CurrentAssignments } from './current-assignments';
import {
    ExecutionActivity,
    ExecutionContext,
    RecordedProgress,
    ReportedDelays,
    SiteEvidence,
} from './field-execution-workspace.parts';
import { RentalCommercialControlBox } from './field-execution-workspace.parts-2';
import { HandoffEvidencePanel } from './field-execution-workspace.parts-3';

export function FieldExecutionWorkspace({
    job,
    execution,
    capabilities,
    personnelCandidates,
    assetCandidates,
    personnelPage,
    assetPage,
    advicePrefill,
}: {
    job: DispatchDetailPageProps['job'];
    execution: NonNullable<DispatchDetailPageProps['execution']>;
    capabilities: DispatchDetailPageProps['capabilities'];
    personnelCandidates: PersonnelCandidateViewModel[];
    assetCandidates: AssetCandidateViewModel[];
    personnelPage?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    assetPage?: CandidatePageViewModel<AssetCandidateViewModel>;
    advicePrefill?: DispatchDetailPageProps['advice_prefill'];
}) {
    const [refreshing, setRefreshing] = useState(false);
    const [refreshError, setRefreshError] = useState(false);
    const assignmentCount =
        job.personnel_assignments.length + job.asset_assignments.length;

    const refresh = () => {
        setRefreshing(true);
        setRefreshError(false);
        router.reload({
            only: [
                'job',
                'execution',
                'capabilities',
                'progression',
                'personnel_candidates',
                'asset_candidates',
            ],
            onError: () => setRefreshError(true),
            onFinish: () => setRefreshing(false),
        });
    };

    return (
        <div className="space-y-5">
            <nav
                aria-label="Execution view sections"
                className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line pb-3 text-sm"
            >
                <a
                    href="#field-execution"
                    className="rounded px-1.5 py-0.5 font-semibold text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    Execution
                </a>
                {(execution.handoff_evidence ||
                    execution.rental_control ||
                    job.source?.type === 'rental_reservation') && (
                    <a
                        href="#handoff-evidence"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Evidence
                    </a>
                )}
                {execution.completion_record && (
                    <a
                        href="#completion-record"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Completion record
                    </a>
                )}
                {execution.delays && execution.delays.length > 0 && (
                    <a
                        href="#reported-delays"
                        className="rounded px-1.5 py-0.5 font-medium text-warning-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Delays ({execution.delays.length})
                    </a>
                )}
                {execution.activity.length > 0 && (
                    <a
                        href="#execution-activity"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Activity
                    </a>
                )}
                {(assignmentCount > 0 || capabilities.reassign_resources) && (
                    <a
                        href="#assignment-summary"
                        className="rounded px-1.5 py-0.5 text-ink-soft underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Resources
                    </a>
                )}
                <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    className="ml-auto"
                    onClick={refresh}
                    disabled={refreshing}
                    aria-busy={refreshing}
                >
                    <RefreshCw
                        className={
                            refreshing ? 'size-3.5 animate-spin' : 'size-3.5'
                        }
                        aria-hidden="true"
                    />
                    {refreshing ? 'Refreshing…' : 'Refresh record'}
                </Button>
            </nav>

            {refreshError && (
                <div
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-warning-strong"
                    role="status"
                >
                    <span>
                        Refresh failed. Showing the last recorded execution
                        snapshot.
                    </span>
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={refresh}
                    >
                        Try again
                    </Button>
                </div>
            )}

            <div
                id="field-execution"
                className="grid scroll-mt-24 gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(19rem,0.85fr)]"
            >
                <div className="min-w-0 space-y-5">
                    <Panel className="overflow-hidden">
                        <div className="border-b border-line px-4 py-4 sm:px-5">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h2 className="text-xl font-semibold text-ink">
                                        Execution overview
                                    </h2>
                                    <p className="mt-1 text-sm text-ink-soft">
                                        Recorded dispatch state and field
                                        evidence for {job.client}.
                                    </p>
                                </div>
                                <CanonicalStatusBadge
                                    status={execution.status}
                                />
                            </div>
                        </div>
                        <dl className="grid gap-0 divide-y divide-line px-4 sm:grid-cols-2 sm:divide-x sm:divide-y-0 sm:px-5">
                            <DataPair
                                label="Schedule"
                                value={
                                    <span className="inline-flex items-start gap-2">
                                        <CalendarDays
                                            className="mt-0.5 size-4 shrink-0 text-ink-soft"
                                            aria-hidden="true"
                                        />
                                        <span>
                                            {formatDateTime(
                                                job.scheduled_start,
                                            )}{' '}
                                            –{' '}
                                            {formatDateTime(job.scheduled_end)}
                                        </span>
                                    </span>
                                }
                            />
                            <DataPair
                                label="Job record updated"
                                value={formatDateTime(execution.updated_at)}
                            />
                            {['completed', 'cancelled'].includes(
                                job.status.value,
                            ) && (
                                <DataPair
                                    label={
                                        job.status.value === 'completed'
                                            ? 'Completed at'
                                            : 'Cancelled at'
                                    }
                                    value={
                                        job.status.value === 'completed'
                                            ? formatDateTime(
                                                  job.completed_at ?? null,
                                                  'Finish time not recorded',
                                              )
                                            : formatDateTime(
                                                  job.cancelled_at ?? null,
                                                  'Cancellation time not recorded',
                                              )
                                    }
                                />
                            )}
                            {job.status.value === 'cancelled' && (
                                <DataPair
                                    label="Cancellation reason"
                                    value={
                                        job.cancellation_reason ||
                                        'Reason not recorded'
                                    }
                                />
                            )}
                        </dl>
                    </Panel>

                    {execution.handoff_evidence ? (
                        <HandoffEvidencePanel
                            evidence={execution.handoff_evidence}
                            rentalControl={execution.rental_control ?? null}
                        />
                    ) : execution.rental_control ||
                      job.source?.type === 'rental_reservation' ? (
                        <Panel
                            id="handoff-evidence"
                            className="scroll-mt-24 overflow-hidden border-line"
                        >
                            <div className="border-b border-line bg-surface-subtle/40 px-4 py-3 sm:px-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="font-semibold text-ink">
                                        Field Delivery &amp; Handover Evidence
                                    </h2>
                                    <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs text-ink-soft">
                                        Awaiting field submission
                                    </span>
                                </div>
                            </div>
                            <div className="space-y-4 p-4 text-xs text-ink-soft sm:p-5">
                                <div>
                                    <p>
                                        Physical handover and customer sign-off
                                        evidence has not yet been submitted by
                                        the assigned operator.
                                    </p>
                                    <p className="mt-1">
                                        Evidence stored on an offline field
                                        device will synchronize and appear here
                                        automatically once connectivity is
                                        restored.
                                    </p>
                                </div>
                                {execution.rental_control && (
                                    <RentalCommercialControlBox
                                        control={execution.rental_control}
                                        evidence={null}
                                    />
                                )}
                            </div>
                        </Panel>
                    ) : null}

                    {execution.issues.length > 0 && (
                        <Panel className="overflow-hidden">
                            <div className="border-b border-line px-4 py-3 sm:px-5">
                                <div className="flex items-center gap-2">
                                    <AlertTriangle
                                        className="size-4 text-warning-strong"
                                        aria-hidden="true"
                                    />
                                    <h2 className="font-semibold">
                                        Execution issues
                                    </h2>
                                </div>
                                <p className="mt-0.5 text-xs text-ink-soft">
                                    Recorded follow-up items associated with
                                    field evidence.
                                </p>
                            </div>
                            <ul className="divide-y divide-line">
                                {execution.issues.map((issue, index) => (
                                    <li
                                        key={`${issue.kind}-${index}`}
                                        className="px-4 py-3 sm:px-5"
                                    >
                                        <p className="text-sm font-semibold text-ink">
                                            {issue.title}
                                        </p>
                                        <p className="mt-1 text-sm leading-6 text-ink-soft">
                                            {issue.detail}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        </Panel>
                    )}

                    <RecordedProgress execution={execution} />
                </div>

                <aside className="min-w-0 space-y-5 lg:row-span-2">
                    <ExecutionContext job={job} />
                    <div id="assignment-summary">
                        <CurrentAssignments
                            job={job}
                            capabilities={capabilities}
                            personnelCandidates={personnelCandidates}
                            assetCandidates={assetCandidates}
                            personnelPage={personnelPage}
                            assetPage={assetPage}
                            advicePrefill={advicePrefill}
                        />
                    </div>
                </aside>

                <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2">
                    <CompletionRecordPanel
                        record={execution.completion_record}
                        finished={execution.status.value === 'completed'}
                        canViewReports={capabilities.view_reports ?? true}
                    />
                    <ReportedDelays delays={execution.delays} />
                    <SiteEvidence execution={execution} />
                    <ExecutionActivity activity={execution.activity} />
                </div>
            </div>
        </div>
    );
}
