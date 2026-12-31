import { AlertTriangle, CircleAlert, Search, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, Modal } from '@/components/ui';
import { formatDateTime, humanize } from '@/lib/formatters';
import type {
    AssetCandidateViewModel,
    PersonnelCandidateViewModel,
} from '@/types/workspace';
import { CandidateSearchFailed } from './candidate-search-failed';
import { PersonnelCandidateRow } from './personnel-candidate-row';
import {
    candidateFilterType,
    candidateLabel,
    candidatePage,
    compatibleResourceLabel,
    isCandidatePageStale,
    isCompatibleCandidate,
    replacementActionLabel,
    replacementNotice,
    replacementTitle,
    titleCase,
} from './resource-picker.helpers';
import type {
    Candidate,
    ReassignmentTarget,
    ResourcePickerProps,
    ResourceTab,
} from './resource-picker.helpers';
import {
    AssetPickerRow,
    CandidatePagination,
    CandidateSkeleton,
    ReviewAside,
} from './resource-picker.parts';
import {
    CANDIDATE_SEARCH_MAX,
    candidateFilterKey,
    useCandidateSearch,
} from './use-candidate-search';
import type { CandidateFilters } from './use-candidate-search';
import { useReapplyAfterRefresh } from './use-reapply-after-refresh';
export { isCompatibleCandidate } from './resource-picker.helpers';

