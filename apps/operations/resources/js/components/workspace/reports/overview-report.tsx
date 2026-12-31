import { Link } from '@inertiajs/react';
import type { OverviewReportData } from './report-data.types';
import { followReportLink } from './report-link-focus';
import { ReportEmpty, ReportStatus } from './report-parts';
import { periodLabel } from './report-period';
import type { ReportDays } from './report-period';
import { useReportData } from './use-report-data';

const linkClass =
    'inline-flex min-h-11 min-w-11 items-center font-semibold text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring lg:min-h-9';

/** One line for each module: what happened in these days and what needs a look. */
export function OverviewReport({ days }: { days: ReportDays }) {
    const report = useReportData<OverviewReportData>(
        `/operations/reports/overview?from=${days.from}&to=${days.to}`,
    );
    const modules = report.data?.modules ?? [];

    return (
        <ReportStatus
            name="the overview"
            loading={report.loading}
            failure={report.failure}
            onRetry={report.reload}
        >
            {modules.length === 0 ? (
                <ReportEmpty message="Your role has no module report to summarise." />
            ) : (
                <ul
                    aria-label={`Overview for ${periodLabel(days.from, days.to)}`}
                    className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface"
                >
                    {modules.map((module) => (
                        <li
                            key={module.module}
                            className="grid items-center gap-x-4 gap-y-1 px-4 py-3 md:grid-cols-[10rem_minmax(0,1fr)]"
                        >
                            <h3 className="text-sm font-semibold text-ink">
                                <Link
                                    href={module.href}
                                    onClick={followReportLink(module.href)}
                                    className={linkClass}
                                >
                                    {module.label}{' '}
                                    <span className="sr-only">report</span>
                                </Link>
                            </h3>
                            <div className="min-w-0">
                                <p className="text-sm text-ink">
                                    {module.headline}
                                </p>
                                {module.attention.length > 0 && (
                                    <ul className="flex flex-wrap gap-x-5 text-sm">
                                        {module.attention.map((item) => (
                                            <li key={item.key}>
                                                <Link
                                                    href={item.href}
                                                    onClick={followReportLink(
                                                        item.href,
                                                    )}
                                                    className={`${linkClass} text-warning-strong`}
                                                >
                                                    {item.label}: {item.count}
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </li>
                    ))}
                </ul>
            )}
            {report.data?.unnamed_note && (
                <p className="mt-3 rounded-md bg-warning-soft px-3 py-2 text-sm text-warning-strong">
                    Fleet and Equipment: {report.data.unnamed_note}.
                </p>
            )}
        </ReportStatus>
    );
}
