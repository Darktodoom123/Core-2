import { router, useForm } from '@inertiajs/react';
import { ArrowLeft, Plus, TriangleAlert } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import {
    Button,
    DateTimePicker,
    DetailPanel,
    Modal,
    PriorityBadge,
} from '@/components/ui';
import { oneHourAfter } from '@/components/ui/date-time-picker/date-time-picker-helpers';
import type { DetailPanelPrimaryAction } from '@/components/ui/detail-panel';
import {
    AvailabilityAnnouncer,
    AvailabilityHint,
} from '@/components/workspace/direct-dispatch/availability/availability-hint';
import { useDispatchAvailability } from '@/components/workspace/direct-dispatch/availability/use-dispatch-availability';
import { KeptDraftNotice } from '@/components/workspace/direct-dispatch/kept-draft-notice';
import { useCommandId } from '@/hooks/use-command-id';
import { discardDrafts, useKeptDraft } from '@/hooks/use-kept-draft';
import type {
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
} from '@/types/workspace';
import {
    addHours,
    localDateTimeToIso,
    requestedDay,
    requestedWhen,
    toLocalDateTime,
    UNFINISHED_ORDER_KEY,
} from './incoming-work-helpers';

const DUPLICATE_NOTE =
    'Core 2 does not check whether an order repeats a dispatch already on the schedule. Compare it against Schedule before you create one.';

interface OrderTimes {
    scheduled_start: string;
    scheduled_end: string;
}

