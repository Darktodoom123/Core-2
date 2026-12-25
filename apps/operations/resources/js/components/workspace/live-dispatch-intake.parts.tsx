import { useForm } from '@inertiajs/react';
import { CalendarDays, CheckCircle2, X } from 'lucide-react';
import { useEffect } from 'react';
import type { FormEvent } from 'react';
import {
    Button,
    DataPair,
    DateTimePicker,
    EmptyState,
    Panel,
} from '@/components/ui';
import { CanonicalStatusBadge } from '@/components/workspace/canonical-status-badge';
import {
    addHours,
    toLocalDateTime,
} from '@/components/workspace/incoming-work/incoming-work-helpers';
import type { IncomingWorkItem } from '@/components/workspace/incoming-work/incoming-work-helpers';
import { localDateTimeToIso } from '@/lib/date-utils';
import { cn } from '@/lib/utils';
import type { ServiceRequestViewModel } from '@/types/workspace';
import { SelectField } from './live-dispatch-intake.parts-2';

export type IntakeMode = 'manual' | 'service' | 'rental' | null;

export function IncomingWorkRow({
    item,
    selected,
    onClick,
}: {
    item: IncomingWorkItem;
    selected: boolean;
    onClick: () => void;
}) {
    return (
        <div role="listitem">
            <button
                type="button"
                aria-pressed={selected}
                aria-label={`Review ${item.sourceLabel}: ${item.reference}`}
                onClick={onClick}
                className={cn(
                    'flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:ring-offset-2 focus-visible:outline-hidden',
                    selected
                        ? 'bg-brand-soft/60'
                        : 'bg-surface hover:bg-surface-subtle',
                )}
            >
                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                        <span className="text-xs font-semibold tracking-wide text-ink-soft uppercase">
                            {item.sourceLabel}
                        </span>
                        <span className="font-mono text-xs font-semibold text-brand-strong">
                            {item.reference}
                        </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-ink-soft">
                        <span className="font-medium text-ink">
                            {item.client}
                        </span>{' '}
                        · {item.detail}
                    </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                    {item.hasEvidence && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2 py-0.5 text-[10px] font-semibold text-success-strong">
                            <CheckCircle2
                                className="size-3"
                                aria-hidden="true"
                            />
                            Evidence recorded
                        </span>
                    )}
                    <span className="rounded-md border border-line bg-surface-subtle px-2 py-0.5 text-xs font-medium text-ink-soft">
                        {item.status}
                    </span>
                    <span className="text-xs font-semibold text-brand-strong">
                        {selected ? 'Opened' : 'Review'}
                    </span>
                </div>
            </button>
        </div>
    );
}

export function ServiceIntakeSection({
    serviceRequests,
    initialRequestId,
    onClose,
}: {
    serviceRequests: ServiceRequestViewModel[];
    initialRequestId?: number | null;
    onClose: () => void;
}) {
    return (
        <Panel className="mt-4 p-4 md:p-6">
            <div className="flex flex-col gap-3 border-b border-line pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-strong">
                            Service request
                        </span>
                    </div>
                    <h3 className="mt-2 text-lg font-semibold text-ink">
                        Create dispatch ({serviceRequests.length})
                    </h3>
                    <p className="mt-1 max-w-3xl text-sm leading-6 text-ink-soft">
                        Turn a Core 1 service request into a draft dispatch.
                        Work done in stages can have more than one dispatch from
                        the same request.
                    </p>
                </div>
                <Button
                    size="icon"
                    variant="quiet"
                    onClick={onClose}
                    aria-label="Close service intake"
                >
                    <X className="h-4 w-4" aria-hidden="true" />
                </Button>
            </div>

            <DispatchConversion
                serviceRequests={serviceRequests}
                initialRequestId={initialRequestId}
            />
        </Panel>
    );
}

