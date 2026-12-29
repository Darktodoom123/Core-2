import type { DirectDispatchFormData, DirectDispatchFormErrors } from './types';

/** Said as soon as both times are set, without waiting for a save. */
export function windowOrderError(
    start: string,
    end: string,
): string | undefined {
    return start && end && end <= start ? 'End must be after start' : undefined;
}

/** A window that is already over is allowed, but is nearly always a wrong date. */
export function pastWindowWarning(
    end: string,
    now: Date = new Date(),
): string | undefined {
    return end && new Date(end) < now
        ? 'This time has already passed. Check the date.'
        : undefined;
}

/** Everything the browser can already tell is wrong, all at once. */
export function validateBooking(
    data: DirectDispatchFormData,
): DirectDispatchFormErrors {
    const errors: DirectDispatchFormErrors = {};

    if (!data.client.trim()) {
        errors.client = 'Choose a client';
    }

    if (!data.title.trim()) {
        errors.title = 'Enter a job title';
    }

    if (!data.site.trim()) {
        errors.site = 'Enter the site address';
    }

    if (!data.scheduled_start) {
        errors.scheduled_start = 'Pick when the work starts';
    }

    const order = windowOrderError(data.scheduled_start, data.scheduled_end);

    if (!data.scheduled_end) {
        errors.scheduled_end = 'Pick when the work ends';
    } else if (order) {
        errors.scheduled_end = order;
    }

    return errors;
}

/**
 * What is left of the shown errors after the user changed some fields: a
 * changed field keeps its error only while it is still wrong. The end depends
 * on the start, so a new start checks the end again too.
 */
export function remainingErrors(
    shown: DirectDispatchFormErrors,
    before: DirectDispatchFormData,
    after: DirectDispatchFormData,
): DirectDispatchFormErrors {
    const problems = validateBooking(after);
    const changed = (Object.keys(after) as (keyof DirectDispatchFormData)[])
        .filter((field) => after[field] !== before[field])
        .map(String);

    if (changed.includes('scheduled_start')) {
        changed.push('scheduled_end');
    }

    return Object.fromEntries(
        Object.entries(shown).flatMap(([key, message]) => {
            const field = key.split('.')[0];

            if (!changed.includes(field)) {
                return [[key, message]];
            }

            return problems[key] ? [[key, problems[key]]] : [];
        }),
    );
}
