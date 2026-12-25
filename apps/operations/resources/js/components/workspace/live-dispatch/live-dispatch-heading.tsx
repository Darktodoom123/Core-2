import {
    AlertTriangle,
    CalendarDays,
    ClipboardList,
    Plus,
    X,
} from 'lucide-react';
import { Button, PageHeading } from '@/components/ui';
import { DIRECT_DISPATCH_DISCARD_EVENT } from '@/components/workspace/direct-dispatch';
import { cn } from '@/lib/utils';
import type { LiveDispatchWorkspaceState } from './use-live-dispatch-workspace';

export function LiveDispatchHeading({
    state,
}: {
    state: LiveDispatchWorkspaceState;
}) {
    const {
        canCreate,
        incomingWorkCount,
        showIntake,
        setShowIntake,
        directIntakeDirty,
        setDirectIntakeDirty,
        viewMode,
        setViewMode,
        derivedConflicts,
        conflictBadgeClass,
    } = state;

    return (
        <PageHeading
            title={'Dispatch workspace'}
            description={
                'Review live jobs, schedule board, and operational conflicts in real time.'
            }
            actions={
                <div className="flex flex-wrap items-center gap-2">
                    <div
                        className="flex max-w-full flex-wrap rounded-lg border border-line bg-surface p-1"
                        role="group"
                        aria-label="Workspace views"
                    >
                        <button
                            type="button"
                            aria-pressed={viewMode === 'list'}
                            onClick={() => setViewMode('list')}
                            className={cn(
                                'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                                viewMode === 'list'
                                    ? 'bg-brand-soft text-brand-strong shadow-xs'
                                    : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                            )}
                        >
                            <ClipboardList
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Dispatches
                        </button>
                        <button
                            type="button"
                            aria-pressed={viewMode === 'board'}
                            onClick={() => setViewMode('board')}
                            className={cn(
                                'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                                viewMode === 'board'
                                    ? 'bg-brand-soft text-brand-strong shadow-xs'
                                    : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                            )}
                        >
                            <CalendarDays
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Schedule board
                        </button>
                        <button
                            type="button"
                            aria-pressed={viewMode === 'conflicts'}
                            onClick={() => setViewMode('conflicts')}
                            className={cn(
                                'inline-flex min-h-11 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors',
                                viewMode === 'conflicts'
                                    ? 'bg-brand-soft text-brand-strong shadow-xs'
                                    : 'text-ink-soft hover:bg-surface-subtle hover:text-ink',
                            )}
                        >
                            <AlertTriangle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                            />
                            Operational attention
                            {derivedConflicts.length > 0 && (
                                <span
                                    className={cn(
                                        'ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold',
                                        conflictBadgeClass,
                                    )}
                                    aria-label={`${derivedConflicts.length} operational attention items`}
                                >
                                    {derivedConflicts.length}
                                </span>
                            )}
                        </button>
                    </div>

                    {canCreate && (
                        <Button
                            id="new-dispatch-trigger"
                            variant={showIntake ? 'secondary' : 'primary'}
                            onClick={() => {
                                if (showIntake) {
                                    if (
                                        directIntakeDirty &&
                                        !window.confirm(
                                            'Discard this direct dispatch draft? Unsaved details will be lost.',
                                        )
                                    ) {
                                        return;
                                    }

                                    window.dispatchEvent(
                                        new Event(
                                            DIRECT_DISPATCH_DISCARD_EVENT,
                                        ),
                                    );
                                    setDirectIntakeDirty(false);
                                }

                                setShowIntake((value) => !value);
                            }}
                            aria-expanded={showIntake}
                            aria-controls="new-dispatch-panel"
                        >
                            {showIntake ? (
                                <X className="h-4 w-4" aria-hidden="true" />
                            ) : (
                                <Plus className="h-4 w-4" aria-hidden="true" />
                            )}
                            {showIntake ? 'Close new dispatch' : 'New dispatch'}
                            {!showIntake && incomingWorkCount > 0 && (
                                <span
                                    className="inline-flex min-w-5 items-center justify-center rounded-full bg-ink/10 px-1.5 py-0.5 text-[10px] leading-none font-bold"
                                    aria-label={`${incomingWorkCount} incoming handoffs need review`}
                                >
                                    {incomingWorkCount}
                                </span>
                            )}
                        </Button>
                    )}
                </div>
            }
        />
    );
}
