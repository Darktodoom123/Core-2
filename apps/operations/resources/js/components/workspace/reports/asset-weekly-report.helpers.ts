import { formatCurrency } from '@/lib/formatters';
import type {
    AssetOption,
    AssetWeeklyReport,
} from './asset-weekly-report.types';

export const EMPTY = '—';

export function hours(minutes: number | null | undefined): string {
    if (minutes === null || minutes === undefined) {
        return EMPTY;
    }

    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);

    return h === 0 ? `${m}m` : `${h}h ${m}m`;
}

export function peso(amount: number | null | undefined): string {
    return amount === null || amount === undefined
        ? EMPTY
        : formatCurrency(amount);
}

export function litres(value: number | null | undefined): string {
    return value === null || value === undefined
        ? EMPTY
        : `${value.toLocaleString(undefined, { maximumFractionDigits: 2 })} L`;
}

export function when(value: string | null | undefined): string {
    if (!value) {
        return EMPTY;
    }

    return new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Manila',
    }).format(new Date(value));
}

export function humanizeRole(role: string): string {
    return role.replaceAll('_', ' ');
}

export function assetWeeklyDownloadUrl(
    assetId: number,
    weekStart: string,
    format: 'pdf' | 'csv',
): string {
    return `/operations/reports/asset-weekly/${assetId}/download?format=${format}&week=${weekStart}`;
}

export async function fetchAssetWeeklyReport(
    assetId: number | null,
    week: string,
    signal: AbortSignal,
): Promise<{ assets: AssetOption[]; report: AssetWeeklyReport | null }> {
    const params = new URLSearchParams();

    if (assetId !== null) {
        params.set('asset_id', String(assetId));
    }

    if (week) {
        params.set('week', week);
    }

    const response = await fetch(
        `/operations/reports/asset-weekly?${params.toString()}`,
        {
            signal,
            credentials: 'same-origin',
            headers: {
                Accept: 'application/json',
                'X-Requested-With': 'XMLHttpRequest',
            },
        },
    );

    if (response.status === 403) {
        throw new Error(
            'You do not have access to asset reports. Ask an operations manager for fleet or reporting access.',
        );
    }

    if (response.status === 404) {
        throw new Error('That asset was not found or is not visible to you.');
    }

    if (!response.ok) {
        throw new Error(
            `Could not load the report (error ${response.status}).`,
        );
    }

    return response.json();
}
