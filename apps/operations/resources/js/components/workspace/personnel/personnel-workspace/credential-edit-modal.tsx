import { Button, Modal } from '@/components/ui';
import { FieldError } from './personnel-credential-helpers';
import type { PersonnelWorkspaceState } from './use-personnel-workspace';

export function CredentialEditModal({
    state,
}: {
    state: PersonnelWorkspaceState;
}) {
    const {
        editingTarget,
        setEditingTarget,
        modalTrigger,
        editForm,
        handleEditSubmit,
    } = state;

    return (
        <>
            {/* Edit Metadata & Status Modal */}
            {editingTarget && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => {
                        if (!editForm.processing) {
                            setEditingTarget(null);
                        }
                    }}
                    title="Edit Credential Metadata"
                    description={`${editingTarget.user.name} · ${editingTarget.cred.credential_number}`}
                    size="md"
                    footer={
                        <div className="flex justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={editForm.processing}
                                onClick={() => setEditingTarget(null)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                form="edit-credential-form"
                                variant="primary"
                                disabled={editForm.processing}
                            >
                                {editForm.processing
                                    ? 'Saving...'
                                    : 'Update credential'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id="edit-credential-form"
                        onSubmit={handleEditSubmit}
                        className="space-y-4"
                    >
                        <div>
                            <label
                                htmlFor="edit-credential-status"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Status
                            </label>
                            <select
                                id="edit-credential-status"
                                aria-invalid={Boolean(editForm.errors.status)}
                                aria-describedby={
                                    editForm.errors.status
                                        ? 'edit-credential-status-error'
                                        : undefined
                                }
                                value={editForm.data.status}
                                onChange={(e) =>
                                    editForm.setData('status', e.target.value)
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                <option value="active">Active</option>
                                <option value="revoked">Revoked</option>
                                <option value="superseded">Superseded</option>
                            </select>
                            <FieldError
                                id="edit-credential-status-error"
                                message={editForm.errors.status}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-type"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential Type / Title
                            </label>
                            <input
                                id="edit-credential-type"
                                aria-invalid={Boolean(
                                    editForm.errors.credential_type,
                                )}
                                aria-describedby={
                                    editForm.errors.credential_type
                                        ? 'edit-credential-type-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={editForm.data.credential_type}
                                onChange={(e) =>
                                    editForm.setData(
                                        'credential_type',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-type-error"
                                message={editForm.errors.credential_type}
                            />
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-number"
                                className="block text-xs font-semibold text-ink"
                            >
                                Credential / License Number
                            </label>
                            <input
                                id="edit-credential-number"
                                aria-invalid={Boolean(
                                    editForm.errors.credential_number,
                                )}
                                aria-describedby={
                                    editForm.errors.credential_number
                                        ? 'edit-credential-number-error'
                                        : undefined
                                }
                                type="text"
                                required
                                value={editForm.data.credential_number}
                                onChange={(e) =>
                                    editForm.setData(
                                        'credential_number',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-number-error"
                                message={editForm.errors.credential_number}
                            />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                                <label
                                    htmlFor="edit-credential-authority"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issuing Authority
                                </label>
                                <input
                                    id="edit-credential-authority"
                                    aria-invalid={Boolean(
                                        editForm.errors.issuing_authority,
                                    )}
                                    aria-describedby={
                                        editForm.errors.issuing_authority
                                            ? 'edit-credential-authority-error'
                                            : undefined
                                    }
                                    type="text"
                                    value={editForm.data.issuing_authority}
                                    onChange={(e) =>
                                        editForm.setData(
                                            'issuing_authority',
                                            e.target.value,
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="edit-credential-authority-error"
                                    message={editForm.errors.issuing_authority}
                                />
                            </div>
                            <div>
                                <label
                                    htmlFor="edit-credential-issued-at"
                                    className="block text-xs font-semibold text-ink"
                                >
                                    Issued Date
                                </label>
                                <input
                                    id="edit-credential-issued-at"
                                    aria-invalid={Boolean(
                                        editForm.errors.issued_at,
                                    )}
                                    aria-describedby={
                                        editForm.errors.issued_at
                                            ? 'edit-credential-issued-at-error'
                                            : undefined
                                    }
                                    type="date"
                                    value={editForm.data.issued_at}
                                    onChange={(e) =>
                                        editForm.setData(
                                            'issued_at',
                                            e.target.value,
                                        )
                                    }
                                    className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <FieldError
                                    id="edit-credential-issued-at-error"
                                    message={editForm.errors.issued_at}
                                />
                            </div>
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-expires-at"
                                className="block text-xs font-semibold text-ink"
                            >
                                Expiration Date
                            </label>
                            <input
                                id="edit-credential-expires-at"
                                aria-invalid={Boolean(
                                    editForm.errors.expires_at,
                                )}
                                aria-describedby={
                                    editForm.errors.expires_at
                                        ? 'edit-credential-expires-at-error'
                                        : undefined
                                }
                                type="date"
                                value={editForm.data.expires_at}
                                onChange={(e) =>
                                    editForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className="mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-expires-at-error"
                                message={editForm.errors.expires_at}
                            />
                            <span className="mt-0.5 block text-[11px] text-ink-soft">
                                Leave blank if no expiration date is specified.
                            </span>
                        </div>
                        <div>
                            <label
                                htmlFor="edit-credential-notes"
                                className="block text-xs font-semibold text-ink"
                            >
                                Operational Notes / Conditions
                            </label>
                            <textarea
                                id="edit-credential-notes"
                                aria-invalid={Boolean(editForm.errors.notes)}
                                aria-describedby={
                                    editForm.errors.notes
                                        ? 'edit-credential-notes-error'
                                        : undefined
                                }
                                value={editForm.data.notes}
                                onChange={(e) =>
                                    editForm.setData('notes', e.target.value)
                                }
                                rows={2}
                                className="mt-1 min-h-20 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            <FieldError
                                id="edit-credential-notes-error"
                                message={editForm.errors.notes}
                            />
                        </div>
                    </form>
                </Modal>
            )}
        </>
    );
}
