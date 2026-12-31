import { cn } from '@/lib/utils';
import { ResourceInspector } from './resource-inspector';
import { ResourceTable } from './resource-table';
import { ResourceTableToolbar } from './resource-table-toolbar';
import type { DispatchResourcesFullPageProps } from './use-dispatch-resources';

export function DispatchResourcesFullPage({
    state,
}: DispatchResourcesFullPageProps) {
    return (
        <section
            id="dispatch-resources"
            aria-labelledby="dispatch-resources-heading"
            aria-busy={state.refreshing}
            className="space-y-4"
        >
            <h2 id="dispatch-resources-heading" className="sr-only">
                Equipment
            </h2>

            <div
                className={cn(
                    'grid min-w-0 items-start gap-4',
                    state.selectedRow && 'xl:grid-cols-[minmax(0,1fr)_400px]',
                )}
            >
                {/* Left Penpot M15 card: sunken toolbar + calm-light table */}
                <div
                    data-surface-card="true"
                    className="elevation-1 min-w-0 overflow-clip rounded-xl border border-line bg-surface"
                >
                    <ResourceTableToolbar state={state} />

                    <ResourceTable state={state} />
                </div>

                <ResourceInspector state={state} />
            </div>
        </section>
    );
}
