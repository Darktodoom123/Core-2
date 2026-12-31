import { Search } from 'lucide-react';
import { useEffect } from 'react';
import { clockTime } from '@/lib/formatters';
import type {
    CandidatePageViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { CandidateGroup, EmptyCategories } from './candidate-list';
import { CandidateSearchFailed } from './candidate-search-failed';
import { CREW_ROLES } from './crew-need';
import type { CrewRole } from './crew-need';
import { focusEquipmentSearch } from './focus-targets';
import { KeyboardSkipLink } from './keyboard-skip-link';
import { PersonnelCandidateRow } from './personnel-candidate-row';
import type { ReviewCandidates } from './use-assignment-draft';
import { CANDIDATE_SEARCH_MAX } from './use-candidate-search';
import { useListSearch } from './use-list-search';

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
    pinned = null,
    draftKey,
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
    /** The person "Assign to a job" sent: shown first, whatever the filters. */
    pinned?: PersonnelCandidateViewModel | null;
    /** Keeps the filters while the list is loaded anew. */
    draftKey?: string;
}) {
    const { filters, change, loading, failed, search } = useListSearch({
        resource: 'personnel',
        draftKey,
        initialType: initialRole ?? 'all',
        candidates,
        page,
        onFreshList,
    });
    const {
        type: typeFilter,
        search: searchQuery,
        page: currentPage,
        eligibleOnly: showEligibleOnly,
    } = filters;

    const groups = roleOrder.map((type) => ({
        type,
        label: type === 'driver' ? 'Drivers' : 'Crane operators',
    }));

    useEffect(() => {
        onCandidatesSeen(candidates);
    }, [candidates, onCandidatesSeen]);

    const eligibleCount = candidates.filter((c) => c.eligible).length;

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
    const chosen =
        pinned &&
        (candidates.find(
            // One person can be listed in another role than the one to be saved.
            ({ id, assignment_type }) =>
                id === pinned.id && assignment_type === pinned.assignment_type,
        ) ??
            pinned);
    const listed = candidates.filter(({ id }) => id !== chosen?.id);
    const renderRow = (candidate: PersonnelCandidateViewModel) => {
        const selected = selectedIds.includes(candidate.id);

        return (
            <PersonnelCandidateRow
                key={candidate.id}
                candidate={candidate}
                selected={selected}
                canAssign={canAssign}
                onToggle={onToggle}
                afterControl={
                    selected && (
                        <KeyboardSkipLink
                            text="Go to equipment"
                            after={candidate.name}
                            targetId="equipment-candidates"
                            onFollow={focusEquipmentSearch}
                        />
                    )
                }
            />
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
                        onChange={(e) => change({ search: e.target.value })}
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
                    onChange={(event) => change({ type: event.target.value })}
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
                        onChange={(e) =>
                            change({ eligibleOnly: e.target.checked })
                        }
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
                        onClick={() => change({ type: 'driver' })}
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
                {chosen && (
                    <fieldset className="min-w-0 border-0 p-0">
                        <legend className="sr-only">Person you chose</legend>
                        <p
                            aria-hidden="true"
                            className="border-b border-line bg-surface-subtle/60 px-4 py-2 text-[0.8125rem] font-semibold text-ink"
                        >
                            Person you chose
                        </p>
                        <ul>{renderRow(chosen)}</ul>
                    </fieldset>
                )}
                {visibleGroups
                    .filter((group) => !emptyGroups.includes(group))
                    .map((group) => {
                        const groupCandidates = listed.filter(
                            (candidate) =>
                                candidate.assignment_type === group.type,
                        );

                        // Its only person is already shown above.
                        if (groupCandidates.length === 0) {
                            return null;
                        }

                        return (
                            <CandidateGroup
                                key={group.type}
                                label={group.label}
                                total={groupCandidates.length}
                                candidates={groupCandidates.filter(matches)}
                                emptyText={`No matching ${group.label.toLowerCase()} on this page. Try another filter.`}
                                renderRow={renderRow}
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
                                    change({ page: currentPage - 1 })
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
                                    change({ page: currentPage + 1 })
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
