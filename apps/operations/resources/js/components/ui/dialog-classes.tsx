import { Check, Copy } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from './button';
import { FormField, Input, Textarea } from './form';
import { FormErrorSummary, useFormErrorFocus } from './form-error-summary';
import type { FormErrorItem } from './form-error-summary';
import { Modal } from './modal';
import type { ModalProps } from './modal';

export interface StandardDialogProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    consequence?: ReactNode;
    children?: ReactNode;
    confirmLabel: string;
    cancelLabel?: string;
    onConfirm?: () => void;
    formId?: string;
    busy?: boolean;
    focusCancel?: boolean;
    confirmLocked?: boolean;
    confirmLockedReason?: string;
    size?: ModalProps['size'];
    hasActiveSos?: boolean;
    onSkipToSos?: () => void;
    className?: string;
}

/**
 * Class A dialog: standard confirmation or form workflow with a gold primary verb.
 */
export function StandardDialog({
    open,
    onClose,
    title,
    consequence,
    children,
    confirmLabel,
    cancelLabel = 'Cancel',
    onConfirm,
    formId,
    busy = false,
    focusCancel = false,
    confirmLocked = false,
    confirmLockedReason,
    size = 'sm',
    hasActiveSos,
    onSkipToSos,
    className,
}: StandardDialogProps) {
    const lockedReasonId = useId();

    return (
        <Modal
            open={open}
            onClose={busy ? () => undefined : onClose}
            title={title}
            size={size}
            closeOnEscape={!busy}
            closeOnBackdrop={!busy}
            hasActiveSos={hasActiveSos}
            onSkipToSos={onSkipToSos}
            className={className}
            footer={
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    {confirmLocked && confirmLockedReason && (
                        <p
                            id={lockedReasonId}
                            className="mr-auto text-xs text-ink-soft"
                        >
                            {confirmLockedReason}
                        </p>
                    )}
                    <Button
                        variant="secondary"
                        autoFocus={focusCancel || undefined}
                        disabled={busy}
                        onClick={onClose}
                    >
                        {cancelLabel}
                    </Button>
                    <Button
                        variant="primary"
                        type={formId ? 'submit' : 'button'}
                        form={formId}
                        locked={confirmLocked}
                        aria-describedby={
                            confirmLocked && confirmLockedReason
                                ? lockedReasonId
                                : undefined
                        }
                        disabled={busy}
                        onClick={formId ? undefined : onConfirm}
                    >
                        {confirmLabel}
                    </Button>
                </div>
            }
        >
            <div className="space-y-4">
                {consequence && (
                    <p className="text-sm leading-6 text-ink-soft">
                        {consequence}
                    </p>
                )}
                {children}
            </div>
        </Modal>
    );
}

export interface DestructiveDialogProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    consequence: ReactNode;
    children?: ReactNode;
    confirmLabel: string;
    safeLabel?: string;
    onConfirm?: () => void;
    formId?: string;
    busy?: boolean;
    confirmLocked?: boolean;
    confirmLockedReason?: string;
    size?: ModalProps['size'];
    hasActiveSos?: boolean;
    onSkipToSos?: () => void;
    className?: string;
}

/**
 * Class B dialog: destructive confirmation where the safe button sits left and receives autofocus.
 */
