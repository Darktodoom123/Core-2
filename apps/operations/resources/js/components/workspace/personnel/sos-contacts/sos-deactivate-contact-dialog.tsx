import { AlertTriangle } from 'lucide-react';
import { DestructiveDialog, InlineNotice } from '@/components/ui';
import type { SosContactsState } from './use-sos-contacts';

export function SosDeactivateContactDialog({
    state,
}: {
    state: SosContactsState;
}) {
    // Split out of SosContactsSection, which React Compiler cannot compile (useSosContacts has try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        deactivatingContact,
        setDeactivatingContact,
        deactivateSaving,
        deactivateError,
        activeContacts,
        handleDeactivate,
    } = state;

    return (
        <>
            {/* AF15: Deactivate Contact (Class B DestructiveDialog) */}
            <DestructiveDialog
                open={deactivatingContact !== null}
                onClose={() => {
                    if (!deactivateSaving) {
                        setDeactivatingContact(null);
                    }
                }}
                title="Deactivate emergency contact?"
                consequence="Deactivating removes this contact from future SOS escalations. History stays in the audit trail."
                confirmLabel={
                    deactivateSaving ? 'Deactivating…' : 'Deactivate contact'
                }
                safeLabel="Keep contact"
                busy={deactivateSaving}
                onConfirm={() => void handleDeactivate()}
                size="md"
            >
                {deactivatingContact && (
                    <div className="space-y-3">
                        {activeContacts.length === 1 &&
                            deactivatingContact.is_active && (
                                <div
                                    role="alert"
                                    className="flex items-start gap-2.5 rounded-lg border border-danger/30 bg-danger-soft p-3 text-xs text-danger-strong"
                                >
                                    <AlertTriangle
                                        className="mt-0.5 h-4 w-4 shrink-0"
                                        aria-hidden="true"
                                    />
                                    <p>
                                        This is the last active contact.
                                        Escalation will have nobody to reach
                                        until another contact is added.
                                    </p>
                                </div>
                            )}

                        {deactivateError && (
                            <InlineNotice
                                tone="danger"
                                title="Could not deactivate contact"
                                role="alert"
                            >
                                {deactivateError}
                            </InlineNotice>
                        )}

                        <div className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs">
                            <p className="font-semibold text-ink">
                                {deactivatingContact.name}
                            </p>
                            <p className="mt-0.5 text-ink-soft">
                                {deactivatingContact.role_label} · Order #
                                {deactivatingContact.escalation_order}
                            </p>
                        </div>
                    </div>
                )}
            </DestructiveDialog>
        </>
    );
}
