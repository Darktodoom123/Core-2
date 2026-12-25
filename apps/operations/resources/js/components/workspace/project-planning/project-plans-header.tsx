import { Plus } from 'lucide-react';
import { Button } from '@/components/ui';
import type { ProjectPlansState } from './use-project-plans';

export function ProjectPlansHeader({ state }: { state: ProjectPlansState }) {
    const { planning, setEditor } = state;

    return (
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-surface px-5 py-5 lg:px-7">
            <div>
                <h2 className="text-xl font-semibold text-ink">
                    Resource coverage
                </h2>
                <p className="mt-1 max-w-2xl text-sm text-ink-soft">
                    Schedule operational coverage for work phases. Reserve
                    equipment, generate shifts, and fill the crew required for
                    safe activation.
                </p>
                <details className="mt-2 max-w-2xl text-xs text-ink-soft">
                    <summary className="cursor-pointer font-medium text-ink-soft hover:text-ink">
                        About coverage records
                    </summary>
                    <p className="mt-1 leading-5">
                        Core 1 remains the project owner. This workspace records
                        Core 2 operational coverage only.
                    </p>
                </details>
            </div>
            {planning.can_edit && (
                <Button
                    variant="secondary"
                    onClick={() => setEditor({ type: 'project' })}
                >
                    <Plus className="size-4" aria-hidden="true" />
                    Add coverage record
                </Button>
            )}
        </header>
    );
}
