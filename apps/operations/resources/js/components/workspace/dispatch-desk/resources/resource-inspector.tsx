import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowUpRight,
    Check,
    CheckCircle2,
    Clock3,
    Info,
    ShieldCheck,
    Users,
    X,
} from 'lucide-react';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { Button, buttonVariants, StatusBadge } from '@/components/ui';
import { formatWorkWindow } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { formatDeskDate } from '../dispatch-desk-helpers';
import {
    credentialStatusLabel,
    credentialTone,
    formatExpiryDate,
    assignableLine,
    formatQualificationLine,
    hosTone,
    isStaleHosShift,
    operatorBlockerLabel,
} from './dispatch-resources-helpers';
import type { DispatchResourcesFullPageState } from './use-dispatch-resources-full-page';

export function ResourceInspector({
    state,
}: {
    state: DispatchResourcesFullPageState;
}) {
    const {
        returnTo,
        kind,
        setInspectorDismissed,
        setOpenFullOperator,
        date,
        selectedRow,
        firstOpenDraft,
        selectedGroup,
        selectedCreds,
        selectedValidCredCount,
        selectedHos,
    } = state;

    return (
        <>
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
                                    <ActiveSosMark workerId={selectedRow.id} />
                                )}
                                {kind === 'people' && (
                                    <span className="text-ink-soft tabular-nums">
                                        #EMP-{selectedRow.id}
                                    </span>
                                )}
                                {selectedGroup === 'blocked' ? (
                                    <span className="inline-flex items-center rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger-strong">
                                        {operatorBlockerLabel(selectedRow)}
                                    </span>
                                ) : selectedGroup === 'leave' ? (
                                    <span className="inline-flex items-center rounded-full bg-pill-neutral px-2 py-0.5 text-xs font-semibold text-ink-soft">
                                        {selectedRow.status}
                                    </span>
                                ) : selectedRow.unrecorded ? (
                                    <StatusBadge status="unknown" />
                                ) : selectedGroup === 'check' ? (
                                    <span className="text-ink-soft">
                                        {selectedRow.status}
                                    </span>
                                ) : (
                                    <span className="text-success-strong">
                                        Ready to assign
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
                                        variant:
                                            selectedGroup === 'blocked' ||
                                            selectedGroup === 'leave'
                                                ? 'secondary'
                                                : 'primary',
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
                                    onClick={() => setOpenFullOperator(true)}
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
                                        {selectedRow.user.readiness.state ===
                                        'blocked' ? (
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
                                                Qualifications &amp; licences (
                                                {selectedValidCredCount} valid)
                                            </p>
                                            <p className="text-ink-soft">
                                                {
                                                    formatQualificationLine(
                                                        selectedRow.user,
                                                    ).text
                                                }
                                            </p>
                                            <p className="text-ink-soft">
                                                {assignableLine(
                                                    selectedRow.user.readiness,
                                                )}
                                            </p>
                                        </div>
                                    </li>
                                    <li className="flex items-start gap-2">
                                        {selectedRow.user
                                            .availability_status !==
                                        'available' ? (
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
                                        selectedHos?.dole_limit_reached ||
                                        selectedHos?.dole_warning ? (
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
                                                {selectedRow.commitments.length}{' '}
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
                                            {isStaleHosShift(selectedHos)
                                                ? '>24 h (unclosed)'
                                                : `${selectedHos.hours_elapsed} / ${selectedHos.limit_cap_hours} h`}
                                        </span>
                                    )}
                                </div>
                                {selectedHos ? (
                                    <>
                                        <meter
                                            min={0}
                                            max={selectedHos.limit_cap_hours}
                                            low={
                                                selectedHos.limit_warning_hours
                                            }
                                            high={selectedHos.limit_cap_hours}
                                            optimum={0}
                                            value={Math.min(
                                                selectedHos.hours_elapsed,
                                                selectedHos.limit_cap_hours,
                                            )}
                                            aria-label={
                                                isStaleHosShift(selectedHos)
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
                                                    hosTone(selectedHos).bar,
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
                                            {selectedHos.current_duty_status} ·{' '}
                                            {hosTone(selectedHos).label} ·{' '}
                                            {selectedHos.limit_warning_hours} h
                                            warning,{' '}
                                            {selectedHos.limit_cap_hours} h
                                            daily cap
                                        </p>
                                    </>
                                ) : (
                                    <p className="text-xs text-ink-soft">
                                        No active shift recorded right now. 9 h
                                        warning, 10 h daily cap.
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
                                        {selectedCreds.map((cred, index) => (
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
                                        {selectedRow.user.has_credentials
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
                                        credential edits stay in Administration.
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
                                    Cleared for dispatch — no open maintenance,
                                    inspection, or permit blocks.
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
        </>
    );
}
