import {
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    Info,
    Pencil,
    PhoneOff,
    Plus,
    RefreshCw,
    ShieldAlert,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import {
    Button,
    DestructiveDialog,
    EmptyState,
    FormField,
    InlineNotice,
    Input,
    Skeleton,
    StandardDialog,
    V3Illustration,
} from '@/components/ui';
import { SectionCard, SectionCardHeader } from '@/components/ui/surface';
import { cn } from '@/lib/utils';

export interface SosEmergencyContact {
    id: number;
    name: string;
    role_label: string;
    escalation_order: number;
    is_active: boolean;
}

const DRAFT_STORAGE_KEY = 'core2:draft:sos-contact-add';
const E164_REGEX = /^\+[1-9]\d{7,14}$/;

interface ContactDraft {
    name: string;
    role_label: string;
    escalation_order: string;
}

interface AddFormState extends ContactDraft {
    phone_e164: string;
}

interface EditFormState {
    name: string;
    role_label: string;
    phone_e164: string;
    is_active: boolean;
}

function csrfToken(): string {
    if (typeof document === 'undefined') {
        return '';
    }

    return (
        document
            .querySelector('meta[name="csrf-token"]')
            ?.getAttribute('content') ?? ''
    );
}

function readAddDraft(): ContactDraft | null {
    if (typeof window === 'undefined') {
        return null;
    }

    try {
        const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);

        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw) as Partial<ContactDraft>;

        if (
            typeof parsed.name !== 'string' &&
            typeof parsed.role_label !== 'string' &&
            typeof parsed.escalation_order !== 'string'
        ) {
            return null;
        }

        return {
            name: typeof parsed.name === 'string' ? parsed.name : '',
            role_label:
                typeof parsed.role_label === 'string' ? parsed.role_label : '',
            escalation_order:
                typeof parsed.escalation_order === 'string'
                    ? parsed.escalation_order
                    : '',
        };
    } catch {
        return null;
    }
}

function writeAddDraft(draft: ContactDraft): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        // R1 B2: only non-secret fields are autosaved; phone_e164 is never persisted.
        window.sessionStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify({
                name: draft.name,
                role_label: draft.role_label,
                escalation_order: draft.escalation_order,
            }),
        );
    } catch {
        // Ignore storage quota / private mode failures.
    }
}

function clearAddDraft(): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
        // Ignore storage errors.
    }
}

function ordersMatch(a: number[], b: number[]): boolean {
    if (a.length !== b.length) {
        return false;
    }

    return a.every((value, index) => value === b[index]);
}

function parseServerErrors(payload: unknown): {
    message: string;
    fields: Record<string, string>;
} {
    if (!payload || typeof payload !== 'object') {
        return {
            message: 'The change could not be saved. Try again.',
            fields: {},
        };
    }

    const record = payload as {
        message?: unknown;
        errors?: Record<string, unknown>;
    };
    const fields: Record<string, string> = {};

    if (record.errors && typeof record.errors === 'object') {
        for (const [key, value] of Object.entries(record.errors)) {
            if (Array.isArray(value) && typeof value[0] === 'string') {
                fields[key] = value[0];
            } else if (typeof value === 'string') {
                fields[key] = value;
            }
        }
    }

    const message =
        typeof record.message === 'string' && record.message.trim() !== ''
            ? record.message
            : 'The change could not be saved. Try again.';

    return { message, fields };
}

