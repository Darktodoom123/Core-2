import type { ContactDraft } from './sos-contacts-types';

const DRAFT_STORAGE_KEY = 'core2:draft:sos-contact-add';
export const E164_REGEX = /^\+[1-9]\d{7,14}$/;

export function readAddDraft(): ContactDraft | null {
    if (typeof window === 'undefined') {
        return null;
    }

    try {
        const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);

        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw) as Partial<ContactDraft>;

        if (
            typeof parsed.name !== 'string' &&
            typeof parsed.role_label !== 'string' &&
            typeof parsed.escalation_order !== 'string'
        ) {
            return null;
        }

        return {
            name: typeof parsed.name === 'string' ? parsed.name : '',
            role_label:
                typeof parsed.role_label === 'string' ? parsed.role_label : '',
            escalation_order:
                typeof parsed.escalation_order === 'string'
                    ? parsed.escalation_order
                    : '',
        };
    } catch {
        return null;
    }
}

export function writeAddDraft(draft: ContactDraft): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        // R1 B2: only non-secret fields are autosaved; phone_e164 is never persisted.
        window.sessionStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify({
                name: draft.name,
                role_label: draft.role_label,
                escalation_order: draft.escalation_order,
            }),
        );
    } catch {
        // Ignore storage quota / private mode failures.
    }
}

export function clearAddDraft(): void {
    if (typeof window === 'undefined') {
        return;
    }

    try {
        window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
        // Ignore storage errors.
    }
}

export function ordersMatch(a: number[], b: number[]): boolean {
    if (a.length !== b.length) {
        return false;
    }

    return a.every((value, index) => value === b[index]);
}

export function parseServerErrors(payload: unknown): {
    message: string;
    fields: Record<string, string>;
} {
    if (!payload || typeof payload !== 'object') {
        return {
            message: 'The change could not be saved. Try again.',
            fields: {},
        };
    }

    const record = payload as {
        message?: unknown;
        errors?: Record<string, unknown>;
    };
    const fields: Record<string, string> = {};

    if (record.errors && typeof record.errors === 'object') {
        for (const [key, value] of Object.entries(record.errors)) {
            if (Array.isArray(value) && typeof value[0] === 'string') {
                fields[key] = value[0];
            } else if (typeof value === 'string') {
                fields[key] = value;
            }
        }
    }

    const message =
        typeof record.message === 'string' && record.message.trim() !== ''
            ? record.message
            : 'The change could not be saved. Try again.';

    return { message, fields };
}
