import {
    ArrowDown,
    ArrowUp,
    Pencil,
    PhoneCall,
    PhoneOff,
    Plus,
    RefreshCw,
} from 'lucide-react';
import { Button, EmptyState, InlineNotice, Skeleton } from '@/components/ui';
import { SectionCard, SectionCardHeader } from '@/components/ui/surface';
import type { SosContactsState } from './use-sos-contacts';

export function SosContactsCard({ state }: { state: SosContactsState }) {
    // Split out of SosContactsSection, which React Compiler cannot compile (useSosContacts has try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        loading,
        loadError,
        showDeactivated,
        setShowDeactivated,
        setDraftActiveIds,
        reorderSaving,
        setDeactivatingContact,
        setDeactivateError,
        loadContacts,
        activeContacts,
        inactiveContacts,
        displayedActiveContacts,
        isReordering,
        hasOpenDialog,
        openAddDialog,
        handleMove,
        handleSaveReorder,
        openEditDialog,
    } = state;

    return (
        <SectionCard>
            <SectionCardHeader
                title="SOS emergency contacts"
                description="Ordered company escalation contacts for emergency SOS incidents. Phone numbers are encrypted and never displayed."
                actions={
                    <>
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            aria-pressed={showDeactivated}
                            onClick={() => setShowDeactivated((prev) => !prev)}
                        >
                            Show deactivated
                            {inactiveContacts.length > 0 && (
                                <span className="ml-1 rounded-full bg-surface-subtle px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft tabular-nums">
                                    {inactiveContacts.length}
                                </span>
                            )}
                        </Button>
                        <Button
                            type="button"
                            variant={
                                hasOpenDialog || isReordering
                                    ? 'secondary'
                                    : 'primary'
                            }
                            size="sm"
                            onClick={openAddDialog}
                        >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            Add contact
                        </Button>
                    </>
                }
            />

            {loading ? (
                <div
                    role="status"
                    aria-label="Loading emergency contacts"
                    className="space-y-3 p-4"
                >
                    <span className="sr-only">Loading emergency contacts</span>
                    {[0, 1, 2].map((item) => (
                        <Skeleton key={item} className="h-14 w-full" />
                    ))}
                </div>
            ) : loadError ? (
                <div className="p-4">
                    <InlineNotice
                        tone="danger"
                        title="Emergency contacts could not be loaded"
                        role="alert"
                        action={
                            <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => void loadContacts()}
                            >
                                <RefreshCw
                                    className="mr-1.5 h-3.5 w-3.5"
                                    aria-hidden="true"
                                />
                                Retry
                            </Button>
                        }
                    >
                        {loadError}
                    </InlineNotice>
                </div>
            ) : activeContacts.length === 0 ? (
                <EmptyState
                    icon={PhoneCall}
                    title="No active emergency contacts"
                    message="Add the first escalation contact to establish the response order."
                    primaryAction={
                        <Button type="button" onClick={openAddDialog}>
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            Add contact
                        </Button>
                    }
                />
            ) : (
                <>
                    {isReordering && (
                        <div className="space-y-3 border-b border-line bg-surface-subtle/70 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <p className="text-sm font-semibold text-ink">
                                        Review escalation order before saving
                                    </p>
                                    <p className="text-xs text-ink-soft">
                                        Saving updates the 1–N order and records
                                        an audit event.
                                    </p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        disabled={reorderSaving}
                                        onClick={() => setDraftActiveIds(null)}
                                    >
                                        Discard
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="primary"
                                        disabled={reorderSaving}
                                        onClick={() => void handleSaveReorder()}
                                    >
                                        {reorderSaving
                                            ? 'Saving order…'
                                            : 'Save order'}
                                    </Button>
                                </div>
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="rounded-lg border border-line bg-surface p-3">
                                    <p className="text-xs font-semibold text-ink-soft uppercase">
                                        Before
                                    </p>
                                    <ol className="mt-1.5 space-y-1 text-xs text-ink-soft">
                                        {activeContacts.map(
                                            (contact, index) => (
                                                <li key={contact.id}>
                                                    {index + 1}. {contact.name}
                                                </li>
                                            ),
                                        )}
                                    </ol>
                                </div>
                                <div className="rounded-lg border border-line bg-surface p-3">
                                    <p className="text-xs font-semibold text-ink uppercase">
                                        After
                                    </p>
                                    <ol className="mt-1.5 space-y-1 text-xs font-medium text-ink">
                                        {displayedActiveContacts.map(
                                            (contact, index) => (
                                                <li key={contact.id}>
                                                    {index + 1}. {contact.name}
                                                </li>
                                            ),
                                        )}
                                    </ol>
                                </div>
                            </div>
                        </div>
                    )}

                    <ol
                        aria-label="Active emergency contacts"
                        className="divide-y divide-line"
                    >
                        {displayedActiveContacts.map((contact, index) => (
                            <li
                                key={contact.id}
                                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="flex min-w-0 items-start gap-3">
                                    <span className="mt-0.5 inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-subtle px-1.5 font-mono text-xs font-semibold text-ink tabular-nums">
                                        #{index + 1}
                                    </span>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-semibold text-ink">
                                                {contact.name}
                                            </p>
                                            <span className="rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-ink-soft">
                                                Number saved
                                            </span>
                                            <span className="rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[11px] font-semibold text-success-strong">
                                                Active
                                            </span>
                                        </div>
                                        <p className="mt-0.5 text-xs text-ink-soft">
                                            {contact.role_label}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="quiet"
                                        disabled={index === 0 || reorderSaving}
                                        aria-label={`Move ${contact.name} up`}
                                        onClick={() => handleMove(index, -1)}
                                    >
                                        <ArrowUp
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                        <span className="hidden sm:inline">
                                            Move up
                                        </span>
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="quiet"
                                        disabled={
                                            index ===
                                                displayedActiveContacts.length -
                                                    1 || reorderSaving
                                        }
                                        aria-label={`Move ${contact.name} down`}
                                        onClick={() => handleMove(index, 1)}
                                    >
                                        <ArrowDown
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                        <span className="hidden sm:inline">
                                            Move down
                                        </span>
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="secondary"
                                        aria-label={`Edit ${contact.name}`}
                                        onClick={() => openEditDialog(contact)}
                                    >
                                        <Pencil
                                            className="mr-1 h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                        Edit
                                    </Button>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="danger"
                                        aria-label={`Deactivate ${contact.name}`}
                                        onClick={() => {
                                            setDeactivateError(null);
                                            setDeactivatingContact(contact);
                                        }}
                                    >
                                        <PhoneOff
                                            className="mr-1 h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                        Deactivate
                                    </Button>
                                </div>
                            </li>
                        ))}
                    </ol>
                </>
            )}
        </SectionCard>
    );
}