export function DestructiveDialog({
    open,
    onClose,
    title,
    consequence,
    children,
    confirmLabel,
    safeLabel = 'Cancel',
    onConfirm,
    formId,
    busy = false,
    confirmLocked = false,
    confirmLockedReason,
    size = 'sm',
    hasActiveSos,
    onSkipToSos,
    className,
}: DestructiveDialogProps) {
    const lockedReasonId = useId();

    return (
        <Modal
            open={open}
            onClose={busy ? () => undefined : onClose}
            title={title}
            size={size}
            closeOnEscape={!busy}
            closeOnBackdrop={!busy}
            hasActiveSos={hasActiveSos}
            onSkipToSos={onSkipToSos}
            className={className}
            footer={
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    {confirmLocked && confirmLockedReason && (
                        <p
                            id={lockedReasonId}
                            className="mr-auto text-xs text-ink-soft"
                        >
                            {confirmLockedReason}
                        </p>
                    )}
                    <Button
                        variant="secondary"
                        autoFocus
                        disabled={busy}
                        onClick={onClose}
                    >
                        {safeLabel}
                    </Button>
                    <Button
                        variant="danger"
                        type={formId ? 'submit' : 'button'}
                        form={formId}
                        locked={confirmLocked}
                        aria-describedby={
                            confirmLocked && confirmLockedReason
                                ? lockedReasonId
                                : undefined
                        }
                        disabled={busy}
                        onClick={formId ? undefined : onConfirm}
                    >
                        {confirmLabel}
                    </Button>
                </div>
            }
        >
            <div className="space-y-4">
                <p className="text-sm leading-6 text-ink">{consequence}</p>
                {children}
            </div>
        </Modal>
    );
}

export interface BreakGlassDialogProps {
    open: boolean;
    onClose: () => void;
    title: ReactNode;
    consequence: ReactNode;
    impactItems: string[];
    confirmIdentifier: string;
    identifierLabel?: string;
    reasonLabel?: string;
    reasonPlaceholder?: string;
    minReasonLength?: number;
    confirmLabel: string;
    safeLabel?: string;
    onConfirm: (payload: { reason: string; typedIdentifier: string }) => void;
    busy?: boolean;
    serverError?: string | null;
    auditNote?: string;
    size?: ModalProps['size'];
    hasActiveSos?: boolean;
    onSkipToSos?: () => void;
    className?: string;
}

/**
 * Class C break-glass dialog: red 4px top edge, impact list, required reason,
 * trimmed case-insensitive typed identifier check, audit note, and safe autofocus.
 */
