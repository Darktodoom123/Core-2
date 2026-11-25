import { useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';
import React, { useId } from 'react';
import { Button, Modal } from '@/components/ui';
import type { WorkspaceUserViewModel } from '@/types/workspace';

export const AVAILABILITY_LABELS: Record<string, string> = {
    available: 'Available',
    assigned: 'Assigned',
    unavailable: 'Unavailable',
    on_leave: 'On leave',
};

/** Statuses an administrator sets by hand; `assigned` is kept only if already set. */
const SETTABLE_STATUSES = ['available', 'unavailable', 'on_leave'] as const;

const inputClass =
    'mt-1 min-h-11 w-full rounded-md border border-line bg-surface p-2 text-sm text-ink focus:border-ink focus-visible:ring-2 focus-visible:ring-focus-ring focus-visible:outline-hidden';

interface PersonnelProfileForm {
    availability_status: string;
    employee_number: string;
    emergency_contact_name: string;
    emergency_contact_phone: string;
}

export interface PersonnelProfileModalProps {
    user: WorkspaceUserViewModel;
    returnFocusTo?: HTMLElement | null;
    onClose: () => void;
}

/**
 * Sets a person's availability (leave, unavailable) and personnel details.
 * Assignment refuses anyone on leave or unavailable (FR-IAM-003).
 */
export function PersonnelProfileModal({
    user,
    returnFocusTo,
    onClose,
}: PersonnelProfileModalProps) {
    const id = useId();
    const current = user.profile?.availability_status ?? 'available';
    const form = useForm<PersonnelProfileForm>({
        availability_status: current,
        employee_number: user.profile?.employee_number ?? '',
        emergency_contact_name: user.profile?.emergency_contact_name ?? '',
        emergency_contact_phone: user.profile?.emergency_contact_phone ?? '',
    });
    const statuses: readonly string[] = SETTABLE_STATUSES.includes(
        current as (typeof SETTABLE_STATUSES)[number],
    )
        ? SETTABLE_STATUSES
        : [current, ...SETTABLE_STATUSES];

    const close = () => {
        if (!form.processing) {
            onClose();
        }
    };

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        form.transform((data) => ({
            ...data,
            employee_number: data.employee_number.trim() || null,
            emergency_contact_name: data.emergency_contact_name.trim() || null,
            emergency_contact_phone:
                data.emergency_contact_phone.trim() || null,
        }));
        form.patch(`/operations/users/${user.id}/personnel-profile`, {
            preserveScroll: true,
            onSuccess: () => onClose(),
        });
    };

    const field = (
        name: keyof PersonnelProfileForm,
        label: string,
        input: React.ReactNode,
    ) => (
        <div>
            <label
                htmlFor={`${id}-${name}`}
                className="block text-xs font-semibold text-ink"
            >
                {label}
            </label>
            {input}
            {form.errors[name] && (
                <p
                    id={`${id}-${name}-error`}
                    className="mt-1 text-xs font-medium text-danger"
                >
                    {form.errors[name]}
                </p>
            )}
        </div>
    );

    const describedBy = (name: keyof PersonnelProfileForm) =>
        form.errors[name] ? `${id}-${name}-error` : undefined;

    return (
        <Modal
            open
            returnFocusTo={returnFocusTo}
            onClose={close}
            title="Edit personnel profile"
            description={user.name}
            size="sm"
            footer={
                <div className="flex justify-end gap-2">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={form.processing}
                        onClick={close}
                    >
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        form={`${id}-form`}
                        variant="primary"
                        disabled={form.processing}
                    >
                        {form.processing ? 'Saving…' : 'Save profile'}
                    </Button>
                </div>
            }
        >
            <form
                id={`${id}-form`}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <fieldset>
                    <legend className="text-xs font-semibold text-ink">
                        Availability
                    </legend>
                    <p
                        id={`${id}-availability-hint`}
                        className="mt-0.5 text-xs text-ink-soft"
                    >
                        People on leave or unavailable cannot be assigned to
                        dispatches.
                    </p>
                    <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                        {statuses.map((status) => (
                            <span
                                key={status}
                                className="inline-flex min-h-11 items-center gap-2 lg:min-h-9"
                            >
                                <input
                                    type="radio"
                                    id={`${id}-availability-${status}`}
                                    name="availability_status"
                                    value={status}
                                    checked={
                                        form.data.availability_status === status
                                    }
                                    onChange={() =>
                                        form.setData(
                                            'availability_status',
                                            status,
                                        )
                                    }
                                    aria-describedby={`${id}-availability-hint`}
                                    className="h-4 w-4 accent-ink"
                                />
                                <label
                                    htmlFor={`${id}-availability-${status}`}
                                    className="text-sm text-ink"
                                >
                                    {AVAILABILITY_LABELS[status] ?? status}
                                </label>
                            </span>
                        ))}
                    </div>
                    {form.errors.availability_status && (
                        <p className="mt-1 text-xs font-medium text-danger">
                            {form.errors.availability_status}
                        </p>
                    )}
                </fieldset>

                {field(
                    'employee_number',
                    'Employee number',
                    <input
                        id={`${id}-employee_number`}
                        name="employee_number"
                        maxLength={48}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        value={form.data.employee_number}
                        onChange={(e) =>
                            form.setData('employee_number', e.target.value)
                        }
                        aria-invalid={Boolean(form.errors.employee_number)}
                        aria-describedby={describedBy('employee_number')}
                        className={inputClass}
                    />,
                )}
                {field(
                    'emergency_contact_name',
                    'Emergency contact name',
                    <input
                        id={`${id}-emergency_contact_name`}
                        name="emergency_contact_name"
                        maxLength={255}
                        autoComplete="off"
                        value={form.data.emergency_contact_name}
                        onChange={(e) =>
                            form.setData(
                                'emergency_contact_name',
                                e.target.value,
                            )
                        }
                        aria-invalid={Boolean(
                            form.errors.emergency_contact_name,
                        )}
                        aria-describedby={describedBy('emergency_contact_name')}
                        className={inputClass}
                    />,
                )}
                {field(
                    'emergency_contact_phone',
                    'Emergency contact phone',
                    <input
                        id={`${id}-emergency_contact_phone`}
                        name="emergency_contact_phone"
                        type="tel"
                        maxLength={32}
                        autoComplete="off"
                        value={form.data.emergency_contact_phone}
                        onChange={(e) =>
                            form.setData(
                                'emergency_contact_phone',
                                e.target.value,
                            )
                        }
                        aria-invalid={Boolean(
                            form.errors.emergency_contact_phone,
                        )}
                        aria-describedby={describedBy(
                            'emergency_contact_phone',
                        )}
                        className={inputClass}
                    />,
                )}
            </form>
        </Modal>
    );
}
