import type {
    FuelLogViewModel,
    FuelRequestStatsViewModel,
    FuelRequestViewModel,
} from '@/types/workspace';

export type FuelTab = 'requests' | 'logs' | 'consumption';

/** The server's `fuel_status` filters (WorkspaceFuelRequestsQuery). */
export type FuelStatusFilter =
    | 'all'
    | 'pending'
    | 'approved'
    | 'verified'
    | 'logged'
    | 'anomalies'
    | 'receipt_review';

/** Each tab's filters; the first is the tab's default. */
export const TAB_FILTERS: Record<FuelTab, readonly FuelStatusFilter[]> = {
    requests: ['all', 'pending', 'approved', 'verified', 'logged'],
    // Only logged requests carry fuel logs.
    logs: ['logged', 'receipt_review'],
    consumption: ['logged', 'anomalies'],
};

export const FILTER_LABELS: Record<FuelStatusFilter, string> = {
    all: 'All',
    pending: 'Pending review',
    approved: 'Approved',
    verified: 'Verified',
    logged: 'Logged',
    anomalies: 'Anomalies',
    receipt_review: 'Receipt review',
};

/** The props a fuel filter, search or page change reloads. */
export const FUEL_PROPS = [
    'fuelRequests',
    'fuelRequests_total',
    'fuelRequests_stats',
    'fuelRequests_pagination',
];

export interface FuelUrlState {
    tab: FuelTab;
    status: FuelStatusFilter;
    search: string;
    page: number;
    selectedId: number | null;
}

const TABS: readonly FuelTab[] = ['requests', 'logs', 'consumption'];

function isTab(value: string | null): value is FuelTab {
    return TABS.includes(value as FuelTab);
}

export function defaultFilter(tab: FuelTab): FuelStatusFilter {
    return TAB_FILTERS[tab][0];
}

/** Reads the fuel view from a URL; unknown values fall back to defaults. */
export function readFuelUrl(href: string): FuelUrlState {
    const params = new URL(href, 'http://localhost').searchParams;
    const tab = params.get('fuel_tab');
    const resolvedTab: FuelTab = isTab(tab) ? tab : 'requests';
    const status = (params.get('fuel_status') ??
        params.get('status')) as FuelStatusFilter | null;
    const page = Number(params.get('fuel_page') ?? params.get('page'));
    const selectedId = Number(params.get('fuel_request'));

    return {
        tab: resolvedTab,
        status:
            status && TAB_FILTERS[resolvedTab].includes(status)
                ? status
                : defaultFilter(resolvedTab),
        search: params.get('fuel_search') ?? params.get('search') ?? '',
        page: Number.isInteger(page) && page > 1 ? page : 1,
        selectedId:
            Number.isInteger(selectedId) && selectedId > 0 ? selectedId : null,
    };
}

/** The current URL with the fuel view written into it. */
export function fuelUrl(state: FuelUrlState, href: string): string {
    const url = new URL(href, 'http://localhost');
    const params = url.searchParams;
    const values: Array<[string, string, boolean]> = [
        ['fuel_tab', state.tab, state.tab !== 'requests'],
        // The server's default is every request, so any other filter is explicit.
        ['fuel_status', state.status, state.status !== 'all'],
        ['fuel_search', state.search.trim(), state.search.trim() !== ''],
        ['fuel_page', String(state.page), state.page > 1],
        [
            'fuel_request',
            String(state.selectedId ?? ''),
            state.selectedId !== null,
        ],
    ];

    // Unprefixed keys from older links would otherwise override these.
    ['status', 'search', 'q', 'page'].forEach((key) => params.delete(key));
    values.forEach(([key, value, keep]) => {
        if (keep) {
            params.set(key, value);
        } else {
            params.delete(key);
        }
    });

    const search = params.toString();

    return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
}

