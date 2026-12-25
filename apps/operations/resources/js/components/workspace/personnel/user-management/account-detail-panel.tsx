import { Check, ChevronLeft, KeyRound, ShieldCheck, X } from 'lucide-react';
import { Button, FormField, InlineNotice, Select } from '@/components/ui';
import { SectionCard } from '@/components/ui/surface';
import { cn } from '@/lib/utils';
import { ROLE_OPTIONS, roleLabel, statusFor } from './account-helpers';
import { AccountStatus } from './account-status';
import { SignInActivitySection } from './sign-in-activity';
import type { AccountManagementState } from './use-account-management';

export function AccountDetailPanel({
    state,
}: {
    state: AccountManagementState;
}) {
    // React Compiler cannot compile the try/finally blocks in the account management section, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        canViewAudit,
        showMobileDetail,
        setShowMobileDetail,
        detailBackButtonRef,
        setSelectedUserId,
        setRoleSelection,
        setPendingAction,
        actionPending,
        actionError,
        setActionError,
        feedback,
        selectedAccount,
        closeAccountDetail,
        currentRole,
        selectedRole,
        performAccessUpdate,
        suspensionProtectionMessage,
    } = state;

    return (
        <>
            {selectedAccount && (
                <>
                    <div
                        aria-hidden="true"
                        onClick={closeAccountDetail}
                        className="fixed inset-x-0 top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] bottom-0 z-(--z-drawer) hidden bg-(--scrim) md:block xl:hidden"
                    />
                    <SectionCard
                        elevation={2}
                        className={cn(
                            'detail-panel-docked min-w-0 space-y-4 overscroll-contain p-4 md:p-5',
                            'md:max-xl:elevation-3 md:max-xl:fixed md:max-xl:top-[var(--sos-strip-offset,var(--sos-strip-h,0px))] md:max-xl:right-0 md:max-xl:bottom-0 md:max-xl:z-(--z-drawer) md:max-xl:w-[min(27rem,100%)] md:max-xl:overflow-y-auto md:max-xl:rounded-none md:max-xl:border-l',
                            'xl:sticky xl:top-20 xl:max-h-[calc(100dvh-6rem)] xl:overflow-y-auto',
                            showMobileDetail ? 'block' : 'hidden md:block',
                        )}
                    >
                        <Button
                            ref={detailBackButtonRef}
                            size="sm"
                            variant="secondary"
                            className="md:hidden"
                            onClick={() => {
                                setShowMobileDetail(false);
                                setSelectedUserId(null);
                            }}
                        >
                            <ChevronLeft
                                className="h-4 w-4"
                                aria-hidden="true"
                            />
                            All accounts
                        </Button>
                        <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                                <h2 className="text-lg font-semibold break-words text-ink">
                                    {selectedAccount.name}
                                </h2>
                                <dl className="mt-2 space-y-1 text-sm">
                                    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2">
                                        <dt className="text-ink-soft">
                                            Username
                                        </dt>
                                        <dd className="min-w-0 break-words text-ink">
                                            @{selectedAccount.username}
                                        </dd>
                                    </div>
                                    <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2">
                                        <dt className="text-ink-soft">Email</dt>
                                        <dd className="min-w-0 break-words text-ink">
                                            {selectedAccount.email}
                                        </dd>
                                    </div>
                                    {selectedAccount.phone && (
                                        <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-2">
                                            <dt className="text-ink-soft">
                                                Phone
                                            </dt>
                                            <dd className="min-w-0 break-words text-ink">
                                                {selectedAccount.phone}
                                            </dd>
                                        </div>
                                    )}
                                </dl>
                            </div>
                            <div className="flex items-center gap-2 self-start">
                                <AccountStatus account={selectedAccount} />
                                <Button
                                    type="button"
                                    size="icon"
                                    variant="quiet"
                                    aria-label="Close account details"
                                    className="hidden md:inline-flex"
                                    onClick={closeAccountDetail}
                                >
                                    <X className="h-4 w-4" aria-hidden="true" />
                                </Button>
                            </div>
                        </div>

                        {feedback && (
                            <div
                                className="flex items-start gap-2 rounded-lg bg-success-soft p-3 text-sm text-success-strong"
                                role="status"
                                aria-live="polite"
                            >
                                <Check
                                    className="mt-0.5 h-4 w-4 shrink-0"
                                    aria-hidden="true"
                                />
                                <span>{feedback}</span>
                            </div>
                        )}

                        <div className="grid gap-4 2xl:grid-cols-2">
                            <div className="space-y-3">
                                <div className="flex items-center gap-2">
                                    <ShieldCheck
                                        className="h-4 w-4 text-ink-soft"
                                        aria-hidden="true"
                                    />
                                    <h3 className="font-semibold text-ink">
                                        Access
                                    </h3>
                                </div>
                                <FormField
                                    label="Account role"
                                    description="A role change revokes existing sign-in sessions and trusted devices."
                                >
                                    <Select
                                        aria-label="Account role"
                                        value={selectedRole}
                                        onChange={(event) => {
                                            if (selectedAccount) {
                                                setRoleSelection({
                                                    userId: selectedAccount.id,
                                                    role: event.target.value,
                                                });
                                            }
                                        }}
                                        disabled={actionPending}
                                    >
                                        {!ROLE_OPTIONS.some(
                                            (option) =>
                                                option.value === selectedRole,
                                        ) &&
                                            selectedRole && (
                                                <option
                                                    value={selectedRole}
                                                    disabled
                                                >
                                                    Current role:{' '}
                                                    {roleLabel(selectedRole)}
                                                </option>
                                            )}
                                        {!selectedRole && (
                                            <option value="" disabled>
                                                Choose a role
                                            </option>
                                        )}
                                        {ROLE_OPTIONS.map((option) => (
                                            <option
                                                key={option.value}
                                                value={option.value}
                                            >
                                                {option.label}
                                            </option>
                                        ))}
                                    </Select>
                                </FormField>
                                <Button
                                    variant="secondary"
                                    disabled={
                                        actionPending ||
                                        !selectedRole ||
                                        selectedRole === currentRole
                                    }
                                    onClick={() => {
                                        setActionError(null);
                                        setPendingAction('change-role');
                                    }}
                                >
                                    Save role
                                </Button>
                            </div>

                            <div className="space-y-3">
                                <div className="flex items-center gap-2">
                                    <KeyRound
                                        className="h-4 w-4 text-ink-soft"
                                        aria-hidden="true"
                                    />
                                    <h3 className="font-semibold text-ink">
                                        Sign-in controls
                                    </h3>
                                </div>
                                <p className="text-sm leading-5 text-ink-soft">
                                    Suspending or resetting a password revokes
                                    active sessions and trusted devices.
                                </p>
                                <dl className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 border-y border-line py-2">
                                    <dt className="text-sm font-medium text-ink">
                                        Two-step sign-in
                                    </dt>
                                    <dd className="text-sm font-medium text-ink">
                                        {selectedAccount.email_otp_enabled
                                            ? 'Enabled'
                                            : 'Disabled'}
                                    </dd>
                                    <dd className="col-span-2 text-xs text-ink-soft">
                                        Email verification code
                                    </dd>
                                </dl>
                                {suspensionProtectionMessage && (
                                    <p
                                        id="account-suspension-protection"
                                        className="text-sm text-ink-soft"
                                    >
                                        {suspensionProtectionMessage}
                                    </p>
                                )}
                                <div className="flex flex-wrap gap-2">
                                    {statusFor(selectedAccount) === 'Active' ? (
                                        <Button
                                            variant="danger"
                                            locked={Boolean(
                                                suspensionProtectionMessage,
                                            )}
                                            disabled={actionPending}
                                            aria-describedby={
                                                suspensionProtectionMessage
                                                    ? 'account-suspension-protection'
                                                    : undefined
                                            }
                                            onClick={() => {
                                                setActionError(null);
                                                setPendingAction('suspend');
                                            }}
                                        >
                                            Suspend account
                                        </Button>
                                    ) : (
                                        <Button
                                            variant="secondary"
                                            disabled={actionPending}
                                            onClick={() =>
                                                void performAccessUpdate(
                                                    { is_active: true },
                                                    'Account reactivated. Recorded in the audit trail.',
                                                )
                                            }
                                        >
                                            Reactivate account
                                        </Button>
                                    )}
                                    <Button
                                        variant="secondary"
                                        disabled={actionPending}
                                        onClick={() => {
                                            setActionError(null);
                                            setPendingAction('reset-password');
                                        }}
                                    >
                                        Reset password
                                    </Button>
                                </div>

                                {actionError && (
                                    <InlineNotice
                                        tone="warning"
                                        title="Account change was not applied"
                                        role="alert"
                                    >
                                        {actionError}
                                    </InlineNotice>
                                )}
                            </div>
                        </div>
                        <SignInActivitySection
                            key={selectedAccount.id}
                            accountId={selectedAccount.id}
                            accountName={selectedAccount.name}
                            canViewAudit={canViewAudit}
                        />
                    </SectionCard>
                </>
            )}
        </>
    );
}
