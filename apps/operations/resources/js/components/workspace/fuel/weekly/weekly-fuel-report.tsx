import { AlertTriangle, Fuel, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState, Skeleton } from '@/components/ui';
import { Button } from '@/components/ui/button';
import { FilterBar } from '@/components/ui/surface';
import { ListPager } from '@/components/workspace/list-pager';
import type { WeeklyFuelSummary } from '@/types/workspace-fuel-weekly';
import { FuelConsumptionTable } from '../fuel-records-panel';
import { FuelByUnitSection } from './fuel-by-unit-section';
import { FuelWeekPicker } from './fuel-week-picker';
import { OverExpectedSection } from './over-expected-section';
import { OverRequestedSection } from './over-requested-section';
import type { WeeklyFuelReportState } from './use-weekly-fuel-report';
import { WeeklyFuelDetails } from './weekly-fuel-details';
import { WeeklyFuelFigures } from './weekly-fuel-figures';
import { WeeklyFuelSection } from './weekly-fuel-section';
import type { OpenFuelRequest } from './weekly-fuel-section';

function LoadError({
    message,
    onRetry,
}: {
    message: string;
    onRetry: () => void;
}) {
    return (
        <div
            role="alert"
            className="flex flex-wrap items-center gap-3 border-b border-line bg-danger-soft px-4 py-3 text-sm text-danger-strong sm:px-5"
        >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1">{message}</span>
            <Button size="sm" onClick={onRetry}>
                Try again
            </Button>
        </div>
    );
}

function LoadingReport() {
    return (
        <div className="space-y-4 px-4 py-4 sm:px-5">
            <span role="status" className="sr-only">
                Loading the fuel summary
            </span>
            <div className="grid gap-4 sm:grid-cols-3">
                {[1, 2, 3].map((slot) => (
                    <Skeleton key={slot} className="h-16" />
                ))}
            </div>
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
        </div>
    );
}

function ReportBody({
    data,
    report,
    onOpen,
    selectedRequestId,
}: {
    data: WeeklyFuelSummary;
    report: WeeklyFuelReportState;
    onOpen: OpenFuelRequest;
    selectedRequestId: number | null;
}) {
    if (data.summary.logs_count === 0) {
        return (
            <div data-testid="weekly-fuel-summary">
                <EmptyState
                    compact
                    icon={Fuel}
                    title="No fuel was logged in this week"
                    message={
                        data.week.is_current
                            ? 'Refuels appear here once an operator records them. Look at the previous week for the last full figures.'
                            : 'Choose another week, or another fuel source if one is picked.'
                    }
                />
            </div>
        );
    }

    return (
        <div data-testid="weekly-fuel-summary">
            <WeeklyFuelFigures data={data} />
            <OverExpectedSection data={data} onOpen={onOpen} />
            <OverRequestedSection
                refuels={data.flagged_quantity}
                onOpen={onOpen}
            />
            <FuelByUnitSection units={data.by_asset} />
            <WeeklyFuelSection
                title="Refuels logged this week"
                note="A refuel counts in the week it was logged. Late ones also show when they were pumped."
            >
                <div className="-mx-4 sm:-mx-5">
                    <FuelConsumptionTable
                        records={data.logs.data}
                        selectedId={selectedRequestId}
                        onSelect={onOpen.open}
                    />
                    <ListPager
                        noun={['refuel', 'refuels']}
                        label="Refuel pages"
                        page={data.logs.meta}
                        shown={data.logs.data.length}
                        pending={report.pending}
                        onPage={report.setLogsPage}
                    />
                    {report.failure === 'error' && (
                        <LoadError
                            message="Could not load these refuels."
                            onRetry={report.retry}
                        />
                    )}
                </div>
            </WeeklyFuelSection>
            <WeeklyFuelDetails data={data} />
        </div>
    );
}

/** What fuel cost and burned in a week, which unit used too much, and why. */
export function WeeklyFuelReport({
    report,
    onOpen,
    selectedRequestId = null,
    toolbar,
}: {
    report: WeeklyFuelReportState;
    onOpen: OpenFuelRequest;
    selectedRequestId?: number | null;
    /** Extra controls beside the week picker. */
    toolbar?: ReactNode;
}) {
    const { data, failure } = report;

    if (failure === 'forbidden') {
        return <WeeklyFuelForbidden />;
    }

    return (
        <>
            <FilterBar label="Fuel week" className="px-4 sm:px-5">
                <FuelWeekPicker
                    week={report.week}
                    loaded={data?.week ?? null}
                    onChange={report.setWeek}
                />
                {toolbar}
            </FilterBar>
            <div className="border-b border-line px-4 py-3 sm:px-5">
                <h2
                    aria-live="polite"
                    className="text-base font-semibold text-ink tabular-nums"
                >
                    {data ? data.week.label : 'Fuel in the chosen week'}
                </h2>
                <p className="text-xs text-ink-soft">
                    Monday to Sunday, Manila time
                </p>
            </div>
            {data ? (
                <ReportBody
                    data={data}
                    report={report}
                    onOpen={onOpen}
                    selectedRequestId={selectedRequestId}
                />
            ) : failure === 'error' ? (
                <LoadError
                    message="Could not load the fuel summary. Check your connection."
                    onRetry={report.retry}
                />
            ) : (
                <LoadingReport />
            )}
        </>
    );
}

export function WeeklyFuelForbidden() {
    return (
        <EmptyState
            compact
            announce
            icon={Lock}
            title="You cannot open the weekly fuel summary"
            message="Ask a system administrator for access to fuel reports."
        />
    );
}
