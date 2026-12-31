import { localDateTimeToIso } from '@/lib/date-utils';
import type {
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
} from '@/types/workspace';

export { localDateTimeToIso };

/** Draft key of the order that was left with changed times. */
export const UNFINISHED_ORDER_KEY = 'incoming:unfinished-order';

export type IncomingWorkItem = {
    key: string;
    mode: 'service' | 'rental';
    sourceLabel: string;
    reference: string;
    client: string;
    detail: string;
    status: string;
    sourceId: number;
    dispatch_jobs_count?: number;
    hasEvidence?: boolean;
    evidenceSignee?: string | null;
};

export interface IncomingQueueCounts {
    total: number;
    service: number;
    rental: number;
}

export interface IncomingQueuePage {
    items: IncomingWorkItem[];
    service_requests: ServiceRequestViewModel[];
    rental_handoffs: RentalDispatchHandoffViewModel[];
    total: number;
    counts?: IncomingQueueCounts;
    current_page: number;
    last_page: number;
    per_page: number;
}

export type IncomingFilter = 'all' | 'service' | 'rental';

export function isIncomingQueuePage(
    value: unknown,
): value is IncomingQueuePage {
    if (typeof value !== 'object' || value === null) {
        return false;
    }

    const page = value as Record<string, unknown>;

    return (
        Array.isArray(page.items) &&
        Array.isArray(page.service_requests) &&
        Array.isArray(page.rental_handoffs) &&
        Number.isInteger(page.total) &&
        Number.isInteger(page.current_page) &&
        Number.isInteger(page.last_page) &&
        Number.isInteger(page.per_page)
    );
}

export function toLocalDateTime(value: string | null): string {
    if (value === null) {
        return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '';
    }

    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);

    return local.toISOString().slice(0, 16);
}

export function addHours(value: string, hours: number): string {
    if (value === '') {
        return '';
    }

    const date = new Date(value);
    date.setHours(date.getHours() + hours);

    return toLocalDateTime(date.toISOString());
}

const REQUESTED_DAY = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
});

/** "Wed 11 Nov", or "No date" when Core 1 sent none. */
export function requestedDay(value: string | null): string {
    if (value === null) {
        return 'No date';
    }

    // Plain dates ("2026-10-02") are calendar days, not UTC midnights.
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? new Date(`${value}T00:00:00`)
        : new Date(value);

    return Number.isNaN(date.getTime())
        ? 'No date'
        : REQUESTED_DAY.format(date).replace(',', '');
}

const REQUESTED_TIME = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
});

/** "Wed 11 Nov · 14:00" for a Core 1 requested start. */
export function requestedWhen(value: string | null): string {
    const date = value === null ? null : new Date(value);

    return date === null || Number.isNaN(date.getTime())
        ? 'Not set'
        : `${requestedDay(value)} · ${REQUESTED_TIME.format(date)}`;
}
