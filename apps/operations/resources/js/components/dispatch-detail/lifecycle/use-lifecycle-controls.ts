import { router, useForm } from '@inertiajs/react';
import { useEffect, useId, useReducer, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useKeptDraft } from '@/hooks/use-kept-draft';
import { lifecyclePanelReducer } from './lifecycle-controls-types';
import type { LifecycleControlsPanelProps } from './lifecycle-controls-types';

export function useLifecycleControls({
    job,
    capabilities,
    reopenRequestKey = 0,
    onReopenRequestHandled,
    cancelRequestKey = 0,
    onCancelRequestHandled,
    hideCancelCard = false,
}: LifecycleControlsPanelProps) {
    const [activeAction, dispatchAction] = useReducer(
        lifecyclePanelReducer,
        null,
    );
    const adminDetailsRef = useRef<HTMLDetailsElement | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [abortDialogOpen, setAbortDialogOpen] = useState(false);
    const [abortProcessing, setAbortProcessing] = useState(false);
    const [abortError, setAbortError] = useState<string | null>(null);
    const [cancelReferenceInput, setCancelReferenceInput] = useState('');
    // Typed reasons survive an SOS taking the screen; the typed reference never does.
    const [cancelChip, setCancelChip] = useKeptDraft<string | null>(
        `dispatch-cancel:${job.id}/chip`,
        null,
    );
    const [cancelNote, setCancelNote] = useKeptDraft(
        `dispatch-cancel:${job.id}/note`,
        '',
    );
    const [clientCancelReasonError, setClientCancelReasonError] = useState<
        string | null
    >(null);
    const [clientCancelReferenceError, setClientCancelReferenceError] =
        useState<string | null>(null);
    const cancelReasonRef = useRef<HTMLDivElement | null>(null);
    const cancelReferenceRef = useRef<HTMLInputElement | null>(null);
    const cancelFormId = useId();
    const cancelReasonId = useId();
    const cancelReasonErrorId = useId();
    const cancelReferenceId = useId();
    const cancelReferenceErrorId = useId();
    const cancelNoteId = useId();
    const cancelImpactId = useId();

    const cancelForm = useForm({
        reason: '',
        version: job.version,
    });

    const reopenForm = useForm({
        reason: '',
        version: job.version,
    });

    const archiveForm = useForm({
        reason: '',
    });

    const restoreForm = useForm({
        reason: '',
    });

    const cancelErrors = cancelForm.errors as Record<
        string,
        string | undefined
    >;
    const reopenErrors = reopenForm.errors as Record<
        string,
        string | undefined
    >;
    const archiveErrors = archiveForm.errors as Record<
        string,
        string | undefined
    >;
    const restoreErrors = restoreForm.errors as Record<
        string,
        string | undefined
    >;
    const cancelError = cancelErrors.version ?? cancelErrors.status ?? null;
    const cancelReasonError =
        clientCancelReasonError ?? cancelErrors.reason ?? null;
    const reopenError = reopenErrors.version ?? reopenErrors.status ?? null;
    const archiveError = archiveErrors.status ?? null;
    const restoreError = restoreErrors.status ?? null;
    const isInField = [
        'dispatched',
        'accepted',
        'en_route',
        'arrived',
        'working',
    ].includes(job.status.value);
    const archiveBlocked = isInField;

    const canCancel = Boolean(
        capabilities.cancel &&
        job.status.value !== 'completed' &&
        job.status.value !== 'cancelled',
    );
    const canReopen = Boolean(
        capabilities.reopen && job.status.value === 'cancelled',
    );
    const canArchive = Boolean(capabilities.archive);
    const canRestore = Boolean(capabilities.restore);
    const canEmergencyAbort = Boolean(capabilities.emergency_abort);
    const hasSecondaryAdminControls =
        canReopen ||
        canArchive ||
        canRestore ||
        (isInField && canEmergencyAbort);
    const expectedCancelRef = (job.reference ?? String(job.id)).trim();

    useEffect(() => {
        if (reopenRequestKey <= 0 || !canReopen) {
            return;
        }

        if (adminDetailsRef.current) {
            adminDetailsRef.current.open = true;
            adminDetailsRef.current.scrollIntoView?.({ block: 'start' });
        }

        dispatchAction({ type: 'OPEN', mode: 'reopen' });
        // This panel remounts on every job version; a request left set would open the form again.
        onReopenRequestHandled?.();
    }, [canReopen, onReopenRequestHandled, reopenRequestKey]);

    useEffect(() => {
        if (cancelRequestKey <= 0 || !canCancel) {
            return;
        }

        dispatchAction({ type: 'OPEN', mode: 'cancel' });
        onCancelRequestHandled?.();
    }, [canCancel, cancelRequestKey, onCancelRequestHandled]);

    // Each form replaces the button that opened it, so focus has to follow the swap.
    const previousActionRef = useRef(activeAction);
    useEffect(() => {
        const previous = previousActionRef.current;
        previousActionRef.current = activeAction;

        if (previous === activeAction) {
            return;
        }

        const panel = adminDetailsRef.current;
        const target = activeAction
            ? panel?.querySelector<HTMLElement>(`#${activeAction}-reason`)
            : panel?.querySelector<HTMLElement>(
                  `[data-admin-action="${previous}"]`,
              );
        target?.focus({ preventScroll: true });
    }, [activeAction]);

    const closeCancelModal = () => {
        if (cancelForm.processing) {
            return;
        }

        setClientCancelReasonError(null);
        setClientCancelReferenceError(null);
        setCancelReferenceInput('');
        setCancelChip(null);
        setCancelNote('');
        cancelForm.clearErrors();
        cancelForm.reset();
        dispatchAction({ type: 'CLOSE' });
    };

    const handleCancel = (e: FormEvent) => {
        e.preventDefault();

        const note = cancelNote.trim();
        const reason = cancelChip
            ? note
                ? `${cancelChip} — ${note}`
                : cancelChip
            : note;
        const missingReason = reason === '';
        const mismatchedRef =
            isInField &&
            cancelReferenceInput.trim().toLowerCase() !==
                expectedCancelRef.toLowerCase();

        if (missingReason) {
            setClientCancelReasonError(
                'Choose a reason, or write one in the note.',
            );
        }

        if (mismatchedRef) {
            setClientCancelReferenceError(
                `Type "${expectedCancelRef}" to confirm.`,
            );
        }

        if (missingReason) {
            cancelReasonRef.current?.querySelector('button')?.focus();

            return;
        }

        if (mismatchedRef) {
            cancelReferenceRef.current?.focus();

            return;
        }

        setClientCancelReasonError(null);
        setClientCancelReferenceError(null);
        cancelForm.transform((data) => ({ ...data, reason }));
        cancelForm.post(`/operations/dispatch-jobs/${job.id}/cancel`, {
            preserveScroll: true,
            onSuccess: () => closeCancelModal(),
        });
    };

    const handleReopen = (e: FormEvent) => {
        e.preventDefault();
        reopenForm.post(`/operations/dispatch-jobs/${job.id}/reopen`, {
            preserveScroll: true,
            onSuccess: () => dispatchAction({ type: 'CLOSE' }),
        });
    };

    const handleArchive = (e: FormEvent) => {
        e.preventDefault();
        archiveForm.post(`/operations/dispatch-jobs/${job.id}/archive`, {
            preserveScroll: true,
            onSuccess: () => dispatchAction({ type: 'CLOSE' }),
        });
    };

    const handleRestore = (e: FormEvent) => {
        e.preventDefault();
        restoreForm.post(`/operations/dispatch-jobs/${job.id}/restore`, {
            preserveScroll: true,
            onSuccess: () => dispatchAction({ type: 'CLOSE' }),
        });
    };

    const refresh = () => {
        setRefreshing(true);
        router.reload({
            onFinish: () => setRefreshing(false),
        });
    };

    return {
        job,
        capabilities,
        reopenRequestKey,
        activeAction,
        dispatchAction,
        adminDetailsRef,
        refreshing,
        setRefreshing,
        abortDialogOpen,
        setAbortDialogOpen,
        abortProcessing,
        setAbortProcessing,
        abortError,
        setAbortError,
        cancelReferenceInput,
        setCancelReferenceInput,
        cancelChip,
        setCancelChip,
        cancelNote,
        setCancelNote,
        clientCancelReasonError,
        setClientCancelReasonError,
        clientCancelReferenceError,
        setClientCancelReferenceError,
        cancelReasonRef,
        cancelReferenceRef,
        cancelFormId,
        cancelReasonId,
        cancelReasonErrorId,
        cancelReferenceId,
        cancelReferenceErrorId,
        cancelNoteId,
        cancelImpactId,
        cancelForm,
        reopenForm,
        archiveForm,
        restoreForm,
        cancelErrors,
        reopenErrors,
        archiveErrors,
        restoreErrors,
        cancelError,
        cancelReasonError,
        reopenError,
        archiveError,
        restoreError,
        isInField,
        archiveBlocked,
        canCancel,
        hideCancelCard,
        canReopen,
        canArchive,
        canRestore,
        canEmergencyAbort,
        hasSecondaryAdminControls,
        expectedCancelRef,
        closeCancelModal,
        handleCancel,
        handleReopen,
        handleArchive,
        handleRestore,
        refresh,
    };
}

export type LifecycleControlsState = ReturnType<typeof useLifecycleControls>;
