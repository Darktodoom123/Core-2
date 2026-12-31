import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { resourceRequirementTotals } from '@/components/dispatch-resource-requirements/requirement-fields';
import type {
    DirectDispatchExitReason,
    DirectDispatchIntakeProps,
} from '../types';
import { useDirectDispatchForm } from '../use-direct-dispatch-form';

export function useDirectDispatchView({
    clients,
    onBack,
    onClose,
    onDirtyChange,
    onEntryFocus,
    onExitFocus,
    waitingCount = 0,
    onShowWaiting,
}: DirectDispatchIntakeProps) {
    const headingRef = useRef<HTMLHeadingElement>(null);
    const entryFocusedRef = useRef(false);
    const [pendingExitReason, setPendingExitReason] = useState<Exclude<
        DirectDispatchExitReason,
        'success'
    > | null>(null);
    const {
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
        submit,
        leaveQuestion,
    } = useDirectDispatchForm({
        onDirtyChange,
    });
    // A requirement typed halfway is easy to miss inside closed details.
    const [moreOpen, setMoreOpen] = useState(customRequirement.trim() !== '');
    const errorList = Object.entries(form.errors).filter(
        (entry): entry is [string, string] => Boolean(entry[1]),
    );
    const moreHasError = ['work_stream', 'requirements', 'site_notes'].some(
        (field) =>
            Object.keys(form.errors).some(
                (key) => key === field || key.startsWith(`${field}.`),
            ),
    );

    // New errors in the optional details open them so they are seen; after that
    // the disclosure stays as the user leaves it.
    const [hadMoreError, setHadMoreError] = useState(false);

    if (moreHasError !== hadMoreError) {
        setHadMoreError(moreHasError);

        if (moreHasError) {
            setMoreOpen(true);
        }
    }

    const resourceTotals = resourceRequirementTotals(
        form.data.resource_requirements,
    );

    useEffect(() => {
        if (entryFocusedRef.current) {
            return;
        }

        const heading = headingRef.current;

        if (!heading) {
            return;
        }

        entryFocusedRef.current = true;
        // With a mouse, start typing at once; on a phone the keyboard would
        // jump up over the form, so the heading takes focus.
        const client = window.matchMedia?.('(hover: hover) and (pointer: fine)')
            .matches
            ? document.getElementById('direct-dispatch-client')
            : null;
        (client ?? heading).focus({ preventScroll: true });
        onEntryFocus?.(heading);
    }, [onEntryFocus]);

    const startOver = useCallback(() => {
        resetDraft();
        document.getElementById('direct-dispatch-client')?.focus();
    }, [resetDraft]);

    const performExit = useCallback(
        (
            reason: Exclude<DirectDispatchExitReason, 'success'>,
            shouldReset: boolean,
        ) => {
            if (shouldReset) {
                resetDraft();
            }

            onExitFocus?.(reason);

            if (reason === 'back') {
                (onBack ?? onClose)?.();

                return;
            }

            onClose?.();
        },
        [onBack, onClose, onExitFocus, resetDraft],
    );

    const requestExit = useCallback(
        (reason: Exclude<DirectDispatchExitReason, 'success'>) => {
            if (isDirty) {
                setPendingExitReason(reason);

                return;
            }

            performExit(reason, false);
        },
        [isDirty, performExit],
    );

    useEffect(() => {
        const handleEscape = (event: KeyboardEvent) => {
            if (
                pendingExitReason !== null ||
                event.key !== 'Escape' ||
                event.defaultPrevented
            ) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
            requestExit('close');
        };

        document.addEventListener('keydown', handleEscape);

        return () => document.removeEventListener('keydown', handleEscape);
    }, [pendingExitReason, requestExit]);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        submit(event);
    };

    useEffect(() => {
        const handleExit = () => requestExit('back');

        window.addEventListener('core2:direct-dispatch-exit', handleExit);

        return () =>
            window.removeEventListener(
                'core2:direct-dispatch-exit',
                handleExit,
            );
    }, [requestExit]);

    return {
        leaveQuestion,
        clients,
        onBack,
        onClose,
        onDirtyChange,
        onEntryFocus,
        onExitFocus,
        waitingCount,
        onShowWaiting,
        headingRef,
        entryFocusedRef,
        pendingExitReason,
        setPendingExitReason,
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
        startOver,
        submit,
        moreOpen,
        setMoreOpen,
        errorList,
        moreHasError,
        resourceTotals,
        performExit,
        requestExit,
        handleSubmit,
    };
}

export type DirectDispatchViewState = ReturnType<typeof useDirectDispatchView>;
