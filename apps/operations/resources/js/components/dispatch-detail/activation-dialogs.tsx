import { Link } from '@inertiajs/react';
import { Check, TriangleAlert, Truck, UserCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button, Modal } from '@/components/ui';
import { buttonVariants } from '@/components/ui/button';
import { formatWorkWindow } from '@/lib/formatters';
import type { DispatchDetailPageProps } from '@/types/workspace';

type Job = DispatchDetailPageProps['job'];

/** v3 F34: confirm before the job goes to the field; the server rechecks. */
export function ActivateConfirmDialog({
    open,
    job,
    processing,
    onClose,
    onConfirm,
}: {
    open: boolean;
    job: Job;
    processing: boolean;
    onClose: () => void;
    onConfirm: () => void;
}) {
    const crew = job.personnel_assignments
        .map((person) => `${person.name} (Operator)`)
        .join(', ');
    const equipment = job.asset_assignments
        .map((asset) => `${asset.code} (${asset.name})`)
        .join(', ');
    const window = [
        formatWorkWindow(job.scheduled_start, job.scheduled_end),
        job.site,
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <Modal
            open={open}
            onClose={processing ? () => undefined : onClose}
            title={`Activate ${job.reference}?`}
            description={job.title}
            icon={<Check className="h-4 w-4" aria-hidden="true" />}
            iconTone="info"
            cardClassName="max-w-[560px]"
            contentClassName="pt-4"
            closeOnEscape={!processing}
            closeOnBackdrop={!processing}
            footer={
                <>
                    <Button
                        variant="secondary"
                        size="lg"
                        autoFocus
                        disabled={processing}
                        onClick={onClose}
                    >
                        Cancel
                    </Button>
                    <Button
                        variant="primary"
                        size="lg"
                        disabled={processing}
                        onClick={onConfirm}
                    >
                        <Check className="h-4 w-4" aria-hidden="true" />
                        {processing ? 'Activating…' : 'Activate'}
                    </Button>
                </>
            }
        >
            <h3 className="text-xs font-bold text-muted">
                Dispatch summary · Rechecked on server
            </h3>
            <ul className="mt-[7px] space-y-[7px] text-sm text-ink">
                <li>→ Crew: {crew || 'None assigned'}</li>
                <li>→ Equipment: {equipment || 'None assigned'}</li>
                <li>→ Window: {window}</li>
                <li>
                    → Crew will be notified on the field app and can accept.
                </li>
            </ul>
        </Modal>
    );
}

/**
 * v3 F34b: the server refused activation. Lists every blocker with where to
 * fix it; focus moves here so the reason is read out.
 */
export function ActivationBlockedBanner({
    reference,
    blockers,
    onAssign,
    onClose,
}: {
    reference: string;
    blockers: string[];
    onAssign: () => void;
    onClose: () => void;
}) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        ref.current?.focus();
    }, []);

    const count = blockers.length;

    return (
        <div
            ref={ref}
            tabIndex={-1}
            role="alert"
            aria-labelledby="activation-blocked-title"
            className="mb-5 flex gap-2 rounded-xl bg-danger-soft px-5 pt-5 pb-[22px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
            <TriangleAlert
                className="mt-px h-5 w-5 shrink-0 text-danger"
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
                <p
                    id="activation-blocked-title"
                    className="text-base leading-5 font-bold text-danger"
                >
                    Can&apos;t activate {reference} yet (rechecked on server)
                </p>
                <p className="mt-[5px] text-[13px] text-ink">
                    Fix{' '}
                    {count === 1 ? 'this blocker' : `these ${count} blockers`}{' '}
                    before releasing the job to the field. Crew has not been
                    notified.
                </p>
                <ul className="mt-[22px] space-y-2">
                    {blockers.map((blocker) => {
                        const isCrew =
                            /operator|crew|personnel|certif|licen/i.test(
                                blocker,
                            );

                        return (
                            <li
                                key={blocker}
                                className="flex min-h-[34px] items-center gap-2 rounded-lg border border-danger-edge/35 bg-surface px-3 py-1.5"
                            >
                                <span
                                    className="h-2 w-2 shrink-0 rounded-full bg-danger"
                                    aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1 text-[13px] font-semibold text-ink">
                                    {blocker}
                                </span>
                                {isCrew ? (
                                    <button
                                        type="button"
                                        onClick={onAssign}
                                        className="shrink-0 text-xs font-bold text-brand-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                    >
                                        Fix in Assign →
                                    </button>
                                ) : (
                                    <Link
                                        href="/?view=assets"
                                        className="shrink-0 text-xs font-bold text-brand-strong hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                                    >
                                        Fix in Fleet →
                                    </Link>
                                )}
                            </li>
                        );
                    })}
                </ul>
                <div className="mt-6 flex flex-wrap gap-2.5">
                    <Link
                        href="/?view=assets"
                        className={buttonVariants({
                            variant: 'primary',
                            size: 'lg',
                        })}
                    >
                        <Truck className="h-4 w-4" aria-hidden="true" />
                        Open Fleet
                    </Link>
                    <Button variant="secondary" size="lg" onClick={onAssign}>
                        <UserCheck className="h-4 w-4" aria-hidden="true" />
                        Go to Assign
                    </Button>
                    <Button variant="secondary" size="lg" onClick={onClose}>
                        Close
                    </Button>
                </div>
            </div>
        </div>
    );
}