export function BreakGlassDialog(props: BreakGlassDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.confirmIdentifier}`;

    return <BreakGlassDialogInner key={resetKey} {...props} />;
}

function BreakGlassDialogInner({
    open,
    onClose,
    title,
    consequence,
    impactItems,
    confirmIdentifier,
    identifierLabel = 'Type identifier to confirm',
    reasonLabel = 'Reason',
    reasonPlaceholder = 'Explain why this override is needed…',
    minReasonLength = 1,
    confirmLabel,
    safeLabel = 'Cancel',
    onConfirm,
    busy = false,
    serverError = null,
    auditNote = 'This is audited.',
    size = 'md',
    hasActiveSos,
    onSkipToSos,
    className,
}: BreakGlassDialogProps) {
    const [reason, setReason] = useState('');
    const [typedIdentifier, setTypedIdentifier] = useState('');
    const [reasonError, setReasonError] = useState<string | undefined>();
    const [identifierError, setIdentifierError] = useState<
        string | undefined
    >();
    const [submitAttempt, setSubmitAttempt] = useState(0);

    const formId = useId();
    const reasonFieldId = useId();
    const reasonHintId = useId();
    const reasonErrorId = useId();
    const identifierFieldId = useId();
    const identifierErrorId = useId();
    const identifierHintId = useId();
    const summaryRef = useRef<HTMLDivElement>(null);

    const validationErrors: FormErrorItem[] = [];
    if (reasonError) {
        validationErrors.push({
            fieldId: reasonFieldId,
            label: reasonLabel,
            message: reasonError,
        });
    }
    if (identifierError) {
        validationErrors.push({
            fieldId: identifierFieldId,
            label: identifierLabel,
            message: identifierError,
        });
    }

    useFormErrorFocus(validationErrors, summaryRef, submitAttempt);

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const trimmedReason = reason.trim();
        const trimmedTyped = typedIdentifier.trim();
        const expected = confirmIdentifier.trim();

        const nextReasonError =
            trimmedReason.length === 0
                ? 'Enter a reason before continuing.'
                : trimmedReason.length < minReasonLength
                  ? `Enter at least ${minReasonLength} characters.`
                  : undefined;
        const nextIdentifierError =
            trimmedTyped.toLowerCase() !== expected.toLowerCase()
                ? `Type "${confirmIdentifier}" to confirm.`
                : undefined;

        setReasonError(nextReasonError);
        setIdentifierError(nextIdentifierError);

        if (nextReasonError || nextIdentifierError) {
            setSubmitAttempt((count) => count + 1);

            return;
        }

        onConfirm({
            reason: trimmedReason,
            typedIdentifier: trimmedTyped,
        });
    };

    return (
        <Modal
            open={open}
            onClose={busy ? () => undefined : onClose}
            title={title}
            size={size}
            closeOnEscape={!busy}
            closeOnBackdrop={!busy}
            hasActiveSos={hasActiveSos}
            onSkipToSos={onSkipToSos}
            cardClassName="border-t-4 border-t-danger-solid"
            className={className}
            footer={
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-medium text-ink-soft">
                        {auditNote}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="secondary"
                            autoFocus
                            disabled={busy}
                            onClick={onClose}
                        >
                            {safeLabel}
                        </Button>
                        <Button
                            type="submit"
                            form={formId}
                            variant="danger"
                            disabled={busy}
                        >
                            {confirmLabel}
                        </Button>
                    </div>
                </div>
            }
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                noValidate
                className="space-y-4"
            >
                <FormErrorSummary
                    errors={validationErrors}
                    summaryRef={summaryRef}
                />

                {serverError && (
                    <div
                        role="alert"
                        className="rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger-strong"
                    >
                        {serverError}
                    </div>
                )}

                <p className="text-sm leading-6 text-ink">{consequence}</p>

                {impactItems.length > 0 && (
                    <div className="rounded-lg border border-line bg-surface-subtle p-3 text-xs text-ink">
                        <p className="font-semibold text-ink">What this does</p>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 leading-5 text-ink-soft">
                            {impactItems.map((item) => (
                                <li key={item}>{item}</li>
                            ))}
                        </ul>
                    </div>
                )}

                <FormField
                    label={reasonLabel}
                    htmlFor={reasonFieldId}
                    required
                    description={
                        minReasonLength > 1
                            ? `At least ${minReasonLength} characters.`
                            : undefined
                    }
                    descriptionId={
                        minReasonLength > 1 ? reasonHintId : undefined
                    }
                    error={reasonError}
                    errorId={reasonError ? reasonErrorId : undefined}
                >
                    <Textarea
                        id={reasonFieldId}
                        name="reason"
                        required
                        rows={3}
                        placeholder={reasonPlaceholder}
                        value={reason}
                        error={reasonError}
                        aria-describedby={
                            reasonError
                                ? reasonErrorId
                                : minReasonLength > 1
                                  ? reasonHintId
                                  : undefined
                        }
                        onChange={(event) => {
                            setReason(event.target.value);
                            if (
                                reasonError &&
                                event.target.value.trim().length >=
                                    minReasonLength
                            ) {
                                setReasonError(undefined);
                            }
                        }}
                    />
                </FormField>

                <FormField
                    label={identifierLabel}
                    htmlFor={identifierFieldId}
                    required
                    description={`Enter ${confirmIdentifier} (case-insensitive) to authorize this break-glass action.`}
                    descriptionId={identifierHintId}
                    error={identifierError}
                    errorId={identifierError ? identifierErrorId : undefined}
                >
                    <div className="mb-1.5 flex items-center gap-2 text-xs text-ink-soft">
                        <span>Expected identifier:</span>
                        <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono font-semibold text-ink">
                            {confirmIdentifier}
                        </code>
                    </div>
                    <Input
                        id={identifierFieldId}
                        name="confirm_identifier"
                        type="text"
                        required
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        autoComplete="off"
                        placeholder={confirmIdentifier}
                        value={typedIdentifier}
                        error={identifierError}
                        aria-describedby={
                            identifierError
                                ? identifierErrorId
                                : identifierHintId
                        }
                        onChange={(event) => {
                            const nextVal = event.target.value;
                            setTypedIdentifier(nextVal);
                            if (
                                identifierError &&
                                nextVal.trim().toLowerCase() ===
                                    confirmIdentifier.trim().toLowerCase()
                            ) {
                                setIdentifierError(undefined);
                            }
                        }}
                    />
                </FormField>
            </form>
        </Modal>
    );
}

export interface TempPasswordDialogProps {
    open: boolean;
    title?: ReactNode;
    accountLabel?: string;
    password: string;
    note?: string;
    doneLabel?: string;
    onDone: () => void;
    hasActiveSos?: boolean;
    onSkipToSos?: () => void;
    className?: string;
}

/**
 * Non-dismissable AF01c / AF12b temporary password view: blocks Esc, backdrop click,
 * and header close until the password has been copied or the confirmation checkbox is ticked.
 */
export function TempPasswordDialog(props: TempPasswordDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.password}`;

    return <TempPasswordDialogInner key={resetKey} {...props} />;
}

