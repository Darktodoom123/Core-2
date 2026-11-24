import { router, useForm } from '@inertiajs/react';
import { ArrowLeft, HardHat, Lock, Truck } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Button, DataPair, DateTimePicker, DetailPanel } from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import { formatDate, formatDateTime, humanize } from '@/lib/formatters';
import type {
    RentalDispatchHandoffViewModel,
    ServiceRequestViewModel,
} from '@/types/workspace';
import {
    addHours,
    localDateTimeToIso,
    toLocalDateTime,
} from './incoming-work-helpers';

export function ServiceOrderDetail({
    request,
    canConvert,
    onBack,
}: {
    request: ServiceRequestViewModel;
    canConvert: boolean;
    onBack: () => void;
}) {
    const start = toLocalDateTime(request.scheduled_date);
    const form = useForm({
        service_request_id: String(request.id),
        scheduled_start: start,
        scheduled_end: addHours(start, 4),
        open_schedule: true,
    });
    const complete =
        form.data.scheduled_start !== '' && form.data.scheduled_end !== '';

    const submit = (event: FormEvent) => {
        event.preventDefault();
        // Send times with the browser's offset so the server stores the hour
        // the dispatcher picked, and reopen the Schedule on that local day.
        form.transform((data) => ({
            ...data,
            scheduled_start: localDateTimeToIso(data.scheduled_start),
            scheduled_end: localDateTimeToIso(data.scheduled_end),
            schedule_date: data.scheduled_start.slice(0, 10),
        }));
        form.post('/operations/dispatch-jobs', {
            preserveScroll: true,
        });
    };

    return (
        <DetailFrame
            sourceLabel="Job order"
            module="Job Order Registration"
            reference={request.reference}
            title={request.project_name}
            badges={<CanonicalStatusBadge status={request.priority} />}
            onBack={onBack}
        >
            <Core1Fields>
                <DataPair label="Client" value={request.client.company_name} />
                <DataPair
                    label="Service"
                    value={sentenceCase(humanize(request.service_type))}
                />
                <DataPair label="Site" value={request.location} />
                <DataPair
                    label="Requested date"
                    value={formatDateTime(request.scheduled_date, 'Not set')}
                />
                {request.site_notes && (
                    <DataPair label="Site notes" value={request.site_notes} />
                )}
            </Core1Fields>

            <EquipmentNeeds items={request.requirements} />

            {canConvert ? (
                <form
                    className="mt-5 rounded-xl border border-line bg-surface p-4"
                    onSubmit={submit}
                    noValidate
                >
                    <p className="font-semibold text-ink">Create dispatch</p>
                    <p className="mt-1 text-sm text-ink-soft">
                        Times start from the requested date and the dispatch
                        number is assigned automatically. You&apos;ll go to the
                        Schedule next to assign the crew and crane.
                    </p>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <DateTimePicker
                            id={`incoming-start-${request.id}`}
                            label="Start"
                            value={form.data.scheduled_start}
                            error={form.errors.scheduled_start}
                            onChange={(value) =>
                                form.setData('scheduled_start', value)
                            }
                            required
                        />
                        <DateTimePicker
                            id={`incoming-end-${request.id}`}
                            label="End"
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
                    <div className="mt-4 flex justify-end">
                        <Button
                            type="submit"
                            variant="primary"
                            disabled={!complete || form.processing}
                        >
                            {form.processing
                                ? 'Creating dispatch…'
                                : 'Create dispatch'}
                        </Button>
                    </div>
                </form>
            ) : (
                <NoPermission />
            )}
        </DetailFrame>
    );
}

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

    return (
        <DetailFrame
            sourceLabel="Rental"
            module="Rental Management"
            reference={handoff.reference}
            title={`Deliver rental equipment to ${handoff.client.company_name}`}
            onBack={onBack}
        >
            <Core1Fields>
                <DataPair label="Client" value={handoff.client.company_name} />
                <DataPair
                    label="Rental period"
                    value={`${formatDate(handoff.start_date, 'Not set')} to ${formatDate(handoff.end_date, 'Not set')}`}
                />
                <DataPair
                    label="Deliver to"
                    value={handoff.location || 'Address not provided yet'}
                />
            </Core1Fields>

            <EquipmentNeeds items={needs} />

            {canConvert ? (
                <div className="mt-5 flex flex-col gap-3 rounded-xl border border-line bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <p className="font-semibold text-ink">
                            Create delivery dispatch
                        </p>
                        <p className="mt-1 text-sm text-ink-soft">
                            Dates, equipment and operator needs are copied from
                            the rental. You&apos;ll go to the Schedule next.
                        </p>
                    </div>
                    <Button
                        variant="primary"
                        onClick={convert}
                        disabled={processing}
                    >
                        {processing ? 'Creating dispatch…' : 'Create dispatch'}
                    </Button>
                </div>
            ) : (
                <NoPermission />
            )}
        </DetailFrame>
    );
}

