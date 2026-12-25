import { Download, FileText } from 'lucide-react';
import { DestructiveDialog, Modal, buttonVariants } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { PersonnelWorkspaceState } from './use-personnel-workspace';

export function CredentialPreviewDialogs({
    state,
}: {
    state: PersonnelWorkspaceState;
}) {
    const {
        previewCred,
        setPreviewCred,
        safePreviewAttachmentUrl,
        deletingTarget,
        setDeletingTarget,
        deletingCred,
        modalTrigger,
        confirmDelete,
    } = state;

    return (
        <>
            {/* Document Preview Modal */}
            {previewCred && previewCred.attachment && (
                <Modal
                    open
                    returnFocusTo={modalTrigger}
                    onClose={() => setPreviewCred(null)}
                    title={previewCred.credential_type}
                    description={previewCred.attachment.original_filename}
                    size="xl"
                >
                    {previewCred.attachment.mime_type.startsWith('image/') ? (
                        safePreviewAttachmentUrl ? (
                            <img
                                src={safePreviewAttachmentUrl}
                                alt={previewCred.credential_type}
                                className="max-h-[60vh] w-full rounded-md object-contain"
                            />
                        ) : (
                            <div className="flex min-h-[200px] items-center justify-center">
                                <p
                                    role="alert"
                                    className="max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                                >
                                    Preview blocked: attachment URL is not from
                                    a verified same-origin source.
                                </p>
                            </div>
                        )
                    ) : (
                        <div className="flex flex-col items-center justify-center py-10 text-center">
                            <FileText
                                className="h-14 w-14 text-ink-soft"
                                aria-hidden="true"
                            />
                            <p className="mt-3 text-sm font-semibold text-ink">
                                {previewCred.attachment.original_filename}
                            </p>
                            <p className="text-xs text-ink-soft">
                                PDF Document &bull;{' '}
                                {Math.round(
                                    previewCred.attachment.size_bytes / 1024,
                                )}{' '}
                                KB
                            </p>
                            {safePreviewAttachmentUrl ? (
                                <a
                                    href={safePreviewAttachmentUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={cn(
                                        'mt-4',
                                        buttonVariants({
                                            variant: 'secondary',
                                            size: 'sm',
                                        }),
                                    )}
                                >
                                    <Download
                                        className="h-4 w-4"
                                        aria-hidden="true"
                                    />
                                    Download PDF Document
                                </a>
                            ) : (
                                <p
                                    role="alert"
                                    className="mt-4 max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                                >
                                    Download blocked: attachment URL is not from
                                    a verified same-origin source.
                                </p>
                            )}
                        </div>
                    )}
                </Modal>
            )}
            <DestructiveDialog
                open={deletingTarget !== null}
                onClose={() => {
                    if (!deletingCred) {
                        setDeletingTarget(null);
                    }
                }}
                title="Remove credential?"
                consequence="This removes the credential from this person's active record and records an audit event."
                confirmLabel={deletingCred ? 'Removing…' : 'Remove credential'}
                safeLabel="Keep credential"
                busy={deletingCred}
                onConfirm={confirmDelete}
                size="md"
            >
                {deletingTarget && (
                    <div className="rounded-xl border border-line bg-surface-subtle p-3.5 text-xs">
                        <p className="font-semibold text-ink">
                            {deletingTarget.cred.credential_type}
                        </p>
                        <p className="mt-0.5 font-mono text-ink-soft">
                            {deletingTarget.cred.credential_number}
                        </p>
                    </div>
                )}
            </DestructiveDialog>
        </>
    );
}
