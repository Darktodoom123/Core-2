import { formatCurrency } from '@/lib/formatters';
import type {
    FuelConfigViewModel,
    FuelLogViewModel,
    FuelRequestStatsViewModel,
    FuelRequestViewModel,
    FuelSourceValue,
} from '@/types/workspace';

export type FuelTab = 'requests' | 'logs' | 'consumption';

/** The server's `fuel_status` filters (WorkspaceFuelRequestsQuery). */
export type FuelStatusFilter =
    | 'all'
    | 'pending'
    | 'approved'
    | 'verified'
    | 'active_po'
    | 'expired_po'
    | 'logged'
    | 'rejected'
    | 'withdrawn'
    | 'cancelled'
    | 'anomalies'
    | 'receipt_review';

export type FuelSourceFilter = 'all' | FuelSourceValue;

/** Each tab's filters; the first is the tab's default. */
export const TAB_FILTERS: Record<FuelTab, readonly FuelStatusFilter[]> = {
    requests: [
        'all',
        'pending',
        'approved',
        'verified',
        'active_po',
        'expired_po',
        'logged',
        'rejected',
        'withdrawn',
        'cancelled',
    ],
    // Only logged requests carry fuel logs.
    logs: ['logged', 'anomalies', 'receipt_review'],
    // The weekly summary picks its logs by week, not by status.
    consumption: ['logged'],
};

export const FILTER_LABELS: Record<FuelStatusFilter, string> = {
    all: 'All',
    pending: 'Pending review',
    approved: 'Approved',
    verified: 'Released',
    active_po: 'Active PO',
    expired_po: 'Expired PO',
    logged: 'Logged',
    rejected: 'Rejected',
    withdrawn: 'Withdrawn',
    cancelled: 'Cancelled',
    anomalies: 'Flagged, to review',
    receipt_review: 'Receipt review',
};

export const FUEL_SOURCE_LABELS: Record<FuelSourceFilter, string> = {
    all: 'All sources',
    petron_partner: 'Petron PO',
    on_site_bowser: 'On-site bowser',
    other_retail: 'Other retail',
};

export const DEFAULT_FUEL_CONFIG: FuelConfigViewModel = {
    partner: {
        key: 'petron',
        name: 'Petron',
    },
    fuel_sources: [
        {
            value: 'petron_partner',
            label: 'Petron partner (PO)',
            short_label: 'Petron PO',
        },
        {
            value: 'on_site_bowser',
            label: 'On-site bowser / yard',
            short_label: 'On-site bowser',
        },
        {
            value: 'other_retail',
            label: 'Other retail station',
            short_label: 'Other retail',
        },
    ],
    stations: {
        petron_partner: [
            { code: 'PET-BLG', name: 'Petron Balagtas - MacArthur Hwy' },
            { code: 'PET-NLEX-BLG', name: 'Petron NLEX Balagtas / Bocaue' },
            { code: 'PET-CLARK', name: 'Petron Clark / Mabalacat' },
            { code: 'PET-PORT', name: 'Petron R-10 / Manila North Harbor' },
            { code: 'PET-C5-BGC', name: 'Petron C-5 Diego Silang / Taguig' },
            { code: 'PET-SLEX-MKT', name: 'Petron SLEX Magallanes / Makati' },
            { code: 'PET-MOA', name: 'Petron Macapagal Blvd / Pasay' },
            { code: 'PET-BAT', name: 'Petron STAR Tollway / Batangas Port' },
        ],
        on_site_bowser: [
            { code: 'BWS-YARD', name: 'Alibaton Balagtas Yard Tank' },
            { code: 'BWS-MOB-01', name: 'Alibaton Mobile Fuel Bowser' },
            { code: 'BWS-SITE', name: 'Project / Client Site Bowser' },
        ],
    },
    po_validity: {
        default_hours: 48,
        min_hours: 4,
        max_hours: 168,
    },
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
    fuelSource: FuelSourceFilter;
    search: string;
    page: number;
    selectedId: number | null;
}

const TABS: readonly FuelTab[] = ['requests', 'logs', 'consumption'];
const FUEL_SOURCES: readonly FuelSourceValue[] = [
    'petron_partner',
    'on_site_bowser',
    'other_retail',
];

function isTab(value: string | null): value is FuelTab {
    return TABS.includes(value as FuelTab);
}

function isFuelSource(value: string | null): value is FuelSourceValue {
    return FUEL_SOURCES.includes(value as FuelSourceValue);
}

export function defaultFilter(tab: FuelTab): FuelStatusFilter {
    return TAB_FILTERS[tab][0];
}

