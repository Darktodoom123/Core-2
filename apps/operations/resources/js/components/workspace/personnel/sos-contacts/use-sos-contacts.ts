import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { csrfHeaders } from '@/lib/csrf';
import {
    E164_REGEX,
    clearAddDraft,
    ordersMatch,
    parseServerErrors,
    readAddDraft,
    writeAddDraft,
} from './sos-contacts-helpers';
import type {
    AddFormState,
    EditFormState,
    SosEmergencyContact,
} from './sos-contacts-types';

export function useSosContacts() {
    // React Compiler cannot compile the try/finally blocks in the SOS contacts section, so it has never been memoised; keep it opted out until that is tested.
    'use no memo';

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
                        'X-Requested-With': 'XMLHttpRequest',
                        ...csrfHeaders(),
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
                        'X-Requested-With': 'XMLHttpRequest',
                        ...csrfHeaders(),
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
                        'X-Requested-With': 'XMLHttpRequest',
                        ...csrfHeaders(),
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
                        'X-Requested-With': 'XMLHttpRequest',
                        ...csrfHeaders(),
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

    return {
        contacts,
        setContacts,
        loading,
        setLoading,
        loadError,
        setLoadError,
        showDeactivated,
        setShowDeactivated,
        draftActiveIds,
        setDraftActiveIds,
        reorderSaving,
        setReorderSaving,
        feedback,
        setFeedback,
        actionError,
        setActionError,
        addOpen,
        setAddOpen,
        draftRestored,
        setDraftRestored,
        addForm,
        setAddForm,
        addErrors,
        setAddErrors,
        addServerError,
        setAddServerError,
        addSaving,
        setAddSaving,
        editingContact,
        setEditingContact,
        editForm,
        setEditForm,
        editErrors,
        setEditErrors,
        editServerError,
        setEditServerError,
        editSaving,
        setEditSaving,
        deactivatingContact,
        setDeactivatingContact,
        deactivateSaving,
        setDeactivateSaving,
        deactivateError,
        setDeactivateError,
        addNameRef,
        addRoleRef,
        addPhoneRef,
        addOrderRef,
        editNameRef,
        editRoleRef,
        editPhoneRef,
        fetchSosContactsList,
        loadContacts,
        activeContacts,
        inactiveContacts,
        activeIds,
        displayedActiveContacts,
        isReordering,
        hasOpenDialog,
        openAddDialog,
        updateAddField,
        handleMove,
        handleSaveReorder,
        handleAddSubmit,
        openEditDialog,
        handleEditSubmit,
        handleDeactivate,
    };
}

export type SosContactsState = ReturnType<typeof useSosContacts>;
