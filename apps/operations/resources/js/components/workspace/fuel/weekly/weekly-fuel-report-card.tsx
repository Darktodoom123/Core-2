import { router } from '@inertiajs/react';
import { fuelRequestHref } from './fuel-week';
import { useWeeklyFuelReport } from './use-weekly-fuel-report';
import { WeeklyFuelReport } from './weekly-fuel-report';

/** The weekly fuel summary on its own, for Reports; a refuel opens on Fuel. */
export function WeeklyFuelReportCard() {
    const report = useWeeklyFuelReport();
    const href = (requestId: number) => fuelRequestHref(requestId, report.week);

    return (
        <div
            data-surface-card="true"
            className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
        >
            <WeeklyFuelReport
                report={report}
                onOpen={{
                    href,
                    open: (requestId) => router.visit(href(requestId)),
                }}
            />
        </div>
    );
}
