import { AlertTriangle, Ban, Clock, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { clockTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    CandidatePageViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { CandidateDay } from './candidate-day';
import {
    CandidateGroup,
    CandidateStateChip,
    EmptyCategories,
    RowTag,
} from './candidate-list';
import { CandidateSearchFailed } from './candidate-search-failed';
import { hourLimitLabel } from './crew-caution';
import { CREW_ROLES } from './crew-need';
import type { CrewRole } from './crew-need';
import { DeclinedThisJobNote } from './declined-crew';
import { ConflictDetails, credentialSummary } from './dispatch-detail-helpers';
import {
    isCredentialExpiringSoon,
    personnelHasCaution,
} from './resource-picker.helpers';
import type { ReviewCandidates } from './use-assignment-draft';
import {
    CANDIDATE_SEARCH_MAX,
    candidateFilterKey,
    useCandidateSearch,
} from './use-candidate-search';
import type { CandidateFilters } from './use-candidate-search';

export function PersonnelCandidates({
    candidates,
    onCandidatesSeen,
    selectedIds,
    canAssign,
    onToggle,
    page,
    onFreshList,
    roleOrder = CREW_ROLES,
    initialRole = null,
}: {
    candidates: PersonnelCandidateViewModel[];
    onCandidatesSeen: (candidates: PersonnelCandidateViewModel[]) => void;
    selectedIds: number[];
    canAssign: boolean;
    onToggle: (candidate: PersonnelCandidateViewModel) => void;
    page?: CandidatePageViewModel<PersonnelCandidateViewModel>;
    /** Set after choices came back: asks for a fresh list once and hands it over. */
    onFreshList?: ReviewCandidates<PersonnelCandidateViewModel>;
    /** The role the job still needs comes first. */
    roleOrder?: readonly CrewRole[];
    /** The one role the job still needs; the list opens filtered to it. */
    initialRole?: CrewRole | null;
}) {
    const [searchQuery, setSearchQuery] = useState('');
    const [showEligibleOnly, setShowEligibleOnly] = useState(false);
    const [typeFilter, setTypeFilter] = useState<
        'all' | PersonnelCandidateViewModel['assignment_type']
    >(initialRole ?? 'all');
    const [currentPage, setCurrentPage] = useState(1);
    const initialLoad = useRef(true);
    const { loading, failed, answeredKey, load, cancel } =
        useCandidateSearch('personnel');

    const groups = roleOrder.map((type) => ({
        type,
        label: type === 'driver' ? 'Drivers' : 'Crane operators',
    }));

    useEffect(() => {
        onCandidatesSeen(candidates);
    }, [candidates, onCandidatesSeen]);

    const eligibleCount = candidates.filter((c) => c.eligible).length;

    const filters = useMemo<CandidateFilters>(
        () => ({
            type: typeFilter,
            search: searchQuery,
            page: currentPage,
            eligibleOnly: showEligibleOnly,
        }),
        [currentPage, searchQuery, showEligibleOnly, typeFilter],
    );
    const search = useCallback(() => load(filters), [filters, load]);
    const needsFreshList = useRef(onFreshList !== undefined);

    useEffect(() => {
        if (
            !onFreshList ||
            !needsFreshList.current ||
            answeredKey !== candidateFilterKey(filters)
        ) {
            return;
        }

        needsFreshList.current = false;
        const isWholeList =
            !filters.search.trim() &&
            !filters.eligibleOnly &&
            page?.pagination.last_page === 1;
        onFreshList(candidates, isWholeList ? filters.type : null);
    }, [answeredKey, candidates, filters, onFreshList, page]);

    useEffect(() => {
        if (initialLoad.current) {
            initialLoad.current = false;

            // The page on hand holds every role.
            if (typeFilter === 'all' && !needsFreshList.current) {
                return;
            }
        }

        const timeout = window.setTimeout(search, 275);

        return () => {
            window.clearTimeout(timeout);
            cancel();
        };
    }, [cancel, search, typeFilter]);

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
                        maxLength={CANDIDATE_SEARCH_MAX}
                        placeholder="Search by name"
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
                        onChange={(e) => {
                            setCurrentPage(1);
                            setShowEligibleOnly(e.target.checked);
                        }}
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
            {failed && (
                <CandidateSearchFailed
                    onRetry={search}
                    retrying={loading}
                    className="border-b border-line px-4 py-2"
                />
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
            <EmptyCategories
                labels={emptyGroups.map((group) => group.label)}
                filtered={searchQuery.trim() !== '' || showEligibleOnly}
            />
            {page?.error && (
                <p
                    className="mx-4 my-2 rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger"
                    role="alert"
                >
                    {page.error}
                </p>
            )}
            {page && !failed && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-2 text-xs text-ink-soft">
                    <p aria-live="polite">
                        {loading
                            ? 'Searching…'
                            : `Showing ${page.pagination.from ?? 0}–${page.pagination.to ?? 0} of ${page.pagination.total} personnel · checked ${clockTime(new Date(page.evaluated_at))}`}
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
    const credentialExpiresSoon = isCredentialExpiringSoon(candidate);
    // The warning line already gives the hours; hours of today say nothing
    // about a job on another day.
    const saysHours =
        candidate.eligible &&
        warnings.some(({ code }) => code.startsWith('hos_'));
    const hoursCount = candidate.hos_applies_to_job !== false;
    const hourLimit = hourLimitLabel(candidate);
    const hasCaution = personnelHasCaution(candidate);
    const rowState = !candidate.eligible
        ? 'blocked'
        : hourLimit
          ? 'danger'
          : hasCaution
            ? 'warning'
            : 'eligible';

    return (
        <li
            data-candidate-state={rowState}
            className={cn(
                'flex min-h-row items-start gap-2.5 px-4 py-2.5 transition-colors max-lg:min-h-row-touch max-sm:flex-wrap',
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
                                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium',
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
                        {!candidate.on_job_now && (
                            <span
                                className={cn(
                                    'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
                                    candidate.availability.value === 'available'
                                        ? 'border-line bg-surface-subtle text-ink'
                                        : 'border-warning/35 bg-warning-soft text-warning-strong',
                                )}
                            >
                                Availability: {candidate.availability.label}
                            </span>
                        )}
                        {hos && !saysHours && (
                            <span
                                className={cn(
                                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums',
                                    hoursCount && hos.dole_limit_reached
                                        ? 'border-danger/30 bg-danger-soft text-danger-strong'
                                        : hoursCount && hos.dole_warning
                                          ? 'border-warning/35 bg-warning-soft text-warning-strong'
                                          : 'border-line bg-surface-subtle text-ink',
                                )}
                            >
                                {hoursCount && hos.dole_limit_reached ? (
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
                                {hoursCount && hos.dole_limit_reached
                                    ? ' · 10 h cap'
                                    : hoursCount && hos.dole_warning
                                      ? ' · 9 h warning'
                                      : ''}
                            </span>
                        )}
                    </div>
                    <CandidateDay candidate={candidate} />
                    <DeclinedThisJobNote
                        declined={candidate.declined_this_job}
                    />
                    {hasCaution && warnings.length > 0 && (
                        <ul className="space-y-0.5 text-xs leading-4">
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
            <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5 max-sm:w-full max-sm:flex-row max-sm:flex-wrap max-sm:pl-7.5">
                <ActiveSosMark workerId={candidate.id} />
                <CandidateStateChip
                    eligible={candidate.eligible}
                    warning={hasCaution}
                    warningNote={hasCaution ? 'Caution' : undefined}
                    hourLimit={hourLimit}
                />
                {selected && <RowTag state="selected" />}
                {candidate.already_assigned && !selected && (
                    <RowTag state="saved" />
                )}
            </div>
        </li>
    );
}
