import { router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Modal } from '@/components/ui/modal';
import { discardDrafts } from '@/hooks/use-kept-draft';
import { craneErrors, isCraneError } from '@/lib/crane-type';
import type { CraneError } from '@/lib/crane-type';
import type {
    ProjectPhaseViewModel,
    ProjectPlanViewModel,
    ProjectShiftViewModel,
} from '@/types/workspace';

export type Role = 'driver' | 'crane_operator';
export type Allocation = ProjectPhaseViewModel['allocations'][number];
export const roles: Role[] = ['crane_operator', 'driver'];
export const roleLabels: Record<Role, string> = {
    crane_operator: 'Operators',
    driver: 'Drivers',
};
export function localValue(value: string | Date) {
    const date = new Date(value);

    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
        .toISOString()
        .slice(0, 16);
}
export function shortDate(value: string | Date) {
    return new Date(value).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });
}
export function datePayload<T extends { starts_at: string; ends_at: string }>(
    data: T,
) {
    return {
        ...data,
        starts_at: new Date(data.starts_at).toISOString(),
        ends_at: new Date(data.ends_at).toISOString(),
    };
}
export function updateContext(values: Record<string, string | null>) {
    const url = new URL(window.location.href);
    Object.entries(values).forEach(([key, value]) =>
        value === null
            ? url.searchParams.delete(key)
            : url.searchParams.set(key, value),
    );
    window.history.replaceState(window.history.state, '', url);
}
/** Every message a tick does not already show. */
function otherErrors(messages: object): string[] {
    return Object.entries(messages)
        .filter(([key]) => !isCraneError(key))
        .map(([, message]) => String(message));
}

export function usePlanningMutation() {
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<string[]>([]);
    /** Shown at their ticks, not in the error list. */
    const [craneRefusal, setCraneRefusal] = useState<CraneError[]>([]);
    const send = (
        url: string,
        data: Record<string, unknown>,
        done?: () => void,
        refused?: (messages: Record<string, string>) => void,
    ) => {
        if (busy) {
            return;
        }

        // The request may finish after the user has left for an SOS. Coming back
        // to a filled form would invite saving the same record twice.
        const keepDrafts = discardDrafts('planning:');
        setBusy(true);
        setErrors([]);
        setCraneRefusal([]);
        router.post(url, data as Parameters<typeof router.post>[1], {
            preserveScroll: true,
            onError: (messages) => {
                keepDrafts();
                setErrors(otherErrors(messages));
                setCraneRefusal(craneErrors(messages));
                refused?.(messages);
            },
            onHttpException: keepDrafts,
            onNetworkError: keepDrafts,
            onSuccess: done,
            onFinish: () => setBusy(false),
        });
    };

    const destroy = (
        url: string,
        data: Record<string, unknown>,
        done?: () => void,
    ) => {
        if (busy) {
            return;
        }

        setBusy(true);
        setErrors([]);
        router.delete(url, {
            data: data as Parameters<typeof router.post>[1],
            preserveScroll: true,
            onError: (messages) => setErrors(Object.values(messages)),
            onSuccess: done,
            onFinish: () => setBusy(false),
        });
    };

    const clearErrors = () => setErrors([]);

    return { send, destroy, busy, errors, clearErrors, craneRefusal };
}
export async function planningGet<T>(
    url: string,
    signal?: AbortSignal,
): Promise<T> {
    const response = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal,
    });
    const body = await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(
            body?.errors
                ? Object.values(body.errors).flat().join(' ')
                : 'Unable to load planning data. Refresh and try again.',
        );
    }

    return body as T;
}
export function Errors({ errors }: { errors: string[] }) {
    if (!errors.length) {
        return null;
    }

    return (
        <div
            role="alert"
            className="my-3 rounded-lg border border-danger/40 bg-danger-soft p-3 text-sm text-danger-strong"
        >
            {errors.map((error) => (
                <p key={error}>{error}</p>
            ))}
        </div>
    );
}
export function Field({
    label,
    children,
}: {
    label: string;
    children: ReactNode;
}) {
    return (
        <label className="block text-sm font-medium text-ink">
            <span>{label}</span>
            <span className="mt-2 block">{children}</span>
        </label>
    );
}
export interface PlanningDialogProps {
    open?: boolean;
    title: string;
    description?: string;
    onClose: () => void;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    icon?: ReactNode;
    iconTone?: 'info' | 'warning' | 'danger' | 'neutral';
    footer?: ReactNode;
    returnFocusTo?: HTMLElement | null;
    children: ReactNode;
}

export function Dialog({
    open = true,
    title,
    description,
    onClose,
    size = 'sm',
    icon,
    iconTone = 'info',
    footer,
    returnFocusTo,
    children,
}: PlanningDialogProps) {
    const { errors } = usePage().props;

    return (
        <Modal
            open={open}
            onClose={onClose}
            title={title}
            description={description}
            size={size}
            icon={icon}
            iconTone={iconTone}
            footer={footer}
            returnFocusTo={returnFocusTo}
            cardClassName={size === 'xl' ? 'max-w-5xl' : undefined}
            closeButtonLabel="Close dialog"
        >
            <Errors errors={otherErrors(errors ?? {})} />
            {children}
        </Modal>
    );
}
export function crewCount(shift: ProjectShiftViewModel, role: Role) {
    return shift.personnel.filter(
        (p) => p.assignment_type === role && p.response !== 'rejected',
    ).length;
}
export function shiftIssues(
    plan: ProjectPlanViewModel,
    phase: ProjectPhaseViewModel,
    shift: ProjectShiftViewModel,
): string[] {
    if (['completed', 'cancelled'].includes(shift.status)) {
        return [];
    }

    const issues: string[] = [];

    if (plan.status !== 'approved') {
        issues.push('Confirm the baseline');
    }

    for (const role of roles) {
        if (crewCount(shift, role) < phase.coverage[role]) {
            issues.push(
                `${roleLabels[role]} ${crewCount(shift, role)}/${phase.coverage[role]} — fill coverage`,
            );
        }
    }

    const reservations = phase.allocations.filter(
        (a) =>
            a.kind === 'reservation' &&
            a.starts_at <= shift.starts_at &&
            a.ends_at >= shift.ends_at,
    );

    if (!reservations.length) {
        issues.push('Reserve an asset for this shift');
    }

    if (
        phase.allocations.some(
            (a) =>
                a.kind === 'maintenance' &&
                a.starts_at < shift.ends_at &&
                a.ends_at > shift.starts_at &&
                reservations.some(
                    (r) => r.operational_asset_id === a.operational_asset_id,
                ),
        )
    ) {
        issues.push(
            'Maintenance interrupts this shift — adjust dates or reserve a replacement asset',
        );
    }

    if (
        plan.status === 'approved' &&
        shift.confirmed_plan_version !== plan.approved_version
    ) {
        issues.push('Reconfirm crew against the current baseline');
    }

    return issues;
}