/** Reads the fuel view from a URL; unknown values fall back to defaults. */
export function readFuelUrl(href: string): FuelUrlState {
    const params = new URL(href, 'http://localhost').searchParams;
    const tab = params.get('fuel_tab');
    const status = (params.get('fuel_status') ??
        params.get('status')) as FuelStatusFilter | null;
    // Flagged logs of every week are listed under Fuel logs, also for older links.
    const resolvedTab: FuelTab = !isTab(tab)
        ? 'requests'
        : tab === 'consumption' && status === 'anomalies'
          ? 'logs'
          : tab;
    const rawSource = params.get('fuel_source') ?? params.get('source');
    const page = Number(params.get('fuel_page') ?? params.get('page'));
    const selectedId = Number(params.get('fuel_request'));

    return {
        tab: resolvedTab,
        status:
            status && TAB_FILTERS[resolvedTab].includes(status)
                ? status
                : defaultFilter(resolvedTab),
        fuelSource: isFuelSource(rawSource) ? rawSource : 'all',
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
        ['fuel_source', state.fuelSource, state.fuelSource !== 'all'],
        ['fuel_search', state.search.trim(), state.search.trim() !== ''],
        ['fuel_page', String(state.page), state.page > 1],
        [
            'fuel_request',
            String(state.selectedId ?? ''),
            state.selectedId !== null,
        ],
    ];

    // Unprefixed keys from older links would otherwise override these.
    ['status', 'source', 'search', 'q', 'page'].forEach((key) =>
        params.delete(key),
    );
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

export function isUnreviewedAnomaly(log: FuelLogViewModel): boolean {
    return Boolean(
        log.requires_anomaly_review ??
        (log.is_anomaly && !log.anomaly_reviewed_at),
    );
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
            active_po: stats.active_po ?? 0,
            expired_po: stats.expired_po ?? 0,
            logged: stats.logged,
            rejected: stats.rejected ?? 0,
            withdrawn: stats.withdrawn ?? 0,
            cancelled: stats.cancelled ?? 0,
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
        active_po: count(
            (r) =>
                r.status.value === 'verified' &&
                r.fuel_source?.value === 'petron_partner' &&
                Boolean(r.po_number) &&
                !r.is_po_expired,
        ),
        expired_po: count(
            (r) => r.status.value === 'verified' && Boolean(r.is_po_expired),
        ),
        logged: count((r) => r.status.value === 'logged'),
        rejected: count((r) => r.status.value === 'rejected'),
        withdrawn: count((r) => r.status.value === 'withdrawn'),
        cancelled: count((r) => r.status.value === 'cancelled'),
        anomalies: count((r) => Boolean(r.logs?.some(isUnreviewedAnomaly))),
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
    return !['logged', 'rejected', 'withdrawn', 'cancelled'].includes(
        request.status.value,
    );
}

/**
 * Resolves the smart default FuelSource for a request: prefers the backend's
 * `smart_default_fuel_source` and mirrors FuelStationCatalog heuristics as fallback.
 */
export function smartDefaultFuelSource(
    request: FuelRequestViewModel,
): FuelSourceValue {
    if (request.smart_default_fuel_source) {
        return request.smart_default_fuel_source;
    }

    const asset = request.asset;

    if (!asset) {
        return 'petron_partner';
    }

    const kind = (asset.kind ?? '').toLowerCase();
    const subtype = (asset.subtype ?? '').toLowerCase();

    if (
        [
            'truck',
            'vehicle',
            'van',
            'trailer',
            'service_vehicle',
            'fleet',
        ].includes(kind)
    ) {
        return 'petron_partner';
    }

    if (
        kind === 'tower_crane' ||
        subtype.includes('tower') ||
        subtype.includes('rough') ||
        subtype.includes('crawler') ||
        subtype.includes('stationary') ||
        subtype.includes('barge')
    ) {
        return 'on_site_bowser';
    }

    if (
        kind === 'mobile_crane' ||
        (kind === 'crane' &&
            (subtype.includes('truck') ||
                subtype.includes('all-terrain') ||
                subtype.includes('all_terrain') ||
                subtype.includes('mobile')))
    ) {
        return 'petron_partner';
    }

    if (
        [
            'crane',
            'equipment',
            'generator',
            'excavator',
            'loader',
            'hoist',
            'rigging',
        ].includes(kind)
    ) {
        return 'on_site_bowser';
    }

    if (['hour_meter', 'engine_hours'].includes(asset.meter_type ?? '')) {
        return 'on_site_bowser';
    }

    return 'petron_partner';
}

/** Quiet one-line source summary for table rows: "Petron · <branch>", "On-site bowser", "Other retail". */
export function fuelSourceSummaryLine(
    request: FuelRequestViewModel,
): string | null {
    const source = request.fuel_source;

    if (!source) {
        return null;
    }

    if (source.value === 'petron_partner') {
        const station = request.authorized_station_name?.trim();

        if (!station) {
            return 'Petron PO';
        }

        const branch = station.replace(/^petron\s*[-–·:]?\s*/i, '').trim();

        return branch ? `Petron · ${branch}` : 'Petron PO';
    }

    if (source.value === 'on_site_bowser') {
        return 'On-site bowser';
    }

    return 'Other retail';
}

function normalizeStationText(value: string): string {
    return value
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

/** Returns true when a Petron PO was logged at a different station than authorized. */
export function isStationMismatch(
    fuelSource: FuelSourceValue | null | undefined,
    authorizedStationName: string | null | undefined,
    loggedStation: string | null | undefined,
): boolean {
    if (fuelSource !== 'petron_partner') {
        return false;
    }

    const normalizedLogged = normalizeStationText(loggedStation ?? '');

    if (normalizedLogged === '') {
        return false;
    }

    const normalizedAuthorized = normalizeStationText(
        authorizedStationName ?? '',
    );

    if (!normalizedLogged.includes('petron')) {
        return true;
    }

    return (
        normalizedAuthorized !== '' && normalizedLogged !== normalizedAuthorized
    );
}

/** The server's over-use figures in words, the same wherever they appear (BR-FUL-034). */
export function overExpectedText({
    litres,
    cost,
    percent,
}: {
    litres: number;
    cost: number | null;
    percent?: number;
}): string {
    const share =
        percent === undefined
            ? ''
            : ` (${Math.abs(percent).toLocaleString()}%)`;
    const pesos = cost ? `, ${formatCurrency(Math.abs(cost))}` : '';

    if (litres === 0) {
        return percent
            ? `Less than 1 L ${percent > 0 ? 'more' : 'less'} than expected${share}`
            : 'As expected';
    }

    return `About ${formatLitres(Math.abs(litres))} ${litres > 0 ? 'more' : 'less'} than expected${share}${pesos}`;
}

/** What flagged a refuel, one line for each reason the server stored (BR-FUL-032, 033). */
export function flagHeadlines(log: FuelLogViewModel): string[] {
    if (!log.is_anomaly) {
        return [];
    }

    const variance = Number(log.variance_percentage);

    return (log.anomaly_reason ?? '')
        .split(' | ')
        .map((part) => part.trim())
        .filter((part) => part !== '')
        .map((part) => {
            if (/^quantity variance/i.test(part) && Number.isFinite(variance)) {
                return `+${variance.toFixed(1)}% vs requested`;
            }

            // The expected rate may have changed since the flag; then keep the stored words.
            if (
                /^effective burn rate/i.test(part) &&
                log.over_expected &&
                log.over_expected.percent > 0
            ) {
                return overExpectedText(log.over_expected);
            }

            return part;
        });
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

/** Formats burn rate using display convention (km/L for road vehicles, L/hr for cranes). */
export function formatDisplayBurnRate(log: FuelLogViewModel): string | null {
    if (
        log.display_burn_rate !== null &&
        log.display_burn_rate !== undefined &&
        log.display_burn_rate !== ''
    ) {
        return `${log.display_burn_rate} ${log.display_burn_rate_unit ?? ''}`.trim();
    }

    if (
        log.effective_burn_rate === null ||
        log.effective_burn_rate === undefined ||
        log.effective_burn_rate === ''
    ) {
        return null;
    }

    const numericRate = Number.parseFloat(String(log.effective_burn_rate));

    if (!Number.isFinite(numericRate)) {
        return null;
    }

    if (log.burn_rate_unit === 'L/km') {
        if (numericRate <= 0) {
            return null;
        }

        return `${(1 / numericRate).toFixed(2)} km/L`;
    }

    if (log.burn_rate_unit === 'L/hr' || log.burn_rate_unit === 'km/L') {
        return `${numericRate.toFixed(2)} ${log.burn_rate_unit}`;
    }

    return `${log.effective_burn_rate} ${log.burn_rate_unit ?? ''}`.trim();
}

export interface ReceiptState {
    label: string;
    tone: 'ok' | 'attention' | 'muted';
}

export function receiptState(
    log: FuelLogViewModel,
    fuelSource?: FuelSourceValue | null,
): ReceiptState {
    if (log.receipt_state?.value === 'not_required') {
        return { label: 'Bowser (not required)', tone: 'muted' };
    }

    if (log.receipt_url) {
        return {
            label:
                fuelSource === 'petron_partner'
                    ? 'Charge slip attached'
                    : 'Receipt attached',
            tone: 'ok',
        };
    }

    if (log.receipt_state?.value === 'receipt_pruned') {
        return { label: 'Receipt archived', tone: 'muted' };
    }

    if (log.no_receipt_reason) {
        if (log.requires_receipt_review) {
            return { label: 'No receipt, needs review', tone: 'attention' };
        }

        if (
            fuelSource === 'on_site_bowser' &&
            log.no_receipt_reason.value === 'on_site_bowser'
        ) {
            return { label: 'Bowser (not required)', tone: 'muted' };
        }

        return { label: 'No receipt, reviewed', tone: 'muted' };
    }

    return { label: 'Receipt not recorded', tone: 'muted' };
}

/** Who gave the pump time: the phone that saved the refuel, or the office that typed it. */
export function pumpTimeSource(isProxyRecorded: boolean | undefined): string {
    return isProxyRecorded ? 'entered by office' : 'phone time';
}
