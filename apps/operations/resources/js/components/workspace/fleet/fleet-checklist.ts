import type {
    InspectionChecklistItem,
    InspectionViewModel,
    RepairedOrderViewModel,
} from '@/types/workspace-assets';

export type ChecklistTicks = Record<string, boolean>;

const STANDARD_ITEMS = [
    'brakes',
    'steering',
    'tires_or_tracks',
    'hydraulics',
    'lights_and_signals',
] as const;

const NOT_OK_STATUSES = ['critical', 'attention', 'failed', 'bad', 'pending'];
const WORK_ORDER_KEY = /^work_order_(\d+)$/;

/** Every item starts unticked: a tick says somebody checked it (BR-AST-004). */
export function untickedChecklist(): ChecklistTicks {
    return Object.fromEntries(STANDARD_ITEMS.map((key) => [key, false]));
}

export function isStandardItem(key: string): boolean {
    return (STANDARD_ITEMS as readonly string[]).includes(key);
}

export function workOrderKey(orderId: number): string {
    return `work_order_${orderId}`;
}

/** The stored key of an item the user typed, or '' when it has no usable letters. */
export function customItemKey(text: string): string {
    const key = text
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');

    // These keys belong to the server's own work order rows.
    return WORK_ORDER_KEY.test(key) ? `item_${key}` : key;
}

export function checklistLabel(key: string): string {
    const order = WORK_ORDER_KEY.exec(key);

    if (order) {
        return `Defect on work order #${order[1]}`;
    }

    const words = key.replaceAll('_', ' ');

    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The items on the form: a post-repair check also confirms each repaired blocking defect. */
export function checklistToSend(
    ticks: ChecklistTicks,
    repairedOrders: readonly RepairedOrderViewModel[],
): ChecklistTicks {
    return {
        ...Object.fromEntries(
            repairedOrders.map((order) => [
                workOrderKey(order.id),
                ticks[workOrderKey(order.id)] ?? false,
            ]),
        ),
        ...Object.fromEntries(
            Object.entries(ticks).filter(([key]) => !WORK_ORDER_KEY.test(key)),
        ),
    };
}

/** Why Passed cannot be saved yet, in the server's own words, or null. */
export function passedProblem(checklist: ChecklistTicks): string | null {
    const notTicked = Object.keys(checklist).filter((key) => !checklist[key]);

    if (notTicked.length === 0) {
        return null;
    }

    if (!notTicked.every((key) => WORK_ORDER_KEY.test(key))) {
        return `Passed needs every checklist item ticked. Not ticked: ${notTicked.map(checklistLabel).join(', ')}. Tick an item only if you checked it and it is OK, or choose Failed or Conditional.`;
    }

    const numbers = notTicked
        .map((key) => `#${WORK_ORDER_KEY.exec(key)?.[1]}`)
        .join(' and ');

    return notTicked.length === 1
        ? `Confirm that the defect on work order ${numbers} is fixed, or choose Failed or Conditional.`
        : `Confirm that the defects on work orders ${numbers} are fixed, or choose Failed or Conditional.`;
}

interface ChecklistEntry {
    label: string;
    /** `true` and `false` come from the web form, a status from the phone. */
    value: boolean | string;
}

function phoneLabel(item: InspectionChecklistItem): string {
    const name = item.label ?? item.id;

    return name ? checklistLabel(String(name)) : 'Unnamed item';
}

export function checklistEntries(
    checklist: InspectionViewModel['checklist'] | null | undefined,
): ChecklistEntry[] {
    return Object.entries(checklist ?? {}).map(([key, value]) =>
        value !== null && typeof value === 'object'
            ? {
                  label: phoneLabel(value),
                  value: value.status ?? 'not recorded',
              }
            : { label: checklistLabel(key), value },
    );
}

/** Items recorded as not OK. A checklist that was never recorded has none. */
export function notOkItems(
    checklist: InspectionViewModel['checklist'] | null | undefined,
): string[] {
    return checklistEntries(checklist)
        .filter(
            ({ value }) =>
                value === false ||
                (typeof value === 'string' &&
                    NOT_OK_STATUSES.includes(value.toLowerCase())),
        )
        .map(({ label }) => label);
}
