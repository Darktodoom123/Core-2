import {
    FormField,
    InlineNotice,
    Input,
    StandardDialog,
} from '@/components/ui';
import { cn } from '@/lib/utils';
import type { SosContactsState } from './use-sos-contacts';

export function SosEditContactDialog({ state }: { state: SosContactsState }) {
    // Split out of SosContactsSection, which React Compiler cannot compile (useSosContacts has try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        editingContact,
        setEditingContact,
        editForm,
        setEditForm,
        editErrors,
        setEditErrors,
        editServerError,
        editSaving,
        editNameRef,
        editRoleRef,
        editPhoneRef,
        handleEditSubmit,
    } = state;

    return (
        <>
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
                </form>
            </StandardDialog>
        </>
    );
}
