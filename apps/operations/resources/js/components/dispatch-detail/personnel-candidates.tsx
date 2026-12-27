import type { CancelToken } from '@inertiajs/core';
import { router } from '@inertiajs/react';
import { AlertTriangle, Ban, Clock, Search } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { clockTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    CandidatePageViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import {
    CandidateGroup,
    CandidateStateChip,
    EmptyCategories,
    RowTag,
} from './candidate-list';
import { ConflictDetails, credentialSummary } from './dispatch-detail-helpers';

export function PersonnelCandidates({
    candidates,
    onCandidatesSeen,
    selectedIds,
    canAssign,
    onToggle,
    page,
}: {
    candidates: PersonnelCandidateViewModel[];
    onCandidatesSeen: (candidates: PersonnelCandidateViewModel[]) => void;
    selectedIds: number[];
    canAssign: boolean;
    onToggle: (candidate: PersonnelCandidateViewModel) => void;
    page?: CandidatePageViewModel<PersonnelCandidateViewModel>;
}) {
    const [searchQuery, setSearchQuery] = useState('');
    const [showEligibleOnly, setShowEligibleOnly] = useState(false);
    const [typeFilter, setTypeFilter] = useState<
        'all' | PersonnelCandidateViewModel['assignment_type']
    >('all');
    const [currentPage, setCurrentPage] = useState(1);
    const initialLoad = useRef(true);
    const candidateVisit = useRef<{
        id: number;
        cancel: CancelToken['cancel'];
    } | null>(null);
    const candidateVisitSequence = useRef(0);

    const cancelCandidateVisit = React.useCallback(() => {
        candidateVisit.current?.cancel();
        candidateVisit.current = null;
    }, []);

    const groups: Array<{
        type: PersonnelCandidateViewModel['assignment_type'];
        label: string;
    }> = [
        { type: 'driver', label: 'Drivers' },
        { type: 'crane_operator', label: 'Crane operators' },
    ];

    useEffect(() => {
        onCandidatesSeen(candidates);
    }, [candidates, onCandidatesSeen]);

    const eligibleCount = candidates.filter((c) => c.eligible).length;

    useEffect(() => {
        if (initialLoad.current) {
            initialLoad.current = false;

            return;
        }

        const timeout = window.setTimeout(() => {
            cancelCandidateVisit();
            const visitId = ++candidateVisitSequence.current;

            router.reload({
                only: ['personnel_candidates'],
                data: {
                    resource: 'personnel',
                    type: typeFilter === 'all' ? undefined : typeFilter,
                    search: searchQuery.trim() || undefined,
                    page: currentPage,
                    per_page: 25,
                    eligible_only: showEligibleOnly,
                },
                preserveUrl: true,
                preserveErrors: true,
                onCancelToken: (cancelToken) => {
                    candidateVisit.current = {
                        id: visitId,
                        cancel: cancelToken.cancel,
                    };
                },
                onFinish: () => {
                    if (candidateVisit.current?.id === visitId) {
                        candidateVisit.current = null;
                    }
                },
            });
        }, 275);

        return () => {
            window.clearTimeout(timeout);
            cancelCandidateVisit();
        };
    }, [
        cancelCandidateVisit,
        currentPage,
        searchQuery,
        showEligibleOnly,
        typeFilter,
    ]);

    const visibleGroups = groups.filter(
        (group) =>
            group.type === typeFilter ||
            (typeFilter === 'all' &&
                (group.type !== 'driver' ||
                    candidates.some((c) => c.assignment_type === 'driver'))),
    );
    const matches = (candidate: PersonnelCandidateViewModel) => {
        if (showEligibleOnly && !candidate.eligible) {
            return false;
        }

        if (!searchQuery.trim()) {
            return true;
        }

        const q = searchQuery.toLowerCase();

        return (
            candidate.name.toLowerCase().includes(q) ||
            candidate.assignment_label.toLowerCase().includes(q) ||
            Boolean(
                candidate.credential.label &&
                candidate.credential.label.toLowerCase().includes(q),
            )
        );
    };
    const emptyGroups = visibleGroups.filter(
        (group) =>
            !candidates.some(
                (candidate) => candidate.assignment_type === group.type,
            ),
    );

    return (
        <div>
            <div
                role="group"
                aria-label="Filter people"
                className="flex min-h-row flex-wrap items-center gap-2 border-b border-line bg-surface-subtle px-4 py-2.5"
            >
                <div className="relative min-w-[12rem] flex-1">
                    <Search
                        className="absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-soft"
                        aria-hidden="true"
                    />
                    <input
                        type="text"
                        placeholder="Search by name or role"
                        value={searchQuery}
                        onChange={(e) => {
                            setCurrentPage(1);
                            setSearchQuery(e.target.value);
                        }}
                        className="min-h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-8 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        aria-label="Search personnel candidates"
                    />
                </div>
                <label className="sr-only" htmlFor="personnel-type-filter">
                    Filter personnel type
                </label>
                <select
                    id="personnel-type-filter"
                    value={typeFilter}
                    onChange={(event) => {
                        setCurrentPage(1);
                        setTypeFilter(event.target.value as typeof typeFilter);
                    }}
                    className="min-h-9 rounded-lg border border-border-control bg-surface px-2.5 text-sm text-ink focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <option value="all">All roles</option>
                    <option value="driver">Drivers</option>
                    <option value="crane_operator">Crane operators</option>
                </select>
                <label className="inline-flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-ink-soft select-none hover:text-ink">
                    <input
                        type="checkbox"
                        checked={showEligibleOnly}
                        onChange={(e) => setShowEligibleOnly(e.target.checked)}
                        className="h-4 w-4 rounded accent-[var(--color-ink)]"
                    />
                    <span>
                        Show eligible only ({eligibleCount}/{candidates.length}{' '}
                        on this page)
                    </span>
                </label>
            </div>

            {typeFilter === 'all' && (
                <p className="border-b border-line px-4 py-2 text-xs text-ink-soft">
                    Need a driver?{' '}
                    <button
                        type="button"
                        className="font-semibold text-ink underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        onClick={() => {
                            setCurrentPage(1);
                            setTypeFilter('driver');
                        }}
                    >
                        Check licensed drivers
                    </button>{' '}
                    to evaluate driver licences for this schedule.
                </p>
            )}
            <div className="divide-y divide-line">
                {visibleGroups
                    .filter((group) => !emptyGroups.includes(group))
                    .map((group) => {
                        const groupCandidates = candidates.filter(
                            (candidate) =>
                                candidate.assignment_type === group.type,
                        );

                        return (
                            <CandidateGroup
                                key={group.type}
                                label={group.label}
                                total={groupCandidates.length}
                                candidates={groupCandidates.filter(matches)}
                                emptyText={`No matching ${group.label.toLowerCase()} on this page. Try another filter.`}
                                renderRow={(candidate) => (
                                    <PersonnelCandidate
                                        key={candidate.id}
                                        candidate={candidate}
                                        selected={selectedIds.includes(
                                            candidate.id,
                                        )}
                                        canAssign={canAssign}
                                        onToggle={onToggle}
                                    />
                                )}
                            />
                        );
                    })}
            </div>
            <EmptyCategories labels={emptyGroups.map((group) => group.label)} />
            {page?.error && (
                <p
                    className="mx-4 my-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
                    role="alert"
                >
                    {page.error}
                </p>
            )}
            {page && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2 text-xs text-ink-soft">
                    <p aria-live="polite">
                        Showing {page.pagination.from ?? 0}–
                        {page.pagination.to ?? 0} of {page.pagination.total}{' '}
                        personnel · checked{' '}
                        {clockTime(new Date(page.evaluated_at))}
                    </p>
                    {page.pagination.last_page > 1 && (
                        <div className="flex gap-2">
                            <button
                                type="button"
                                className="min-h-9 rounded-md border border-line px-3 font-medium disabled:opacity-50"
                                disabled={currentPage <= 1}
                                onClick={() =>
                                    setCurrentPage((current) =>
                                        Math.max(1, current - 1),
                                    )
                                }
                            >
                                Previous
                            </button>
                            <button
                                type="button"
                                className="min-h-9 rounded-md border border-line px-3 font-medium disabled:opacity-50"
                                disabled={
                                    currentPage >= page.pagination.last_page
                                }
                                onClick={() =>
                                    setCurrentPage((current) =>
                                        Math.min(
                                            page.pagination.last_page,
                                            current + 1,
                                        ),
                                    )
                                }
                            >
                                Next
                            </button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export function PersonnelCandidate({
    candidate,
    selected,
    canAssign,
    onToggle,
}: {
    candidate: PersonnelCandidateViewModel;
    selected: boolean;
    canAssign: boolean;
    onToggle: (candidate: PersonnelCandidateViewModel) => void;
}) {
    const detailsId = `personnel-${candidate.id}-details`;
    const inputId = `personnel-${candidate.id}-select`;
    const hos = candidate.hos_summary ?? null;
    const warnings = candidate.warnings ?? [];
    const credentialExpiresSoon =
        candidate.credential.status === 'valid' &&
        Boolean(candidate.credential.expires_soon);
    const hasHosCaution = Boolean(
        hos && (hos.dole_limit_reached || hos.dole_warning),
    );
    const hasCaution =
        candidate.eligible &&
        (warnings.length > 0 || hasHosCaution || credentialExpiresSoon);
    const rowState = candidate.eligible
        ? hasCaution
            ? 'warning'
            : 'eligible'
        : 'blocked';

    return (
        <li
            data-candidate-state={rowState}
            className={cn(
                'flex min-h-row items-start gap-2.5 px-4 py-2.5 transition-colors max-lg:min-h-row-touch',
                selected
                    ? 'bg-row-selected shadow-[inset_0_0_0_1px_var(--color-row-selected-border)]'
                    : 'hover:bg-surface-subtle/60',
            )}
        >
            {canAssign && (
                <span className="flex min-h-6 shrink-0 items-center">
                    <input
                        id={inputId}
                        type="checkbox"
                        checked={selected}
                        disabled={!candidate.eligible}
                        onChange={() => onToggle(candidate)}
                        aria-describedby={detailsId}
                        className="h-5 w-5 cursor-pointer accent-[var(--color-ink)] disabled:cursor-not-allowed"
                    />
                </span>
            )}
            <div className="min-w-0 flex-1">
                <p className="text-sm leading-6">
                    {canAssign ? (
                        <label
                            htmlFor={inputId}
                            className={cn(
                                'cursor-pointer font-semibold',
                                candidate.eligible
                                    ? 'text-ink'
                                    : 'text-ink-soft',
                            )}
                        >
                            {candidate.name}
                            <span className="sr-only">
                                {' '}
                                as {candidate.assignment_label}
                            </span>
                        </label>
                    ) : (
                        <span className="font-semibold text-ink">
                            {candidate.name}
                        </span>
                    )}{' '}
                    <span className="text-xs text-ink-soft">
                        {candidate.assignment_label}
                    </span>
                </p>
                <div
                    id={detailsId}
                    className="mt-1 space-y-1 text-xs leading-5 text-ink-soft"
                >
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span
                            className={cn(
                                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                                credentialExpiresSoon
                                    ? 'border-warning/35 bg-warning-soft text-warning-strong'
                                    : candidate.credential.status === 'valid'
                                      ? 'border-line bg-surface-subtle text-ink'
                                      : candidate.credential.status ===
                                              'not_yet_valid' ||
                                          candidate.credential.status ===
                                              'inactive'
                                        ? 'border-warning/35 bg-warning-soft text-warning-strong'
                                        : candidate.credential.status ===
                                                'expired' ||
                                            candidate.credential.status ===
                                                'missing'
                                          ? 'border-danger/30 bg-danger-soft text-danger-strong'
                                          : 'border-line bg-surface-subtle text-ink-soft',
                            )}
                        >
                            {credentialExpiresSoon ? (
                                <Clock
                                    className="h-3 w-3 shrink-0"
                                    aria-hidden="true"
                                />
                            ) : (
                                <span
                                    aria-hidden="true"
                                    className={cn(
                                        'h-1.5 w-1.5 shrink-0 rounded-full',
                                        candidate.credential.status === 'valid'
                                            ? 'bg-success'
                                            : candidate.credential.status ===
                                                    'not_yet_valid' ||
                                                candidate.credential.status ===
                                                    'inactive'
                                              ? 'bg-warning'
                                              : candidate.credential.status ===
                                                      'expired' ||
                                                  candidate.credential
                                                      .status === 'missing'
                                                ? 'bg-danger'
                                                : 'bg-ink-soft/60',
                                    )}
                                />
                            )}
                            {credentialSummary(candidate)}
                            {credentialExpiresSoon && ' · Expiring soon'}
                        </span>
                        <span
                            className={cn(
                                'inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium',
                                candidate.availability.value === 'available'
                                    ? 'border-line bg-surface-subtle text-ink'
                                    : 'border-warning/35 bg-warning-soft text-warning-strong',
                            )}
                        >
                            Availability: {candidate.availability.label}
                        </span>
                        {hos && (
                            <span
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums',
                                    hos.dole_limit_reached
                                        ? 'border-danger/30 bg-danger-soft text-danger-strong'
                                        : hos.dole_warning
                                          ? 'border-warning/35 bg-warning-soft text-warning-strong'
                                          : 'border-line bg-surface-subtle text-ink',
                                )}
                            >
                                {hos.dole_limit_reached ? (
                                    <Ban
                                        className="h-3 w-3 shrink-0"
                                        aria-hidden="true"
                                    />
                                ) : (
                                    <Clock
                                        className="h-3 w-3 shrink-0"
                                        aria-hidden="true"
                                    />
                                )}
                                {hos.hours_elapsed.toFixed(1)} /{' '}
                                {hos.limit_cap_hours} h today
                                {hos.dole_limit_reached
                                    ? ' · 10 h cap'
                                    : hos.dole_warning
                                      ? ' · 9 h warning'
                                      : ''}
                            </span>
                        )}
                    </div>
                    {hasCaution && warnings.length > 0 && (
                        <ul className="space-y-0.5 text-[11px] leading-4">
                            {warnings.map((warning) => (
                                <li
                                    key={warning.code}
                                    className={cn(
                                        'inline-flex items-center gap-1 font-medium',
                                        warning.severity === 'danger'
                                            ? 'text-danger-strong'
                                            : 'text-warning-strong',
                                    )}
                                >
                                    <AlertTriangle
                                        className="h-3 w-3 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <span>{warning.message}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    {!candidate.eligible && (
                        <ConflictDetails
                            reasons={candidate.reasons}
                            conflicts={candidate.schedule_conflicts}
                        />
                    )}
                </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
                <ActiveSosMark workerId={candidate.id} />
                <CandidateStateChip
                    eligible={candidate.eligible}
                    warning={hasCaution}
                    warningNote={hasCaution ? 'Caution' : undefined}
                />
                {selected && <RowTag state="selected" />}
                {candidate.already_assigned && !selected && (
                    <RowTag state="saved" />
                )}
            </div>
        </li>
    );
}
