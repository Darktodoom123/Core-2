import { Square, Wrench } from 'lucide-react';
import { Button } from '@/components/ui';
import type { ProjectPlansState } from './use-project-plans';

export function ProjectPlansFooter({ state }: { state: ProjectPlansState }) {
    const { planning, navigate } = state;

    return (
        <footer className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
            <div className="flex gap-4">
                <span className="inline-flex items-center gap-1">
                    <Square className="size-3 fill-brand text-brand-strong" />
                    Phase
                </span>
                <span className="text-info">
                    <Square className="mr-1 inline size-3 fill-info text-info" />
                    Reserved equipment
                </span>
                <span className="text-warning-strong">
                    <Wrench className="mr-1 inline size-3" />
                    Maintenance / unavailable
                </span>
            </div>
            <div className="flex items-center gap-2">
                <span>
                    {planning.total} coverage records · page {planning.page} of{' '}
                    {planning.last_page}
                </span>
                {planning.last_page > 1 && (
                    <>
                        <Button
                            size="sm"
                            disabled={planning.page <= 1}
                            onClick={() => navigate(planning.page - 1)}
                        >
                            Previous
                        </Button>
                        <Button
                            size="sm"
                            disabled={planning.page >= planning.last_page}
                            onClick={() => navigate(planning.page + 1)}
                        >
                            Next
                        </Button>
                    </>
                )}
            </div>
        </footer>
    );
}
