import { Upload } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { FleetInput } from '@/components/workspace/fleet/fleet-input';
import {
    ACCEPTED_DOCUMENT_MIMES,
    CATEGORIES,
    fileInputClass,
} from './fleet-documents-helpers';
import type { FleetDocumentsState } from './use-fleet-documents';

export function FleetDocumentUploadModal({
    state,
}: {
    state: FleetDocumentsState;
}) {
    const {
        asset,
        canManage,
        showUploadForm,
        renewing,
        form,
        submitUpload,
        closeUploadDialog,
    } = state;

    return (
        <Modal
            open={showUploadForm && canManage}
            onClose={closeUploadDialog}
            title={
                renewing ? `Renew ${renewing.label}` : 'Add compliance document'
            }
            description={`${asset.code} · ${asset.name ?? 'Fleet asset'}`}
            size="md"
            closeOnBackdrop={false}
            contentClassName="p-5 sm:p-6"
            footer={
                <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs leading-5 text-ink-soft">
                        Your unfinished entries remain if you close this dialog.
                    </p>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row">
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={closeUploadDialog}
                            aria-label="Close document dialog"
                            disabled={form.processing}
                        >
                            Close
                        </Button>
                        <Button
                            type="submit"
                            form={`document-upload-form-${asset.id}`}
                            variant="primary"
                            disabled={form.processing || !form.data.file}
                            className="flex items-center gap-1.5"
                        >
                            <Upload className="h-3.5 w-3.5" />
                            {form.processing ? 'Uploading…' : 'Upload document'}
                        </Button>
                    </div>
                </div>
            }
        >
            <form
                id={`document-upload-form-${asset.id}`}
                onSubmit={submitUpload}
                className="space-y-5"
                noValidate
            >
                <div>
                    <h3 className="text-base font-semibold text-ink">
                        Upload Authorized Permit / Certificate
                    </h3>
                    <p className="mt-1 text-sm leading-5 text-ink-soft">
                        Add the compliance record and its source file so
                        dispatchers can verify it before assignment.
                    </p>
                </div>

                <div
                    role="note"
                    className="rounded-lg bg-surface-subtle p-3.5 text-xs leading-5 text-ink-soft"
                >
                    Expired or expiring documents are surfaced first in the
                    asset record. Verify the issuing authority and dates before
                    uploading.
                </div>

                <section
                    aria-labelledby={`document-identity-${asset.id}`}
                    className="space-y-3"
                >
                    <div>
                        <h4
                            id={`document-identity-${asset.id}`}
                            className="text-sm font-semibold text-ink"
                        >
                            Document identity
                        </h4>
                        <p className="mt-1 text-xs leading-5 text-ink-soft">
                            Use the same title and number shown on the source
                            permit or certificate.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label
                                htmlFor={`document-category-${asset.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Category *
                            </label>
                            <select
                                id={`document-category-${asset.id}`}
                                value={form.data.category}
                                data-autofocus
                                onChange={(e) =>
                                    form.setData('category', e.target.value)
                                }
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            >
                                {CATEGORIES.map((c) => (
                                    <option key={c.value} value={c.value}>
                                        {c.label}
                                    </option>
                                ))}
                            </select>
                            {form.errors.category && (
                                <p className="mt-1 text-xs text-danger">
                                    {form.errors.category}
                                </p>
                            )}
                        </div>

                        <div>
                            <FleetInput
                                label="Document Title"
                                required
                                value={form.data.title}
                                onChange={(val) => form.setData('title', val)}
                                placeholder="e.g. DPWH Special Transit Permit"
                            />
                            {form.errors.title && (
                                <p className="mt-1 text-xs text-danger">
                                    {form.errors.title}
                                </p>
                            )}
                        </div>

                        <div className="sm:col-span-2">
                            <FleetInput
                                label="Document / Permit Number"
                                value={form.data.document_number}
                                onChange={(val) =>
                                    form.setData('document_number', val)
                                }
                                placeholder="e.g. DPWH-NCR-2026-SP-8821"
                            />
                            {form.errors.document_number && (
                                <p className="mt-1 text-xs text-danger">
                                    {form.errors.document_number}
                                </p>
                            )}
                        </div>
                    </div>
                </section>

                <section
                    aria-labelledby={`document-validity-${asset.id}`}
                    className="space-y-3 border-t border-line pt-4"
                >
                    <div>
                        <h4
                            id={`document-validity-${asset.id}`}
                            className="text-sm font-semibold text-ink"
                        >
                            Authority and validity
                        </h4>
                        <p className="mt-1 text-xs leading-5 text-ink-soft">
                            These fields determine the status dispatchers and
                            field operators see.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                            <FleetInput
                                label="Issuing Authority"
                                value={form.data.issuing_authority}
                                onChange={(val) =>
                                    form.setData('issuing_authority', val)
                                }
                                placeholder="e.g. Department of Public Works and Highways"
                            />
                            {form.errors.issuing_authority && (
                                <p className="mt-1 text-xs text-danger">
                                    {form.errors.issuing_authority}
                                </p>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={`document-issued-at-${asset.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Issued Date
                            </label>
                            <input
                                id={`document-issued-at-${asset.id}`}
                                type="date"
                                value={form.data.issued_at}
                                onChange={(e) =>
                                    form.setData('issued_at', e.target.value)
                                }
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                            {form.errors.issued_at && (
                                <p className="mt-1 text-xs text-danger">
                                    {form.errors.issued_at}
                                </p>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={`document-expires-at-${asset.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Expiry Date
                            </label>
                            <input
                                id={`document-expires-at-${asset.id}`}
                                type="date"
                                value={form.data.expires_at}
                                disabled={!form.data.expires_at}
                                onChange={(e) =>
                                    form.setData('expires_at', e.target.value)
                                }
                                className="mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-soft"
                            />
                            {form.errors.expires_at && (
                                <p className="mt-1 text-xs text-danger">
                                    {form.errors.expires_at}
                                </p>
                            )}
                            <label className="mt-2 flex items-center gap-2 text-xs text-ink-soft">
                                <input
                                    type="checkbox"
                                    checked={!form.data.expires_at}
                                    onChange={(e) => {
                                        if (e.target.checked) {
                                            form.setData('expires_at', '');
                                        } else {
                                            const today = new Date();
                                            form.setData(
                                                'expires_at',
                                                today
                                                    .toISOString()
                                                    .slice(0, 10),
                                            );
                                        }
                                    }}
                                    className="h-4 w-4 rounded border-line-strong text-ink focus-visible:ring-2 focus-visible:ring-focus-ring"
                                />
                                No expiration date
                            </label>
                        </div>
                    </div>
                </section>

                <section
                    aria-labelledby={`document-notes-heading-${asset.id}`}
                    className="space-y-3 border-t border-line pt-4"
                >
                    <div>
                        <h4
                            id={`document-notes-heading-${asset.id}`}
                            className="text-sm font-semibold text-ink"
                        >
                            Operating restrictions
                        </h4>
                        <p className="mt-1 text-xs leading-5 text-ink-soft">
                            Record route, time-window, or dispatch conditions
                            that operators must see.
                        </p>
                    </div>
                    <textarea
                        id={`document-notes-${asset.id}`}
                        rows={3}
                        value={form.data.notes}
                        onChange={(e) => form.setData('notes', e.target.value)}
                        placeholder="e.g. Permits off-peak transit along C-5 and EDSA (10 PM to 4 AM)."
                        className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                    />
                    {form.errors.notes && (
                        <p className="text-xs text-danger">
                            {form.errors.notes}
                        </p>
                    )}
                </section>

                <section
                    aria-labelledby={`document-attachment-heading-${asset.id}`}
                    className="space-y-3 border-t border-line pt-4"
                >
                    <div>
                        <h4
                            id={`document-attachment-heading-${asset.id}`}
                            className="text-sm font-semibold text-ink"
                        >
                            Source attachment
                        </h4>
                        <p className="mt-1 text-xs leading-5 text-ink-soft">
                            Upload the source PDF or image. Maximum file size is
                            10 MB.
                        </p>
                    </div>
                    <label
                        htmlFor={`document-file-${asset.id}`}
                        className="block text-sm font-medium text-ink"
                    >
                        Document Attachment (PDF or Image, max 10MB) *
                    </label>
                    <input
                        id={`document-file-${asset.id}`}
                        type="file"
                        accept={ACCEPTED_DOCUMENT_MIMES}
                        onChange={(e) =>
                            form.setData('file', e.target.files?.[0] ?? null)
                        }
                        aria-invalid={form.errors.file ? true : undefined}
                        aria-describedby={
                            form.errors.file
                                ? `document-file-error-${asset.id}`
                                : undefined
                        }
                        className={fileInputClass}
                    />
                    {form.data.file && (
                        <p className="text-xs text-ink-soft">
                            Selected: {form.data.file.name} ·{' '}
                            {(form.data.file.size / 1024 / 1024).toFixed(2)} MB
                        </p>
                    )}
                    {form.errors.file && (
                        <p
                            id={`document-file-error-${asset.id}`}
                            role="alert"
                            className="text-xs text-danger"
                        >
                            {form.errors.file}
                        </p>
                    )}
                </section>
            </form>
        </Modal>
    );
}
