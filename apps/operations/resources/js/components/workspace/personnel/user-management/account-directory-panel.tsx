import {
    ChevronLeft,
    ChevronRight,
    Plus,
    Search,
    UserRound,
} from 'lucide-react';
import {
    Button,
    EmptyState,
    Input,
    InlineNotice,
    Select,
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import { cn } from '@/lib/utils';
import {
    EMPTY_CREATE_FORM,
    ROLE_OPTIONS,
    readCreateAccountDraft,
    roleFor,
    roleLabel,
} from './account-helpers';
import { AccountStatus } from './account-status';
import type { AccountManagementState } from './use-account-management';

export function AccountDirectoryPanel({
    state,
}: {
    state: AccountManagementState;
}) {
    // React Compiler cannot compile the try/finally blocks in the account management section, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        search,
        setSearch,
        roleFilter,
        setRoleFilter,
        statusFilter,
        setStatusFilter,
        showMobileDetail,
        setShowMobileDetail,
        directoryHeadingRef,
        result,
        loading,
        error,
        page,
        setPage,
        refresh,
        showCreate,
        setShowCreate,
        setCreateFocusReturnTarget,
        setCreateForm,
        setCreateErrors,
        setCreateError,
        setCreateDraftRestored,
        accounts,
        selectedAccount,
        selectAccount,
        renderAccountButton,
        from,
        to,
        total,
        lastPage,
    } = state;

    return (
        <SectionCard
            className={cn(
                'min-w-0 space-y-4 p-4 md:p-5',
                showMobileDetail && 'hidden md:block',
            )}
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h2
                        ref={directoryHeadingRef}
                        id="account-directory-heading"
                        tabIndex={-1}
                        className="text-base font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                        Account management
                    </h2>
                    <p className="mt-1 text-sm text-ink-soft">
                        Review sign-in roles and account status.
                    </p>
                </div>
                <Button
                    variant={showCreate ? 'secondary' : 'primary'}
                    onClick={(event) => {
                        const savedDraft = readCreateAccountDraft();
                        const hasDraft = Boolean(
                            savedDraft &&
                            (savedDraft.name.trim() !== '' ||
                                savedDraft.username.trim() !== '' ||
                                savedDraft.email.trim() !== '' ||
                                savedDraft.phone.trim() !== ''),
                        );
                        setCreateFocusReturnTarget(event.currentTarget);
                        setCreateError(null);
                        setCreateErrors({});
                        setCreateDraftRestored(hasDraft);
                        setCreateForm(savedDraft ?? EMPTY_CREATE_FORM);
                        setShowCreate(true);
                    }}
                >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Create account
                </Button>
            </div>

            <div className="ui-filter-well grid gap-3 rounded-lg p-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
                <div className="relative">
                    <Search
                        className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-ink-soft"
                        aria-hidden="true"
                    />
                    <Input
                        aria-label="Search accounts"
                        autoComplete="off"
                        value={search}
                        onChange={(event) => {
                            setSearch(event.target.value);
                            setPage(1);
                            setShowMobileDetail(false);
                        }}
                        placeholder="Name, username, or email"
                        className="pl-9"
                    />
                </div>
                <Select
                    aria-label="Filter accounts by role"
                    value={roleFilter}
                    onChange={(event) => {
                        setRoleFilter(event.target.value);
                        setPage(1);
                        setShowMobileDetail(false);
                    }}
                >
                    <option value="">All roles</option>
                    {ROLE_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </Select>
                <Select
                    aria-label="Filter accounts by status"
                    value={statusFilter}
                    onChange={(event) => {
                        setStatusFilter(event.target.value);
                        setPage(1);
                        setShowMobileDetail(false);
                    }}
                >
                    <option value="">All statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                </Select>
            </div>

            {error && (
                <InlineNotice
                    tone="warning"
                    title="Accounts could not be loaded"
                    role="alert"
                >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <span>{error}</span>
                        <Button size="sm" onClick={refresh}>
                            Retry
                        </Button>
                    </div>
                </InlineNotice>
            )}

            {loading ? (
                <div
                    className="space-y-3 py-2"
                    role="status"
                    aria-label="Loading accounts"
                    aria-busy="true"
                >
                    <span className="sr-only">Loading accounts</span>
                    {[0, 1, 2].map((row) => (
                        <div
                            key={row}
                            aria-hidden="true"
                            className="h-12 animate-pulse rounded-md bg-surface-subtle"
                        />
                    ))}
                </div>
            ) : total === 0 ? (
                <div className="space-y-3">
                    <EmptyState
                        compact
                        icon={UserRound}
                        title={
                            search || roleFilter || statusFilter
                                ? 'No accounts match these filters'
                                : 'No user accounts yet'
                        }
                        message={
                            search || roleFilter || statusFilter
                                ? 'Clear a search or filter to see more accounts.'
                                : 'Create an account to give an employee sign-in access.'
                        }
                        announce
                    />
                    {(search || roleFilter || statusFilter) && (
                        <div className="flex justify-center">
                            <Button
                                variant="secondary"
                                onClick={() => {
                                    setSearch('');
                                    setRoleFilter('');
                                    setStatusFilter('');
                                    setPage(1);
                                    setShowMobileDetail(false);
                                }}
                            >
                                Clear filters
                            </Button>
                        </div>
                    )}
                </div>
            ) : (
                <>
                    <div className="hidden md:block">
                        <Table
                            density="compact"
                            stickyHeader
                            aria-label="User accounts"
                            className="min-w-[34rem]"
                            containerClassName="max-h-[min(58vh,38rem)] overflow-auto overscroll-contain"
                        >
                            <TableHeader>
                                <TableRow hoverable={false}>
                                    <TableHead scope="col">Status</TableHead>
                                    <TableHead scope="col">Account</TableHead>
                                    <TableHead scope="col">Role</TableHead>
                                    {!selectedAccount && (
                                        <TableHead scope="col">
                                            Two-step
                                        </TableHead>
                                    )}
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {accounts.map((account) => (
                                    <TableRow
                                        key={account.id}
                                        selected={
                                            account.id === selectedAccount?.id
                                        }
                                        className="cursor-pointer"
                                        onClick={(event) => {
                                            const button =
                                                event.currentTarget.querySelector(
                                                    'button',
                                                );
                                            selectAccount(account, button);
                                            button?.focus();
                                        }}
                                    >
                                        <TableCell label="Status">
                                            <AccountStatus account={account} />
                                        </TableCell>
                                        <TableCell
                                            label="Account"
                                            className="min-w-60"
                                        >
                                            {renderAccountButton(account)}
                                        </TableCell>
                                        <TableCell label="Role">
                                            {roleLabel(roleFor(account))}
                                        </TableCell>
                                        {!selectedAccount && (
                                            <TableCell
                                                label="Two-step"
                                                className="text-xs text-ink-soft"
                                            >
                                                {account.email_otp_enabled
                                                    ? 'Enabled'
                                                    : 'Disabled'}
                                            </TableCell>
                                        )}
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                    <div
                        className="max-h-[min(48vh,28rem)] divide-y divide-line overflow-y-auto overscroll-contain rounded-lg border border-line md:hidden"
                        role="list"
                        aria-label="User accounts"
                    >
                        {accounts.map((account) => (
                            <div
                                key={account.id}
                                role="listitem"
                                className="p-1"
                            >
                                {renderAccountButton(account, true)}
                                <p className="px-3 pb-2 text-xs text-ink-soft">
                                    {roleLabel(roleFor(account))}
                                </p>
                            </div>
                        ))}
                    </div>

                    <div
                        className="flex flex-col gap-2 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between"
                        aria-live="polite"
                        aria-atomic="true"
                    >
                        <p className="text-xs text-ink-soft">
                            Showing {from}–{to} of {total} accounts
                        </p>
                        <div className="flex items-center gap-2">
                            <Button
                                size="sm"
                                variant="secondary"
                                aria-label="Previous accounts page"
                                disabled={page <= 1 || loading}
                                onClick={() =>
                                    setPage((current) =>
                                        Math.max(1, current - 1),
                                    )
                                }
                            >
                                <ChevronLeft
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                                Previous
                            </Button>
                            <span className="min-w-20 text-center text-xs text-ink-soft">
                                Page {result?.current_page ?? page} of{' '}
                                {lastPage}
                            </span>
                            <Button
                                size="sm"
                                variant="secondary"
                                aria-label="Next accounts page"
                                disabled={page >= lastPage || loading}
                                onClick={() =>
                                    setPage((current) =>
                                        Math.min(lastPage, current + 1),
                                    )
                                }
                            >
                                Next
                                <ChevronRight
                                    className="h-4 w-4"
                                    aria-hidden="true"
                                />
                            </Button>
                        </div>
                    </div>
                </>
            )}
        </SectionCard>
    );
}
