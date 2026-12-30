import { Link, router } from '@inertiajs/react';
import { Download } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button, Modal } from '@/components/ui';
import { buttonVariants } from '@/components/ui/button';
import { keepPageOnFailure } from '@/lib/background-check';
import { EXPORT_RETENTION_NOTE } from '@/lib/export-copy';
import type { ReportExportViewModel } from '@/types/workspace';

export const GENERATED_FILES_HREF = '/?view=reports&report=exports';

/** The same page with the days chosen in Reports, so the other reports keep them. */
function generatedFilesHref(): string {
    const here = new URLSearchParams(window.location.search);
    const days = ['from', 'to'].filter(
        (key) => here.get('view') === 'reports' && here.has(key),
    );

    return `${GENERATED_FILES_HREF}${days.map((key) => `&${key}=${encodeURIComponent(here.get(key) ?? '')}`).join('')}`;
}

/** Shown after asking: the file is on its way, and downloadable once ready. */
export function ExportReadyDialog({
    exportId,
    exports,
    subject,
    filesList,
    onClose,
}: {
    /** The report and the days asked for, so the file can be told from others. */
    subject: string;
    /** The file the server said it is making; without it only the list is named. */
    exportId: string | null;
    exports: ReportExportViewModel[];
    /** For people without a Reports page: where the files are listed instead. */
    filesList?: string;
    onClose: () => void;
}) {
    const file = exports.find((item) => item.id === exportId);
    const ready = Boolean(
        file?.is_downloadable && file.can_download && file.download_url,
    );
    const failed = file?.status.value === 'failed';
    const waiting = !ready && !failed;
    const download = useRef<HTMLAnchorElement>(null);

    // The next step, also when the file arrives while the dialog is open.
    useEffect(() => {
        if (ready) {
            download.current?.focus();
        }
    }, [ready]);

    useEffect(() => {
        if (!waiting) {
            return;
        }

        const timer = window.setInterval(
            () =>
                router.reload({
                    only: ['reportExports'],
                    ...keepPageOnFailure,
                }),
            4000,
        );

        return () => window.clearInterval(timer);
    }, [waiting]);

    return (
        <Modal
            open
            onClose={onClose}
            size="sm"
            title={ready ? 'Your file is ready' : 'Your file is being prepared'}
            footer={
                <div className="flex w-full justify-end gap-2">
                    <Button variant="secondary" onClick={onClose}>
                        Close
                    </Button>
                    {ready && (
                        <a
                            ref={download}
                            data-autofocus
                            href={file?.download_url ?? undefined}
                            download
                            className={buttonVariants({ variant: 'primary' })}
                        >
                            <Download className="h-4 w-4" aria-hidden="true" />
                            Download file
                        </a>
                    )}
                </div>
            }
        >
            <p className="mb-2 text-sm font-semibold text-ink">{subject}.</p>
            {file && (
                <p className="mb-2 text-sm text-ink">
                    Format: {file.format.toUpperCase()}.
                </p>
            )}
            <p role="status" className="text-sm text-ink">
                {failed
                    ? `It could not be prepared. Retry it from ${filesList ?? 'Generated files'}.`
                    : EXPORT_RETENTION_NOTE}{' '}
                {filesList ? (
                    !failed && `Find it under ${filesList}.`
                ) : (
                    <Link
                        href={generatedFilesHref()}
                        onClick={onClose}
                        className="font-semibold underline underline-offset-4 max-lg:inline-flex max-lg:min-h-11 max-lg:items-center"
                    >
                        Open Generated files
                    </Link>
                )}
            </p>
        </Modal>
    );
}