/** Stage counts across every request, or across the loaded ones as a fallback. */
export function fuelCounts(
    stats: FuelRequestStatsViewModel | undefined,
    requests: FuelRequestViewModel[],
): Record<FuelStatusFilter, number> {
    if (stats) {
        return {
            all: stats.total,
            pending: stats.pending,
            approved: stats.approved,
            verified: stats.verified,
            logged: stats.logged,
            anomalies: stats.anomalies,
            receipt_review: stats.receipt_review ?? 0,
        };
    }

    const count = (match: (request: FuelRequestViewModel) => boolean) =>
        requests.filter(match).length;

    return {
        all: requests.length,
        pending: count((r) =>
            ['submitted', 'forwarded'].includes(r.status.value),
        ),
        approved: count((r) => r.status.value === 'approved'),
        verified: count((r) => r.status.value === 'verified'),
        logged: count((r) => r.status.value === 'logged'),
        anomalies: count((r) => Boolean(r.logs?.some((l) => l.is_anomaly))),
        receipt_review: count((r) =>
            Boolean(r.logs?.some((l) => l.requires_receipt_review)),
        ),
    };
}

export interface FuelRecord {
    request: FuelRequestViewModel;
    log: FuelLogViewModel;
}

export function fuelRecords(requests: FuelRequestViewModel[]): FuelRecord[] {
    return requests.flatMap((request) =>
        (request.logs ?? []).map((log) => ({ request, log })),
    );
}

export function assetTitle(request: FuelRequestViewModel): string {
    const asset = request.asset;

    if (!asset) {
        return 'General request';
    }

    return asset.name && asset.name !== asset.code
        ? `${asset.code} · ${asset.name}`
        : asset.code;
}

export function isOpenRequest(request: FuelRequestViewModel): boolean {
    return !['logged', 'rejected', 'withdrawn'].includes(request.status.value);
}

export function formatLitres(value: string | number | null): string {
    const litres = Number(value);

    return Number.isFinite(litres) ? `${litres.toLocaleString()} L` : '—';
}

export function formatPeso(value: string): string {
    return `₱${Number.parseFloat(value).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

export function meterReading(log: FuelLogViewModel): string {
    if (log.hour_meter !== null && log.hour_meter !== undefined) {
        return `${Number(log.hour_meter).toLocaleString()} hrs`;
    }

    if (log.odometer_km !== null && log.odometer_km !== undefined) {
        return `${Number(log.odometer_km).toLocaleString()} km`;
    }

    return 'Not recorded';
}

export interface ReceiptState {
    label: string;
    tone: 'ok' | 'attention' | 'muted';
}

export function receiptState(log: FuelLogViewModel): ReceiptState {
    if (log.receipt_url) {
        return { label: 'Receipt attached', tone: 'ok' };
    }

    if (log.no_receipt_reason) {
        return log.requires_receipt_review
            ? { label: 'No receipt, needs review', tone: 'attention' }
            : { label: 'No receipt, reviewed', tone: 'muted' };
    }

    return { label: 'Receipt not recorded', tone: 'muted' };
}

export interface WeeklyFuelAssetSummary {
    asset_id: number | null;
    asset_code: string;
    asset_name: string;
    total_litres: number;
    total_cost: number;
    average_burn_rate: number | null;
    burn_rate_unit: string | null;
    baseline_burn_rate: number | null;
    anomaly_count: number;
}

export interface WeeklyFuelSummaryData {
    week_starting: string;
    week_ending: string;
    summary: {
        total_litres_requested: number;
        total_litres_consumed: number;
        net_variance_litres: number;
        net_variance_percentage: number;
        total_spend: number;
        average_price_per_litre: number | null;
        logs_count: number;
        anomalies_count: number;
    };
    by_asset: WeeklyFuelAssetSummary[];
}

export function burnRateVariancePercent(
    average: number | null,
    baseline: number | null,
): number | null {
    if (average === null || baseline === null || baseline <= 0) {
        return null;
    }

    return Math.round(((average - baseline) / baseline) * 1000) / 10;
}
