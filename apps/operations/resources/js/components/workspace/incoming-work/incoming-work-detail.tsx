import { router, useForm } from '@inertiajs/react';
import { ArrowLeft, Plus, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Button, DateTimePicker, DetailPanel } from '@/components/ui';
import type { DetailPanelPrimaryAction } from '@/components/ui/detail-panel';
import { cn } from '@/lib/utils';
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
} from './incoming-work-helpers';

const DUPLICATE_NOTE =
    'Core 2 does not check whether an order repeats a dispatch already on the schedule. Compare it against Schedule before you create one.';

/** v3 M03 job order panel; "Create dispatch" opens the M03c confirm step. */
export function ServiceOrderDetail({
    request,
    canConvert,
    onBack,
}: {
    request: ServiceRequestViewModel;
    canConvert: boolean;
    onBack: () => void;
}) {
    const [confirming, setConfirming] = useState(false);
    const start = toLocalDateTime(request.scheduled_date);
    const form = useForm({
        service_request_id: String(request.id),
        scheduled_start: start,
        scheduled_end: addHours(start, 4),
        open_schedule: true,
    });
    const complete =
        form.data.scheduled_start !== '' && form.data.scheduled_end !== '';

    const submit = (event?: FormEvent) => {
        event?.preventDefault();

        if (!complete || form.processing) {
            return;
        }

        // Send times with the browser's offset so the server stores the hour
        // the manager picked, and reopen the Schedule on that local day.
        form.transform((data) => ({
            ...data,
            scheduled_start: localDateTimeToIso(data.scheduled_start),
            scheduled_end: localDateTimeToIso(data.scheduled_end),
            schedule_date: data.scheduled_start.slice(0, 10),
        }));
        form.post('/operations/dispatch-jobs', { preserveScroll: true });
    };

    const priority = <PriorityText priority={request.priority} />;
    const client = request.client.company_name;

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
                onCancel={() => setConfirming(false)}
            >
                <form onSubmit={submit} noValidate>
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
                                form.setData('scheduled_start', value)
                            }
                            required
                        />
                        <DateTimePicker
                            id={`incoming-end-${request.id}`}
                            label="Schedule end"
                            value={form.data.scheduled_end}
                            error={form.errors.scheduled_end}
                            onChange={(value) =>
                                form.setData('scheduled_end', value)
                            }
                            required
                        />
                    </div>
                    {form.errors.service_request_id && (
                        <p className="mt-3 text-sm text-danger" role="alert">
                            {form.errors.service_request_id}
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
                          label: 'Create dispatch',
                          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
                          onClick: () => setConfirming(true),
                      }
                    : null
            }
        >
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
    const [confirming, setConfirming] = useState(false);
    const [processing, setProcessing] = useState(false);
    const client = handoff.client.company_name;
    const period = `${requestedDay(handoff.start_date)} – ${requestedDay(handoff.end_date)}`;
    const site = handoff.location || 'Address not provided yet';
    const needs = (handoff.rental_items ?? []).flatMap((item) => [
        item.quantity > 1 ? `${item.quantity} × ${item.name}` : item.name,
        ...(item.operator ? ['Operator'] : []),
    ]);

    const convert = () => {
        setProcessing(true);
        router.post(
            `/operations/rental-reservations/${handoff.id}/dispatch`,
            {
                open_schedule: true,
                schedule_date: handoff.start_date?.slice(0, 10) ?? null,
            },
            {
                preserveScroll: true,
                onFinish: () => setProcessing(false),
            },
        );
    };

    if (confirming) {
        return (
            <OrderPanel
                eyebrow="Create draft dispatch"
                reference={handoff.reference}
                title="Confirm draft dispatch"
                subtitle="Creates a Draft in Schedule and opens it selected."
                onBack={onBack}
                primaryAction={{
                    label: processing
                        ? 'Creating dispatch…'
                        : 'Create draft dispatch',
                    icon: <Plus className="h-4 w-4" aria-hidden="true" />,
                    onClick: convert,
                    busy: processing,
                }}
                onCancel={() => setConfirming(false)}
            >
                <Facts
                    title="New dispatch summary"
                    rows={[
                        ['Reference', 'Assigned on save'],
                        ['Source', `${handoff.reference} (Core 1)`],
                        ['Client', client],
                        ['Deliver to', site],
                        ['Rental period', period],
                    ]}
                />
                <p className="mt-3 text-xs leading-[17px] text-muted">
                    Dates, units and operator needs are copied from the rental.{' '}
                    {DUPLICATE_NOTE}
                </p>
            </OrderPanel>
        );
    }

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
                          label: 'Create dispatch',
                          icon: <Plus className="h-4 w-4" aria-hidden="true" />,
                          onClick: () => setConfirming(true),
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
            <DuplicateCheck />
            {!canConvert && <NoPermission />}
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
    return (
        <span
            className={cn(
                'text-xs font-semibold',
                priority.value === 'emergency' && 'text-danger',
                priority.value === 'priority' && 'text-[#9a3412]',
                priority.value === 'routine' && 'font-medium text-ink-soft',
            )}
        >
            {priority.label}
        </span>
    );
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
                className="lg:w-full xl:min-h-[808px]"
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
