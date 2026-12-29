import { Link } from '@inertiajs/react';
import { Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveSosMark } from '@/components/sos/active-sos';
import { clockTime } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type {
    AssetCandidateViewModel,
    CandidatePageViewModel,
} from '@/types/workspace';
import {
    CandidateGroup,
    CandidateStateChip,
    EmptyCategories,
    RowTag,
} from './candidate-list';
import { CandidateSearchFailed } from './candidate-search-failed';
import { ASSET_KINDS } from './crew-need';
import type { AssetKind } from './crew-need';
import { ConflictDetails } from './dispatch-detail-helpers';
import type { ReviewCandidates } from './use-assignment-draft';
import {
    CANDIDATE_SEARCH_MAX,
    candidateFilterKey,
    useCandidateSearch,
} from './use-candidate-search';
import type { CandidateFilters } from './use-candidate-search';

const KIND_LABELS: Record<AssetKind, string> = {
    truck: 'Trucks',
    vehicle: 'Vehicles',
    crane: 'Cranes',
    mobile_crane: 'Mobile cranes',
    tower_crane: 'Tower cranes',
    equipment: 'Equipment',
};

export function AssetCandidates({
    candidates,
    onCandidatesSeen,
    selectedIds,
    canAssign,
    onToggle,
    assetCatalogAccess,
    page,
    onFreshList,
    kindOrder = ASSET_KINDS,
    initialKind = null,
}: {
    candidates: AssetCandidateViewModel[];
    onCandidatesSeen: (candidates: AssetCandidateViewModel[]) => void;
    selectedIds: number[];
    canAssign: boolean;
    onToggle: (candidate: AssetCandidateViewModel) => void;
    assetCatalogAccess: {
        fleet: boolean;
        equipment: boolean;
    };
    page?: CandidatePageViewModel<AssetCandidateViewModel>;
    /** Set after choices came back: asks for a fresh list once and hands it over. */
    onFreshList?: ReviewCandidates<AssetCandidateViewModel>;
    /** The kinds the job still needs come first. */
    kindOrder?: readonly AssetKind[];
    /** The one kind the job still needs; the list opens filtered to it. */
    initialKind?: AssetKind | null;
}) {
    const [searchQuery, setSearchQuery] = useState('');
    const [showEligibleOnly, setShowEligibleOnly] = useState(false);
    const [typeFilter, setTypeFilter] = useState<
        'all' | AssetCandidateViewModel['assignment_type']
    >(initialKind ?? 'all');
    const [currentPage, setCurrentPage] = useState(1);
    const initialLoad = useRef(true);
    const { loading, failed, answeredKey, load, cancel } =
        useCandidateSearch('assets');

    const groups = kindOrder.map((type) => ({
        type,
        label: KIND_LABELS[type],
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

            // The page on hand holds every kind.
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
            typeFilter === 'all' ||
            group.type === typeFilter ||
            (typeFilter === 'crane' && group.type === 'mobile_crane'),
    );
    const matches = (candidate: AssetCandidateViewModel) => {
        if (showEligibleOnly && !candidate.eligible) {
            return false;
        }

        if (!searchQuery.trim()) {
            return true;
        }

        const q = searchQuery.toLowerCase();

        return (
            candidate.code.toLowerCase().includes(q) ||
            candidate.name.toLowerCase().includes(q) ||
            candidate.assignment_label.toLowerCase().includes(q)
        );
    };
    const emptyGroups = visibleGroups.filter(
        (group) =>
            !candidates.some(
                (candidate) => candidate.assignment_type === group.type,
            ),
    );
    const catalogFor = (type: AssetCandidateViewModel['assignment_type']) => {
        const fleet = ['truck', 'vehicle'].includes(type);

        return {
            access: fleet
                ? assetCatalogAccess.fleet
                : assetCatalogAccess.equipment,
            href: fleet
                ? '/?view=assets&asset_scope=fleet'
                : '/?view=assets&asset_scope=equipment',
            label: fleet
                ? 'Open fleet asset catalog'
                : 'Open equipment catalog',
        };
    };

    return (
        <div>
            <div
                role="group"
                aria-label="Filter equipment"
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
                        placeholder="Search by code or name"
                        value={searchQuery}
                        onChange={(e) => {
                            setCurrentPage(1);
                            setSearchQuery(e.target.value);
                        }}
                        className="min-h-9 w-full rounded-lg border border-border-control bg-surface pr-3 pl-8 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        aria-label="Search asset candidates"
                    />
                </div>
                <label className="sr-only" htmlFor="asset-type-filter">
                    Filter asset type
                </label>
                <select
                    id="asset-type-filter"
                    value={typeFilter}
                    onChange={(event) => {
                        setCurrentPage(1);
                        setTypeFilter(event.target.value as typeof typeFilter);
                    }}
                    className="min-h-9 rounded-lg border border-border-control bg-surface px-2.5 text-sm text-ink focus-visible:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <option value="all">All types</option>
                    <option value="truck">Trucks</option>
                    <option value="vehicle">Vehicles</option>
                    <option value="crane">Cranes</option>
                    <option value="mobile_crane">Mobile cranes</option>
                    <option value="tower_crane">Tower cranes</option>
                    <option value="equipment">Equipment</option>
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
                        const catalog = catalogFor(group.type);

                        return (
                            <CandidateGroup
                                key={group.type}
                                label={group.label}
                                total={groupCandidates.length}
                                candidates={groupCandidates.filter(matches)}
                                emptyText={`No matching ${group.label.toLowerCase()} on this page. Try another filter.`}
                                actions={
                                    catalog.access ? (
                                        <Link
                                            href={catalog.href}
                                            className="text-xs font-medium text-ink underline underline-offset-2"
                                        >
                                            {catalog.label}
                                        </Link>
                                    ) : undefined
                                }
                                renderRow={(candidate) => (
                                    <AssetCandidate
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
                            : `Showing ${page.pagination.from ?? 0}–${page.pagination.to ?? 0} of ${page.pagination.total} assets · checked ${clockTime(new Date(page.evaluated_at))}`}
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

export function AssetCandidate({
    candidate,
    selected,
    canAssign,
    onToggle,
}: {
    candidate: AssetCandidateViewModel;
    selected: boolean;
    canAssign: boolean;
    onToggle: (candidate: AssetCandidateViewModel) => void;
}) {
    const detailsId = `asset-${candidate.id}-details`;
    const inputId = `asset-${candidate.id}-select`;
    const constraints = candidate.activation_constraints ?? [];
    const blocks = candidate.blocking_maintenance_count;
    const statusLine = [
        // "Available" beside "can't go out yet" reads as a contradiction.
        constraints.length === 0
            ? `Recorded status: ${candidate.readiness.label}`
            : null,
        blocks > 0
            ? `${blocks} maintenance ${blocks === 1 ? 'block' : 'blocks'}`
            : null,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <li
            data-candidate-state={
                !candidate.eligible
                    ? 'blocked'
                    : constraints.length > 0
                      ? 'warning'
                      : 'eligible'
            }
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
                            {candidate.code}
                            <span className="sr-only"> · {candidate.name}</span>
                        </label>
                    ) : (
                        <span className="font-semibold text-ink">
                            {candidate.code}
                        </span>
                    )}{' '}
                    <span className="text-xs text-ink-soft">
                        {candidate.name}
                    </span>
                </p>
                <div id={detailsId} className="text-xs leading-5 text-ink-soft">
                    {(candidate.subtype || candidate.capacity) && (
                        <p>
                            {[
                                candidate.subtype,
                                candidate.capacity &&
                                    `${candidate.capacity} capacity`,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                    )}
                    {statusLine && <p>{statusLine}</p>}
                    {constraints.map((constraint) => (
                        <p
                            key={constraint}
                            className="font-medium text-warning-strong"
                        >
                            Before activation: {constraint}
                        </p>
                    ))}
                    {!candidate.eligible && (
                        <ConflictDetails
                            reasons={candidate.reasons}
                            conflicts={candidate.schedule_conflicts}
                        />
                    )}
                </div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5 max-sm:w-full max-sm:flex-row max-sm:flex-wrap max-sm:pl-7.5">
                <ActiveSosMark assetId={candidate.id} />
                <CandidateStateChip
                    eligible={candidate.eligible}
                    warning={constraints.length > 0}
                    warningNote="Can't be dispatched yet"
                />
                {selected && <RowTag state="selected" />}
                {candidate.already_assigned && !selected && (
                    <RowTag state="saved" />
                )}
            </div>
        </li>
    );
}
