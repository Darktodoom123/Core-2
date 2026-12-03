import type { ServerListState } from '@/components/workspace/use-server-list-query';
import type { JobReportViewModel } from '@/types/workspace';

/** The props a report search or page change reloads. */
export const REPORT_PROPS = [
    'jobReports',
    'jobReports_total',
    'jobReports_pagination',
];

export interface ReportUrlState extends ServerListState {
    meterFlagged: boolean;
}

/** Reads the report list from a URL; unknown values fall back to defaults. */
export function readReportUrl(href: string): ReportUrlState {
    const params = new URL(href, 'http://localhost').searchParams;
    const page = Number(params.get('report_page') ?? params.get('page'));
    const selectedId = Number(params.get('job_report'));
    const meterFlagged =
        params.get('report_meter_flagged') === '1' ||
        params.get('meter_flagged') === '1';

    return {
        search: params.get('report_search') ?? params.get('search') ?? '',
        page: Number.isInteger(page) && page > 1 ? page : 1,
        selectedId:
            Number.isInteger(selectedId) && selectedId > 0 ? selectedId : null,
        meterFlagged,
    };
}

/** The current URL with the report list written into it. */
export function reportUrl(state: ReportUrlState, href: string): string {
    const url = new URL(href, 'http://localhost');
    const params = url.searchParams;
    const values: Array<[string, string, boolean]> = [
        ['report_search', state.search.trim(), state.search.trim() !== ''],
        ['report_page', String(state.page), state.page > 1],
        ['report_meter_flagged', '1', state.meterFlagged],
        [
            'job_report',
            String(state.selectedId ?? ''),
            state.selectedId !== null,
        ],
    ];

    // Unprefixed keys and the retired status filter from older links would
    // otherwise linger in the URL.
    ['status', 'report_status', 'search', 'q', 'page', 'meter_flagged'].forEach(
        (key) => params.delete(key),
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

export function hasSignOff(report: JobReportViewModel): boolean {
    return Boolean(report.signer_name?.trim());
}

export function reportReference(report: JobReportViewModel): string {
    return report.job?.reference ?? `Dispatch #${report.dispatch_job_id}`;
}
