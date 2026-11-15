import { useForm } from '@inertiajs/react';
import { ShieldAlert } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { FormEvent } from 'react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/utils';
import type { AssetViewModel } from '@/types/workspace';

const REASON_MIN = 6;
const REASON_MAX = 500;

/**
 * Break-glass safety lockdown (FR-AST-005; Design.md, "Break-glass"): it
 * lists what happens, requires a reason, and confirms with a solid red
 * button. The consequences match `AdminOverrideController::safetyLockdownAsset`.
 */
export function SafetyLockdownDialog({
    asset,
    onClose,
}: {
    asset: Pick<AssetViewModel, 'id' | 'code' | 'name'>;
    /** Called after cancel or success; the caller returns focus to its trigger. */
    onClose: () => void;
}) {
    const form = useForm({ reason: '' });
    const reasonRef = useRef<HTMLTextAreaElement | null>(null);
    const dialogRef = useRef<HTMLDivElement | null>(null);
    const message = (form.errors as Record<string, string | undefined>).message;

    useEffect(() => {
        reasonRef.current?.focus();
    }, []);

    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !form.processing) {
                event.preventDefault();
                onClose();

                return;
            }

            // Keep Tab inside the dialog while it is open.
            if (event.key !== 'Tab' || !dialogRef.current) {
                return;
            }

            const focusable = Array.from(
                dialogRef.current.querySelectorAll<HTMLElement>(
                    'button:not([disabled]), textarea:not([disabled])',
                ),
            );
            const first = focusable[0];
            const last = focusable[focusable.length - 1];

            if (!first || !last) {
                return;
            }

            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [form.processing, onClose]);

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.post(`/operations/admin/assets/${asset.id}/safety-lockdown`, {
            preserveScroll: true,
            preserveState: true,
            onSuccess: () => onClose(),
        });
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div
                ref={dialogRef}
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="lockdown-dialog-title"
                aria-describedby="lockdown-dialog-consequences"
                className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-2xl"
            >
                <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger-strong">
                        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                        <h3
                            id="lockdown-dialog-title"
                            className="text-lg font-semibold text-ink"
                        >
                            Lock down {asset.code}?
                        </h3>
                        <p className="truncate text-xs text-ink-soft">
                            {asset.name}
                        </p>
                    </div>
                </div>

                {message && (
                    <div
                        role="alert"
                        className="mt-3 rounded-lg bg-danger-soft p-3 text-xs font-medium text-danger-strong"
                    >
                        {message}
                    </div>
                )}

                <div id="lockdown-dialog-consequences" className="mt-4">
                    <p className="text-sm font-semibold text-ink">
                        This happens at once:
                    </p>
                    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink-soft">
                        <li>
                            {asset.code} is taken off every dispatch it is on
                            now.
                        </li>
                        <li>
                            Its status becomes Unavailable, so it cannot be
                            assigned.
                        </li>
                        <li>
                            The lockdown and your reason are recorded in the
                            audit trail.
                        </li>
                    </ul>
                    <p className="mt-2 text-xs text-ink-soft">
                        To bring it back, change its status once the fault is
                        cleared.
                    </p>
                </div>

                <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
                    <div>
                        <label
                            htmlFor="lockdown-reason"
                            className="block text-xs font-semibold text-ink"
                        >
                            Reason (required)
                        </label>
                        <textarea
                            id="lockdown-reason"
                            ref={reasonRef}
                            required
                            rows={3}
                            minLength={REASON_MIN}
                            maxLength={REASON_MAX}
                            value={form.data.reason}
                            onChange={(event) =>
                                form.setData('reason', event.target.value)
                            }
                            aria-invalid={Boolean(form.errors.reason)}
                            aria-describedby={
                                form.errors.reason
                                    ? 'lockdown-reason-error'
                                    : 'lockdown-reason-hint'
                            }
                            placeholder="What is wrong, e.g. hydraulic leak on the boom, cracked outrigger weld"
                            className={cn(
                                'mt-1 w-full rounded-lg border bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:outline-hidden',
                                form.errors.reason
                                    ? 'border-danger focus:border-danger'
                                    : 'border-line focus:border-brand-strong',
                            )}
                        />
                        {form.errors.reason ? (
                            <p
                                id="lockdown-reason-error"
                                role="alert"
                                className="mt-1 text-xs font-medium text-danger"
                            >
                                {form.errors.reason}
                            </p>
                        ) : (
                            <p
                                id="lockdown-reason-hint"
                                className="mt-1 text-xs text-ink-soft"
                            >
                                At least {REASON_MIN} characters.
                            </p>
                        )}
                    </div>

                    <div className="flex justify-end gap-2 border-t border-line pt-3">
                        <Button
                            variant="secondary"
                            onClick={onClose}
                            disabled={form.processing}
                        >
                            Cancel
                        </Button>
                        <Button
                            variant="danger"
                            type="submit"
                            disabled={
                                form.processing ||
                                form.data.reason.trim().length < REASON_MIN
                            }
                        >
                            {form.processing
                                ? 'Locking down…'
                                : `Lock down ${asset.code}`}
                        </Button>
                    </div>
                </form>
            </div>
        </div>
    );
}
