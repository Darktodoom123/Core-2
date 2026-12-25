import { Download } from 'lucide-react';
import { Button, Modal, buttonVariants } from '@/components/ui';
import { formatFileSize } from './fleet-documents-helpers';
import type { FleetDocumentsState } from './use-fleet-documents';

export function FleetDocumentPreviewModal({
    state,
}: {
    state: FleetDocumentsState;
}) {
    const { previewDoc, setPreviewDoc, safePreviewUrl, safeInlinePreviewUrl } =
        state;

    return (
        <Modal
            open={Boolean(previewDoc?.attachment)}
            onClose={() => setPreviewDoc(null)}
            title={previewDoc?.title}
            description={
                previewDoc
                    ? [
                          previewDoc.category_label,
                          previewDoc.document_number,
                          previewDoc.issuing_authority
                              ? `Issued by ${previewDoc.issuing_authority}`
                              : null,
                      ]
                          .filter(Boolean)
                          .join(' · ')
                    : undefined
            }
            size="xl"
            contentClassName="bg-surface-subtle p-3 sm:p-4"
            footer={
                previewDoc?.attachment && (
                    <div className="flex w-full flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <span className="truncate text-xs text-ink-soft">
                            {previewDoc.attachment.original_filename} ·{' '}
                            {formatFileSize(previewDoc.attachment.size_bytes)}
                        </span>
                        <div className="flex shrink-0 items-center gap-2">
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setPreviewDoc(null)}
                            >
                                Close
                            </Button>
                            {safePreviewUrl && (
                                <a
                                    href={safePreviewUrl}
                                    download={
                                        previewDoc.attachment.original_filename
                                    }
                                    className={buttonVariants({
                                        variant: 'primary',
                                        size: 'sm',
                                    })}
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Download File
                                </a>
                            )}
                        </div>
                    </div>
                )
            }
        >
            {previewDoc?.attachment && (
                <div className="flex min-h-[300px] items-center justify-center">
                    {!safePreviewUrl ? (
                        <p
                            role="alert"
                            className="max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                        >
                            Preview blocked: attachment URL is not from a
                            verified same-origin source.
                        </p>
                    ) : previewDoc.attachment.mime_type.startsWith('image/') ? (
                        <img
                            src={safePreviewUrl}
                            alt={previewDoc.title}
                            className="max-h-[60vh] max-w-full rounded-lg object-contain"
                        />
                    ) : safeInlinePreviewUrl ? (
                        <iframe
                            src={safeInlinePreviewUrl}
                            title={previewDoc.title}
                            referrerPolicy="no-referrer"
                            className="h-[60vh] w-full rounded-lg border-0 bg-surface"
                        />
                    ) : (
                        <p
                            role="alert"
                            className="max-w-md rounded-lg border border-warning/50 bg-warning-soft/40 px-4 py-3 text-center text-xs font-medium text-warning-strong"
                        >
                            Preview blocked: attachment URL is not from a
                            verified same-origin source.
                        </p>
                    )}
                </div>
            )}
        </Modal>
    );
}
