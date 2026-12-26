import { Check } from 'lucide-react';
import { DateTimePicker } from '@/components/ui';
import { cn } from '@/lib/utils';
import { PRIORITIES, V3_FIELD } from '../direct-dispatch-constants';
import { ErrorSummary, FieldError, InputField } from '../form-fields';
import type { DirectDispatchViewState } from './use-direct-dispatch-view';

export function DirectDispatchRequestFields({
    state,
}: {
    state: DirectDispatchViewState;
}) {
    const { clients, form, intakeData, errorList } = state;

    return (
        <>
            {errorList.length > 0 ? (
                <ErrorSummary errors={errorList} />
            ) : (
                <p className="text-xs font-semibold text-muted">
                    Direct dispatch — a dispatch number is created when you
                    save.
                </p>
            )}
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
                        error={form.errors.scheduled_end}
                        onChange={(value) =>
                            form.setData('scheduled_end', value)
                        }
                        required
                    />
                </div>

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
