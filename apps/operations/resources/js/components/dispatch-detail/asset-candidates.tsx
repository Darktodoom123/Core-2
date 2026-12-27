import type { CancelToken } from '@inertiajs/core';
import { Link, router } from '@inertiajs/react';
import { Search } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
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
import { ConflictDetails } from './dispatch-detail-helpers';

export function AssetCandidates({
    candidates,
    onCandidatesSeen,
    selectedIds,
    canAssign,
    onToggle,
    assetCatalogAccess,
    page,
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
}) {
    const [searchQuery, setSearchQuery] = useState('');
    const [showEligibleOnly, setShowEligibleOnly] = useState(false);
    const [typeFilter, setTypeFilter] = useState<
        'all' | AssetCandidateViewModel['assignment_type']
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
        type: AssetCandidateViewModel['assignment_type'];
        label: string;
    }> = [
        { type: 'truck', label: 'Trucks' },
        { type: 'vehicle', label: 'Vehicles' },
        { type: 'crane', label: 'Cranes' },
        { type: 'mobile_crane', label: 'Mobile cranes' },
        { type: 'tower_crane', label: 'Tower cranes' },
        { type: 'equipment', label: 'Equipment' },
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
                only: ['asset_candidates'],
                data: {
                    resource: 'assets',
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
                    <option value="tower_crane">Tower cranes</option>
                    <option value="equipment">Equipment</option>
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
                        assets · checked{' '}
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
            <div className="flex shrink-0 flex-col items-end gap-1 pt-0.5">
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
