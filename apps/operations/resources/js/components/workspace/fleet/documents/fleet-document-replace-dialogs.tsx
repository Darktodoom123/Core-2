import { Paperclip, Upload } from 'lucide-react';
import { Button, DestructiveDialog, Modal } from '@/components/ui';
import {
    ACCEPTED_DOCUMENT_MIMES,
    fieldClass,
    fileInputClass,
    formatFileSize,
    textareaClass,
    todayIsoDate,
} from './fleet-documents-helpers';
import type { FleetDocumentsState } from './use-fleet-documents';

export function FleetDocumentReplaceDialogs({
    state,
}: {
    state: FleetDocumentsState;
}) {
    const {
        asset,
        replacingDoc,
        setReplacingDoc,
        deletingDoc,
        setDeletingDoc,
        deletingBusy,
        replaceForm,
        submitReplace,
        confirmDelete,
    } = state;

    return (
        <>
            <Modal
                open={replacingDoc !== null}
                onClose={() => setReplacingDoc(null)}
                title="Replace Document Attachment"
                description={
                    replacingDoc
                        ? `Upload a renewed or superseding file for “${replacingDoc.title}”.`
                        : undefined
                }
                size="md"
                closeOnBackdrop={false}
                footer={
                    <>
                        <Button
                            variant="secondary"
                            onClick={() => setReplacingDoc(null)}
                            disabled={replaceForm.processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            form={`document-replace-form-${asset.id}`}
                            disabled={
                                replaceForm.processing || !replaceForm.data.file
                            }
                        >
                            <Upload className="h-3.5 w-3.5" />
                            {replaceForm.processing
                                ? 'Uploading…'
                                : 'Upload replacement'}
                        </Button>
                    </>
                }
            >
                {replacingDoc && (
                    <form
                        id={`document-replace-form-${asset.id}`}
                        onSubmit={submitReplace}
                        className="space-y-4"
                        noValidate
                    >
                        {Object.entries(replaceForm.errors)
                            .filter(
                                ([key, value]) =>
                                    !['file', 'expires_at', 'notes'].includes(
                                        key,
                                    ) && Boolean(value),
                            )
                            .map(([key, value]) => (
                                <p
                                    key={key}
                                    role="alert"
                                    className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs font-medium text-danger-strong"
                                >
                                    {value}
                                </p>
                            ))}
                        {replacingDoc.attachment && (
                            <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-subtle px-3 py-2.5 text-xs text-ink-soft">
                                <Paperclip
                                    className="h-3.5 w-3.5 shrink-0"
                                    aria-hidden="true"
                                />
                                <span className="font-semibold text-ink">
                                    Current file:
                                </span>
                                <span className="min-w-0 truncate">
                                    {replacingDoc.attachment.original_filename}
                                </span>
                                <span className="shrink-0 tabular-nums">
                                    ·{' '}
                                    {formatFileSize(
                                        replacingDoc.attachment.size_bytes,
                                    )}
                                </span>
                            </div>
                        )}

                        <div>
                            <label
                                htmlFor={`replace-document-file-${replacingDoc.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                New Attachment File (PDF or Image, max 10MB) *
                            </label>
                            <input
                                id={`replace-document-file-${replacingDoc.id}`}
                                type="file"
                                data-autofocus
                                accept={ACCEPTED_DOCUMENT_MIMES}
                                onChange={(e) =>
                                    replaceForm.setData(
                                        'file',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                                aria-invalid={
                                    replaceForm.errors.file ? true : undefined
                                }
                                aria-describedby={
                                    replaceForm.errors.file
                                        ? `replace-document-file-error-${replacingDoc.id}`
                                        : undefined
                                }
                                className={fileInputClass}
                            />
                            {replaceForm.errors.file && (
                                <p
                                    id={`replace-document-file-error-${replacingDoc.id}`}
                                    role="alert"
                                    className="mt-1 text-xs text-danger"
                                >
                                    {replaceForm.errors.file}
                                </p>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={`replace-document-expires-at-${replacingDoc.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Updated Expiration Date
                            </label>
                            <input
                                id={`replace-document-expires-at-${replacingDoc.id}`}
                                type="date"
                                value={replaceForm.data.expires_at}
                                disabled={!replaceForm.data.expires_at}
                                onChange={(e) =>
                                    replaceForm.setData(
                                        'expires_at',
                                        e.target.value,
                                    )
                                }
                                className={fieldClass}
                            />
                            <label className="mt-2 flex items-center gap-2 text-xs text-ink-soft">
                                <input
                                    type="checkbox"
                                    checked={!replaceForm.data.expires_at}
                                    onChange={(e) =>
                                        replaceForm.setData(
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
                            {replaceForm.errors.expires_at && (
                                <p
                                    role="alert"
                                    className="mt-1 text-xs text-danger"
                                >
                                    {replaceForm.errors.expires_at}
                                </p>
                            )}
                        </div>

                        <div>
                            <label
                                htmlFor={`replace-document-notes-${replacingDoc.id}`}
                                className="block text-sm font-medium text-ink"
                            >
                                Update Notes / Renewal Details
                            </label>
                            <textarea
                                id={`replace-document-notes-${replacingDoc.id}`}
                                rows={2}
                                value={replaceForm.data.notes}
                                onChange={(e) =>
                                    replaceForm.setData('notes', e.target.value)
                                }
                                placeholder="e.g. Renewed for FY 2026-2027 by LTO central office."
                                className={textareaClass}
                            />
                            {replaceForm.errors.notes && (
                                <p className="mt-1 text-xs text-danger">
                                    {replaceForm.errors.notes}
                                </p>
                            )}
                        </div>
                    </form>
                )}
            </Modal>
            <DestructiveDialog
                open={Boolean(deletingDoc)}
                onClose={() => {
                    if (!deletingBusy) {
                        setDeletingDoc(null);
                    }
                }}
                title="Remove document?"
                consequence={
                    deletingDoc
                        ? `${deletingDoc.title} will be removed from ${asset.code}'s compliance records. This action is recorded in audit logs.`
                        : 'This document will be removed from compliance records. This action is recorded in audit logs.'
                }
                safeLabel="Keep document"
                confirmLabel={deletingBusy ? 'Removing…' : 'Remove document'}
                busy={deletingBusy}
                onConfirm={confirmDelete}
            />
        </>
    );
}