/** v3 M03 job order panel; "Create dispatch" opens the M03c confirm step. */
export function ServiceOrderDetail({
    request,
    canConvert,
    onBack,
    onUnfinished,
}: {
    request: ServiceRequestViewModel;
    canConvert: boolean;
    onBack: () => void;
    /** Names the order whose changed times are kept, or none any more. */
    onUnfinished: (requestId: number | null) => void;
}) {
    const draftKey = `incoming:times:${request.id}:`;
    const [keptTimes, keepTimes] = useKeptDraft<OrderTimes | null>(
        draftKey,
        null,
    );
    const { commandId, hold, renew } = useCommandId(`${draftKey}command`);
    const [isRestored, setIsRestored] = useState(keptTimes !== null);
    const [confirming, setConfirming] = useState(keptTimes !== null);
    const start = toLocalDateTime(request.scheduled_date);
    const requestedTimes: OrderTimes = {
        scheduled_start: start,
        scheduled_end: addHours(start, 4),
    };
    const form = useForm({
        service_request_id: String(request.id),
        ...(keptTimes ?? requestedTimes),
        open_schedule: true,
    });
    const changeTime = (field: keyof OrderTimes, value: string) => {
        form.setData(field, value);
        keepTimes({
            scheduled_start: form.data.scheduled_start,
            scheduled_end: form.data.scheduled_end,
            [field]: value,
        });
        onUnfinished(request.id);
    };
    const startOver = () => {
        discardDrafts(draftKey);
        renew();
        onUnfinished(null);
        setIsRestored(false);
        form.setData({ ...form.data, ...requestedTimes });
    };
    const commandError = (form.errors as Record<string, string | undefined>)
        .command_id;
    const complete =
        form.data.scheduled_start !== '' && form.data.scheduled_end !== '';
    const availability = useDispatchAvailability({
        start: form.data.scheduled_start,
        end: form.data.scheduled_end,
        enabled: confirming,
    });

    const submit = (event?: FormEvent) => {
        event?.preventDefault();

        if (!complete || form.processing) {
            return;
        }

        // Send times with the browser's offset so the server stores the hour
        // the manager picked, and reopen the Schedule on that local day.
        form.transform((data) => ({
            ...data,
            command_id: commandId,
            scheduled_start: localDateTimeToIso(data.scheduled_start),
            scheduled_end: localDateTimeToIso(data.scheduled_end),
            schedule_date: data.scheduled_start.slice(0, 10),
        }));
        // Dropped before sending, so an order that is saved while the user is
        // on another screen is not offered to them again. The id comes back with
        // the order: the server may have saved it already.
        hold();
        const putBackTimes = discardDrafts(draftKey);
        const putBackOrder = discardDrafts(UNFINISHED_ORDER_KEY);
        const putBack = () => {
            putBackTimes();
            putBackOrder();
        };
        form.post('/operations/dispatch-jobs', {
            preserveScroll: true,
            onSuccess: renew,
            onError: (errors) => {
                putBack();

                // Saved earlier: offer the way to a new dispatch.
                if ('command_id' in errors) {
                    setIsRestored(true);
                }
            },
            onHttpException: putBack,
            onNetworkError: putBack,
            onCancel: putBack,
        });
    };

    const priority = <PriorityText priority={request.priority} />;
    const client = request.client.company_name;
    const existingDispatchCount = request.dispatch_jobs_count ?? 0;
    const dispatchCountLabel =
        existingDispatchCount === 1
            ? '1 dispatch already created'
            : `${existingDispatchCount} dispatches already created`;

    if (confirming) {
        return (
            <OrderPanel
                eyebrow="Create draft dispatch"
                reference={request.reference}
                status={priority}
                title="Confirm draft dispatch"
                subtitle="Creates a Draft in Schedule and opens it selected."
                onBack={onBack}
                primaryAction={{
                    label: form.processing
                        ? 'Creating dispatch…'
                        : 'Create draft dispatch',
                    icon: <Plus className="h-4 w-4" aria-hidden="true" />,
                    onClick: () => submit(),
                    busy: form.processing,
                    locked: !complete,
                    lockedReason: 'Pick a start and an end time first.',
                }}
                onCancel={() => {
                    startOver();
                    setConfirming(false);
                }}
            >
                <form onSubmit={submit} noValidate>
                    {isRestored && (
                        <KeptDraftNotice
                            onStartOver={() => {
                                startOver();
                                document
                                    .getElementById(
                                        `incoming-start-${request.id}`,
                                    )
                                    ?.focus();
                            }}
                        />
                    )}
                    <Facts
                        title="New dispatch summary"
                        rows={[
                            ['Reference', 'Assigned on save'],
                            ['Source', `${request.reference} (Core 1)`],
                            ['Client', client],
                            ['Site', request.location],
                        ]}
                    />
                    <div className="mt-[18px] space-y-3">
                        <DateTimePicker
                            id={`incoming-start-${request.id}`}
                            label="Schedule start"
                            value={form.data.scheduled_start}
                            error={form.errors.scheduled_start}
                            onChange={(value) =>
                                changeTime('scheduled_start', value)
                            }
                            required
                        />
                        <DateTimePicker
                            id={`incoming-end-${request.id}`}
                            label="Schedule end"
                            value={form.data.scheduled_end}
                            suggestedValue={oneHourAfter(
                                form.data.scheduled_start,
                            )}
                            error={form.errors.scheduled_end}
                            onChange={(value) =>
                                changeTime('scheduled_end', value)
                            }
                            required
                        />
                        <AvailabilityHint state={availability} />
                        <AvailabilityAnnouncer state={availability} />
                    </div>
                    {(form.errors.service_request_id ?? commandError) && (
                        <p className="mt-3 text-sm text-danger" role="alert">
                            {form.errors.service_request_id ?? commandError}
                        </p>
                    )}
                    <p className="mt-3 text-xs leading-[17px] text-muted">
                        {DUPLICATE_NOTE} The dispatch number is assigned when
                        you save.
                    </p>
                </form>
            </OrderPanel>
        );
    }

    return (
        <OrderPanel
            eyebrow="From Core 1 · Read-only"
            reference={request.reference}
            status={priority}
            typeLabel="Job order"
            title={request.project_name}
            subtitle={`${client} · Requested ${requestedDay(request.scheduled_date)}`}
            onBack={onBack}
            primaryAction={
                canConvert
                    ? {
                          label:
                              existingDispatchCount > 0
                                  ? 'Create another dispatch'
                                  : 'Create dispatch',
                          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
                          onClick: () => setConfirming(true),
                      }
                    : null
            }
        >
            {existingDispatchCount > 0 && (
                <p
                    role="status"
                    className="mb-4 rounded-lg border border-info/30 bg-info-soft px-3 py-2 text-xs font-semibold text-info-strong"
                >
                    {dispatchCountLabel}
                </p>
            )}
            <Facts
                title="Core 1 order details"
                rows={[
                    ['Reference', request.reference],
                    ['Client', client],
                    ['Site', request.location],
                    ['Window', requestedWhen(request.scheduled_date)],
                    ['Unit needed', unitNeeded(request.requirements)],
                    ...(request.site_notes
                        ? [['Site notes', request.site_notes] as const]
                        : []),
                ]}
            />
            <DuplicateCheck />
            {!canConvert && <NoPermission />}
        </OrderPanel>
    );
}