export function SosContactsSection() {
    const [contacts, setContacts] = useState<SosEmergencyContact[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [showDeactivated, setShowDeactivated] = useState(false);
    const [draftActiveIds, setDraftActiveIds] = useState<number[] | null>(null);
    const [reorderSaving, setReorderSaving] = useState(false);
    const [feedback, setFeedback] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const [addOpen, setAddOpen] = useState(false);
    const [draftRestored, setDraftRestored] = useState(false);
    const [addForm, setAddForm] = useState<AddFormState>({
        name: '',
        role_label: '',
        phone_e164: '',
        escalation_order: '1',
    });
    const [addErrors, setAddErrors] = useState<Record<string, string>>({});
    const [addServerError, setAddServerError] = useState<string | null>(null);
    const [addSaving, setAddSaving] = useState(false);

    const [editingContact, setEditingContact] =
        useState<SosEmergencyContact | null>(null);
    const [editForm, setEditForm] = useState<EditFormState>({
        name: '',
        role_label: '',
        phone_e164: '',
        is_active: true,
    });
    const [editErrors, setEditErrors] = useState<Record<string, string>>({});
    const [editServerError, setEditServerError] = useState<string | null>(null);
    const [editSaving, setEditSaving] = useState(false);

    const [deactivatingContact, setDeactivatingContact] =
        useState<SosEmergencyContact | null>(null);
    const [deactivateSaving, setDeactivateSaving] = useState(false);
    const [deactivateError, setDeactivateError] = useState<string | null>(null);

    const addNameRef = useRef<HTMLInputElement>(null);
    const addRoleRef = useRef<HTMLInputElement>(null);
    const addPhoneRef = useRef<HTMLInputElement>(null);
    const addOrderRef = useRef<HTMLInputElement>(null);

    const editNameRef = useRef<HTMLInputElement>(null);
    const editRoleRef = useRef<HTMLInputElement>(null);
    const editPhoneRef = useRef<HTMLInputElement>(null);

    async function fetchSosContactsList(): Promise<SosEmergencyContact[]> {
        const response = await fetch(
            '/operations/sos-configuration/contacts?include_inactive=1',
            {
                method: 'GET',
                credentials: 'same-origin',
                headers: {
                    Accept: 'application/json',
                    'X-Requested-With': 'XMLHttpRequest',
                },
            },
        );
        const payload = await response.json().catch(() => null);

        if (!response.ok || !Array.isArray(payload?.data)) {
            throw new Error(
                typeof payload?.message === 'string'
                    ? payload.message
                    : 'Emergency contacts could not be loaded.',
            );
        }

        return payload.data as SosEmergencyContact[];
    }

    const loadContacts = useCallback(async () => {
        setLoading(true);
        setLoadError(null);

        try {
            const nextContacts = await fetchSosContactsList();
            setContacts(nextContacts);
            setDraftActiveIds(null);
        } catch (error: unknown) {
            setLoadError(
                error instanceof Error
                    ? error.message
                    : 'Emergency contacts could not be loaded.',
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;

        void fetchSosContactsList()
            .then((nextContacts) => {
                if (!active) {
                    return;
                }

                setContacts(nextContacts);
                setDraftActiveIds(null);
                setLoadError(null);
            })
            .catch((error: unknown) => {
                if (!active) {
                    return;
                }

                setLoadError(
                    error instanceof Error
                        ? error.message
                        : 'Emergency contacts could not be loaded.',
                );
            })
            .finally(() => {
                if (active) {
                    setLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, []);

    const activeContacts = useMemo(
        () =>
            contacts
                .filter((contact) => contact.is_active)
                .slice()
                .sort(
                    (a, b) =>
                        a.escalation_order - b.escalation_order || a.id - b.id,
                ),
        [contacts],
    );

    const inactiveContacts = useMemo(
        () =>
            contacts
                .filter((contact) => !contact.is_active)
                .slice()
                .sort(
                    (a, b) =>
                        a.escalation_order - b.escalation_order || a.id - b.id,
                ),
        [contacts],
    );

    const activeIds = useMemo(
        () => activeContacts.map((contact) => contact.id),
        [activeContacts],
    );

    const displayedActiveContacts = useMemo(() => {
        if (!draftActiveIds) {
            return activeContacts;
        }

        const byId = new Map(
            activeContacts.map((contact) => [contact.id, contact]),
        );

        return draftActiveIds
            .map((id) => byId.get(id))
            .filter((item): item is SosEmergencyContact => item !== undefined);
    }, [activeContacts, draftActiveIds]);

    const isReordering =
        draftActiveIds !== null && !ordersMatch(draftActiveIds, activeIds);

    const hasOpenDialog =
        addOpen || editingContact !== null || deactivatingContact !== null;

    const openAddDialog = () => {
        const defaultOrder = String(activeContacts.length + 1);
        const saved = readAddDraft();
        const hasDraft = Boolean(
            saved &&
            (saved.name.trim() !== '' || saved.role_label.trim() !== ''),
        );

        setAddForm({
            name: saved?.name ?? '',
            role_label: saved?.role_label ?? '',
            phone_e164: '',
            escalation_order:
                saved?.escalation_order && saved.escalation_order.trim() !== ''
                    ? saved.escalation_order
                    : defaultOrder,
        });
        setDraftRestored(hasDraft);
        setAddErrors({});
        setAddServerError(null);
        setActionError(null);
        setAddOpen(true);
    };

    const updateAddField = (field: keyof AddFormState, value: string) => {
        const next = { ...addForm, [field]: value };
        setAddForm(next);
        setAddErrors((prev) => ({ ...prev, [field]: '' }));
        setAddServerError(null);

        if (field !== 'phone_e164') {
            writeAddDraft({
                name: next.name,
                role_label: next.role_label,
                escalation_order: next.escalation_order,
            });
        }
    };

    const handleMove = (index: number, direction: -1 | 1) => {
        const currentIds =
            draftActiveIds !== null ? [...draftActiveIds] : [...activeIds];
        const targetIndex = index + direction;

        if (targetIndex < 0 || targetIndex >= currentIds.length) {
            return;
        }

        const swapped = [...currentIds];
        const [moved] = swapped.splice(index, 1);
        swapped.splice(targetIndex, 0, moved);
        setDraftActiveIds(ordersMatch(swapped, activeIds) ? null : swapped);
        setActionError(null);
    };

    const handleSaveReorder = async () => {
        if (!draftActiveIds || !isReordering) {
            return;
        }

        setReorderSaving(true);
        setActionError(null);
        setFeedback(null);

        try {
            const response = await fetch(
                '/operations/sos-configuration/contacts/reorder',
                {
                    method: 'PUT',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        'X-CSRF-TOKEN': csrfToken(),
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    body: JSON.stringify({ contact_ids: draftActiveIds }),
                },
            );
            const payload = await response.json().catch(() => null);

            if (!response.ok) {
                const parsed = parseServerErrors(payload);
                setActionError(parsed.message);

                return;
            }

            setFeedback(
                'Emergency contact order saved. Recorded in the audit trail.',
            );
            await loadContacts();
        } catch {
            setActionError('Emergency contact order could not be saved.');
        } finally {
            setReorderSaving(false);
        }
    };

    const handleAddSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const nextErrors: Record<string, string> = {};
        const parsedOrder = Number(addForm.escalation_order);

        if (addForm.name.trim() === '') {
            nextErrors.name = 'Enter a contact name.';
        }

        if (addForm.role_label.trim() === '') {
            nextErrors.role_label = 'Enter a role or responsibility.';
        }

        if (!E164_REGEX.test(addForm.phone_e164.trim())) {
            nextErrors.phone_e164 =
                'Enter an international E.164 phone number, e.g. +639171234567.';
        }

        if (
            !Number.isInteger(parsedOrder) ||
            parsedOrder < 1 ||
            parsedOrder > 1000
        ) {
            nextErrors.escalation_order =
                'Enter an escalation order between 1 and 1000.';
        }

        if (Object.keys(nextErrors).length > 0) {
            setAddErrors(nextErrors);

            if (nextErrors.name) {
                addNameRef.current?.focus();
            } else if (nextErrors.role_label) {
                addRoleRef.current?.focus();
            } else if (nextErrors.phone_e164) {
                addPhoneRef.current?.focus();
            } else if (nextErrors.escalation_order) {
                addOrderRef.current?.focus();
            }

            return;
        }

        setAddSaving(true);
        setAddServerError(null);
        setFeedback(null);

        try {
            const response = await fetch(
                '/operations/sos-configuration/contacts',
                {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        'X-CSRF-TOKEN': csrfToken(),
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    body: JSON.stringify({
                        name: addForm.name.trim(),
                        role_label: addForm.role_label.trim(),
                        phone_e164: addForm.phone_e164.trim(),
                        escalation_order: parsedOrder,
                        is_active: true,
                    }),
                },
            );
            const payload = await response.json().catch(() => null);

            if (!response.ok) {
                const parsed = parseServerErrors(payload);
                setAddErrors(parsed.fields);
                setAddServerError(parsed.message);

                return;
            }

            clearAddDraft();
            setAddOpen(false);
            setDraftRestored(false);
            setFeedback(
                `${addForm.name.trim()} added to SOS escalation contacts. Recorded in the audit trail.`,
            );
            await loadContacts();
        } catch {
            setAddServerError('The emergency contact could not be saved.');
        } finally {
            setAddSaving(false);
        }
    };

    const openEditDialog = (contact: SosEmergencyContact) => {
        setEditingContact(contact);
        setEditForm({
            name: contact.name,
            role_label: contact.role_label,
            phone_e164: '',
            is_active: contact.is_active,
        });
        setEditErrors({});
        setEditServerError(null);
        setActionError(null);
    };

    const handleEditSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        if (!editingContact) {
            return;
        }

        const nextErrors: Record<string, string> = {};

        if (editForm.name.trim() === '') {
            nextErrors.name = 'Enter a contact name.';
        }

        if (editForm.role_label.trim() === '') {
            nextErrors.role_label = 'Enter a role or responsibility.';
        }

        if (!E164_REGEX.test(editForm.phone_e164.trim())) {
            nextErrors.phone_e164 =
                'Enter the phone number in E.164 format, e.g. +639171234567.';
        }

        if (Object.keys(nextErrors).length > 0) {
            setEditErrors(nextErrors);

            if (nextErrors.name) {
                editNameRef.current?.focus();
            } else if (nextErrors.role_label) {
                editRoleRef.current?.focus();
            } else if (nextErrors.phone_e164) {
                editPhoneRef.current?.focus();
            }

            return;
        }

        setEditSaving(true);
        setEditServerError(null);
        setFeedback(null);

        try {
            const response = await fetch(
                `/operations/sos-configuration/contacts/${editingContact.id}`,
                {
                    method: 'PUT',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'Content-Type': 'application/json',
                        'X-CSRF-TOKEN': csrfToken(),
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                    body: JSON.stringify({
                        name: editForm.name.trim(),
                        role_label: editForm.role_label.trim(),
                        phone_e164: editForm.phone_e164.trim(),
                        escalation_order: editingContact.escalation_order,
                        is_active: editForm.is_active,
                    }),
                },
            );
            const payload = await response.json().catch(() => null);

            if (!response.ok) {
                const parsed = parseServerErrors(payload);
                setEditErrors(parsed.fields);
                setEditServerError(parsed.message);

                return;
            }

            const savedName = editForm.name.trim();
            setEditingContact(null);
            setFeedback(`${savedName} updated. Recorded in the audit trail.`);
            await loadContacts();
        } catch {
            setEditServerError('The emergency contact could not be updated.');
        } finally {
            setEditSaving(false);
        }
    };

    const handleDeactivate = async () => {
        if (!deactivatingContact) {
            return;
        }

        setDeactivateSaving(true);
        setDeactivateError(null);
        setFeedback(null);

        try {
            const response = await fetch(
                `/operations/sos-configuration/contacts/${deactivatingContact.id}`,
                {
                    method: 'DELETE',
                    credentials: 'same-origin',
                    headers: {
                        Accept: 'application/json',
                        'X-CSRF-TOKEN': csrfToken(),
                        'X-Requested-With': 'XMLHttpRequest',
                    },
                },
            );
            const payload = await response.json().catch(() => null);

            if (!response.ok) {
                const parsed = parseServerErrors(payload);
                setDeactivateError(parsed.message);

                return;
            }

            const removedName = deactivatingContact.name;
            setDeactivatingContact(null);
            setFeedback(
                `${removedName} deactivated. Recorded in the audit trail.`,
            );
            await loadContacts();
        } catch {
            setDeactivateError(
                'The emergency contact could not be deactivated.',
            );
        } finally {
            setDeactivateSaving(false);
        }
    };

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
                    className="flex items-start gap-3 rounded-xl border border-l-4 border-line border-l-danger-solid bg-surface p-4 text-sm text-ink shadow-2xs"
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
                                onClick={() =>
                                    setShowDeactivated((prev) => !prev)
                                }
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
                        <span className="sr-only">
                            Loading emergency contacts
                        </span>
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
                        illustration={
                            <V3Illustration
                                name="empty-incoming-tray"
                                className="mb-3"
                            />
                        }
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
                                            Review escalation order before
                                            saving
                                        </p>
                                        <p className="text-xs text-ink-soft">
                                            Saving updates the 1–N order and
                                            records an audit event.
                                        </p>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="secondary"
                                            disabled={reorderSaving}
                                            onClick={() =>
                                                setDraftActiveIds(null)
                                            }
                                        >
                                            Discard
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="primary"
                                            disabled={reorderSaving}
                                            onClick={() =>
                                                void handleSaveReorder()
                                            }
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
                                                        {index + 1}.{' '}
                                                        {contact.name}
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
                                                        {index + 1}.{' '}
                                                        {contact.name}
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
                                                <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success-strong">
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
                                            disabled={
                                                index === 0 || reorderSaving
                                            }
                                            aria-label={`Move ${contact.name} up`}
                                            onClick={() =>
                                                handleMove(index, -1)
                                            }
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
                                            onClick={() =>
                                                openEditDialog(contact)
                                            }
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

            {/* AF13: Add Contact (Class A StandardDialog) */}
            <StandardDialog
                open={addOpen}
                onClose={() => {
                    if (!addSaving) {
                        setAddOpen(false);
                    }
                }}
                title="Add emergency contact"
                consequence="New contacts are added to the company SOS escalation list and recorded in the audit trail."
                confirmLabel={addSaving ? 'Saving…' : 'Save contact'}
                cancelLabel="Cancel"
                formId="sos-add-contact-form"
                busy={addSaving}
                size="md"
            >
                <form
                    id="sos-add-contact-form"
                    noValidate
                    onSubmit={(event) => void handleAddSubmit(event)}
                    className="space-y-4"
                >
                    {draftRestored && (
                        <p className="text-xs font-medium text-ink-soft">
                            Draft restored (re-enter the phone number before
                            saving).
                        </p>
                    )}

                    {addServerError && (
                        <InlineNotice
                            tone="danger"
                            title="Contact could not be saved"
                            role="alert"
                        >
                            {addServerError}
                        </InlineNotice>
                    )}

                    <FormField
                        label="Name"
                        htmlFor="sos-add-name"
                        required
                        error={addErrors.name}
                        errorId="sos-add-name-error"
                    >
                        <Input
                            ref={addNameRef}
                            id="sos-add-name"
                            value={addForm.name}
                            onChange={(event) =>
                                updateAddField('name', event.target.value)
                            }
                            placeholder="e.g. Elena Morales"
                            autoComplete="name"
                            error={addErrors.name}
                            aria-describedby={
                                addErrors.name
                                    ? 'sos-add-name-error'
                                    : undefined
                            }
                            required
                        />
                    </FormField>

                    <FormField
                        label="Role"
                        htmlFor="sos-add-role"
                        required
                        error={addErrors.role_label}
                        errorId="sos-add-role-error"
                    >
                        <Input
                            ref={addRoleRef}
                            id="sos-add-role"
                            value={addForm.role_label}
                            onChange={(event) =>
                                updateAddField('role_label', event.target.value)
                            }
                            placeholder="e.g. Duty Safety Officer"
                            error={addErrors.role_label}
                            aria-describedby={
                                addErrors.role_label
                                    ? 'sos-add-role-error'
                                    : undefined
                            }
                            required
                        />
                    </FormField>

                    <FormField
                        label="Phone (E.164)"
                        htmlFor="sos-add-phone"
                        required
                        description="E.164 format, e.g. +639171234567"
                        descriptionId="sos-add-phone-hint"
                        error={addErrors.phone_e164}
                        errorId="sos-add-phone-error"
                    >
                        <Input
                            ref={addPhoneRef}
                            id="sos-add-phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            value={addForm.phone_e164}
                            onChange={(event) =>
                                updateAddField('phone_e164', event.target.value)
                            }
                            placeholder="+639171234567"
                            error={addErrors.phone_e164}
                            aria-describedby={
                                addErrors.phone_e164
                                    ? 'sos-add-phone-error'
                                    : 'sos-add-phone-hint'
                            }
                            required
                        />
                    </FormField>

                    <FormField
                        label="Escalation order"
                        htmlFor="sos-add-order"
                        required
                        error={addErrors.escalation_order}
                        errorId="sos-add-order-error"
                    >
                        <Input
                            ref={addOrderRef}
                            id="sos-add-order"
                            type="number"
                            min={1}
                            max={1000}
                            value={addForm.escalation_order}
                            onChange={(event) =>
                                updateAddField(
                                    'escalation_order',
                                    event.target.value,
                                )
                            }
                            error={addErrors.escalation_order}
                            aria-describedby={
                                addErrors.escalation_order
                                    ? 'sos-add-order-error'
                                    : undefined
                            }
                            required
                        />
                    </FormField>
                </form>
            </StandardDialog>

            {/* AF14: Edit Contact (Class A StandardDialog) */}
            <StandardDialog
                open={editingContact !== null}
                onClose={() => {
                    if (!editSaving) {
                        setEditingContact(null);
                    }
                }}
                title="Edit emergency contact"
                consequence="Update contact details and save. Change escalation order directly from the contacts list."
                confirmLabel={editSaving ? 'Saving…' : 'Save contact'}
                cancelLabel="Cancel"
                formId="sos-edit-contact-form"
                busy={editSaving}
                size="md"
            >
                <form
                    id="sos-edit-contact-form"
                    noValidate
                    onSubmit={(event) => void handleEditSubmit(event)}
                    className="space-y-4"
                >
                    {editServerError && (
                        <InlineNotice
                            tone="danger"
                            title="Contact could not be updated"
                            role="alert"
                        >
                            {editServerError}
                        </InlineNotice>
                    )}

                    <FormField
                        label="Name"
                        htmlFor="sos-edit-name"
                        required
                        error={editErrors.name}
                        errorId="sos-edit-name-error"
                    >
                        <Input
                            ref={editNameRef}
                            id="sos-edit-name"
                            value={editForm.name}
                            onChange={(event) => {
                                setEditForm((prev) => ({
                                    ...prev,
                                    name: event.target.value,
                                }));
                                setEditErrors((prev) => ({
                                    ...prev,
                                    name: '',
                                }));
                            }}
                            error={editErrors.name}
                            aria-describedby={
                                editErrors.name
                                    ? 'sos-edit-name-error'
                                    : undefined
                            }
                            required
                        />
                    </FormField>

                    <FormField
                        label="Role"
                        htmlFor="sos-edit-role"
                        required
                        error={editErrors.role_label}
                        errorId="sos-edit-role-error"
                    >
                        <Input
                            ref={editRoleRef}
                            id="sos-edit-role"
                            value={editForm.role_label}
                            onChange={(event) => {
                                setEditForm((prev) => ({
                                    ...prev,
                                    role_label: event.target.value,
                                }));
                                setEditErrors((prev) => ({
                                    ...prev,
                                    role_label: '',
                                }));
                            }}
                            error={editErrors.role_label}
                            aria-describedby={
                                editErrors.role_label
                                    ? 'sos-edit-role-error'
                                    : undefined
                            }
                            required
                        />
                    </FormField>

                    <FormField
                        label="Phone (E.164)"
                        htmlFor="sos-edit-phone"
                        required
                        description="Saved numbers can't be shown. Enter the number again."
                        descriptionId="sos-edit-phone-hint"
                        error={editErrors.phone_e164}
                        errorId="sos-edit-phone-error"
                    >
                        <Input
                            ref={editPhoneRef}
                            id="sos-edit-phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="off"
                            value={editForm.phone_e164}
                            onChange={(event) => {
                                setEditForm((prev) => ({
                                    ...prev,
                                    phone_e164: event.target.value,
                                }));
                                setEditErrors((prev) => ({
                                    ...prev,
                                    phone_e164: '',
                                }));
                            }}
                            placeholder="+639171234567"
                            error={editErrors.phone_e164}
                            aria-describedby={
                                editErrors.phone_e164
                                    ? 'sos-edit-phone-error'
                                    : 'sos-edit-phone-hint'
                            }
                            required
                        />
                    </FormField>

                    {editingContact && !editingContact.is_active && (
                        <label
                            htmlFor="sos-edit-reactivate"
                            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-surface-subtle px-3 py-2 text-sm text-ink"
                        >
                            <input
                                id="sos-edit-reactivate"
                                type="checkbox"
                                checked={editForm.is_active}
                                onChange={(event) =>
                                    setEditForm((prev) => ({
                                        ...prev,
                                        is_active: event.target.checked,
                                    }))
                                }
                                className={cn(
                                    'h-4 w-4 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                )}
                            />
                            <span>Restore this contact as active</span>
                        </label>
                    )}

                    <p className="text-xs text-ink-soft">
                        Change order from the contacts list.
                    </p>
                </form>
            </StandardDialog>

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
                                {deactivatingContact.role_label} · Priority #
                                {deactivatingContact.escalation_order}
                            </p>
                        </div>
                    </div>
                )}
            </DestructiveDialog>
        </div>
    );
}
