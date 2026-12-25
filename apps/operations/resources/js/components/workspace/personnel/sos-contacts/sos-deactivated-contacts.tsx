import { Button } from '@/components/ui';
import { SectionCard, SectionCardHeader } from '@/components/ui/surface';
import type { SosContactsState } from './use-sos-contacts';

export function SosDeactivatedContacts({ state }: { state: SosContactsState }) {
    // Split out of SosContactsSection, which React Compiler cannot compile (useSosContacts has try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const { showDeactivated, inactiveContacts, openEditDialog } = state;

    return (
        <>
            {showDeactivated && (
                <SectionCard>
                    <SectionCardHeader
                        headingLevel={3}
                        title="Deactivated contacts"
                        description="Inactive contacts are kept for audit history and omitted from live SOS escalations."
                    />
                    {inactiveContacts.length === 0 ? (
                        <p className="px-4 py-3 text-sm text-ink-soft">
                            No deactivated contacts recorded.
                        </p>
                    ) : (
                        <ul
                            aria-label="Deactivated emergency contacts"
                            className="divide-y divide-line"
                        >
                            {inactiveContacts.map((contact) => (
                                <li
                                    key={contact.id}
                                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                                >
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-medium text-ink">
                                                {contact.name}
                                            </p>
                                            <span className="rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                                                Number saved
                                            </span>
                                            <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                                                Deactivated
                                            </span>
                                        </div>
                                        <p className="text-xs text-ink-soft">
                                            {contact.role_label}
                                        </p>
                                    </div>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        aria-label={`Edit ${contact.name}`}
                                        onClick={() => openEditDialog(contact)}
                                    >
                                        Edit
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}
                </SectionCard>
            )}
        </>
    );
}
