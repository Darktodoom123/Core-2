import { ChevronDown, ListFilter, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button } from '@/components/ui';
import {
    fleetFilterChips,
    fleetFilterGroups,
} from '@/components/workspace/fleet/fleet-filter-options';
import type {
    FleetFilterGroup,
    FleetFilterInputs,
    FleetWindowFilter,
} from '@/components/workspace/fleet/fleet-filter-options';
import { cn } from '@/lib/utils';

const touch = 'max-md:min-h-11 [@media(pointer:coarse)]:min-h-11';
const focusRing =
    'focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden';
const fieldClass = `min-h-11 w-full rounded-md border border-line-strong bg-surface px-2.5 text-sm text-ink ${focusRing} lg:min-h-9`;

function Group({
    group,
    onChosen,
}: {
    group: FleetFilterGroup;
    onChosen: () => void;
}) {
    return (
        <fieldset className="min-w-0">
            <legend className="mb-1.5 text-xs font-semibold text-ink-soft">
                {group.legend}
            </legend>
            <div className="flex flex-wrap gap-1.5">
                {group.options.map((option) => (
                    <button
                        key={option.key}
                        type="button"
                        aria-pressed={option.selected}
                        className={cn(
                            'inline-flex min-h-9 items-center rounded-md border px-2.5 text-xs font-medium text-ink transition-colors',
                            touch,
                            focusRing,
                            option.selected
                                ? 'border-ink bg-surface-subtle font-semibold'
                                : 'border-line bg-surface hover:border-line-strong',
                        )}
                        onClick={() => {
                            option.toggle();
                            onChosen();
                        }}
                    >
                        {`${option.label} (${option.count})`}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}

function WindowFields({
    range,
    onDone,
}: {
    range: FleetWindowFilter;
    onDone: () => void;
}) {
    return (
        <fieldset className="min-w-0">
            <legend className="mb-1.5 text-xs font-semibold text-ink-soft">
                Free in window
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-soft">
                    Window start
                    <input
                        type="datetime-local"
                        value={range.fromDraft}
                        onChange={(event) =>
                            range.onFromChange(event.target.value)
                        }
                        className={fieldClass}
                    />
                </label>
                <label className="flex min-w-0 flex-col gap-1 text-xs font-medium text-ink-soft">
                    Window end
                    <input
                        type="datetime-local"
                        value={range.untilDraft}
                        onChange={(event) =>
                            range.onUntilChange(event.target.value)
                        }
                        className={fieldClass}
                    />
                </label>
            </div>
            {range.error && (
                <p
                    role="alert"
                    className="mt-1 text-xs font-medium text-danger"
                >
                    {range.error}
                </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
                <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                        if (range.onApply()) {
                            onDone();
                        }
                    }}
                >
                    Apply window
                </Button>
                <Button size="sm" variant="quiet" onClick={range.onClear}>
                    Clear window
                </Button>
            </div>
        </fieldset>
    );
}

export interface FleetFilterProps extends FleetFilterInputs {
    /** The search box, kept on the same row as the Filter button. */
    search: React.ReactNode;
    onClearAll: () => void;
}

/**
 * The one filter of the Fleet list: a button, its panel in the page flow so
 * nothing is covered, and a removable chip for each filter in force.
 */
export function FleetFilter({
    search,
    onClearAll,
    ...inputs
}: FleetFilterProps) {
    const panelId = useId();
    const [isOpen, setIsOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const chips = fleetFilterChips(inputs);
    const close = () => {
        setIsOpen(false);
        triggerRef.current?.focus();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
        if (isOpen && event.key === 'Escape') {
            event.stopPropagation();
            close();
        }
    };
    // A removed chip takes its button with it, so the keyboard goes to Filter.
    const removeThenFocus = (remove: () => void) => {
        remove();
        triggerRef.current?.focus();
    };

    return (
        <div className="space-y-2" onKeyDown={handleKeyDown}>
            <div className="flex items-center gap-2">
                {search}
                <button
                    ref={triggerRef}
                    type="button"
                    aria-label={
                        chips.length > 0
                            ? `Filter assets, ${chips.length} active`
                            : 'Filter assets'
                    }
                    aria-expanded={isOpen}
                    aria-controls={isOpen ? panelId : undefined}
                    onClick={() => setIsOpen((open) => !open)}
                    className={cn(
                        'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-sm font-medium text-ink transition-colors',
                        touch,
                        focusRing,
                        chips.length > 0
                            ? 'border-ink bg-surface-subtle font-semibold'
                            : 'border-line-strong bg-surface-subtle hover:bg-surface',
                    )}
                >
                    <ListFilter
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                    />
                    Filter
                    {chips.length > 0 && (
                        <span className="tabular-nums">{chips.length}</span>
                    )}
                    <ChevronDown
                        className={cn(
                            'h-3.5 w-3.5 shrink-0',
                            isOpen && 'rotate-180',
                        )}
                        aria-hidden="true"
                    />
                </button>
            </div>

            {chips.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                    <ul aria-label="Active filters" className="contents">
                        {chips.map((chip) => (
                            <li key={chip.key} className="max-w-full">
                                <button
                                    type="button"
                                    aria-label={`Remove filter: ${chip.label}`}
                                    onClick={() => removeThenFocus(chip.remove)}
                                    className={cn(
                                        'inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-subtle',
                                        touch,
                                        focusRing,
                                    )}
                                >
                                    <span className="truncate">
                                        {chip.label}
                                    </span>
                                    <X
                                        className="h-3 w-3 shrink-0"
                                        aria-hidden="true"
                                    />
                                </button>
                            </li>
                        ))}
                    </ul>
                    <Button
                        size="sm"
                        variant="quiet"
                        onClick={() => removeThenFocus(onClearAll)}
                    >
                        Clear all
                    </Button>
                </div>
            )}

            {isOpen && (
                <div
                    id={panelId}
                    role="group"
                    aria-label="Fleet filters"
                    className="max-h-[min(24rem,50dvh)] space-y-3 overflow-y-auto overscroll-contain rounded-lg border border-line bg-surface p-3"
                >
                    {fleetFilterGroups(inputs).map((group) => (
                        <Group
                            key={group.legend}
                            group={group}
                            onChosen={close}
                        />
                    ))}
                    {inputs.window && (
                        <WindowFields range={inputs.window} onDone={close} />
                    )}
                </div>
            )}
        </div>
    );
}
