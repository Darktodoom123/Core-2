import { usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useEscapeClose } from '@/hooks/use-escape-close';
import { cn } from '@/lib/utils';
import {
    EMPTY_ACCOUNT_LIST,
    EMPTY_CREATE_FORM,
    accountErrorMessage,
    clearCreateAccountDraft,
    requestJson,
    roleFor,
    statusFor,
    userSearchFromHref,
    writeCreateAccountDraft,
} from './account-helpers';
import { AccountStatus } from './account-status';
import type {
    AccountError,
    AccountManagementSectionProps,
    AccountMutationResponse,
    AccountUser,
    CreateAccountForm,
} from './account-types';
import { useAccountList } from './use-account-list';

export function useAccountManagement({
    canViewAudit,
}: AccountManagementSectionProps) {
    // React Compiler cannot compile the try/finally blocks in the account management section, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const inertiaPage = usePage<{
        auth?: { user?: { id?: number } | null };
    }>();
    const pageUrl = inertiaPage.url;
    const initialHref =
        typeof window !== 'undefined' ? window.location.href : pageUrl;
    const [search, setSearch] = useState(() => userSearchFromHref(initialHref));
    const [roleFilter, setRoleFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [showMobileDetail, setShowMobileDetail] = useState(false);
    const directoryHeadingRef = useRef<HTMLHeadingElement>(null);
    const detailBackButtonRef = useRef<HTMLButtonElement>(null);
    const previousMobileDetail = useRef(false);
    const lastPageUrlRef = useRef(pageUrl);
    const {
        result,
        activeSystemAdministrators,
        loading,
        error,
        page,
        setPage,
        refresh,
    } = useAccountList(search, roleFilter, statusFilter);

    useEffect(() => {
        if (pageUrl === lastPageUrlRef.current) {
            return;
        }

        lastPageUrlRef.current = pageUrl;
        const nextSearch = userSearchFromHref(pageUrl);
        setSearch(nextSearch);
        setPage(1);
    }, [pageUrl, setPage]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const handlePopState = () => {
            const nextSearch = userSearchFromHref(window.location.href);
            setSearch(nextSearch);
            setPage(1);
        };

        window.addEventListener('popstate', handlePopState);

        return () => window.removeEventListener('popstate', handlePopState);
    }, [setPage]);
    const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
    const [showCreate, setShowCreate] = useState(false);
    const [createFocusReturnTarget, setCreateFocusReturnTarget] =
        useState<HTMLElement | null>(null);
    const [createForm, setCreateForm] =
        useState<CreateAccountForm>(EMPTY_CREATE_FORM);
    const [createErrors, setCreateErrors] = useState<Record<string, string>>(
        {},
    );
    const [createError, setCreateError] = useState<string | null>(null);
    const [createPending, setCreatePending] = useState(false);
    const [roleSelection, setRoleSelection] = useState<{
        userId: number;
        role: string;
    } | null>(null);
    const [pendingAction, setPendingAction] = useState<
        'suspend' | 'reset-password' | 'change-role' | null
    >(null);
    const [actionPending, setActionPending] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [revealedPassword, setRevealedPassword] = useState<{
        name: string;
        value: string;
        mode: 'create' | 'reset';
    } | null>(null);
    const [createDraftRestored, setCreateDraftRestored] = useState(false);
    const currentUserId = inertiaPage.props.auth?.user?.id;

    const accounts = result?.data ?? EMPTY_ACCOUNT_LIST;
    const selectedAccount =
        selectedUserId !== null
            ? (accounts.find((account) => account.id === selectedUserId) ??
              null)
            : null;
    const lastSelectedTriggerRef = useRef<HTMLElement | null>(null);

    const closeAccountDetail = useCallback(() => {
        setSelectedUserId(null);
        setShowMobileDetail(false);
        setRoleSelection(null);
        setPendingAction(null);
        setActionError(null);
        const target = lastSelectedTriggerRef.current;
        lastSelectedTriggerRef.current = null;

        if (target?.isConnected) {
            window.requestAnimationFrame(() =>
                target.focus({ preventScroll: true }),
            );
        }
    }, []);

    useEscapeClose(
        Boolean(selectedAccount) &&
            !showCreate &&
            pendingAction === null &&
            revealedPassword === null,
        closeAccountDetail,
    );

    useEffect(() => {
        const wasShowingDetail = previousMobileDetail.current;
        previousMobileDetail.current = showMobileDetail;

        if (
            wasShowingDetail === showMobileDetail ||
            !window.matchMedia?.('(max-width: 767px)').matches
        ) {
            return;
        }

        if (showMobileDetail) {
            detailBackButtonRef.current?.focus();
        } else {
            directoryHeadingRef.current?.focus();
        }
    }, [showMobileDetail]);
    const currentRole = selectedAccount ? roleFor(selectedAccount) : '';
    const selectedRole =
        selectedAccount && roleSelection?.userId === selectedAccount.id
            ? roleSelection.role
            : currentRole;

    const refreshAccountList = useCallback(() => {
        refresh();
    }, [refresh]);

    const handleCreate = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setCreatePending(true);
        setCreateError(null);
        setCreateErrors({});
        setFeedback(null);
        setRevealedPassword(null);

        try {
            const response = await requestJson<AccountMutationResponse>(
                '/operations/users',
                'POST',
                {
                    ...createForm,
                    phone: createForm.phone.trim() || null,
                    generate_temp_password: true,
                },
            );

            clearCreateAccountDraft();
            setCreateDraftRestored(false);
            setShowCreate(false);
            setCreateForm(EMPTY_CREATE_FORM);
            setRoleFilter('');
            setStatusFilter('');
            setSearch(response.data?.username ?? '');
            setPage(1);
            setSelectedUserId(response.data?.id ?? null);
            setShowMobileDetail(true);

            if (response.temporary_password) {
                setRevealedPassword({
                    name: response.data?.name ?? createForm.name,
                    value: response.temporary_password,
                    mode: 'create',
                });
                setFeedback('Account created. Recorded in the audit trail.');
            } else {
                setFeedback(
                    'Account created. Recorded in the audit trail. The server did not return a temporary password.',
                );
            }

            refreshAccountList();
        } catch (requestError: unknown) {
            if (
                requestError &&
                typeof requestError === 'object' &&
                'fields' in requestError
            ) {
                setCreateErrors((requestError as AccountError).fields ?? {});
            }

            setCreateError(
                requestError instanceof Error
                    ? requestError.message
                    : 'The account could not be created.',
            );
        } finally {
            setCreatePending(false);
        }
    };

    const performAccessUpdate = async (
        body: Record<string, unknown>,
        successMessage: string,
    ) => {
        if (!selectedAccount) {
            return;
        }

        setActionPending(true);
        setActionError(null);
        setFeedback(null);
        setRevealedPassword(null);

        try {
            await requestJson<AccountMutationResponse>(
                '/operations/users/' + selectedAccount.id,
                'PATCH',
                body,
            );
            setFeedback(successMessage);
            setPendingAction(null);
            setShowMobileDetail(false);

            if (typeof body.role === 'string') {
                setRoleSelection({
                    userId: selectedAccount.id,
                    role: body.role,
                });
            }

            refreshAccountList();
        } catch (requestError: unknown) {
            setPendingAction(null);
            setActionError(
                accountErrorMessage(
                    requestError,
                    'The account change could not be saved.',
                ),
            );
        } finally {
            setActionPending(false);
        }
    };

    const performPasswordReset = async () => {
        if (!selectedAccount) {
            return;
        }

        setActionPending(true);
        setActionError(null);
        setFeedback(null);
        setRevealedPassword(null);

        try {
            const response = await requestJson<AccountMutationResponse>(
                '/operations/users/' + selectedAccount.id + '/reset-password',
                'POST',
            );
            setPendingAction(null);

            if (response.temporary_password) {
                setRevealedPassword({
                    name: selectedAccount.name,
                    value: response.temporary_password,
                    mode: 'reset',
                });
            }

            setFeedback(
                'Password reset. The previous sessions and trusted devices were revoked. Recorded in the audit trail.',
            );
            refreshAccountList();
        } catch (requestError: unknown) {
            setPendingAction(null);
            setActionError(
                accountErrorMessage(
                    requestError,
                    'The password could not be reset.',
                ),
            );
        } finally {
            setActionPending(false);
        }
    };

    const updateCreateField = (
        field: keyof CreateAccountForm,
        value: string,
    ) => {
        const nextForm = { ...createForm, [field]: value };
        setCreateForm(nextForm);
        writeCreateAccountDraft(nextForm);
        setCreateErrors((current) => ({ ...current, [field]: '' }));
    };

    const selectAccount = (
        account: AccountUser,
        trigger?: HTMLElement | null,
    ) => {
        if (trigger) {
            lastSelectedTriggerRef.current = trigger;
        }

        setSelectedUserId(account.id);
        setShowMobileDetail(true);
        setRoleSelection(null);
        setPendingAction(null);
        setActionError(null);
        setFeedback(null);
        setRevealedPassword(null);
    };

    const renderAccountButton = (account: AccountUser, mobile = false) => {
        const isSelected = account.id === selectedAccount?.id;

        return (
            <button
                key={account.id}
                type="button"
                aria-pressed={isSelected}
                onClick={(event) => {
                    event.stopPropagation();
                    selectAccount(account, event.currentTarget);
                }}
                className={cn(
                    'w-full rounded-lg text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                    isSelected
                        ? 'bg-surface-subtle text-ink ring-1 ring-line-strong ring-inset'
                        : 'hover:bg-surface-subtle',
                    mobile ? 'p-3' : 'min-h-11 px-2 py-1',
                )}
            >
                <span className="flex min-w-0 items-center justify-between gap-3">
                    <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold text-ink">
                            {account.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-ink-soft">
                            {account.username} · {account.email}
                        </span>
                    </span>
                    {mobile && <AccountStatus account={account} />}
                </span>
            </button>
        );
    };

    const from = result?.from ?? 0;
    const to = result?.to ?? 0;
    const total = result?.total ?? 0;
    const lastPage = result?.last_page ?? 1;
    const selfAccount = selectedAccount?.id === currentUserId;
    const isLastActiveAdmin = Boolean(
        selectedAccount &&
        currentRole === 'system_administrator' &&
        statusFor(selectedAccount) === 'Active' &&
        activeSystemAdministrators <= 1,
    );
    const suspensionProtectionMessage = selfAccount
        ? 'You cannot suspend your own account. Ask another System Administrator to manage your access.'
        : isLastActiveAdmin
          ? 'Keep at least one active System Administrator account so user access can still be managed.'
          : null;

    return {
        canViewAudit,
        inertiaPage,
        pageUrl,
        initialHref,
        search,
        setSearch,
        roleFilter,
        setRoleFilter,
        statusFilter,
        setStatusFilter,
        showMobileDetail,
        setShowMobileDetail,
        directoryHeadingRef,
        detailBackButtonRef,
        previousMobileDetail,
        lastPageUrlRef,
        result,
        activeSystemAdministrators,
        loading,
        error,
        page,
        setPage,
        refresh,
        selectedUserId,
        setSelectedUserId,
        showCreate,
        setShowCreate,
        createFocusReturnTarget,
        setCreateFocusReturnTarget,
        createForm,
        setCreateForm,
        createErrors,
        setCreateErrors,
        createError,
        setCreateError,
        createPending,
        setCreatePending,
        roleSelection,
        setRoleSelection,
        pendingAction,
        setPendingAction,
        actionPending,
        setActionPending,
        actionError,
        setActionError,
        feedback,
        setFeedback,
        revealedPassword,
        setRevealedPassword,
        createDraftRestored,
        setCreateDraftRestored,
        currentUserId,
        accounts,
        selectedAccount,
        lastSelectedTriggerRef,
        closeAccountDetail,
        currentRole,
        selectedRole,
        refreshAccountList,
        handleCreate,
        performAccessUpdate,
        performPasswordReset,
        updateCreateField,
        selectAccount,
        renderAccountButton,
        from,
        to,
        total,
        lastPage,
        selfAccount,
        isLastActiveAdmin,
        suspensionProtectionMessage,
    };
}

export type AccountManagementState = ReturnType<typeof useAccountManagement>;
