import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { DestructiveDialog, FormField, Textarea } from '@/components/ui';

const REASON_MAX = 255;

/** Asks why AI advice is being paused; the reason goes into the audit trail. */
export function PauseAiDialog({
    open,
    saving,
    error,
    onCancel,
    onConfirm,
}: {
    open: boolean;
    saving: boolean;
    error: string | null;
    onCancel: () => void;
    /** Resolves true when the pause was saved, which closes the dialog. */
    onConfirm: (reason: string) => Promise<boolean>;
}) {
    const [reason, setReason] = useState('');
    const [validationError, setValidationError] = useState<string | null>(null);
    const reasonRef = useRef<HTMLTextAreaElement>(null);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const trimmed = reason.trim();

        if (trimmed === '') {
            setValidationError('Enter a reason before pausing AI advice.');
            reasonRef.current?.focus();

            return;
        }

        if (await onConfirm(trimmed)) {
            setReason('');
            setValidationError(null);
        }
    };

    const handleClose = () => {
        setValidationError(null);
        onCancel();
    };

    return (
        <DestructiveDialog
            open={open}
            onClose={handleClose}
            title="Pause AI advice?"
            consequence="No new AI requests will be sent until someone resumes it. Your reason is saved in the audit trail."
            safeLabel="Keep running"
            confirmLabel={saving ? 'Pausing…' : 'Pause AI advice'}
            formId="pause-ai-form"
            busy={saving}
            size="md"
        >
            <form id="pause-ai-form" noValidate onSubmit={submit}>
                <FormField
                    label="Reason"
                    htmlFor="pause-ai-reason"
                    required
                    description="For example: spend spike under review."
                    descriptionId="pause-ai-reason-hint"
                    error={validationError ?? error ?? undefined}
                    errorId="pause-ai-reason-error"
                >
                    <Textarea
                        ref={reasonRef}
                        id="pause-ai-reason"
                        aria-label="Reason for pausing AI advice"
                        required
                        value={reason}
                        maxLength={REASON_MAX}
                        rows={3}
                        error={validationError ?? error ?? undefined}
                        aria-describedby={
                            validationError || error
                                ? 'pause-ai-reason-error'
                                : 'pause-ai-reason-hint'
                        }
                        onChange={(event) => {
                            setReason(event.target.value);
                            setValidationError(null);
                        }}
                    />
                </FormField>
            </form>
        </DestructiveDialog>
    );
}
