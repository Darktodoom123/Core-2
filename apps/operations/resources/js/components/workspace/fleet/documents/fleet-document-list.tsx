import {
    AlertTriangle,
    Download,
    Eye,
    FileText,
    Paperclip,
    Pencil,
    RefreshCw,
    Trash2,
    Upload,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { FleetEmptyState } from '@/components/workspace/fleet/fleet-detail-primitives';
import { formatDate } from '@/lib/formatters';
import { resolveSafeAttachmentUrl } from '@/lib/safe-url';
import { cn } from '@/lib/utils';
import { formatFileSize, iconButtonClass } from './fleet-documents-helpers';
import type { FleetDocumentsState } from './use-fleet-documents';

export function FleetDocumentList({ state }: { state: FleetDocumentsState }) {
    const {
        canManage,
        setPreviewDoc,
        setDeletingDoc,
        documents,
        sortedDocuments,
        openEdit,
        openReplace,
        openBlankUpload,
        renderValidityBadge,
    } = state;

    return (
        <>
            {documents.length === 0 ? (
                <FleetEmptyState
                    icon={FileText}
                    title="No documents on record"
                    description="No road permits, load test certificates, or insurance records have been registered for this asset yet."
                    action={
                        canManage ? (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={openBlankUpload}
                            >
                                <Upload className="h-3.5 w-3.5" />
                                Upload the first document
                            </Button>
                        ) : undefined
                    }
                />
            ) : (
                <ul className="space-y-3" aria-label="Asset documents">
                    {sortedDocuments.map((doc) => (
                        <li
                            key={doc.id}
                            className={cn(
                                'overflow-hidden rounded-xl border bg-surface transition-colors',
                                doc.is_expired
                                    ? 'border-danger/40'
                                    : doc.expires_soon
                                      ? 'border-warning/40'
                                      : 'border-line hover:border-line-strong',
                            )}
                        >
                            <div className="p-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="flex min-w-0 flex-1 items-start gap-3">
                                        <span
                                            className={cn(
                                                'hidden h-10 w-10 shrink-0 items-center justify-center rounded-lg sm:flex',
                                                doc.is_expired
                                                    ? 'bg-danger-soft text-danger-strong'
                                                    : doc.expires_soon
                                                      ? 'bg-warning-soft text-warning-strong'
                                                      : 'bg-surface-subtle text-ink',
                                            )}
                                            aria-hidden="true"
                                        >
                                            <FileText className="h-5 w-5" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                <span className="text-[11px] font-bold tracking-wider text-ink-soft uppercase">
                                                    {doc.category_label ||
                                                        doc.category}
                                                </span>
                                                {renderValidityBadge(doc)}
                                            </div>
                                            <h4 className="mt-1 text-sm font-semibold break-words text-ink">
                                                {doc.title}
                                            </h4>
                                        </div>
                                    </div>
                                    {canManage && (
                                        <div className="-mt-1 -mr-1 flex shrink-0 items-center">
                                            {doc.status === 'active' && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        openReplace(doc)
                                                    }
                                                    className={iconButtonClass}
                                                    title="Replace Document File"
                                                    aria-label={`Replace file for ${doc.title}`}
                                                >
                                                    <RefreshCw className="h-4 w-4" />
                                                </button>
                                            )}
                                            <button
                                                type="button"
                                                onClick={() => openEdit(doc)}
                                                className={iconButtonClass}
                                                title="Edit Document Metadata"
                                                aria-label={`Edit metadata for ${doc.title}`}
                                            >
                                                <Pencil className="h-4 w-4" />
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setDeletingDoc(doc)
                                                }
                                                className={cn(
                                                    iconButtonClass,
                                                    'hover:bg-danger-soft hover:text-danger-strong',
                                                )}
                                                title="Delete Document"
                                                aria-label={`Delete ${doc.title}`}
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </button>
                                        </div>
                                    )}
                                </div>

                                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-xs sm:grid-cols-4 sm:pl-13">
                                    <div className="min-w-0">
                                        <dt className="text-ink-soft">
                                            Permit / Cert #
                                        </dt>
                                        <dd className="mt-0.5 truncate font-mono font-medium text-ink">
                                            {doc.document_number || 'N/A'}
                                        </dd>
                                    </div>
                                    <div className="min-w-0">
                                        <dt className="text-ink-soft">
                                            Issuing Authority
                                        </dt>
                                        <dd className="mt-0.5 truncate font-medium text-ink">
                                            {doc.issuing_authority || 'N/A'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-ink-soft">
                                            Issued Date
                                        </dt>
                                        <dd className="mt-0.5 font-medium text-ink">
                                            {doc.issued_at
                                                ? formatDate(doc.issued_at)
                                                : 'N/A'}
                                        </dd>
                                    </div>
                                    <div>
                                        <dt className="text-ink-soft">
                                            Expiration Date
                                        </dt>
                                        <dd
                                            className={cn(
                                                'mt-0.5 font-medium',
                                                doc.is_expired
                                                    ? 'text-danger'
                                                    : doc.expires_soon
                                                      ? 'text-warning-strong'
                                                      : 'text-ink',
                                            )}
                                        >
                                            {doc.expires_at
                                                ? formatDate(doc.expires_at)
                                                : 'No expiration date'}
                                        </dd>
                                    </div>
                                </dl>

                                {doc.notes && (
                                    <p className="mt-3 rounded-lg bg-surface-subtle px-3 py-2 text-xs leading-5 text-ink-soft sm:ml-13">
                                        {doc.notes}
                                    </p>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-subtle/50 px-4 py-1.5 text-xs">
                                {doc.attachment ? (
                                    <>
                                        <span className="inline-flex min-w-0 items-center gap-1.5 text-ink-soft">
                                            <Paperclip
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span className="max-w-56 truncate">
                                                {
                                                    doc.attachment
                                                        .original_filename
                                                }
                                            </span>
                                            <span className="shrink-0 tabular-nums">
                                                ·{' '}
                                                {formatFileSize(
                                                    doc.attachment.size_bytes,
                                                )}
                                            </span>
                                        </span>
                                        <div className="flex items-center gap-1">
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setPreviewDoc(doc)
                                                }
                                                className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-ink-soft transition-colors hover:bg-surface hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                            >
                                                <Eye className="h-3.5 w-3.5" />{' '}
                                                Preview
                                            </button>
                                            {(() => {
                                                const safeDownloadUrl =
                                                    resolveSafeAttachmentUrl(
                                                        doc.attachment
                                                            .download_url,
                                                    );

                                                return safeDownloadUrl ? (
                                                    <a
                                                        href={safeDownloadUrl}
                                                        download={
                                                            doc.attachment
                                                                .original_filename
                                                        }
                                                        className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold text-ink transition-colors hover:bg-surface focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                                    >
                                                        <Download className="h-3.5 w-3.5" />{' '}
                                                        Download
                                                    </a>
                                                ) : null;
                                            })()}
                                        </div>
                                    </>
                                ) : (
                                    <span className="inline-flex min-h-9 items-center gap-1.5 font-medium text-warning-strong">
                                        <AlertTriangle className="h-3.5 w-3.5" />{' '}
                                        Missing attachment
                                    </span>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </>
    );
}
