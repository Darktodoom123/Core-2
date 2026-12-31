import { Check } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { DateTimePicker } from '@/components/ui';
import { oneHourAfter } from '@/components/ui/date-time-picker/date-time-picker-helpers';
import { cn } from '@/lib/utils';
import { pastWindowWarning, windowOrderError } from '../booking-validation';
import { PRIORITIES, V3_FIELD } from '../direct-dispatch-constants';
import { ErrorSummary, FieldError, InputField } from '../form-fields';
import { KeptDraftNotice } from '../kept-draft-notice';
import type { DirectDispatchViewState } from './use-direct-dispatch-view';

export function DirectDispatchRequestFields({
    state,
}: {
    state: DirectDispatchViewState;
}) {
    const {
        clients,
        form,
        intakeData,
        errorList,
        isRestored,
        isDirty,
        startOver,
        waitingCount,
        onShowWaiting,
    } = state;
    const errorSpaceRef = useRef<HTMLDivElement>(null);

    // Holds the tallest the error box has been, so a field being fixed does not
    // move up under the pointer as its line leaves the list.
    useLayoutEffect(() => {
        const space = errorSpaceRef.current;

        if (space && errorList.length > 0) {
            space.style.minHeight = `${space.offsetHeight}px`;
        }
    }, [errorList.length]);

    return (
        <>
            {isRestored && isDirty && (
                <KeptDraftNotice onStartOver={startOver} />
            )}
            {waitingCount > 0 && onShowWaiting && (
                <WaitingRequestsLink
                    count={waitingCount}
                    onOpen={onShowWaiting}
                />
            )}
            <div ref={errorSpaceRef} data-error-space>
                {errorList.length > 0 ? (
                    <ErrorSummary errors={errorList} />
                ) : (
                    <p className="text-xs font-semibold text-muted">
                        Direct dispatch — a dispatch number is created when you
                        save.
                    </p>
                )}
            </div>
            <div className="mt-[13px] space-y-3">
                <div className="min-w-0">
                    <label
                        htmlFor="direct-dispatch-client"
                        className="text-[13px] font-semibold text-ink"
                    >
                        Client
                        <span className="ml-1">*</span>
                    </label>
                    <input
                        id="direct-dispatch-client"
                        value={form.data.client}
                        onChange={(event) =>
                            form.setData('client', event.target.value)
                        }
                        list="direct-dispatch-client-options"
                        placeholder="Enter or pick a client"
                        required
                        aria-invalid={form.errors.client ? 'true' : undefined}
                        aria-describedby={
                            form.errors.client
                                ? 'direct-dispatch-client-error'
                                : undefined
                        }
                        className={cn(
                            V3_FIELD,
                            form.errors.client && 'border-danger',
                        )}
                    />
                    <datalist id="direct-dispatch-client-options">
                        {clients.map((client) => (
                            <option key={client.id} value={client.company_name}>
                                {client.code} · {client.company_name}
                            </option>
                        ))}
                    </datalist>
                    <FieldError
                        id="direct-dispatch-client-error"
                        error={form.errors.client}
                    />
                </div>

                <InputField
                    id="direct-dispatch-scope"
                    label="Job title"
                    value={form.data.title}
                    error={form.errors.title}
                    onChange={(value) => form.setData('title', value)}
                    placeholder={intakeData.titlePlaceholder}
                    required
                />

                <fieldset id="direct-dispatch-priority" tabIndex={-1}>
                    <legend className="text-[13px] font-semibold text-ink">
                        Priority
                    </legend>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                        {PRIORITIES.map(([value, label]) => {
                            const active = form.data.priority === value;

                            return (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                        form.setData('priority', value)
                                    }
                                    className={cn(
                                        'inline-flex min-h-11 w-[104px] items-center gap-1 rounded-lg border px-3 text-[13px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                                        active
                                            ? 'border-ink bg-ink text-surface'
                                            : 'border-border-control bg-surface text-ink hover:bg-surface-subtle',
                                    )}
                                >
                                    {active && (
                                        <Check
                                            className="h-3.5 w-3.5"
                                            aria-hidden="true"
                                        />
                                    )}
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                    <FieldError
                        id="direct-dispatch-priority-error"
                        error={form.errors.priority}
                    />
                </fieldset>

                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                    <DateTimePicker
                        id="direct-dispatch-scheduled-start"
                        label="Window start"
                        value={form.data.scheduled_start}
                        error={form.errors.scheduled_start}
                        onChange={(value) =>
                            form.setData('scheduled_start', value)
                        }
                        required
                    />
                    <DateTimePicker
                        id="direct-dispatch-scheduled-end"
                        label="Window end"
                        value={form.data.scheduled_end}
                        suggestedValue={oneHourAfter(form.data.scheduled_start)}
                        error={
                            form.errors.scheduled_end ??
                            windowOrderError(
                                form.data.scheduled_start,
                                form.data.scheduled_end,
                            )
                        }
                        onChange={(value) =>
                            form.setData('scheduled_end', value)
                        }
                        required
                    />
                </div>
                {pastWindowWarning(form.data.scheduled_end) && (
                    <p
                        role="status"
                        className="text-xs font-semibold text-warning-strong"
                    >
                        {pastWindowWarning(form.data.scheduled_end)}
                    </p>
                )}

                <InputField
                    id="direct-dispatch-site"
                    label="Site address"
                    value={form.data.site}
                    error={form.errors.site}
                    onChange={(value) => form.setData('site', value)}
                    placeholder="e.g. Batangas Port Terminal"
                    required
                />
            </div>
        </>
    );
}

/** A Core 1 request must not be booked twice, so waiting ones are named here. */
function WaitingRequestsLink({
    count,
    onOpen,
}: {
    count: number;
    onOpen: () => void;
}) {
    return (
        <p className="mb-2">
            <a
                href="/?view=dispatch&dispatch_view=incoming"
                onClick={(event) => {
                    event.preventDefault();
                    onOpen();
                }}
                className="inline-flex min-h-7 items-center rounded-xs text-[13px] font-semibold text-brand-link underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring max-md:min-h-11 [@media(pointer:coarse)]:min-h-11"
            >
                {count === 1
                    ? '1 request is waiting in Incoming'
                    : `${count} requests are waiting in Incoming`}
            </a>
        </p>
    );
}
