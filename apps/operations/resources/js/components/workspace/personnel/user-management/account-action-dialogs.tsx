import { DestructiveDialog, TempPasswordDialog } from '@/components/ui';
import { roleLabel } from './account-helpers';
import type { AccountManagementState } from './use-account-management';

export function AccountActionDialogs({
    state,
}: {
    state: AccountManagementState;
}) {
    // React Compiler cannot compile the try/finally blocks in the account management section, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

    const {
        pendingAction,
        setPendingAction,
        actionPending,
        revealedPassword,
        setRevealedPassword,
        selectedAccount,
        currentRole,
        selectedRole,
        performAccessUpdate,
        performPasswordReset,
    } = state;

    return (
        <>
            {/* AF16: Change Role (Class B DestructiveDialog) */}
            <DestructiveDialog
                open={
                    pendingAction === 'change-role' && selectedAccount !== null
                }
                onClose={() => {
                    if (!actionPending) {
                        setPendingAction(null);
                    }
                }}
                title="Change account role?"
                consequence="Role changes immediately. Active web sessions, mobile tokens, and trusted devices end now, and the user must sign in again."
                confirmLabel={actionPending ? 'Saving role…' : 'Change role'}
                safeLabel="Keep current role"
                busy={actionPending}
                onConfirm={() =>
                    void performAccessUpdate(
                        { role: selectedRole },
                        'Account role updated. Recorded in the audit trail.',
                    )
                }
                size="md"
            >
                {selectedAccount && (
                    <div className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs">
                        <p className="font-semibold text-ink">
                            {selectedAccount.name}
                        </p>
                        <p className="mt-1 text-ink-soft">
                            {roleLabel(currentRole)} &rarr;{' '}
                            <span className="font-semibold text-ink">
                                {roleLabel(selectedRole)}
                            </span>
                        </p>
                    </div>
                )}
            </DestructiveDialog>
            {/* AF11: Suspend Account (Class B DestructiveDialog) */}
            <DestructiveDialog
                open={pendingAction === 'suspend' && selectedAccount !== null}
                onClose={() => {
                    if (!actionPending) {
                        setPendingAction(null);
                    }
                }}
                title="Suspend this account?"
                consequence="Sessions and tokens end; records stay. You can reactivate the account later."
                confirmLabel={actionPending ? 'Suspending…' : 'Suspend account'}
                safeLabel="Keep account active"
                busy={actionPending}
                onConfirm={() =>
                    void performAccessUpdate(
                        { is_active: false },
                        'Account suspended and existing access revoked. Recorded in the audit trail.',
                    )
                }
                size="md"
            >
                {selectedAccount && (
                    <div className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs">
                        <p className="font-semibold text-ink">
                            {selectedAccount.name}
                        </p>
                        <p className="mt-0.5 text-ink-soft">
                            @{selectedAccount.username} ·{' '}
                            {selectedAccount.email}
                        </p>
                    </div>
                )}
            </DestructiveDialog>
            {/* AF12: Reset Password (Class B DestructiveDialog) */}
            <DestructiveDialog
                open={
                    pendingAction === 'reset-password' &&
                    selectedAccount !== null
                }
                onClose={() => {
                    if (!actionPending) {
                        setPendingAction(null);
                    }
                }}
                title="Reset this password?"
                consequence="Revokes all trusted devices and sessions. The new temporary password will be shown once."
                confirmLabel={actionPending ? 'Resetting…' : 'Reset password'}
                safeLabel="Cancel"
                busy={actionPending}
                onConfirm={() => void performPasswordReset()}
                size="md"
            >
                {selectedAccount && (
                    <div className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs">
                        <p className="font-semibold text-ink">
                            {selectedAccount.name}
                        </p>
                        <p className="mt-0.5 text-ink-soft">
                            @{selectedAccount.username} ·{' '}
                            {selectedAccount.email}
                        </p>
                    </div>
                )}
            </DestructiveDialog>
            {/* AF01c / AF12b: Non-dismissable temporary password display */}
            <TempPasswordDialog
                open={revealedPassword !== null}
                title={
                    revealedPassword?.mode === 'reset'
                        ? 'Temporary password reset'
                        : 'Temporary password created'
                }
                accountLabel={revealedPassword?.name}
                password={revealedPassword?.value ?? ''}
                onDone={() => setRevealedPassword(null)}
            />
        </>
    );
}
