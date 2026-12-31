import { formatDateTime } from '@/lib/formatters';
import type { CandidatePageViewModel } from '@/types/workspace';

export const ASSIGNMENT_FORM_ID = 'assignment-selection-form';

export const ASSIGN_HASHES = [
    '#assignment-summary',
    '#replace-crew',
    '#crew-candidates',
    '#equipment-candidates',
    '#dispatch-context',
    '#dispatch-details',
    '#resource-plan',
];

export function extractHash(url: string): string {
    const hashIndex = url.indexOf('#');

    if (hashIndex >= 0) {
        return url.slice(hashIndex);
    }

    return typeof window !== 'undefined' ? window.location.hash : '';
}

const TIMELINE_DAY = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Manila',
});
const TIMELINE_TIME = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Manila',
});

export function timelineWhen(value: string | null): string {
    const date = value ? new Date(value) : null;

    return date && !Number.isNaN(date.getTime())
        ? `${TIMELINE_DAY.format(date)} · ${TIMELINE_TIME.format(date)}`
        : '—';
}

/** A planned start in Manila time, with its end when that was recorded. */
export function timelineSpan(start: string, end?: string | null): string {
    return [start, end]
        .map((value) => formatDateTime(value ?? null, '', 'Asia/Manila'))
        .filter(Boolean)
        .join(' – ');
}

export function timelineDotTone(label: string): string {
    if (/refused|cancel|abort|block/i.test(label)) {
        return 'bg-danger';
    }

    if (/activat|saved|complete/i.test(label)) {
        return 'bg-success';
    }

    if (/assign|accept|en route|arrived|reopen/i.test(label)) {
        return 'bg-info';
    }

    if (/delay|warn/i.test(label)) {
        return 'bg-warning';
    }

    return 'bg-muted';
}

/** Where the back arrow leads is named, so it never promises the wrong place. */
export function isReportReturn(returnTo: string): boolean {
    const url = new URL(returnTo, 'http://dispatch.local');

    return url.pathname === '/' && url.searchParams.get('view') === 'reports';
}

export function isResourceCoverageReturn(returnTo: string): boolean {
    try {
        const url = new URL(returnTo, 'http://dispatch.local');

        return (
            url.searchParams.get('dispatch_mode') === 'resources' ||
            url.searchParams.get('dispatch_tab') === 'project-plans' ||
            (url.searchParams.get('view') === 'assign' &&
                url.searchParams.get('assign_tab') === 'coverage')
        );
    } catch {
        return false;
    }
}

export function isCandidatePage<T>(
    value: unknown,
): value is CandidatePageViewModel<T> {
    return (
        typeof value === 'object' &&
        value !== null &&
        'data' in value &&
        Array.isArray(value.data)
    );
}

export function hasCandidateData(value: unknown): boolean {
    return (
        (isCandidatePage(value) && value.error === null) || Array.isArray(value)
    );
}

export function candidatePageVersion(value: unknown): number | null {
    return isCandidatePage(value) && typeof value.job_version === 'number'
        ? value.job_version
        : null;
}

export function candidateData<T>(value: unknown): T[] {
    return isCandidatePage<T>(value)
        ? value.data
        : Array.isArray(value)
          ? value
          : [];
}

export function candidatePageError(value: unknown): string | null {
    return isCandidatePage(value) && typeof value.error === 'string'
        ? value.error
        : null;
}