function TempPasswordDialogInner({
    open,
    title = 'Temporary password created',
    accountLabel,
    password,
    note = 'Save this temporary password now. It will not be shown again once you leave.',
    doneLabel = 'Done',
    onDone,
    hasActiveSos,
    onSkipToSos,
    className,
}: TempPasswordDialogProps) {
    const [copied, setCopied] = useState(false);
    const [savedConfirmed, setSavedConfirmed] = useState(false);

    const passwordInputId = useId();
    const checkboxId = useId();
    const lockedReasonId = useId();

    const canFinish = copied || savedConfirmed;

    const handleCopy = async () => {
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard) {
                await navigator.clipboard.writeText(password);
            }
        } catch {
            // Even when clipboard APIs are restricted, select fallback still allows manual copy.
        }

        setCopied(true);
    };

    return (
        <Modal
            open={open}
            onClose={() => undefined}
            title={title}
            description={accountLabel}
            size="sm"
            closeOnEscape={false}
            closeOnBackdrop={false}
            showCloseButton={false}
            hasActiveSos={hasActiveSos}
            onSkipToSos={onSkipToSos}
            className={className}
            footer={
                <div className="flex w-full flex-wrap items-center justify-end gap-2">
                    {!canFinish && (
                        <p
                            id={lockedReasonId}
                            className="mr-auto text-xs text-ink-soft"
                        >
                            Copy the password or tick "I&apos;ve saved it" to
                            continue.
                        </p>
                    )}
                    <Button
                        variant="primary"
                        locked={!canFinish}
                        aria-describedby={
                            !canFinish ? lockedReasonId : undefined
                        }
                        onClick={() => {
                            if (canFinish) {
                                onDone();
                            }
                        }}
                    >
                        {doneLabel}
                    </Button>
                </div>
            }
        >
            <div className="space-y-4">
                <p className="text-sm leading-6 text-ink-soft">{note}</p>

                <div className="space-y-1.5">
                    <label
                        htmlFor={passwordInputId}
                        className="block text-sm leading-none font-medium text-ink select-none"
                    >
                        Temporary password
                    </label>
                    <div className="flex items-stretch gap-2">
                        <input
                            id={passwordInputId}
                            type="text"
                            readOnly
                            value={password}
                            onFocus={(event) => event.currentTarget.select()}
                            className={cn(
                                'min-h-11 min-w-0 flex-1 rounded-lg border border-line bg-surface-subtle px-3.5 py-2 font-mono text-sm font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring',
                            )}
                        />
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => void handleCopy()}
                        >
                            {copied ? (
                                <Check
                                    className="h-4 w-4 text-success-strong"
                                    aria-hidden="true"
                                />
                            ) : (
                                <Copy className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span>{copied ? 'Copied' : 'Copy'}</span>
                        </Button>
                    </div>
                    <p
                        role="status"
                        aria-live="polite"
                        className="min-h-4 text-xs font-medium text-success-strong"
                    >
                        {copied ? 'Copied' : ''}
                    </p>
                </div>

                <label
                    htmlFor={checkboxId}
                    className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                >
                    <input
                        id={checkboxId}
                        type="checkbox"
                        checked={savedConfirmed}
                        onChange={(event) =>
                            setSavedConfirmed(event.target.checked)
                        }
                        className="h-4 w-4 accent-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    />
                    <span>I&apos;ve saved it</span>
                </label>
            </div>
        </Modal>
    );
}