/** v3 M03 delivery rental panel; dates and units come from the rental. */
export function RentalOrderDetail({
    handoff,
    canConvert,
    onBack,
}: {
    handoff: RentalDispatchHandoffViewModel;
    canConvert: boolean;
    onBack: () => void;
}) {
    const [processing, setProcessing] = useState(false);
    // A second click can arrive before the button is drawn as busy.
    const isConvertingRef = useRef(false);
    const [convertError, setConvertError] = useState<string | null>(null);
    const [cancelOpen, setCancelOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [cancelError, setCancelError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const cancelReasonId = useId();
    const cancelErrorId = useId();
    const cancelTextareaRef = useRef<HTMLTextAreaElement | null>(null);
    const client = handoff.client.company_name;
    const period = `${requestedDay(handoff.start_date)} – ${requestedDay(handoff.end_date)}`;
    const site = handoff.location || 'Address not provided yet';
    const needs = (handoff.rental_items ?? []).flatMap((item) => [
        item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name,
        ...(item.operator ? ['Operator'] : []),
    ]);

    const convert = () => {
        if (isConvertingRef.current) {
            return;
        }

        isConvertingRef.current = true;
        setProcessing(true);
        setConvertError(null);
        router.post(
            `/operations/rental-reservations/${handoff.id}/dispatch`,
            {
                open_schedule: true,
                schedule_date: handoff.start_date?.slice(0, 10) ?? null,
            },
            {
                preserveScroll: true,
                onError: (errors) =>
                    setConvertError(
                        Object.values(errors).find(Boolean) ??
                            'The dispatch was not created. Try again.',
                    ),
                onFinish: () => {
                    isConvertingRef.current = false;
                    setProcessing(false);
                },
            },
        );
    };

    const submitCancel = (event: FormEvent) => {
        event.preventDefault();

        if (cancelling) {
            return;
        }

        const trimmed = cancelReason.trim();

        if (trimmed === '') {
            setCancelError('Enter a reason before cancelling this rental.');
            cancelTextareaRef.current?.focus();

            return;
        }

        setCancelling(true);
        setCancelError(null);
        router.post(
            `/operations/rental-reservations/${handoff.id}/cancel`,
            { reason: trimmed },
            {
                preserveScroll: true,
                onSuccess: () => {
                    setCancelOpen(false);
                    setCancelReason('');
                    setCancelError(null);
                },
                onError: (errors) => {
                    const first =
                        errors.reason ??
                        errors.status ??
                        Object.values(errors).find(Boolean);
                    setCancelError(
                        typeof first === 'string' && first.trim() !== ''
                            ? first
                            : 'Could not cancel this rental reservation.',
                    );
                    cancelTextareaRef.current?.focus();
                },
                onFinish: () => setCancelling(false),
            },
        );
    };

    return (
        <OrderPanel
            eyebrow="From Core 1 · Read-only"
            reference={handoff.reference}
            typeLabel="Delivery rental"
            title={`Deliver rental equipment to ${client}`}
            subtitle={`${client} · Requested ${requestedDay(handoff.start_date)}`}
            onBack={onBack}
            primaryAction={
                canConvert
                    ? {
                          label: processing
                              ? 'Creating dispatch…'
                              : 'Create dispatch',
                          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
                          onClick: convert,
                          busy: processing,
                      }
                    : null
            }
        >
            <Facts
                title="Core 1 order details"
                rows={[
                    ['Reference', handoff.reference],
                    ['Client', client],
                    ['Deliver to', site],
                    ['Rental period', period],
                    ['Unit needed', unitNeeded(needs)],
                ]}
            />
            {convertError && (
                <p className="mt-4 text-sm text-danger" role="alert">
                    {convertError}
                </p>
            )}
            <DuplicateCheck />
            {canConvert && (
                <p className="mt-3 text-xs leading-[17px] text-muted">
                    Creates a draft in Schedule with the dates, units and
                    operator needs copied from the rental.
                </p>
            )}
            {handoff.can_cancel && (
                <div className="mt-4 border-t border-line pt-4">
                    <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={cancelling}
                        onClick={() => {
                            setCancelReason('');
                            setCancelError(null);
                            setCancelOpen(true);
                        }}
                    >
                        Cancel rental…
                    </Button>
                </div>
            )}
            {!canConvert && <NoPermission />}
            {handoff.can_cancel && (
                <Modal
                    open={cancelOpen}
                    onClose={() => {
                        if (!cancelling) {
                            setCancelOpen(false);
                        }
                    }}
                    title={`Cancel rental ${handoff.reference}?`}
                    description="Cancels this rental reservation and records your reason in the audit trail."
                    size="sm"
                    closeOnBackdrop={!cancelling}
                    closeOnEscape={!cancelling}
                    footer={
                        <div className="flex w-full justify-end gap-2">
                            <Button
                                type="button"
                                variant="secondary"
                                disabled={cancelling}
                                onClick={() => setCancelOpen(false)}
                            >
                                Keep rental
                            </Button>
                            <Button
                                type="submit"
                                form={`incoming-cancel-rental-${handoff.id}`}
                                variant="danger"
                                disabled={cancelling}
                            >
                                {cancelling ? 'Cancelling…' : 'Cancel rental'}
                            </Button>
                        </div>
                    }
                >
                    <form
                        id={`incoming-cancel-rental-${handoff.id}`}
                        onSubmit={submitCancel}
                        noValidate
                        className="space-y-2"
                    >
                        <label
                            htmlFor={cancelReasonId}
                            className="block text-xs font-semibold text-ink"
                        >
                            Cancellation reason (required)
                        </label>
                        <textarea
                            ref={cancelTextareaRef}
                            id={cancelReasonId}
                            name="reason"
                            rows={3}
                            required
                            maxLength={2000}
                            value={cancelReason}
                            aria-invalid={cancelError ? 'true' : undefined}
                            aria-describedby={
                                cancelError ? cancelErrorId : undefined
                            }
                            onChange={(e) => {
                                setCancelReason(e.target.value);

                                if (cancelError) {
                                    setCancelError(null);
                                }
                            }}
                            placeholder="State why this rental reservation is being cancelled…"
                            className="w-full rounded-lg border border-border-control bg-surface p-2.5 text-sm text-ink placeholder:text-ink-soft focus-visible:border-focus-ring focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        />
                        {cancelError && (
                            <p
                                id={cancelErrorId}
                                role="alert"
                                className="text-xs font-medium text-danger"
                            >
                                {cancelError}
                            </p>
                        )}
                    </form>
                </Modal>
            )}
        </OrderPanel>
    );
}

/** "Mobile crane + TESDA operator"; Core 1 sometimes names no unit. */
function unitNeeded(items: string[]): string {
    return items.length > 0 ? items.join(' + ') : 'Not named by Core 1';
}

function PriorityText({
    priority,
}: {
    priority: ServiceRequestViewModel['priority'];
}) {
    return <PriorityBadge priority={priority.value} label={priority.label} />;
}

function OrderPanel({
    eyebrow,
    reference,
    status,
    typeLabel,
    title,
    subtitle,
    onBack,
    primaryAction,
    onCancel,
    children,
}: {
    eyebrow: string;
    reference: string;
    status?: ReactNode;
    typeLabel?: string;
    title: string;
    subtitle: string;
    onBack: () => void;
    primaryAction: DetailPanelPrimaryAction | null;
    onCancel?: () => void;
    children: ReactNode;
}) {
    return (
        <div>
            <Button
                variant="quiet"
                size="sm"
                className="mb-2 -ml-2 xl:hidden"
                onClick={onBack}
            >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to list
            </Button>
            <DetailPanel
                mode="docked"
                aria-label="Incoming order details"
                eyebrow={eyebrow}
                referenceId={reference}
                status={status}
                flags={
                    typeLabel ? (
                        <span className="inline-flex h-[22px] items-center rounded-full bg-info-soft px-2 text-xs font-semibold text-info">
                            {typeLabel}
                        </span>
                    ) : undefined
                }
                title={title}
                subtitle={subtitle}
                closeLabel="Close order details"
                onClose={onBack}
                primaryAction={primaryAction}
                secondaryActions={
                    onCancel
                        ? [{ id: 'cancel', label: 'Cancel', onClick: onCancel }]
                        : undefined
                }
                className="lg:w-full"
            >
                {children}
            </DetailPanel>
        </div>
    );
}

function Facts({
    title,
    rows,
}: {
    title: string;
    rows: ReadonlyArray<readonly [string, string]>;
}) {
    const id = `incoming-facts-${title.toLowerCase().replace(/\W+/g, '-')}`;

    return (
        <section aria-labelledby={id}>
            <h3 id={id} className="text-xs font-bold text-muted">
                {title}
            </h3>
            <dl className="mt-[7px] space-y-2.5">
                {rows.map(([label, value]) => (
                    <div
                        key={label}
                        className="grid grid-cols-[110px_minmax(0,1fr)] text-[13px] leading-4"
                    >
                        <dt className="text-muted">{label}</dt>
                        <dd className="font-medium break-words text-ink">
                            {value}
                        </dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}

function DuplicateCheck() {
    return (
        <div className="mt-5 flex gap-2.5 rounded-xl bg-pill-neutral p-3.5">
            <TriangleAlert
                className="mt-0.5 h-4 w-4 shrink-0 text-ink"
                aria-hidden="true"
            />
            <div>
                <p className="text-sm font-bold text-ink">Duplicate check</p>
                <p className="mt-[3px] text-xs leading-[17px] text-ink">
                    {DUPLICATE_NOTE}
                </p>
            </div>
        </div>
    );
}

function NoPermission() {
    return (
        <p className="mt-4 text-[13px] text-ink-soft">
            You can view this order, but your role can&apos;t create dispatches.
        </p>
    );
}
