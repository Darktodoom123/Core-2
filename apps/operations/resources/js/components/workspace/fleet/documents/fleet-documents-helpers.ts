import { resolveSafeAttachmentUrl } from '@/lib/safe-url';
import type { AssetViewModel } from '@/types/workspace';

export interface FleetDocumentsSectionProps {
    asset: AssetViewModel;
    canManage: boolean;
}

export const CATEGORIES = [
    { value: 'road_permits', label: 'Road Transit Permit (DPWH / LGU)' },
    { value: 'load_test_certs', label: 'Load Test Certificate (DOLE-OSHC)' },
    { value: 'insurance', label: 'Comprehensive / Third-Party Insurance' },
    {
        value: 'registrations',
        label: 'LTO Official Receipt / Certificate of Registration (OR/CR)',
    },
    { value: 'emission_certs', label: 'Smoke Emission Clearance' },
    { value: 'other', label: 'Other Regulatory Permit' },
];

export const fieldClass =
    'mt-1 h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-ink-soft';
export const textareaClass =
    'mt-1 w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden';
export const fileInputClass =
    'mt-1 block min-h-11 w-full cursor-pointer rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:rounded-md file:border file:border-line-strong file:bg-surface-subtle file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-ink hover:file:bg-surface';
export const iconButtonClass =
    'inline-flex h-9 w-9 items-center justify-center rounded-md text-ink-soft transition-colors hover:bg-surface-subtle hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden';

const ATTACHMENT_DOWNLOAD_PATH_PATTERN =
    /^\/(?:operations|api\/v1)\/attachments\/\d+\/download$/;

export const ACCEPTED_DOCUMENT_MIMES =
    'application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif';

export function resolveInlineAttachmentUrl(
    url: string | null | undefined,
): string | null {
    const safeUrl = resolveSafeAttachmentUrl(url);

    if (safeUrl === null) {
        return null;
    }

    try {
        const parsed = new URL(safeUrl, 'https://attachment.invalid');

        if (!ATTACHMENT_DOWNLOAD_PATH_PATTERN.test(parsed.pathname)) {
            return safeUrl;
        }

        parsed.searchParams.set('inline', '1');

        return resolveSafeAttachmentUrl(
            `${parsed.pathname}${parsed.search}${parsed.hash}`,
        );
    } catch {
        return null;
    }
}

export function formatFileSize(bytes: number): string {
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function todayIsoDate(): string {
    return new Date().toISOString().slice(0, 10);
}