/** The client's needs, limited to our equipment and the operator it needs. */
function EquipmentNeeds({ items }: { items: string[] }) {
    return (
        <section className="mt-4" aria-labelledby="incoming-needs-title">
            <p
                id="incoming-needs-title"
                className="text-sm font-semibold text-ink"
            >
                Equipment and operator
            </p>
            {items.length > 0 ? (
                <ul className="mt-2 space-y-2">
                    {items.map((item) => {
                        const isOperator = /operator/i.test(item);
                        const Icon = isOperator ? HardHat : Truck;

                        return (
                            <li
                                key={item}
                                className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                            >
                                <Icon
                                    className="h-4 w-4 shrink-0 text-ink-soft"
                                    aria-hidden="true"
                                />
                                <span className="sr-only">
                                    {isOperator ? 'Operator: ' : 'Equipment: '}
                                </span>
                                {item}
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <p className="mt-2 text-sm text-ink-soft">
                    Core 1 did not name the equipment. Confirm it with the
                    client before creating the dispatch.
                </p>
            )}
        </section>
    );
}

function sentenceCase(value: string): string {
    return value.charAt(0).toUpperCase() + value.slice(1);
}

function DetailFrame({
    sourceLabel,
    module,
    reference,
    title,
    badges,
    onBack,
    children,
}: {
    sourceLabel: string;
    module: string;
    reference: string;
    title: string;
    badges?: ReactNode;
    onBack: () => void;
    children: ReactNode;
}) {
    return (
        <div>
            <Button
                variant="quiet"
                size="sm"
                className="mb-2 -ml-2 lg:hidden"
                onClick={onBack}
            >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Back to list
            </Button>
            <DetailPanel
                mode="docked"
                aria-label="Incoming order details"
                referenceId={reference}
                status={
                    <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold text-ink">
                        {sourceLabel}
                    </span>
                }
                flags={
                    <>
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-xs font-medium text-ink-soft">
                            <Lock className="size-3" aria-hidden="true" />
                            Read-only
                        </span>
                        {badges}
                    </>
                }
                title={title}
                subtitle={`Sent from Core 1 · ${module}`}
                closeLabel="Close order details"
                onClose={onBack}
                className="lg:w-full"
            >
                {children}
            </DetailPanel>
        </div>
    );
}

function Core1Fields({ children }: { children: ReactNode }) {
    return (
        <section className="mt-5 rounded-xl border border-line bg-surface-subtle p-4">
            <p className="flex items-center gap-2 text-sm text-ink-soft">
                <Lock className="h-4 w-4" aria-hidden="true" />
                From Core 1. To change these details, update the order in Core
                1.
            </p>
            <dl className="mt-2 divide-y divide-line">{children}</dl>
        </section>
    );
}

function NoPermission() {
    return (
        <p className="mt-5 rounded-lg bg-surface-subtle p-3 text-sm text-ink-soft">
            You can view this order, but your role can&apos;t create dispatches.
        </p>
    );
}