function DispatchConversion({
    serviceRequests,
    initialRequestId,
}: {
    serviceRequests: ServiceRequestViewModel[];
    initialRequestId?: number | null;
}) {
    const form = useForm({
        service_request_id: '',
        scheduled_start: '',
        scheduled_end: '',
    });
    const { setData } = form;

    const chooseRequest = (id: string) => {
        const request = serviceRequests.find(
            (candidate) => String(candidate.id) === id,
        );
        const start = toLocalDateTime(request?.scheduled_date ?? null);

        setData((prev) => ({
            ...prev,
            service_request_id: id,
            scheduled_start: start,
            scheduled_end: addHours(start, 4),
        }));
    };

    useEffect(() => {
        if (
            initialRequestId &&
            serviceRequests.some((r) => r.id === initialRequestId)
        ) {
            const request = serviceRequests.find(
                (candidate) => candidate.id === initialRequestId,
            );

            if (request) {
                const start = toLocalDateTime(request.scheduled_date ?? null);
                setData((prev) => ({
                    ...prev,
                    service_request_id: String(initialRequestId),
                    scheduled_start: start,
                    scheduled_end: addHours(start, 4),
                }));
            }
        }
    }, [initialRequestId, serviceRequests, setData]);

    const selectedRequest =
        serviceRequests.find(
            (r) => String(r.id) === form.data.service_request_id,
        ) ?? null;

    const complete = [
        form.data.service_request_id,
        form.data.scheduled_start,
        form.data.scheduled_end,
    ].every((value) => value.trim() !== '');

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            scheduled_start: localDateTimeToIso(data.scheduled_start),
            scheduled_end: localDateTimeToIso(data.scheduled_end),
        }));
        form.post('/operations/dispatch-jobs', {
            preserveScroll: true,
        });
    };

    return (
        <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(22rem,0.9fr)]">
            <div className="rounded-lg border border-line bg-surface p-4">
                <div>
                    <h4 className="font-semibold text-ink">
                        Create a draft dispatch
                    </h4>
                    <p className="mt-1 text-sm text-ink-soft">
                        The request details are copied into the draft. Next,
                        assign the crane and crew on the dispatch page.
                    </p>
                </div>

                {selectedRequest ? (
                    <div className="mt-4 rounded-lg border border-line bg-surface-subtle p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-ink">
                                {selectedRequest.project_name}
                            </span>
                            <div className="flex gap-1.5">
                                <CanonicalStatusBadge
                                    status={selectedRequest.priority}
                                />
                                <CanonicalStatusBadge
                                    status={selectedRequest.status}
                                />
                            </div>
                        </div>
                        <dl className="mt-3 divide-y divide-line text-xs">
                            <DataPair
                                label="Client"
                                value={selectedRequest.client.company_name}
                            />
                            <DataPair
                                label="Service type"
                                value={selectedRequest.service_type}
                            />
                            <DataPair
                                label="Site location"
                                value={selectedRequest.location}
                            />
                            <DataPair
                                label="Dispatches already created"
                                value={String(
                                    selectedRequest.dispatch_jobs_count,
                                )}
                            />
                        </dl>
                        {selectedRequest.requirements.length > 0 && (
                            <div className="mt-3 border-t border-line pt-2">
                                <p className="text-[11px] font-semibold text-ink-soft uppercase">
                                    Requirements
                                </p>
                                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-ink-soft">
                                    {selectedRequest.requirements.map(
                                        (r, i) => (
                                            <li key={i}>{r}</li>
                                        ),
                                    )}
                                </ul>
                            </div>
                        )}
                    </div>
                ) : (
                    <p className="mt-4 rounded-lg bg-surface-subtle p-3 text-xs text-ink-soft">
                        Choose a service request to see its details here.
                    </p>
                )}
            </div>

            {serviceRequests.length === 0 ? (
                <EmptyState
                    compact
                    icon={CalendarDays}
                    title="No requests waiting"
                    message="Save a service request first, then create its dispatch here."
                />
            ) : (
                <form
                    className="grid gap-4 rounded-lg border border-line bg-surface p-4 sm:grid-cols-2"
                    onSubmit={submit}
                    noValidate
                >
                    <SelectField
                        id="conversion-request"
                        label="Service request"
                        value={form.data.service_request_id}
                        error={form.errors.service_request_id}
                        onChange={chooseRequest}
                        className="sm:col-span-2"
                        required
                    >
                        <option value="">Select a service request</option>
                        {serviceRequests.map((request) => (
                            <option key={request.id} value={request.id}>
                                {request.reference} ·{' '}
                                {request.client.company_name} ·{' '}
                                {request.project_name}
                            </option>
                        ))}
                    </SelectField>
                    <DateTimePicker
                        id="conversion-start"
                        label="Dispatch start"
                        value={form.data.scheduled_start}
                        error={form.errors.scheduled_start}
                        onChange={(value) =>
                            form.setData('scheduled_start', value)
                        }
                        required
                    />
                    <DateTimePicker
                        id="conversion-end"
                        label="Dispatch end"
                        value={form.data.scheduled_end}
                        error={form.errors.scheduled_end}
                        onChange={(value) =>
                            form.setData('scheduled_end', value)
                        }
                        required
                    />
                    <div className="flex justify-end border-t border-line pt-4 sm:col-span-2">
                        <Button
                            type="submit"
                            variant="primary"
                            disabled={!complete || form.processing}
                        >
                            {form.processing
                                ? 'Creating draft…'
                                : 'Create draft dispatch'}
                        </Button>
                    </div>
                </form>
            )}
        </div>
    );
}
