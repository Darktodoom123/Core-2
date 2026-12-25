import { Info, ShieldAlert } from 'lucide-react';
import { InlineNotice } from '@/components/ui';
import { SosAddContactDialog } from './sos-contacts/sos-add-contact-dialog';
import { SosContactsCard } from './sos-contacts/sos-contacts-card';
import { SosDeactivateContactDialog } from './sos-contacts/sos-deactivate-contact-dialog';
import { SosDeactivatedContacts } from './sos-contacts/sos-deactivated-contacts';
import { SosEditContactDialog } from './sos-contacts/sos-edit-contact-dialog';
import { useSosContacts } from './sos-contacts/use-sos-contacts';

export type { SosEmergencyContact } from './sos-contacts/sos-contacts-types';

export function SosContactsSection() {
    // React Compiler cannot compile the try/finally in useSosContacts, so this section has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const state = useSosContacts();
    const { loading, loadError, feedback, actionError, activeContacts } = state;

    return (
        <div className="space-y-4">
            {/* Permanent BR-SOS-005 / B8 manual escalation disclaimer */}
            <div className="flex items-start gap-2.5 rounded-xl border border-line bg-surface px-4 py-3 text-xs leading-5 text-ink">
                <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-info-strong"
                    aria-hidden="true"
                />
                <p>
                    Escalation recorded. Delivery to contacts is not active;
                    contact them yourself.
                </p>
            </div>

            {feedback && (
                <InlineNotice
                    tone="success"
                    title="SOS contacts updated"
                    role="status"
                >
                    {feedback}
                </InlineNotice>
            )}

            {actionError && (
                <InlineNotice
                    tone="danger"
                    title="Could not update SOS contacts"
                    role="alert"
                >
                    {actionError}
                </InlineNotice>
            )}

            {!loading && !loadError && activeContacts.length === 0 && (
                <div
                    role="alert"
                    className="flex items-start gap-3 rounded-xl border border-danger/40 bg-danger-soft/20 p-4 text-sm text-ink shadow-2xs"
                >
                    <ShieldAlert
                        className="mt-0.5 h-4 w-4 shrink-0 text-danger-strong"
                        aria-hidden="true"
                    />
                    <div>
                        <p className="font-semibold text-ink">
                            No emergency contacts. Escalation has nobody to
                            reach.
                        </p>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Add at least one active contact so dispatch
                            responders have someone to call when an SOS incident
                            escalates.
                        </p>
                    </div>
                </div>
            )}

            <SosContactsCard state={state} />

            <SosDeactivatedContacts state={state} />

            <SosAddContactDialog state={state} />

            <SosEditContactDialog state={state} />

            <SosDeactivateContactDialog state={state} />
        </div>
    );
}
