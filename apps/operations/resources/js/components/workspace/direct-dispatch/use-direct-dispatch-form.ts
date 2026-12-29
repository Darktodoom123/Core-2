import { useForm } from '@inertiajs/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { emptyResourceRequirements } from '@/components/dispatch-resource-requirements/requirement-fields';
import { useCommandId } from '@/hooks/use-command-id';
import { localDateTimeToIso } from '@/lib/date-utils';
import { remainingErrors, validateBooking } from './booking-validation';
import { focusSavedDraft } from './focus-saved-draft';
import {
    deriveDirectDispatchIntakeData,
    getRecommendedRequirements,
    mergeSelectedRequirements,
} from './intake-data';
import type {
    DirectDispatchEquipmentSubtype,
    DirectDispatchFormData,
    DirectDispatchFormErrors,
    DirectDispatchWorkStream,
} from './types';
import {
    discardBookingDraft,
    useBookingDraft,
    useKeepBookingDraft,
} from './use-booking-draft';
import { useBookingLeaveGuard } from './use-booking-leave-guard';

export const DIRECT_DISPATCH_FIELD_IDS: Record<string, string> = {
    client: 'direct-dispatch-client',
    title: 'direct-dispatch-scope',
    site: 'direct-dispatch-site',
    scheduled_start: 'direct-dispatch-scheduled-start',
    scheduled_end: 'direct-dispatch-scheduled-end',
    priority: 'direct-dispatch-priority',
    work_stream: 'direct-dispatch-work-stream',
    requirements: 'direct-dispatch-requirements',
    resource_requirements: 'direct-dispatch-resource-requirements',
    site_notes: 'direct-dispatch-site-notes',
};

const DIRECT_DISPATCH_ERROR_ORDER = [
    'client',
    'title',
    'site',
    'scheduled_start',
    'scheduled_end',
    'priority',
    'work_stream',
    'requirements',
    'resource_requirements',
    'site_notes',
];

const DEFAULT_FORM_DATA: DirectDispatchFormData = {
    client: '',
    title: '',
    site: '',
    scheduled_start: '',
    scheduled_end: '',
    priority: 'routine',
    work_stream: 'service',
    equipment_subtype: 'mobile_crane',
    site_notes: '',
    requirements: getRecommendedRequirements('service', 'mobile_crane'),
    resource_requirements: emptyResourceRequirements(),
};

/** What was typed or chosen: blank text, zero counts and list order do not count. */
function typedContent(data: DirectDispatchFormData): string {
    const counts = (group: Partial<Record<string, number>>) =>
        Object.entries(group)
            .filter(([, count]) => count)
            .sort();

    return JSON.stringify({
        ...data,
        client: data.client.trim(),
        title: data.title.trim(),
        site: data.site.trim(),
        site_notes: data.site_notes.trim(),
        requirements: [...data.requirements].sort(),
        resource_requirements: [
            counts(data.resource_requirements.personnel),
            counts(data.resource_requirements.assets),
        ],
    });
}

const EMPTY_BOOKING = typedContent(DEFAULT_FORM_DATA);

export const DIRECT_DISPATCH_DISCARD_MESSAGE =
    'Discard this direct dispatch draft? Unsaved details will be lost.';
export const DIRECT_DISPATCH_DISCARD_EVENT = 'direct-dispatch:discard';

function hasErrorForField(errors: DirectDispatchFormErrors, field: string) {
    return Boolean(
        errors[field] ||
        Object.keys(errors).some((key) => key.startsWith(`${field}.`)),
    );
}

export interface UseDirectDispatchFormOptions {
    onDirtyChange?: (isDirty: boolean) => void;
}

