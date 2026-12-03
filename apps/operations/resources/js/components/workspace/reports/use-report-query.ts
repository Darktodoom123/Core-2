import { useServerListQuery } from '@/components/workspace/use-server-list-query';
import { readReportUrl, REPORT_PROPS, reportUrl } from './report-helpers';

/**
 * The completion record list lives in the URL (search, page and the open
 * record). Search and page are applied by the server, so the range covers
 * every record.
 */
export function useReportQuery() {
    const list = useServerListQuery({
        read: readReportUrl,
        write: reportUrl,
        props: REPORT_PROPS,
    });

    return {
        state: list.state,
        searchDraft: list.searchDraft,
        pending: list.pending,
        changeSearch: list.changeSearch,
        toggleMeterFlagged: () =>
            list.update({ meterFlagged: !list.state.meterFlagged }),
        selectReport: list.select,
        setPage: list.setPage,
        clearSearch: () => list.update({ search: '', meterFlagged: false }),
    };
}
