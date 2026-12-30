import { useId } from 'react';
import { SegmentedTabs } from '@/components/ui/surface';
import { reportSelectClass } from './report-parts';
import { REPORT_VIEWS, visibleReportGroups } from './report-views';
import type {
    ReportCapabilities,
    ReportGroup,
    ReportView,
} from './report-views';

/** A group of one is named by its report. */
function groupTab(
    group: ReportGroup,
    counts: Partial<Record<ReportView, number>>,
) {
    const [only] = group.views;

    return {
        value: group.id,
        label:
            group.views.length === 1 ? REPORT_VIEWS[only].label : group.label,
        count: group.views.length === 1 ? counts[only] : undefined,
    };
}

/**
 * The reports grouped by module: tabs where there is room, one grouped select
 * where there is not.
 */
export function ReportNav({
    capabilities,
    view,
    counts = {},
    onChange,
}: {
    capabilities: ReportCapabilities;
    view: ReportView;
    counts?: Partial<Record<ReportView, number>>;
    onChange: (next: ReportView) => void;
}) {
    const id = useId();
    const groups = visibleReportGroups(capabilities);
    const active = groups.find((group) => group.views.includes(view));

    return (
        <div className="@container min-w-0">
            <div className="flex flex-col gap-1 @4xl:hidden">
                <label
                    htmlFor={id}
                    className="text-xs font-medium text-ink-soft"
                >
                    Report
                </label>
                <select
                    id={id}
                    value={view}
                    onChange={(event) =>
                        onChange(event.target.value as ReportView)
                    }
                    className={`${reportSelectClass} w-full`}
                >
                    {groups.map((group) => {
                        const options = group.views.map((item) => (
                            <option key={item} value={item}>
                                {REPORT_VIEWS[item].label}
                            </option>
                        ));

                        return group.views.length === 1 ? (
                            options
                        ) : (
                            <optgroup key={group.id} label={group.label}>
                                {options}
                            </optgroup>
                        );
                    })}
                </select>
            </div>

            <div className="hidden flex-col items-start gap-2 @4xl:flex">
                <SegmentedTabs<string>
                    label="Report modules"
                    idPrefix="report-modules"
                    value={active?.id ?? 'overview'}
                    onChange={(groupId) => {
                        const next = groups.find(
                            (group) => group.id === groupId,
                        );

                        if (next) {
                            onChange(next.views[0]);
                        }
                    }}
                    options={groups.map((group) => groupTab(group, counts))}
                />
                {active && active.views.length > 1 && (
                    <SegmentedTabs<ReportView>
                        label={`${active.label} reports`}
                        idPrefix="reports"
                        size="sm"
                        value={view}
                        onChange={onChange}
                        options={active.views.map((item) => ({
                            value: item,
                            label: REPORT_VIEWS[item].label,
                        }))}
                    />
                )}
            </div>
        </div>
    );
}
