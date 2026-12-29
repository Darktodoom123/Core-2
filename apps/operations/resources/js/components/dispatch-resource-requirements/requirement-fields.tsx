import { useState } from 'react';
import type { DispatchResourceRequirements } from '@/types/workspace';

const PERSONNEL_FIELDS = [
    ['driver', 'Drivers'],
    ['crane_operator', 'Crane operators'],
] as const;

const ASSET_FIELDS = [
    ['truck', 'Trucks'],
    ['vehicle', 'Vehicles'],
    ['crane', 'Cranes'],
    ['mobile_crane', 'Mobile cranes'],
    ['tower_crane', 'Tower cranes'],
    ['equipment', 'Other equipment'],
] as const;

/**
 * Puts my edits on top of what somebody else saved meanwhile: a count I did
 * not touch takes their value. `theirs` names every count they changed.
 */
export function mergeRequirements(
    opened: DispatchResourceRequirements,
    mine: DispatchResourceRequirements,
    latest: DispatchResourceRequirements,
): { merged: DispatchResourceRequirements; theirs: string[] } {
    const theirs: string[] = [];
    const mergeCounts = <T extends string>(
        fields: readonly (readonly [T, string])[],
        before: Partial<Record<T, number>>,
        edited: Partial<Record<T, number>>,
        saved: Partial<Record<T, number>>,
    ): Partial<Record<T, number>> => {
        const counts: Partial<Record<T, number>> = {};

        fields.forEach(([type, label]) => {
            const was = before[type] ?? 0;
            const typed = edited[type] ?? 0;
            const now = saved[type] ?? 0;
            const next = typed === was ? now : typed;

            if (now !== was) {
                theirs.push(
                    next === now
                        ? `${label} ${was} → ${now}`
                        : `${label} ${was} → ${now} (you typed ${typed})`,
                );
            }

            if (next > 0) {
                counts[type] = next;
            }
        });

        return counts;
    };
    const merged = {
        personnel: mergeCounts(
            PERSONNEL_FIELDS,
            opened.personnel,
            mine.personnel,
            latest.personnel,
        ),
        assets: mergeCounts(
            ASSET_FIELDS,
            opened.assets,
            mine.assets,
            latest.assets,
        ),
    };

    return { merged, theirs };
}

export function emptyResourceRequirements(): DispatchResourceRequirements {
    return { personnel: {}, assets: {} };
}

export function ResourceRequirementFields({
    value,
    onChange,
    idPrefix,
}: {
    value: DispatchResourceRequirements;
    onChange: (value: DispatchResourceRequirements) => void;
    idPrefix: string;
}) {
    return (
        <div className="grid gap-5 md:grid-cols-2">
            <fieldset className="min-w-0">
                <legend className="text-sm font-semibold text-ink">
                    Required crew roles
                </legend>
                <div className="mt-2 space-y-2">
                    {PERSONNEL_FIELDS.map(([type, label]) => (
                        <label
                            key={type}
                            htmlFor={`${idPrefix}-personnel-${type}`}
                            className="flex min-h-11 items-center justify-between gap-3 text-sm text-ink"
                        >
                            <span>{label}</span>
                            <input
                                id={`${idPrefix}-personnel-${type}`}
                                // Where the editor dialog puts the cursor.
                                data-autofocus={
                                    type === PERSONNEL_FIELDS[0][0] || undefined
                                }
                                type="number"
                                min={0}
                                max={50}
                                step={1}
                                inputMode="numeric"
                                value={value.personnel[type] ?? 0}
                                onChange={(event) =>
                                    onChange({
                                        ...value,
                                        personnel: {
                                            ...value.personnel,
                                            [type]: Number(event.target.value),
                                        },
                                    })
                                }
                                className="h-11 w-20 rounded-lg border border-line-strong bg-surface px-2 text-right focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                        </label>
                    ))}
                </div>
            </fieldset>
            <fieldset className="min-w-0">
                <legend className="text-sm font-semibold text-ink">
                    Required equipment types
                </legend>
                <div className="mt-2 space-y-2">
                    {ASSET_FIELDS.map(([type, label]) => (
                        <label
                            key={type}
                            htmlFor={`${idPrefix}-assets-${type}`}
                            className="flex min-h-11 items-center justify-between gap-3 text-sm text-ink"
                        >
                            <span>{label}</span>
                            <input
                                id={`${idPrefix}-assets-${type}`}
                                type="number"
                                min={0}
                                max={50}
                                step={1}
                                inputMode="numeric"
                                value={value.assets[type] ?? 0}
                                onChange={(event) =>
                                    onChange({
                                        ...value,
                                        assets: {
                                            ...value.assets,
                                            [type]: Number(event.target.value),
                                        },
                                    })
                                }
                                className="h-11 w-20 rounded-lg border border-line-strong bg-surface px-2 text-right focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden"
                            />
                        </label>
                    ))}
                </div>
            </fieldset>
        </div>
    );
}

