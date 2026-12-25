import { Button, Modal } from '@/components/ui';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import {
    CATEGORIES,
    fieldClass,
    textareaClass,
    todayIsoDate,
} from './fleet-documents-helpers';
import type { FleetDocumentsState } from './use-fleet-documents';

export function FleetDocumentEditModal({
    state,
}: {
    state: FleetDocumentsState;
}) {
    const { asset, editingDoc, setEditingDoc, editForm, submitEdit } = state;

    return (
        <Modal
            open={editingDoc !== null}
            onClose={() => setEditingDoc(null)}
            title="Edit Document Metadata"
            description={`Update compliance certificate details and operating status for ${asset.code}.`}
            size="lg"
            closeOnBackdrop={false}
            footer={
                <>
                    <Button
                        variant="secondary"
                        onClick={() => setEditingDoc(null)}
                        disabled={editForm.processing}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant="primary"
                        form={`document-edit-form-${asset.id}`}
                        disabled={editForm.processing}
                    >
                        {editForm.processing ? 'Saving…' : 'Save changes'}
                    </Button>
                </>
            }
        >
            {editingDoc && (
                <form
                    id={`document-edit-form-${asset.id}`}
                    onSubmit={submitEdit}
                    className="space-y-4"
                    noValidate
                >
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor={`edit-document-category-${editingDoc.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Category *
                            </label>
                            <select
                                id={`edit-document-category-${editingDoc.id}`}
                                value={editForm.data.category}
                                data-autofocus
                                onChange={(e) =>
                                    editForm.setData('category', e.target.value)
                                }
                                className={fieldClass}
                            >
                                {CATEGORIES.map((c) => (
                                    <option key={c.value} value={c.value}>
                                        {c.label}
                                    </option>
                                ))}
                            </select>
                            {editForm.errors.category && (
                                <p className="mt-1 text-xs text-danger">
                                    {editForm.errors.category}
                                </p>
                            )}
                        </div>

                        <FleetInput
                            label="Document Title"
                            required
                            value={editForm.data.title}
                            error={editForm.errors.title}
                            onChange={(val) => editForm.setData('title', val)}
                            placeholder="Document title"
                        />

                        <FleetInput
                            label="Document / Permit Number"
                            value={editForm.data.document_number}
                            error={editForm.errors.document_number}
                            onChange={(val) =>
                                editForm.setData('document_number', val)
                            }
                            placeholder="e.g. DPWH-NCR-2026-SP-8821"
                        />

                        <FleetInput
                            label="Issuing Authority"
                            value={editForm.data.issuing_authority}
                            error={editForm.errors.issuing_authority}
                            onChange={(val) =>
                                editForm.setData('issuing_authority', val)
                            }
                            placeholder="Issuing agency"
                        />

                        <div>
                            <label
                                htmlFor={`edit-document-issued-at-${editingDoc.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Issued Date
                            </label>
                            <input
                                id={`edit-document-issued-at-${editingDoc.id}`}
                                type="date"
                                value={editForm.data.issued_at}
                                onChange={(e) =>
                                    editForm.setData(
                                        'issued_at',
                                        e.target.value,
                                    )
                                }
                                className={fieldClass}
                            />
                            {editForm.errors.issued_at && (
                                <p className="mt-1 text-xs text-danger">
                                    {editForm.errors.issued_at}
                                </p>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={`edit-document-expires-at-${editingDoc.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Expiry Date
                            </label>
                            <input
                                id={`edit-document-expires-at-${editingDoc.id}`}
                                type="date"
                                value={editForm.data.expires_at}
                                disabled={!editForm.data.expires_at}
                                onChange={(e) =>
                                    editForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className={fieldClass}
                            />
                            <label className="mt-2 flex items-center gap-2 text-xs text-ink-soft">
                                <input
                                    type="checkbox"
                                    checked={!editForm.data.expires_at}
                                    onChange={(e) =>
                                        editForm.setData(
                                            'expires_at',
                                            e.target.checked
                                                ? ''
                                                : todayIsoDate(),
                                        )
                                    }
                                    className="h-4 w-4 rounded border-line-strong text-ink focus-visible:ring-2 focus-visible:ring-focus-ring"
                                />
                                No expiration date
                            </label>
                            {editForm.errors.expires_at && (
                                <p className="mt-1 text-xs text-danger">
                                    {editForm.errors.expires_at}
                                </p>
                            )}
                        </div>
                    </div>

                    <div>
                        <label
                            htmlFor={`edit-document-status-${editingDoc.id}`}
                            className="block text-sm font-medium text-ink"
                        >
                            Document Status
                        </label>
                        <select
                            id={`edit-document-status-${editingDoc.id}`}
                            value={editForm.data.status}
                            onChange={(e) =>
                                editForm.setData('status', e.target.value)
                            }
                            className={fieldClass}
                        >
                            <option value="active">Active</option>
                            <option value="revoked">Revoked</option>
                            <option value="superseded">Superseded</option>
                        </select>
                        {editForm.errors.status && (
                            <p className="mt-1 text-xs text-danger">
                                {editForm.errors.status}
                            </p>
                        )}
                    </div>

                    <div>
                        <label
                            htmlFor={`edit-document-notes-${editingDoc.id}`}
                            className="block text-sm font-medium text-ink"
                        >
                            Notes / Operating Restrictions
                        </label>
                        <textarea
                            id={`edit-document-notes-${editingDoc.id}`}
                            rows={3}
                            value={editForm.data.notes}
                            onChange={(e) =>
                                editForm.setData('notes', e.target.value)
                            }
                            placeholder="Operating conditions or restrictions..."
                            className={textareaClass}
                        />
                        {editForm.errors.notes && (
                            <p className="mt-1 text-xs text-danger">
                                {editForm.errors.notes}
                            </p>
                        )}
                    </div>
                </form>
            )}
        </Modal>
    );
}
