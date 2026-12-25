import { cn } from '@/lib/utils';
import { FieldErrorAlert } from '../fuel-dialog-fields';
import { formatLitres } from '../fuel-helpers';
import { validatePositiveQuantity } from './proxy-fuel-log-validation';
import type { ProxyFuelLogFormState } from './use-proxy-fuel-log-form';

export function ProxyLogReasonQuantityFields({
    state,
}: {
    state: ProxyFuelLogFormState;
}) {
    const {
        request,
        proxyReason,
        setProxyReason,
        quantityLitres,
        setQuantityLitres,
        dirtyFields,
        setDirtyFields,
        submitted,
        setProxyReasonError,
        setQuantityError,
        proxyReasonRef,
        quantityRef,
        proxyReasonId,
        proxyReasonHintId,
        proxyReasonErrorId,
        quantityId,
        quantityHintId,
        quantityErrorId,
        dismissServerError,
        effectiveProxyReasonError,
        effectiveQuantityError,
    } = state;

    return (
        <>
            <div className="space-y-1.5">
                <label
                    htmlFor={proxyReasonId}
                    className="block text-xs font-medium text-ink"
                >
                    Proxy reason{' '}
                    <span aria-hidden="true" className="text-danger">
                        *
                    </span>
                </label>
                <p id={proxyReasonHintId} className="text-xs text-ink-soft">
                    Explain why the office is recording this refuel on behalf of{' '}
                    {request.requester.name}. Recorded in the audit trail.
                </p>
                <textarea
                    ref={proxyReasonRef}
                    id={proxyReasonId}
                    name="proxy_reason"
                    required
                    rows={2}
                    maxLength={2000}
                    placeholder="e.g. Operator phone battery died at Petron C-5; OR received via dispatch"
                    value={proxyReason}
                    onChange={(event) => {
                        const next = event.target.value;
                        setProxyReason(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            proxyReason: true,
                        }));
                        dismissServerError('proxy_reason');

                        if (next.trim() !== '') {
                            setProxyReasonError(null);
                        }
                    }}
                    onBlur={() => {
                        if (
                            (dirtyFields.proxyReason || submitted) &&
                            proxyReason.trim() === ''
                        ) {
                            setProxyReasonError(
                                'Add a reason for recording this refuel by office proxy.',
                            );
                        }
                    }}
                    aria-invalid={effectiveProxyReasonError ? 'true' : 'false'}
                    aria-describedby={
                        effectiveProxyReasonError
                            ? `${proxyReasonHintId} ${proxyReasonErrorId}`
                            : proxyReasonHintId
                    }
                    className={cn(
                        'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                        effectiveProxyReasonError
                            ? 'border-danger focus-visible:ring-danger/30'
                            : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                    )}
                />
                {effectiveProxyReasonError && (
                    <FieldErrorAlert
                        id={proxyReasonErrorId}
                        message={effectiveProxyReasonError}
                    />
                )}
            </div>
            <div className="space-y-1.5">
                <label
                    htmlFor={quantityId}
                    className="block text-xs font-medium text-ink"
                >
                    Actual quantity (L){' '}
                    <span aria-hidden="true" className="text-danger">
                        *
                    </span>
                </label>
                <p id={quantityHintId} className="text-xs text-ink-soft">
                    Requested: {formatLitres(request.quantity_litres)}. Enter
                    actual litres dispensed.
                </p>
                <input
                    ref={quantityRef}
                    id={quantityId}
                    name="quantity_litres"
                    type="text"
                    inputMode="decimal"
                    required
                    value={quantityLitres}
                    onChange={(event) => {
                        const next = event.target.value;
                        setQuantityLitres(next);
                        setDirtyFields((prev) => ({
                            ...prev,
                            quantity: true,
                        }));
                        dismissServerError('quantity_litres');

                        if (validatePositiveQuantity(next) === null) {
                            setQuantityError(null);
                        }
                    }}
                    onBlur={() => {
                        if (dirtyFields.quantity || submitted) {
                            setQuantityError(
                                validatePositiveQuantity(quantityLitres),
                            );
                        }
                    }}
                    aria-invalid={effectiveQuantityError ? 'true' : 'false'}
                    aria-describedby={
                        effectiveQuantityError
                            ? `${quantityHintId} ${quantityErrorId}`
                            : quantityHintId
                    }
                    className={cn(
                        'min-h-11 w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink tabular-nums focus-visible:ring-2 focus-visible:outline-hidden lg:min-h-9',
                        effectiveQuantityError
                            ? 'border-danger focus-visible:ring-danger/30'
                            : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                    )}
                />
                {effectiveQuantityError && (
                    <FieldErrorAlert
                        id={quantityErrorId}
                        message={effectiveQuantityError}
                    />
                )}
            </div>
        </>
    );
}