export function useDirectDispatchForm({
    onDirtyChange,
}: UseDirectDispatchFormOptions = {}) {
    const { restoredDraft, keep } = useBookingDraft();
    const [isRestored, setIsRestored] = useState(restoredDraft !== null);
    const form = useForm<DirectDispatchFormData>(
        restoredDraft?.data ?? DEFAULT_FORM_DATA,
    );
    const [customRequirements, setCustomRequirements] = useState<string[]>(
        restoredDraft?.customRequirements ?? [],
    );
    const [customRequirement, setCustomRequirement] = useState(
        restoredDraft?.customRequirement ?? '',
    );
    const {
        commandId,
        hold: holdCommandId,
        renew: renewCommandId,
    } = useCommandId('direct-dispatch:booking:command');
    const submittingRef = useRef(false);
    const focusErrorsRef = useRef(false);

    const intakeData = useMemo(
        () => deriveDirectDispatchIntakeData(form.data, customRequirements),
        [customRequirements, form.data],
    );

    // Compared with the empty form, not with what this visit started from: a
    // booking that came back is still unsaved.
    const isDirty =
        typedContent(form.data) !== EMPTY_BOOKING ||
        customRequirements.length > 0 ||
        customRequirement.trim() !== '';

    useKeepBookingDraft(
        keep,
        { data: form.data, customRequirements, customRequirement },
        isDirty,
    );

    const focusFirstError = useCallback(
        (errors: DirectDispatchFormErrors = form.errors) => {
            if (typeof document === 'undefined') {
                return false;
            }

            const firstField = DIRECT_DISPATCH_ERROR_ORDER.find((field) =>
                hasErrorForField(errors, field),
            );
            const fieldId = firstField
                ? DIRECT_DISPATCH_FIELD_IDS[firstField]
                : null;
            const field = fieldId ? document.getElementById(fieldId) : null;

            if (!(field instanceof HTMLElement)) {
                return false;
            }

            // A field inside closed details cannot take focus.
            const details = field.closest('details');

            if (details) {
                details.open = true;
            }

            field.focus({ preventScroll: false });

            return true;
        },
        [form.errors],
    );

    const setWorkStream = useCallback(
        (workStream: DirectDispatchWorkStream) => {
            const equipmentSubtype =
                workStream === 'service'
                    ? (form.data.equipment_subtype ?? 'mobile_crane')
                    : null;
            const selectedCustomRequirements = customRequirements.filter(
                (requirement) => form.data.requirements.includes(requirement),
            );

            form.setData('work_stream', workStream);
            form.setData('equipment_subtype', equipmentSubtype);
            form.setData(
                'requirements',
                mergeSelectedRequirements(
                    getRecommendedRequirements(workStream, equipmentSubtype),
                    selectedCustomRequirements,
                ),
            );
        },
        [customRequirements, form],
    );

    const setEquipmentSubtype = useCallback(
        (equipmentSubtype: DirectDispatchEquipmentSubtype) => {
            const selectedCustomRequirements = customRequirements.filter(
                (requirement) => form.data.requirements.includes(requirement),
            );

            form.setData('equipment_subtype', equipmentSubtype);
            form.setData(
                'requirements',
                mergeSelectedRequirements(
                    getRecommendedRequirements('service', equipmentSubtype),
                    selectedCustomRequirements,
                ),
            );
        },
        [customRequirements, form],
    );

    const toggleRequirement = useCallback(
        (requirement: string) => {
            form.setData(
                'requirements',
                form.data.requirements.includes(requirement)
                    ? form.data.requirements.filter(
                          (selectedRequirement) =>
                              selectedRequirement !== requirement,
                      )
                    : [...form.data.requirements, requirement],
            );
        },
        [form],
    );

    const toggleAllRecommended = useCallback(() => {
        const allSelected = intakeData.recommendedRequirements.every(
            (requirement) => form.data.requirements.includes(requirement),
        );

        form.setData(
            'requirements',
            allSelected
                ? form.data.requirements.filter(
                      (requirement) =>
                          !intakeData.recommendedRequirements.includes(
                              requirement,
                          ),
                  )
                : mergeSelectedRequirements(
                      form.data.requirements,
                      intakeData.recommendedRequirements,
                  ),
        );
    }, [form, intakeData.recommendedRequirements]);

    const addCustomRequirement = useCallback(() => {
        const trimmed = customRequirement.trim();

        if (!trimmed) {
            return false;
        }

        // Typing one that is already listed selects it instead of listing it twice.
        const listed = [
            ...intakeData.recommendedRequirements,
            ...customRequirements,
        ].find((item) => item.toLowerCase() === trimmed.toLowerCase());
        const requirement = listed ?? trimmed;

        if (!listed) {
            setCustomRequirements((current) => [...current, requirement]);
        }

        if (!form.data.requirements.includes(requirement)) {
            form.setData('requirements', [
                ...form.data.requirements,
                requirement,
            ]);
        }

        setCustomRequirement('');

        return true;
    }, [
        customRequirement,
        customRequirements,
        form,
        intakeData.recommendedRequirements,
    ]);

    const removeCustomRequirement = useCallback(
        (requirement: string) => {
            setCustomRequirements((current) =>
                current.filter((item) => item !== requirement),
            );
            form.setData(
                'requirements',
                form.data.requirements.filter((item) => item !== requirement),
            );
        },
        [form],
    );

    const resetDraft = useCallback(() => {
        discardBookingDraft();
        renewCommandId();
        form.setData(DEFAULT_FORM_DATA);
        form.clearErrors();
        setCustomRequirements([]);
        setCustomRequirement('');
        setIsRestored(false);
    }, [form, renewCommandId]);

    const submit = useCallback(
        (event: FormEvent<HTMLFormElement>) => {
            event.preventDefault();

            if (form.processing) {
                return;
            }

            const problems = validateBooking(form.data);
            form.clearErrors();

            if (Object.keys(problems).length > 0) {
                focusErrorsRef.current = true;
                form.setError(problems as Parameters<typeof form.setError>[0]);

                return;
            }

            submittingRef.current = true;
            // Send times with the browser's offset so the server stores the
            // hour the manager picked, and open the Schedule on that local day
            // with the new draft selected.
            form.transform((data) => ({
                ...data,
                command_id: commandId,
                scheduled_start: localDateTimeToIso(data.scheduled_start),
                scheduled_end: localDateTimeToIso(data.scheduled_end),
                open_schedule: true,
                schedule_date: data.scheduled_start.slice(0, 10),
            }));
            // Dropped before sending, so a booking that is saved while the
            // user is on another screen is not offered to them again. The id goes
            // and comes back with it: the server may have saved it already.
            holdCommandId();
            const putBack = discardBookingDraft();
            form.post('/operations/dispatch-jobs', {
                preserveState: true,
                preserveScroll: true,
                onSuccess: (page) => {
                    resetDraft();
                    // The landing page replaces this form before it can say so.
                    onDirtyChange?.(false);
                    focusSavedDraft(
                        new URL(
                            page?.url ?? '/',
                            window.location.origin,
                        ).searchParams.get('dispatch_job'),
                    );
                },
                onError: (errors) => {
                    focusErrorsRef.current = true;
                    putBack();

                    // Saved earlier: offer the way to a new booking.
                    if ('command_id' in errors) {
                        setIsRestored(true);
                    }
                },
                onHttpException: () => {
                    putBack();
                },
                onNetworkError: () => {
                    putBack();
                },
                onCancel: putBack,
                onFinish: () => {
                    submittingRef.current = false;
                },
            });
        },
        [commandId, form, holdCommandId, onDirtyChange, resetDraft],
    );

    useEffect(() => {
        onDirtyChange?.(isDirty);
    }, [isDirty, onDirtyChange]);

    useEffect(() => {
        const handleDiscard = () => {
            if (isDirty) {
                resetDraft();
            }
        };

        window.addEventListener(DIRECT_DISPATCH_DISCARD_EVENT, handleDiscard);

        return () =>
            window.removeEventListener(
                DIRECT_DISPATCH_DISCARD_EVENT,
                handleDiscard,
            );
    }, [isDirty, resetDraft]);

    useEffect(() => {
        // Only a refused save moves focus; correcting a field must not.
        if (!focusErrorsRef.current || Object.keys(form.errors).length === 0) {
            return;
        }

        const frame = window.requestAnimationFrame(() => {
            focusErrorsRef.current = false;
            focusFirstError();
        });

        return () => window.cancelAnimationFrame(frame);
    }, [focusFirstError, form.errors]);

    const checkedDataRef = useRef(form.data);

    useEffect(() => {
        const before = checkedDataRef.current;
        checkedDataRef.current = form.data;

        if (before === form.data || Object.keys(form.errors).length === 0) {
            return;
        }

        const left = remainingErrors(form.errors, before, form.data);

        if (JSON.stringify(left) !== JSON.stringify(form.errors)) {
            form.clearErrors();
            form.setError(left as Parameters<typeof form.setError>[0]);
        }
    }, [form]);

    useBookingLeaveGuard({
        isDirty,
        submittingRef,
        message: DIRECT_DISPATCH_DISCARD_MESSAGE,
        onDiscard: resetDraft,
    });

    return {
        form,
        intakeData,
        customRequirement,
        customRequirements,
        isDirty,
        isRestored,
        setCustomRequirement,
        setEquipmentSubtype,
        setWorkStream,
        toggleRequirement,
        toggleAllRecommended,
        addCustomRequirement,
        removeCustomRequirement,
        resetDraft,
        focusFirstError,
        submit,
    };
}
