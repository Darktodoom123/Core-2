import {
    AlertTriangle,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    Info,
    ShieldCheck,
} from 'lucide-react';
import React, { useContext } from 'react';
import { ActiveSosContext, ActiveSosMark } from '@/components/sos/active-sos';
import { Button, Skeleton } from '@/components/ui';
import { formatDateTime, humanize } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { CandidateDay } from './candidate-day';
import { CandidateStateChip } from './candidate-list';
import { hourLimitLabel, pickedDangers } from './crew-caution';
import { DeclinedThisJobNote, declineSentence } from './declined-crew';
import { credentialSummary, ResourceIcon } from './dispatch-detail-helpers';
import {
    candidateLabel,
    getInitials,
    isCredentialExpiringSoon,
    personnelHasCaution,
    titleCase,
} from './resource-picker.helpers';
import type { Candidate, ReassignmentTarget } from './resource-picker.helpers';

export function CandidateSkeleton() {
    return (
        <div
            className="space-y-2"
            role="status"
            aria-label="Loading candidates"
        >
            {[1, 2, 3].map((item) => (
                <div
                    key={item}
                    className="flex min-h-24 gap-3 rounded-xl border border-line bg-surface p-3"
                >
                    <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <Skeleton className="h-4 w-2/5" />
                        <Skeleton className="h-3 w-3/5" />
                        <Skeleton className="h-3 w-4/5" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function CandidatePagination({
    page,
    loading,
    currentPage,
    onPrevious,
    onNext,
}: {
    page: CandidatePageViewModel<unknown>;
    loading: boolean;
    currentPage: number;
    onPrevious: () => void;
    onNext: () => void;
}) {
    return (
        <div className="mt-3 flex flex-none flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-soft">
            <p aria-live="polite">
                Showing {page.pagination.from ?? 0}–{page.pagination.to ?? 0} of{' '}
                {page.pagination.total} · evaluated{' '}
                {new Date(page.evaluated_at).toLocaleTimeString()}
            </p>
            <div className="flex gap-2">
                <Button
                    type="button"
                    size="sm"
                    variant="quiet"
                    disabled={loading || currentPage <= 1}
                    onClick={onPrevious}
                >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="quiet"
                    disabled={
                        loading || currentPage >= page.pagination.last_page
                    }
                    onClick={onNext}
                >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
            </div>
        </div>
    );
}

function CandidateRowShell({
    children,
    selected,
    assigned,
    eligible,
    selectable,
    onToggle,
    detailsId,
}: {
    children: React.ReactNode;
    selected: boolean;
    assigned: boolean;
    eligible: boolean;
    selectable: boolean;
    onToggle: () => void;
    detailsId: string;
}) {
    const canToggle = selectable && eligible && !assigned;

    return (
        <li
            className={cn(
                // Holds the row's hidden text and radio, so focusing them never scrolls the dialog.
                'relative p-3 transition-colors sm:p-3.5',
                selected &&
                    'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]',
                !eligible && 'bg-danger-soft/20',
                assigned && 'bg-surface-subtle/70',
            )}
            onClick={(event) => {
                if (!canToggle) {
                    return;
                }

                const target = event.target as HTMLElement;

                if (
                    target.closest(
                        'input, label, button, a, summary, select, textarea',
                    )
                ) {
                    return;
                }

                onToggle();
            }}
        >
            <div className="flex min-h-16 items-start gap-2.5">{children}</div>
            <p id={detailsId} className="sr-only">
                {assigned
                    ? 'Already assigned to this dispatch.'
                    : !eligible
                      ? 'Unavailable for this dispatch.'
                      : selected
                        ? 'Selected.'
                        : 'Available to select.'}
            </p>
        </li>
    );
}

function ChoiceControl({
    id,
    selected,
    disabled,
    replacement,
    label,
    describedBy,
    onChange,
}: {
    id: string;
    selected: boolean;
    disabled: boolean;
    replacement: boolean;
    label: string;
    describedBy: string;
    onChange: () => void;
}) {
    return (
        <label
            htmlFor={id}
            className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-start justify-center pt-1"
            onClick={(event) => event.stopPropagation()}
        >
            <input
                id={id}
                type={replacement ? 'radio' : 'checkbox'}
                name={replacement ? 'resource-replacement' : undefined}
                checked={selected}
                disabled={disabled}
                onChange={onChange}
                className="h-5 w-5 accent-[var(--color-ink)] disabled:cursor-not-allowed"
                aria-label={label}
                aria-describedby={describedBy}
            />
        </label>
    );
}

/** The same states, in the same words, as the assign list. */
function CandidateStatus({
    candidate,
    assigned,
}: {
    candidate: Candidate;
    assigned: boolean;
}) {
    if (assigned) {
        return (
            <span className="text-xs font-semibold text-ink-soft">
                Assigned
            </span>
        );
    }

    if ('code' in candidate) {
        const notReady = (candidate.activation_constraints?.length ?? 0) > 0;

        return (
            <CandidateStateChip
                eligible={candidate.eligible}
                warning={notReady}
                warningNote="Can't be dispatched yet"
            />
        );
    }

    const caution = personnelHasCaution(candidate);

    return (
        <CandidateStateChip
            eligible={candidate.eligible}
            warning={caution}
            warningNote={caution ? 'Caution' : undefined}
            hourLimit={hourLimitLabel(candidate)}
        />
    );
}

/** The server's cautions about someone who can still be chosen. */
function CandidateWarnings({
    candidate,
}: {
    candidate: PersonnelCandidateViewModel;
}) {
    if (!candidate.eligible || !candidate.warnings?.length) {
        return null;
    }

    return (
        <ul className="mt-1 space-y-0.5">
            {candidate.warnings.map(({ code, severity, message }) => (
                <li
                    key={code}
                    className={cn(
                        'text-xs leading-5 font-medium break-words',
                        severity === 'danger'
                            ? 'text-danger-strong'
                            : 'text-warning-strong',
                    )}
                >
                    {message}
                </li>
            ))}
        </ul>
    );
}

export function PersonnelPickerRow({
    candidate,
    selected,
    selectable,
    assigned,
    replacement,
    replacementSelected,
    onToggle,
}: {
    candidate: PersonnelCandidateViewModel;
    selected: boolean;
    selectable: boolean;
    assigned: boolean;
    replacement: boolean;
    replacementSelected: boolean;
    onToggle: () => void;
}) {
    const detailsId = `picker-personnel-${candidate.id}-details`;
    const inputId = `picker-personnel-${candidate.id}`;
    const chosen = replacement ? replacementSelected : selected;
    const alreadyAssigned = assigned || candidate.already_assigned;
    const disabled = !selectable || alreadyAssigned || !candidate.eligible;
    const cautions = pickedDangers([candidate], useContext(ActiveSosContext));

    return (
        <CandidateRowShell
            selected={chosen}
            assigned={alreadyAssigned}
            eligible={candidate.eligible}
            selectable={selectable}
            onToggle={onToggle}
            detailsId={detailsId}
        >
            <ChoiceControl
                id={inputId}
                selected={chosen}
                disabled={disabled}
                replacement={replacement}
                label={`${chosen ? 'Deselect' : 'Select'} ${candidate.name} as ${candidate.assignment_label}`}
                describedBy={detailsId}
                onChange={onToggle}
            />
            <div className="flex min-w-0 flex-1 gap-3">
                <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface-subtle text-xs font-bold text-ink"
                    aria-hidden="true"
                >
                    {getInitials(candidate.name)}
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0">
                            <p className="font-semibold break-words text-ink">
                                {candidate.name}
                            </p>
                            <p className="mt-0.5 text-xs break-words text-ink-soft">
                                {candidate.assignment_label}
                                {!candidate.on_job_now &&
                                    ` · ${candidate.availability.label}`}
                            </p>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                            <ActiveSosMark workerId={candidate.id} />
                            <CandidateStatus
                                candidate={candidate}
                                assigned={alreadyAssigned}
                            />
                        </div>
                    </div>
                    <CandidateWarnings candidate={candidate} />
                    {candidate.eligible &&
                        isCredentialExpiringSoon(candidate) && (
                            <p className="mt-1 text-xs leading-5 font-medium break-words text-warning-strong">
                                {credentialSummary(candidate)} · Expiring soon
                            </p>
                        )}
                    <CandidateDay candidate={candidate} />
                    <DeclinedThisJobNote
                        declined={candidate.declined_this_job}
                    />
                    {candidate.reasons[0] && (
                        <p className="mt-1 text-xs leading-5 font-medium break-words text-danger">
                            {candidate.reasons[0]}
                        </p>
                    )}
                    <CandidateDetails>
                        <p>Account: {candidate.account_status.label}</p>
                        <p>{credentialSummary(candidate)}</p>
                        {cautions.map((line) => (
                            <p
                                key={line}
                                className="flex items-start gap-1.5 font-medium text-danger-strong"
                            >
                                <AlertTriangle
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                {line}
                            </p>
                        ))}
                        {candidate.reasons.length > 0 ? (
                            <ul className="space-y-1 text-danger">
                                {candidate.reasons.map((reason) => (
                                    <li key={reason}>{reason}</li>
                                ))}
                            </ul>
                        ) : candidate.schedule_conflicts.length === 0 ? (
                            <p
                                className={cn(
                                    'flex items-start gap-1.5 font-medium',
                                    // Green would read as all clear beside a caution.
                                    cautions.length === 0 &&
                                        'text-success-strong',
                                )}
                            >
                                <ShieldCheck
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                No blocking conflict at this schedule.
                            </p>
                        ) : null}
                        <ScheduleConflicts
                            candidateId={candidate.id}
                            conflicts={candidate.schedule_conflicts}
                        />
                    </CandidateDetails>
                </div>
            </div>
        </CandidateRowShell>
    );
}

export function AssetPickerRow({
    candidate,
    selected,
    selectable,
    assigned,
    replacement,
    replacementSelected,
    onToggle,
}: {
    candidate: AssetCandidateViewModel;
    selected: boolean;
    selectable: boolean;
    assigned: boolean;
    replacement: boolean;
    replacementSelected: boolean;
    onToggle: () => void;
}) {
    const detailsId = `picker-asset-${candidate.id}-details`;
    const inputId = `picker-asset-${candidate.id}`;
    const chosen = replacement ? replacementSelected : selected;
    const alreadyAssigned = assigned || candidate.already_assigned;
    const disabled = !selectable || alreadyAssigned || !candidate.eligible;
    const constraints = candidate.activation_constraints ?? [];
    const blockingReason =
        candidate.reasons[0] ??
        (candidate.blocking_maintenance_count > 0
            ? `${candidate.blocking_maintenance_count} blocking maintenance item${candidate.blocking_maintenance_count === 1 ? '' : 's'}.`
            : null);

    return (
        <CandidateRowShell
            selected={chosen}
            assigned={alreadyAssigned}
            eligible={candidate.eligible}
            selectable={selectable}
            onToggle={onToggle}
            detailsId={detailsId}
        >
            <ChoiceControl
                id={inputId}
                selected={chosen}
                disabled={disabled}
                replacement={replacement}
                label={`${chosen ? 'Deselect' : 'Select'} ${candidate.code} ${candidate.name}`}
                describedBy={detailsId}
                onChange={onToggle}
            />
            <div className="flex min-w-0 flex-1 gap-3">
                <ResourceIcon icon="asset" />
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0">
                            <p className="font-semibold break-words text-ink">
                                {candidate.code} · {candidate.name}
                            </p>
                            <p className="mt-0.5 text-xs break-words text-ink-soft">
                                {candidate.assignment_label}
                                {/* "Available" beside "can't go out yet" contradicts itself. */}
                                {constraints.length === 0 &&
                                    ` · ${candidate.readiness.label}`}
                            </p>
                            {(candidate.subtype || candidate.capacity) && (
                                <p className="mt-0.5 text-xs break-words text-ink-soft">
                                    {[
                                        candidate.subtype,
                                        candidate.capacity &&
                                            `${candidate.capacity} capacity`,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                            <ActiveSosMark assetId={candidate.id} />
                            <CandidateStatus
                                candidate={candidate}
                                assigned={alreadyAssigned}
                            />
                        </div>
                    </div>
                    {constraints.map((constraint) => (
                        <p
                            key={constraint}
                            className="mt-1 text-xs leading-5 font-medium break-words text-warning-strong"
                        >
                            Before activation: {constraint}
                        </p>
                    ))}
                    {blockingReason && (
                        <p className="mt-1 text-xs leading-5 font-medium break-words text-danger">
                            {blockingReason}
                        </p>
                    )}
                    <CandidateDetails>
                        {candidate.blocking_maintenance_count > 0 && (
                            <p>
                                {candidate.blocking_maintenance_count} blocking
                                maintenance item
                                {candidate.blocking_maintenance_count === 1
                                    ? ''
                                    : 's'}
                                .
                            </p>
                        )}
                        {candidate.reasons.length > 0 ? (
                            <ul className="space-y-1 text-danger">
                                {candidate.reasons.map((reason) => (
                                    <li key={reason}>{reason}</li>
                                ))}
                            </ul>
                        ) : candidate.blocking_maintenance_count === 0 &&
                          candidate.schedule_conflicts.length === 0 ? (
                            <p className="flex items-start gap-1.5 font-medium text-success-strong">
                                <ShieldCheck
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                No additional blocking evidence.
                            </p>
                        ) : null}
                        <ScheduleConflicts
                            candidateId={candidate.id}
                            conflicts={candidate.schedule_conflicts}
                        />
                    </CandidateDetails>
                </div>
            </div>
        </CandidateRowShell>
    );
}

function CandidateDetails({ children }: { children: React.ReactNode }) {
    return (
        <details
            className="group mt-1"
            onClick={(event) => event.stopPropagation()}
        >
            <summary className="flex min-h-8 w-fit cursor-pointer list-none items-center gap-1 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden">
                <ChevronDown
                    className="h-3.5 w-3.5 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                />
                Details
            </summary>
            <div className="mt-1 space-y-2 rounded-lg border border-line bg-surface-subtle/60 p-3 text-xs leading-5 text-ink-soft">
                {children}
            </div>
        </details>
    );
}

function ScheduleConflicts({
    candidateId,
    conflicts,
}: {
    candidateId: number;
    conflicts: PersonnelCandidateViewModel['schedule_conflicts'];
}) {
    if (conflicts.length === 0) {
        return null;
    }

    return (
        <ul className="space-y-1 border-t border-line pt-2 text-danger">
            {conflicts.map((conflict) => (
                <li key={`${candidateId}-${conflict.id}`}>
                    {conflict.reference}:{' '}
                    {formatDateTime(conflict.scheduled_start)} –{' '}
                    {formatDateTime(conflict.scheduled_end)}
                </li>
            ))}
        </ul>
    );
}

export function ReviewAside({
    notice,
    target,
    replacementCandidate,
    reason,
    onReasonChange,
}: {
    /** What the crew is told, and when. */
    notice: string;
    target?: ReassignmentTarget;
    replacementCandidate: Candidate | null;
    reason: string;
    onReasonChange?: (reason: string) => void;
}) {
    const content = (
        <ReplacementReview
            notice={notice}
            target={target}
            candidate={replacementCandidate}
            reason={reason}
            onReasonChange={onReasonChange}
        />
    );

    return (
        <aside className="min-h-0 min-w-0 max-md:flex-none">
            <div className="hidden h-full min-h-0 overflow-y-auto border-l border-line pr-1 pl-5 lg:block">
                <h3 className="text-xs font-semibold text-ink-soft">
                    Replacement
                </h3>
                {content}
            </div>
            <details className="overflow-hidden rounded-xl border border-line bg-surface-subtle/40 lg:hidden">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring [&::-webkit-details-marker]:hidden">
                    <span>Review replacement</span>
                    <ChevronDown
                        className="h-4 w-4 shrink-0 text-ink-soft"
                        aria-hidden="true"
                    />
                </summary>
                <div className="border-t border-line p-4">{content}</div>
            </details>
        </aside>
    );
}

function ReplacementReview({
    notice,
    target,
    candidate,
    reason,
    onReasonChange,
}: {
    notice: string;
    target?: ReassignmentTarget;
    candidate: Candidate | null;
    reason: string;
    onReasonChange?: (reason: string) => void;
}) {
    return (
        <div className="mt-4 space-y-4">
            <div>
                <p className="text-xs font-semibold text-ink-soft">
                    {target?.declined
                        ? 'Declined this job'
                        : 'Current assignment'}
                </p>
                <p className="mt-1 text-sm font-semibold break-words text-ink">
                    {target?.name ?? 'Current resource'}
                </p>
                <p className="mt-0.5 text-xs text-ink-soft">
                    {titleCase(humanize(target?.type ?? 'resource'))}
                </p>
                {target?.declined && (
                    <p className="mt-1 text-xs leading-5 break-words text-warning-strong">
                        {declineSentence({
                            name: target.name,
                            ...target.declined,
                        })}
                    </p>
                )}
            </div>
            <div className="flex items-center gap-2 border-t border-line pt-3 text-xs font-medium text-ink-soft">
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
                <span>will be replaced by</span>
            </div>
            <div className="border-t border-line pt-3">
                <p className="text-xs font-semibold text-ink-soft">
                    Chosen replacement
                </p>
                {candidate ? (
                    <div className="mt-2 rounded-lg border border-line-strong bg-surface-subtle p-2.5">
                        <p className="text-xs font-semibold break-words text-ink">
                            {candidateLabel(candidate)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                            <span className="text-xs text-ink-soft">
                                {candidate.assignment_label}
                            </span>
                            <CandidateStatus
                                candidate={candidate}
                                assigned={false}
                            />
                        </div>
                        {'warnings' in candidate && (
                            <CandidateWarnings candidate={candidate} />
                        )}
                    </div>
                ) : (
                    <p className="mt-1 text-xs text-ink-soft">
                        Choose a resource from the list.
                    </p>
                )}
            </div>
            {onReasonChange && (
                <div className="border-t border-line pt-3">
                    <label
                        htmlFor="reassignment-reason"
                        className="flex items-baseline justify-between gap-2 text-xs font-semibold text-ink"
                    >
                        <span>Reassignment reason / notes</span>
                        <span className="font-normal text-ink-soft">
                            Optional
                        </span>
                    </label>
                    <textarea
                        id="reassignment-reason"
                        rows={3}
                        value={reason}
                        onChange={(event) => onReasonChange(event.target.value)}
                        placeholder="Add context for the reassignment…"
                        className="focus-visible:border-border-focus mt-2 block w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    />
                </div>
            )}
            <div className="flex items-start gap-2 rounded-xl border border-info/30 bg-info-soft px-3 py-2.5 text-xs leading-5 text-ink">
                <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-info"
                    aria-hidden="true"
                />
                <span>{notice}</span>
            </div>
            <p className="border-t border-line pt-3 text-xs leading-5 text-ink-soft">
                {target?.declined
                    ? 'Their assignment is already closed. The replacement is added when you confirm.'
                    : 'The current assignment stays in place until you confirm the replacement.'}
            </p>
        </div>
    );
}
