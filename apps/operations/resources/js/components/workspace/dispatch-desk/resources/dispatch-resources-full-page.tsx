import { cn } from '@/lib/utils';
import { formatDeskDate } from '../dispatch-desk-helpers';
import { OperatorDetailModal } from '../operator-detail-modal';
import { ResourceInspector } from './resource-inspector';
import { ResourceTable } from './resource-table';
import { ResourceTableToolbar } from './resource-table-toolbar';
import type { DispatchResourcesFullPageProps } from './use-dispatch-resources';
import { useDispatchResourcesFullPage } from './use-dispatch-resources-full-page';

export function DispatchResourcesFullPage(
    props: DispatchResourcesFullPageProps,
) {
    const view = useDispatchResourcesFullPage(props);
    const {
        returnTo,
        refreshing,
        kind,
        openFullOperator,
        setOpenFullOperator,
        date,
        allRows,
        selectedRow,
    } = view;

    return (
        <section
            id="dispatch-resources"
            aria-labelledby="dispatch-resources-heading"
            aria-busy={refreshing}
            className="space-y-4"
        >
            <h2 id="dispatch-resources-heading" className="sr-only">
                {kind === 'people' ? 'Operators' : 'Equipment'}
            </h2>

            <div
                className={cn(
                    'grid min-w-0 items-start gap-4',
                    selectedRow && 'xl:grid-cols-[minmax(0,1fr)_400px]',
                )}
            >
                {/* Left Penpot M15 card: sunken toolbar + 4-column grouped calm-light table */}
                <div
                    data-surface-card="true"
                    className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
                >
                    <ResourceTableToolbar state={view} />

                    <ResourceTable state={view} />

                    {kind === 'people' && (
                        <p className="border-t border-divider px-4 py-3 text-xs text-ink-soft">
                            {allRows.length} field{' '}
                            {allRows.length === 1 ? 'operator' : 'operators'}{' '}
                            for {formatDeskDate(date)} · Credentials and
                            availability are updated by a System Administrator.
                        </p>
                    )}
                </div>

                <ResourceInspector state={view} />
            </div>

            {kind === 'people' && (
                <OperatorDetailModal
                    row={selectedRow}
                    date={date}
                    returnTo={returnTo}
                    open={openFullOperator && Boolean(selectedRow)}
                    onClose={() => setOpenFullOperator(false)}
                />
            )}
        </section>
    );
}
