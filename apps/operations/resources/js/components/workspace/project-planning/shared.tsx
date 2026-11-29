import { router, usePage } from '@inertiajs/react';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui';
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
export function usePlanningMutation() {
    const [busy, setBusy] = useState(false);
    const [errors, setErrors] = useState<string[]>([]);
    const send = (
        url: string,
        data: Record<string, unknown>,
        done?: () => void,
    ) => {
        if (busy) {
            return;
        }

        setBusy(true);
        setErrors([]);
        router.post(url, data as Parameters<typeof router.post>[1], {
            preserveScroll: true,
            onError: (messages) => setErrors(Object.values(messages)),
            onSuccess: done,
            onFinish: () => setBusy(false),
        });
    };

    return { send, busy, errors };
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
export function Dialog({
    title,
    description,
    onClose,
    size = 'sm',
    icon,
    iconTone = 'info',
    children,
}: {
    title: string;
    description: string;
    onClose: () => void;
    size?: 'sm' | 'md' | 'lg' | 'xl';
    icon?: ReactNode;
    iconTone?: 'info' | 'warning' | 'danger' | 'neutral';
    children: ReactNode;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const { errors } = usePage().props;
    useEffect(() => {
        const dialog = ref.current;
        dialog?.showModal();

        return () => dialog?.close();
    }, []);

    const widthClass =
        size === 'xl'
            ? 'max-w-5xl'
            : size === 'lg'
              ? 'max-w-2xl'
              : size === 'md'
                ? 'max-w-[560px]'
                : 'max-w-[520px]';

    const iconToneClass =
        iconTone === 'danger'
            ? 'bg-danger-soft text-danger'
            : iconTone === 'warning'
              ? 'bg-warning-soft text-warning-strong'
              : iconTone === 'neutral'
                ? 'bg-pill-neutral text-ink-soft'
                : 'bg-info-soft text-info';

    return (
        <dialog
            ref={ref}
            onCancel={onClose}
            className={`m-auto max-h-[calc(100dvh-var(--sos-strip-h,0px)-2rem)] w-[calc(100%_-_2rem)] ${widthClass} overflow-y-auto overscroll-contain rounded-xl border border-line bg-surface p-0 text-ink shadow-(--shadow-modal) backdrop:overflow-hidden backdrop:overscroll-contain backdrop:bg-[rgb(15_23_42/0.45)]`}
            aria-labelledby="planning-dialog-title"
        >
            <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-divider bg-surface px-6 py-5">
                <div className="flex min-w-0 items-start gap-3">
                    {icon && (
                        <div
                            aria-hidden="true"
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${iconToneClass}`}
                        >
                            {icon}
                        </div>
                    )}
                    <div className="min-w-0">
                        <h2
                            id="planning-dialog-title"
                            className="text-lg font-bold tracking-tight text-ink"
                        >
                            {title}
                        </h2>
                        <p className="mt-1 text-sm text-ink-soft">
                            {description}
                        </p>
                    </div>
                </div>
                <Button
                    variant="quiet"
                    size="iconSm"
                    aria-label="Close dialog"
                    onClick={onClose}
                >
                    <X className="size-4" />
                </Button>
            </div>
            <div className="p-6">
                <Errors errors={Object.values(errors ?? {}) as string[]} />
                {children}
            </div>
        </dialog>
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