export function resourceRequirementTotals(value: DispatchResourceRequirements) {
    return {
        personnel: Object.values(value.personnel).reduce(
            (sum, quantity) => sum + (quantity ?? 0),
            0,
        ),
        assets: Object.values(value.assets).reduce(
            (sum, quantity) => sum + (quantity ?? 0),
            0,
        ),
    };
}

type RequirementGroup = keyof DispatchResourceRequirements;

const STEPPER_FIELDS: ReadonlyArray<{
    group: RequirementGroup;
    type: string;
    label: string;
}> = [
    ...PERSONNEL_FIELDS.map(([type, label]) => ({
        group: 'personnel' as const,
        type,
        label,
    })),
    ...ASSET_FIELDS.map(([type, label]) => ({
        group: 'assets' as const,
        type,
        label,
    })),
];

const MAX_REQUIRED = 20;

/**
 * v3 F01 resource plan: one − n + row per role or equipment type in use,
 * plus a picker for the rest. `pinned` rows always show, even at zero.
 */
export function ResourceRequirementSteppers({
    value,
    onChange,
    idPrefix,
    pinned = [],
}: {
    value: DispatchResourceRequirements;
    onChange: (value: DispatchResourceRequirements) => void;
    idPrefix: string;
    pinned?: string[];
}) {
    const [added, setAdded] = useState<string[]>([]);
    const keyOf = (field: (typeof STEPPER_FIELDS)[number]) =>
        `${field.group}.${field.type}`;
    const countOf = (field: (typeof STEPPER_FIELDS)[number]) =>
        (value[field.group] as Partial<Record<string, number>>)[field.type] ??
        0;
    const shown = STEPPER_FIELDS.filter(
        (field) =>
            pinned.includes(keyOf(field)) ||
            added.includes(keyOf(field)) ||
            countOf(field) > 0,
    );
    const rest = STEPPER_FIELDS.filter((field) => !shown.includes(field));

    const setCount = (field: (typeof STEPPER_FIELDS)[number], count: number) =>
        onChange({
            ...value,
            [field.group]: {
                ...value[field.group],
                [field.type]: Math.max(0, Math.min(MAX_REQUIRED, count)),
            },
        });

    return (
        <div>
            <ul className="divide-y divide-line">
                {shown.map((field) => {
                    const id = `${idPrefix}-${field.group}-${field.type}`;
                    const count = countOf(field);

                    return (
                        <li
                            key={keyOf(field)}
                            className="flex min-h-[52px] items-center justify-between gap-3 py-2.5"
                        >
                            <label
                                htmlFor={id}
                                className="text-[13px] font-semibold text-ink"
                            >
                                {field.label}
                            </label>
                            <span className="flex h-11 shrink-0 items-center rounded-lg border border-border-control bg-surface">
                                <button
                                    type="button"
                                    aria-label={`Fewer ${field.label.toLowerCase()}`}
                                    disabled={count === 0}
                                    onClick={() => setCount(field, count - 1)}
                                    className="flex h-11 w-11 items-center justify-center rounded-l-lg text-[13px] font-bold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-focus-ring disabled:text-disabled-fg"
                                >
                                    −
                                </button>
                                <input
                                    id={id}
                                    type="number"
                                    inputMode="numeric"
                                    min={0}
                                    max={MAX_REQUIRED}
                                    value={count}
                                    onChange={(event) =>
                                        setCount(
                                            field,
                                            Number.parseInt(
                                                event.target.value || '0',
                                                10,
                                            ) || 0,
                                        )
                                    }
                                    className="h-11 w-12 [appearance:textfield] bg-transparent text-center text-[13px] font-bold text-ink focus-visible:outline-2 focus-visible:outline-focus-ring [&::-webkit-inner-spin-button]:appearance-none"
                                />
                                <button
                                    type="button"
                                    aria-label={`More ${field.label.toLowerCase()}`}
                                    disabled={count >= MAX_REQUIRED}
                                    onClick={() => setCount(field, count + 1)}
                                    className="flex h-11 w-11 items-center justify-center rounded-r-lg text-[13px] font-bold text-ink hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-focus-ring disabled:text-disabled-fg"
                                >
                                    +
                                </button>
                            </span>
                        </li>
                    );
                })}
            </ul>
            {rest.length > 0 && (
                <select
                    aria-label="Add a role or equipment type"
                    value=""
                    onChange={(event) =>
                        setAdded((current) => [...current, event.target.value])
                    }
                    className="mt-1 mb-2 h-11 rounded-lg border border-border-control bg-surface px-3 text-[13px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                    <option value="" disabled>
                        + Add role or equipment
                    </option>
                    {rest.map((field) => (
                        <option key={keyOf(field)} value={keyOf(field)}>
                            {field.label}
                        </option>
                    ))}
                </select>
            )}
        </div>
    );
}