export function ResourcePicker({
    open,
    job,
    target,
    initialReplacementCandidate = null,
    personnelCandidates,
    assetCandidates,
    personnelPage,
    assetPage,
    selectedPersonnelIds,
    selectedAssetIds,
    selectedCandidate,
    canSelect,
    onTogglePersonnel,
    onToggleAsset,
    onClose,
    onConfirm,
    reason = '',
    onReasonChange,
    submitting = false,
    error = null,
    onRetry,
    checks,
}: ResourcePickerProps) {
    const replacementTab: ResourceTab =
        target?.kind === 'asset' ? 'assets' : 'personnel';
    const [searchQuery, setSearchQuery] = useState('');
    const [eligibleOnly, setEligibleOnly] = useState(false);
    const [currentPage, setCurrentPage] = useState(1);
    const filterInitialized = useRef(false);
    const initialFetchRequested = useRef(false);
    const resourceTab = replacementTab;
    const resourceTypeFilter = candidateFilterType(target?.type);
    const { loading, failed, answeredKey, load, cancel, restore } =
        useCandidateSearch(resourceTab);

    const activePage =
        resourceTab === 'personnel'
            ? candidatePage<PersonnelCandidateViewModel>(personnelPage)
            : candidatePage<AssetCandidateViewModel>(assetPage);
    const activePageStale = isCandidatePageStale(activePage, job.version);
    const displayedCandidates = useMemo(() => {
        const candidates =
            resourceTab === 'personnel' ? personnelCandidates : assetCandidates;

        return candidates.filter(
            (candidate) =>
                (resourceTypeFilter === 'all' ||
                    candidate.assignment_type === resourceTypeFilter ||
                    (resourceTab === 'assets' &&
                        resourceTypeFilter === 'crane' &&
                        candidate.assignment_type === 'mobile_crane')) &&
                (!eligibleOnly || candidate.eligible),
        );
    }, [
        assetCandidates,
        eligibleOnly,
        personnelCandidates,
        resourceTab,
        resourceTypeFilter,
    ]);
    const assignedPersonnelIds = useMemo(
        () =>
            new Set(
                job.personnel_assignments.map(
                    (assignment) => assignment.user_id,
                ),
            ),
        [job.personnel_assignments],
    );
    const assignedAssetIds = useMemo(
        () =>
            new Set(
                job.asset_assignments.map(
                    (assignment) => assignment.operational_asset_id,
                ),
            ),
        [job.asset_assignments],
    );

    const filters = useMemo<CandidateFilters>(
        () => ({
            type: resourceTypeFilter,
            search: searchQuery,
            page: currentPage,
            eligibleOnly,
        }),
        [currentPage, eligibleOnly, resourceTypeFilter, searchQuery],
    );
    const reloadCandidates = useCallback(() => load(filters), [filters, load]);
    useReapplyAfterRefresh(resourceTab, reloadCandidates, open);

    useEffect(() => cancel, [cancel]);

    useEffect(() => {
        if (!open) {
            initialFetchRequested.current = false;
            filterInitialized.current = false;

            return;
        }

        if (!filterInitialized.current) {
            filterInitialized.current = true;

            return;
        }

        const timeout = window.setTimeout(reloadCandidates, 275);

        return () => window.clearTimeout(timeout);
    }, [open, reloadCandidates]);

    useEffect(() => {
        // The page on hand may hold every type, or an earlier search.
        if (
            !open ||
            initialFetchRequested.current ||
            (activePage === undefined && displayedCandidates.length > 0)
        ) {
            return;
        }

        initialFetchRequested.current = true;
        reloadCandidates();
    }, [activePage, displayedCandidates.length, open, reloadCandidates]);

    const hasActiveResults = displayedCandidates.length > 0;
    // The server's total only describes this list once it answered these filters.
    const resultCount =
        activePage && answeredKey === candidateFilterKey(filters)
            ? activePage.pagination.total
            : displayedCandidates.length;
    const selectedReplacementId =
        resourceTab === 'personnel'
            ? (selectedPersonnelIds[0] ?? null)
            : (selectedAssetIds[0] ?? null);
    const replacementCandidate: Candidate | null =
        selectedCandidate !== undefined
            ? selectedCandidate
            : selectedReplacementId === null
              ? null
              : ((resourceTab === 'personnel'
                    ? personnelCandidates
                    : assetCandidates
                ).find((candidate) => candidate.id === selectedReplacementId) ??
                (initialReplacementCandidate?.id === selectedReplacementId
                    ? initialReplacementCandidate
                    : null));
    const replacementIsValid =
        replacementCandidate !== null &&
        replacementCandidate.eligible &&
        !replacementCandidate.already_assigned &&
        isCompatibleCandidate(replacementCandidate, target?.type);
    const canConfirm =
        canSelect &&
        !submitting &&
        !loading &&
        !activePageStale &&
        replacementIsValid;

    const clearFilters = () => {
        setSearchQuery('');
        setEligibleOnly(false);
        setCurrentPage(1);
    };

    const handleReplacementSelection = (candidate: Candidate) => {
        if (
            !canSelect ||
            loading ||
            activePageStale ||
            !candidate.eligible ||
            candidate.already_assigned ||
            !isCompatibleCandidate(candidate, target?.type)
        ) {
            return;
        }

        if (resourceTab === 'personnel') {
            onTogglePersonnel(candidate as PersonnelCandidateViewModel);
        } else {
            onToggleAsset(candidate as AssetCandidateViewModel);
        }
    };

    const handleClose = () => {
        if (answeredKey !== null || loading) {
            restore();
        }

        onClose();
    };

    const title = replacementTitle(target);
    const actionLabel = replacementActionLabel(target);
    const metadata = (
        <span className="block space-y-0.5">
            <span className="block break-words">
                <span className="font-semibold text-ink">{job.reference}</span>{' '}
                · {job.title}
            </span>
            <span className="block break-words">
                {job.site} · {formatDateTime(job.scheduled_start)} –{' '}
                {formatDateTime(job.scheduled_end)}
            </span>
        </span>
    );

    return (
        <Modal
            open={open}
            onClose={handleClose}
            title={title}
            description={metadata}
            icon={<UserCheck className="h-5 w-5" aria-hidden="true" />}
            iconTone="info"
            size="full"
            returnFocusTo={undefined}
            // overflow-clip: the card itself can never scroll, so its title always stays in view.
            className="!flex !max-h-[calc(100dvh-var(--sos-strip-offset,var(--sos-strip-h,0px))-3rem)] !min-h-0 !max-w-[1080px] flex-col overflow-clip max-md:-m-4 max-md:!h-[calc(100dvh-var(--sos-strip-offset,var(--sos-strip-h,0px)))] max-md:!max-h-[calc(100dvh-var(--sos-strip-offset,var(--sos-strip-h,0px)))] max-md:!w-screen max-md:max-w-none max-md:rounded-none"
            contentClassName="!flex min-h-0 flex-1 flex-col !overflow-hidden !p-0"
            closeOnBackdrop={!submitting}
            footer={
                <div className="w-full min-w-0">
                    {checks && (
                        <div className="mb-3 max-h-[30dvh] overflow-y-auto overscroll-contain">
                            {checks}
                        </div>
                    )}
                    <div className="mobile-safe-bottom flex w-full items-center justify-between gap-3 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto]">
                        <Button
                            type="button"
                            variant="quiet"
                            onClick={handleClose}
                            disabled={submitting}
                            className="order-1 max-sm:order-2 max-sm:justify-self-start"
                        >
                            Cancel
                        </Button>
                        <p
                            className="order-2 min-w-0 flex-1 text-center text-xs leading-5 font-medium text-ink-soft max-sm:order-1 max-sm:col-span-2"
                            aria-live="polite"
                        >
                            {replacementCandidate
                                ? `Replacement selected: ${candidateLabel(replacementCandidate)}`
                                : 'Choose one eligible replacement to continue.'}
                        </p>
                        <Button
                            type="button"
                            variant="primary"
                            onClick={onConfirm}
                            disabled={!canConfirm}
                            aria-busy={submitting}
                            className="order-3 max-sm:order-2 max-sm:justify-self-end"
                        >
                            {submitting ? 'Saving…' : actionLabel}
                        </Button>
                    </div>
                </div>
            }
        >
            <div className="flex min-h-0 flex-1 flex-col">
                <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden px-6 py-5 max-md:px-4 max-md:py-4">
                    {error && (
                        <div
                            className="flex flex-none items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
                            role="alert"
                            aria-live="assertive"
                        >
                            <CircleAlert
                                className="mt-0.5 h-4 w-4 shrink-0"
                                aria-hidden="true"
                            />
                            <span>{error}</span>
                        </div>
                    )}

                    <div className="flex flex-none flex-col gap-3">
                        <div className="grid gap-2 md:grid-cols-[minmax(0,1fr)_auto]">
                            <label className="relative block">
                                <span className="sr-only">
                                    Search{' '}
                                    {resourceTab === 'personnel'
                                        ? 'employee names'
                                        : 'asset codes and names'}
                                </span>
                                <Search
                                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <input
                                    type="search"
                                    maxLength={CANDIDATE_SEARCH_MAX}
                                    value={searchQuery}
                                    onChange={(event) => {
                                        setSearchQuery(event.target.value);
                                        setCurrentPage(1);
                                    }}
                                    placeholder={
                                        resourceTab === 'personnel'
                                            ? 'Search employee name'
                                            : 'Search asset code or name'
                                    }
                                    className="focus-visible:border-border-focus min-h-11 w-full rounded-lg border border-line bg-surface py-2 pr-3 pl-10 text-sm text-ink placeholder:text-ink-soft/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                    aria-label={`Search ${resourceTab === 'personnel' ? 'employees' : 'assets'}`}
                                />
                            </label>
                            <label className="flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink-soft">
                                <input
                                    type="checkbox"
                                    checked={eligibleOnly}
                                    onChange={(event) => {
                                        setEligibleOnly(event.target.checked);
                                        setCurrentPage(1);
                                    }}
                                    className="h-4 w-4 accent-[var(--color-ink)]"
                                />
                                Eligible only
                            </label>
                        </div>
                    </div>

                    {
                        <div className="flex flex-none flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
                            <span className="font-semibold text-ink">
                                {eligibleOnly ? 'Available ' : ''}
                                {compatibleResourceLabel(target)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>
                                Compatible type:{' '}
                                {titleCase(
                                    humanize(target?.type ?? 'resource'),
                                )}
                            </span>
                        </div>
                    }

                    {activePageStale && (
                        <div
                            className="flex flex-none flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning-soft/40 px-3 py-2 text-sm text-warning-strong"
                            role="status"
                        >
                            <span className="flex items-start gap-2">
                                <AlertTriangle
                                    className="mt-0.5 h-4 w-4 shrink-0"
                                    aria-hidden="true"
                                />
                                Candidate results are from an earlier job
                                version. Refresh before selecting resources.
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={reloadCandidates}
                                disabled={loading}
                            >
                                {loading ? 'Refreshing…' : 'Refresh results'}
                            </Button>
                        </div>
                    )}

                    {failed && (
                        <CandidateSearchFailed
                            onRetry={reloadCandidates}
                            retrying={loading}
                            className="flex-none"
                        />
                    )}

                    <div className="grid min-h-0 flex-1 gap-5 max-md:flex max-md:flex-col max-md:overflow-y-auto max-md:overscroll-contain max-md:pr-1 lg:grid-cols-[minmax(0,1fr)_280px]">
                        <section
                            aria-labelledby="resource-picker-candidates-heading"
                            className="flex min-h-0 min-w-0 flex-col max-md:shrink-0"
                        >
                            <div className="mb-2 flex flex-none items-start justify-between gap-3">
                                <div className="min-w-0">
                                    <h3
                                        id="resource-picker-candidates-heading"
                                        className="text-xs font-semibold text-ink-soft"
                                    >
                                        {compatibleResourceLabel(target)}
                                    </h3>
                                    <p className="mt-1 text-xs text-ink-soft">
                                        {eligibleOnly
                                            ? 'Review the eligibility status before selecting.'
                                            : 'Results include blocked resources.'}
                                    </p>
                                </div>
                                <span
                                    className="shrink-0 text-xs font-medium text-ink-soft"
                                    role="status"
                                    aria-live="polite"
                                >
                                    {loading
                                        ? 'Loading…'
                                        : `${resultCount} result${resultCount === 1 ? '' : 's'}`}
                                </span>
                            </div>

                            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1 max-md:flex-none max-md:overflow-visible max-md:pr-0">
                                {loading && !hasActiveResults ? (
                                    <CandidateSkeleton />
                                ) : activePage?.error ? (
                                    <div
                                        className="rounded-xl border border-danger/30 bg-danger-soft/40 p-4"
                                        role="alert"
                                    >
                                        <p className="text-sm font-semibold text-danger">
                                            Candidate data is unavailable
                                        </p>
                                        <p className="mt-1 text-sm leading-5 text-danger">
                                            {activePage.error}
                                        </p>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="secondary"
                                            className="mt-3"
                                            onClick={
                                                onRetry ?? reloadCandidates
                                            }
                                            disabled={loading}
                                        >
                                            {loading ? 'Retrying…' : 'Retry'}
                                        </Button>
                                    </div>
                                ) : displayedCandidates.length === 0 ? (
                                    <EmptyState
                                        compact
                                        icon={Search}
                                        title={
                                            searchQuery ||
                                            eligibleOnly ||
                                            resourceTypeFilter !== 'all'
                                                ? `No matching ${resourceTab === 'personnel' ? 'employees' : 'assets'}`
                                                : `No ${resourceTab === 'personnel' ? 'employees' : 'assets'} found`
                                        }
                                        message={
                                            searchQuery ||
                                            eligibleOnly ||
                                            resourceTypeFilter !== 'all'
                                                ? 'Try a different search or clear the filters to review all candidates.'
                                                : 'No candidates are available for this dispatch.'
                                        }
                                        primaryAction={
                                            searchQuery ||
                                            eligibleOnly ||
                                            resourceTypeFilter !== 'all' ? (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="secondary"
                                                    onClick={clearFilters}
                                                >
                                                    Clear filters
                                                </Button>
                                            ) : undefined
                                        }
                                    />
                                ) : (
                                    <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
                                        {resourceTab === 'personnel'
                                            ? personnelCandidates
                                                  .filter((candidate) =>
                                                      displayedCandidates.includes(
                                                          candidate,
                                                      ),
                                                  )
                                                  .map((candidate) => (
                                                      <PersonnelCandidateRow
                                                          key={candidate.id}
                                                          control="radio"
                                                          canAssign
                                                          candidate={candidate}
                                                          selected={
                                                              selectedReplacementId ===
                                                              candidate.id
                                                          }
                                                          disabled={
                                                              !canSelect ||
                                                              activePageStale ||
                                                              !isCompatibleCandidate(
                                                                  candidate,
                                                                  target?.type,
                                                              ) ||
                                                              !candidate.eligible ||
                                                              candidate.already_assigned ||
                                                              assignedPersonnelIds.has(
                                                                  candidate.id,
                                                              )
                                                          }
                                                          assigned={
                                                              candidate.already_assigned ||
                                                              assignedPersonnelIds.has(
                                                                  candidate.id,
                                                              )
                                                          }
                                                          onToggle={
                                                              handleReplacementSelection
                                                          }
                                                      />
                                                  ))
                                            : assetCandidates
                                                  .filter((candidate) =>
                                                      displayedCandidates.includes(
                                                          candidate,
                                                      ),
                                                  )
                                                  .map((candidate) => (
                                                      <AssetPickerRow
                                                          key={candidate.id}
                                                          candidate={candidate}
                                                          selected={selectedAssetIds.includes(
                                                              candidate.id,
                                                          )}
                                                          selectable={
                                                              canSelect &&
                                                              !activePageStale &&
                                                              isCompatibleCandidate(
                                                                  candidate,
                                                                  target?.type,
                                                              )
                                                          }
                                                          assigned={assignedAssetIds.has(
                                                              candidate.id,
                                                          )}
                                                          replacement
                                                          replacementSelected={
                                                              selectedReplacementId ===
                                                              candidate.id
                                                          }
                                                          onToggle={() =>
                                                              handleReplacementSelection(
                                                                  candidate,
                                                              )
                                                          }
                                                      />
                                                  ))}
                                    </ul>
                                )}
                            </div>

                            {activePage &&
                                activePage.pagination.last_page > 1 && (
                                    <CandidatePagination
                                        page={activePage}
                                        loading={loading}
                                        currentPage={currentPage}
                                        onPrevious={() =>
                                            setCurrentPage((page) =>
                                                Math.max(1, page - 1),
                                            )
                                        }
                                        onNext={() =>
                                            setCurrentPage((page) =>
                                                Math.min(
                                                    activePage.pagination
                                                        .last_page,
                                                    page + 1,
                                                ),
                                            )
                                        }
                                    />
                                )}
                        </section>

                        <ReviewAside
                            notice={replacementNotice(job.status.value, target)}
                            target={target}
                            replacementCandidate={replacementCandidate}
                            reason={reason}
                            onReasonChange={onReasonChange}
                        />
                    </div>
                </div>
            </div>
        </Modal>
    );
}

export type { ReassignmentTarget };
