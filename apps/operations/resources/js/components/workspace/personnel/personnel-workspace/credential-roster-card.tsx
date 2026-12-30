import { Plus, Search, User as UserIcon } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';
import {
    FilterBar,
    SectionCard,
    SectionCardHeader,
} from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import { cn } from '@/lib/utils';
import type { PersonnelWorkspaceState } from './use-personnel-workspace';

export function CredentialRosterCard({
    state,
}: {
    state: PersonnelWorkspaceState;
}) {
    const {
        roster,
        rosterLoading,
        rosterError,
        rosterOutdated,
        retryRoster,
        setPage,
        canManage,
        searchQuery,
        setSearchQuery,
        statusFilter,
        setStatusFilter,
        visibleEntries,
        needsAttentionEntries,
        currentEntries,
        openUploadModal,
        renderGroupTable,
    } = state;
    const hasPeople = (roster?.overview.people ?? 0) > 0;
    const filteredSearch = searchQuery.trim()
        ? {
              all: null,
              needs_attention: 'Needs attention',
              expiring_soon: 'Expiring soon',
              valid: 'Valid',
          }[statusFilter]
        : null;

    return (
        <SectionCard>
            <SectionCardHeader
                headingLevel={3}
                title={
                    <span id="personnel-credentials-heading">
                        Compliance Credentials
                    </span>
                }
                description={
                    <>
                        <span>
                            Licenses, certifications, and supporting documents.
                        </span>{' '}
                        <span className="block sm:inline">
                            Core HR is meant to own these records. They are
                            maintained in Core-2 for now.
                        </span>
                    </>
                }
                actions={
                    canManage && hasPeople ? (
                        <Button
                            size="sm"
                            variant="primary"
                            onClick={(e) =>
                                openUploadModal(null, 'header', e.currentTarget)
                            }
                            data-testid="add-credential-button"
                        >
                            <Plus
                                className="mr-1.5 h-4 w-4"
                                aria-hidden="true"
                            />
                            Add Credential
                        </Button>
                    ) : undefined
                }
            />

            {hasPeople && (
                <FilterBar
                    label="Filter credentials by status"
                    className="justify-between gap-3"
                >
                    <div className="flex flex-wrap items-center gap-1.5">
                        {(
                            [
                                ['all', 'All'],
                                ['needs_attention', 'Needs attention'],
                                ['expiring_soon', 'Expiring soon'],
                                ['valid', 'Valid'],
                            ] as const
                        ).map(([key, label]) => {
                            const active = statusFilter === key;

                            return (
                                <button
                                    key={key}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setStatusFilter(key)}
                                    className={cn(
                                        'inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-9',
                                        active
                                            ? key === 'needs_attention'
                                                ? 'border-danger/40 bg-danger-soft font-semibold text-danger'
                                                : 'border-border-control bg-surface font-semibold text-ink shadow-2xs'
                                            : 'border-line bg-surface text-ink-soft hover:text-ink',
                                    )}
                                >
                                    <span>{label}</span>
                                    <span className="tabular-nums">
                                        {roster?.counts[key]}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="relative w-full sm:w-72">
                        <Search
                            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft"
                            aria-hidden="true"
                        />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search personnel..."
                            className="min-h-11 w-full rounded-lg border border-line bg-surface py-1.5 pr-3 pl-9 text-sm text-ink placeholder:text-ink-soft focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                            aria-label="Search personnel"
                        />
                    </div>
                </FilterBar>
            )}

            {rosterError && (
                <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-danger-strong"
                >
                    <span>{rosterError}</span>
                    <Button size="sm" variant="secondary" onClick={retryRoster}>
                        Try again
                    </Button>
                </div>
            )}

            {!roster || (rosterOutdated && visibleEntries.length === 0) ? (
                !rosterError && (
                    <p role="status" className="p-4 text-sm text-ink-soft">
                        Loading credentials…
                    </p>
                )
            ) : !hasPeople ? (
                <EmptyState
                    icon={UserIcon}
                    title="No personnel to review"
                    message="Personnel records will appear here when they are added to the workspace."
                    compact
                />
            ) : visibleEntries.length === 0 ? (
                filteredSearch ? (
                    <EmptyState
                        icon={UserIcon}
                        title={`No match under ${filteredSearch}`}
                        message={`Nothing under this filter matches “${searchQuery.trim()}”.`}
                        primaryAction={
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setStatusFilter('all')}
                            >
                                Show all
                            </Button>
                        }
                        compact
                    />
                ) : (
                    <EmptyState
                        icon={UserIcon}
                        title="No matching personnel or credentials"
                        message={
                            searchQuery.trim()
                                ? `No personnel or credentials match “${searchQuery.trim()}”.`
                                : 'No credentials match this status filter.'
                        }
                        primaryAction={
                            <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                    setSearchQuery('');
                                    setStatusFilter('all');
                                }}
                            >
                                Clear filters
                            </Button>
                        }
                        compact
                    />
                )
            ) : (
                <div>
                    {renderGroupTable(
                        'personnel-needs-attention-heading',
                        'Needs attention (Expired or missing)',
                        'bg-danger-solid',
                        needsAttentionEntries,
                    )}
                    {renderGroupTable(
                        'personnel-current-heading',
                        'Current & expiring soon',
                        'bg-success-strong',
                        currentEntries,
                    )}
                    <ListPager
                        page={roster.meta}
                        shown={visibleEntries.length}
                        noun={['row', 'rows']}
                        label="Credential pages"
                        pending={rosterLoading}
                        onPage={setPage}
                    />
                </div>
            )}
        </SectionCard>
    );
}
