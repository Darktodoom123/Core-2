import { ChevronUp, TriangleAlert } from 'lucide-react';
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import { PrimaryAction } from './assignment-summary';
import { focusCardHeading } from './focus-targets';
import { firstOpenCheck } from './next-action';
import type { NextAction, ReadinessCheck } from './next-action';
import { ReadinessChecks } from './readiness-checks';
import { AlreadySavedNotice, StaleSaveAlert } from './stale-save-alert';
import type { useActivation } from './use-activation';

/**
 * Below 1024px the page's one primary action sits in this fixed bar, with what
 * is selected and the first thing still missing. The line opens the full
 * checklist above the bar. The summary card hides its own button and checklist
 * at that width, so each is on screen once.
 */
export function MobileAssignmentActionBar({
    action,
    checks,
    formId,
    saving,
    activation,
    onActivateRequest,
    selection,
    saved,
    staleSave,
    alreadySaved = [],
    hasSavedResources = false,
    onAddPlan,
    craneChecks,
}: {
    action: NextAction;
    checks: ReadinessCheck[];
    formId: string;
    saving: boolean;
    activation: ReturnType<typeof useActivation>;
    onActivateRequest: () => void;
    /** Names and codes of what is selected or saved, e.g. "Alex Reyes, CRN-01". */
    selection: string;
    saved: boolean;
    /** Set while the last save was refused; reloads the dispatch. */
    staleSave?: () => void;
    /** Names and codes saved on the dispatch, after a refused save was refreshed. */
    alreadySaved?: string[];
    /** Something is saved, so there is something to reassign or end. */
    hasSavedResources?: boolean;
    /** Set while activation waits for the resource plan; opens its editor. */
    onAddPlan?: () => void;
    /** Ticks the save needs, read just above its button (BR-ASG-009). */
    craneChecks?: ReactNode;
}) {
    const [open, setOpen] = useState(false);
    const id = useId();
    const panelId = `${id}-panel`;
    const lineId = `${id}-line`;
    const dangerId = `${id}-danger`;
    const notesId = `${id}-notes`;
    const dangers = checks.flatMap((check) => check.danger ?? []);
    const notes = checks.flatMap((check) => check.notes ?? []);
    const openCheck = firstOpenCheck(checks);
    const savedState = selection ? (saved ? 'Saved' : 'Not saved') : null;
    const firstOpen = action.enabled
        ? null
        : (openCheck?.detail ?? action.reason);

    return (
        <div
            id="mobile-assignment-action-bar"
            className="mobile-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface px-4 pt-2.5 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] lg:hidden"
            onKeyDown={(event) => {
                if (event.key === 'Escape' && open) {
                    setOpen(false);
                    document.getElementById(`${id}-toggle`)?.focus();
                }
            }}
        >
            {open && (
                <div
                    id={panelId}
                    className="mx-auto mb-2.5 max-h-[min(50dvh,24rem)] max-w-[96rem] overflow-y-auto overscroll-contain"
                    onClick={(event) => {
                        if ((event.target as HTMLElement).closest('a')) {
                            setOpen(false);
                        }
                    }}
                >
                    <ReadinessChecks checks={checks} stacked idPrefix={id} />
                    {hasSavedResources && (
                        <Button
                            type="button"
                            variant="secondary"
                            className="mt-2 w-full"
                            onClick={() => {
                                setOpen(false);
                                focusCardHeading('assignment-summary');
                            }}
                        >
                            Reassign or end saved crew and equipment
                        </Button>
                    )}
                </div>
            )}
            {!open && dangers.length > 0 && (
                <p
                    id={dangerId}
                    className="mx-auto mb-1.5 flex max-w-[96rem] items-start gap-1.5 text-xs leading-4 font-semibold text-danger-strong"
                >
                    <TriangleAlert
                        className="size-4 shrink-0"
                        aria-hidden="true"
                    />
                    <span className="min-w-0 break-words">
                        {dangers.join(' ')}
                    </span>
                </p>
            )}
            {!open && notes.length > 0 && (
                <p
                    id={notesId}
                    className="mx-auto mb-1.5 max-w-[96rem] text-xs leading-4 font-semibold break-words text-warning-strong"
                >
                    {notes.join(' ')}
                </p>
            )}
            {staleSave && (
                <StaleSaveAlert
                    onRefresh={staleSave}
                    className="mx-auto mb-2 max-w-[96rem]"
                />
            )}
            {!staleSave && alreadySaved.length > 0 && (
                <AlreadySavedNotice
                    names={alreadySaved}
                    className="mx-auto mb-1.5 max-w-[96rem]"
                />
            )}
            {onAddPlan && (
                <Button
                    type="button"
                    variant="secondary"
                    className="mx-auto mb-2 flex min-h-11 w-full max-w-[96rem]"
                    onClick={onAddPlan}
                >
                    Add the resource plan
                </Button>
            )}
            {craneChecks && (
                <div className="mx-auto mb-2 max-h-[35dvh] max-w-[96rem] overflow-y-auto overscroll-contain">
                    {craneChecks}
                </div>
            )}
            <div className="mx-auto flex max-w-[96rem] items-center gap-3">
                <button
                    id={`${id}-toggle`}
                    type="button"
                    aria-expanded={open}
                    aria-controls={open ? panelId : undefined}
                    onClick={() => setOpen((value) => !value)}
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg text-left text-sm leading-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <ChevronUp
                        className={cn(
                            'size-4 shrink-0 text-ink-soft transition-transform motion-reduce:transition-none',
                            open && 'rotate-180',
                        )}
                        aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-ink">
                            {selection || 'Nothing selected'}
                        </span>
                        <span className="block truncate text-xs text-ink-soft">
                            {savedState}
                            {savedState && !open && firstOpen && ' · '}
                            {!open && firstOpen && (
                                <span id={lineId}>{firstOpen}</span>
                            )}
                        </span>
                    </span>
                    <span className="sr-only">
                        {open ? 'Hide checklist' : 'Show checklist'}
                    </span>
                </button>
                <PrimaryAction
                    action={action}
                    formId={formId}
                    saving={saving}
                    stale={staleSave !== undefined}
                    activation={activation}
                    onActivateRequest={onActivateRequest}
                    describedBy={
                        open
                            ? [
                                  ...new Set([
                                      ...(openCheck ? [openCheck.id] : []),
                                      ...checks
                                          .filter(
                                              ({ notes, danger }) =>
                                                  notes || danger?.length,
                                          )
                                          .map((check) => check.id),
                                  ]),
                              ]
                                  .map((check) => `${id}-${check}`)
                                  .join(' ') || undefined
                            : [
                                  dangers.length > 0 && dangerId,
                                  notes.length > 0 && notesId,
                                  firstOpen && lineId,
                              ]
                                  .filter(Boolean)
                                  .join(' ') || undefined
                    }
                    className="shrink-0"
                />
            </div>
        </div>
    );
}
