import { X } from 'lucide-react';
import type { RefObject } from 'react';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import {
    checklistLabel,
    customItemKey,
    isStandardItem,
    workOrderKey,
} from '@/components/workspace/fleet/fleet-checklist';
import type { ChecklistTicks } from '@/components/workspace/fleet/fleet-checklist';
import { cn } from '@/lib/utils';
import type { RepairedOrderViewModel } from '@/types/workspace-assets';

interface FleetChecklistFieldsProps {
    groupRef: RefObject<HTMLFieldSetElement | null>;
    /** Every item on the form, the repaired work orders first. */
    ticks: ChecklistTicks;
    repairedOrders: readonly RepairedOrderViewModel[];
    error?: string;
    onChange: (ticks: ChecklistTicks) => void;
}

/** The inspection checklist: nothing is ticked for the inspector. */
export function FleetChecklistFields({
    groupRef,
    ticks,
    repairedOrders,
    error,
    onChange,
}: FleetChecklistFieldsProps) {
    const id = useId();
    const customRef = useRef<HTMLInputElement>(null);
    const [customItem, setCustomItem] = useState('');
    const defects = new Map(
        repairedOrders.map((order) => [workOrderKey(order.id), order.defect]),
    );

    const addCustomItem = () => {
        const key = customItemKey(customItem);

        if (key && !Object.hasOwn(ticks, key)) {
            onChange({ ...ticks, [key]: false });
            setCustomItem('');
        }
    };

    const removeItem = (removed: string) => {
        onChange(
            Object.fromEntries(
                Object.entries(ticks).filter(([key]) => key !== removed),
            ),
        );
        customRef.current?.focus();
    };

    return (
        <fieldset
            ref={groupRef}
            tabIndex={-1}
            aria-describedby={error ? `${id}-error ${id}-hint` : `${id}-hint`}
            className="min-w-0 rounded-md focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden"
        >
            <legend className="text-xs font-semibold text-ink">
                Inspection checklist
            </legend>
            <p
                id={`${id}-hint`}
                className="mt-1 text-xs leading-5 text-ink-soft"
            >
                Tick each item you checked and found OK. If an item is not
                fitted on this unit, tick it and say so in Findings.
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {Object.entries(ticks).map(([key, isTicked]) => {
                    const defect = defects.get(key);
                    const isRemovable =
                        defect === undefined && !isStandardItem(key);

                    return (
                        <div
                            key={key}
                            className={cn(
                                'flex items-stretch rounded-md border border-line',
                                defect !== undefined && 'sm:col-span-2',
                            )}
                        >
                            <label className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-sm text-ink">
                                <input
                                    type="checkbox"
                                    checked={isTicked}
                                    aria-invalid={
                                        error && !isTicked ? true : undefined
                                    }
                                    onChange={(event) =>
                                        onChange({
                                            ...ticks,
                                            [key]: event.target.checked,
                                        })
                                    }
                                    className="h-4 w-4 shrink-0 rounded border-line-strong text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                />
                                <span className="min-w-0 break-words">
                                    {defect === undefined
                                        ? checklistLabel(key)
                                        : `${checklistLabel(key)} is fixed: ${defect}`}
                                </span>
                            </label>
                            {isRemovable && (
                                <button
                                    type="button"
                                    aria-label={`Remove ${checklistLabel(key)}`}
                                    onClick={() => removeItem(key)}
                                    className="flex min-h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink-soft hover:text-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                                >
                                    <X className="h-4 w-4" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    );
                })}
            </div>
            {/* Under the items, so they stay in place when it goes away. */}
            {error && (
                <p
                    id={`${id}-error`}
                    role="alert"
                    className="mt-2 text-xs leading-5 font-medium text-danger"
                >
                    {error}
                </p>
            )}
            <div className="mt-2.5 flex items-center gap-2">
                <input
                    ref={customRef}
                    type="text"
                    value={customItem}
                    onChange={(event) => setCustomItem(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter') {
                            event.preventDefault();
                            addCustomItem();
                        }
                    }}
                    placeholder="Add custom checklist item…"
                    aria-label="Custom checklist item"
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-border-control bg-surface px-3 text-xs text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden lg:min-h-9"
                />
                <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={!customItem.trim()}
                    onClick={addCustomItem}
                >
                    Add item
                </Button>
            </div>
        </fieldset>
    );
}
