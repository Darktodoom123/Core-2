import {
    FormField,
    InlineNotice,
    Input,
    StandardDialog,
} from '@/components/ui';
import type { SosContactsState } from './use-sos-contacts';

export function SosAddContactDialog({ state }: { state: SosContactsState }) {
    // Split out of SosContactsSection, which React Compiler cannot compile (useSosContacts has try/finally), so this code has never been memoised; keep it opted out until memoising it is tested.
    'use no memo';

    const {
        addOpen,
        setAddOpen,
        draftRestored,
        addForm,
        addErrors,
        addServerError,
        addSaving,
        addNameRef,
        addRoleRef,
        addPhoneRef,
        addOrderRef,
        updateAddField,
        handleAddSubmit,
    } = state;

    return (
        <>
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
        </>
    );
}
