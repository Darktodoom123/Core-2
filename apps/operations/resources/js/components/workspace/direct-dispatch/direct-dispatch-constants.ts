import type { DirectDispatchFormData } from './types';

export const V3_FIELD =
    'mt-1.5 h-11 w-full rounded-lg border border-border-control bg-surface px-3 text-sm text-ink placeholder:text-ink-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring';

export const PRIORITIES: Array<[DirectDispatchFormData['priority'], string]> = [
    ['routine', 'Routine'],
    ['priority', 'Priority'],
    ['emergency', 'Emergency'],
];
