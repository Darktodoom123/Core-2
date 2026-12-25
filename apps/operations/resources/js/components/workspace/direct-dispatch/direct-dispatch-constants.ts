import type { DirectDispatchFormData } from './types';

export const V3_FIELD =
    'mt-1.5 h-11 w-full rounded-lg border border-border-control bg-surface px-3 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

export const PRIORITIES: Array<[DirectDispatchFormData['priority'], string]> = [
    ['routine', 'Routine'],
    ['priority', 'Priority'],
    ['emergency', 'Emergency'],
];

export const WORKFLOW: Array<[string, string]> = [
    [
        '1. Save Draft',
        'A draft may be saved incomplete; activation needs a complete resource plan.',
    ],
    [
        '2. Assign crew & equipment',
        'Pick eligible operators and units with live credential and overlap checks.',
    ],
    [
        '3. Activate to field',
        'Server rechecks inspections, permits, and maintenance before notifying crew.',
    ],
];
