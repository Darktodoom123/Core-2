import { StandardDialog } from '@/components/ui';
import { cn } from '@/lib/utils';
import { FieldErrorAlert, ServerErrorSummary } from './fuel-dialog-fields';
import { assetTitle, formatLitres } from './fuel-helpers';
import type { RecordProxyFuelLogDialogProps } from './proxy-log/proxy-fuel-log-types';
import { ProxyLogEvidenceFieldset } from './proxy-log/proxy-log-evidence-fieldset';
import { ProxyLogMeterCostFields } from './proxy-log/proxy-log-meter-cost-fields';
import { ProxyLogReasonQuantityFields } from './proxy-log/proxy-log-reason-quantity-fields';
import { ProxyLogStationTimeFields } from './proxy-log/proxy-log-station-time-fields';
import { useProxyFuelLogForm } from './proxy-log/use-proxy-fuel-log-form';

export type { RecordProxyFuelLogDialogProps } from './proxy-log/proxy-fuel-log-types';

export function RecordProxyFuelLogDialog(props: RecordProxyFuelLogDialogProps) {
    const resetKey = `${props.open ? 'open' : 'closed'}:${props.request.id}`;

    return <RecordProxyFuelLogDialogInner key={resetKey} {...props} />;
}

function RecordProxyFuelLogDialogInner(props: RecordProxyFuelLogDialogProps) {
    const form = useProxyFuelLogForm(props);
    const {
        open,
        request,
        busy,
        onClose,
        remarks,
        setRemarks,
        remarksRef,
        serverSummaryRef,
        formId,
        remarksId,
        remarksHintId,
        remarksErrorId,
        dismissServerError,
        unmappedErrors,
        effectiveRemarksError,
        handleSubmit,
        fuelTypeLabel,
    } = form;

    return (
        <StandardDialog
            open={open}
            onClose={onClose}
            size="sm"
            title="Record refuel (office proxy)"
            confirmLabel={busy ? 'Recording…' : 'Record fuel log'}
            cancelLabel="Cancel"
            formId={formId}
            busy={busy}
        >
            <form
                id={formId}
                onSubmit={handleSubmit}
                className="space-y-4"
                noValidate
            >
                <ServerErrorSummary
                    errors={unmappedErrors}
                    summaryRef={serverSummaryRef}
                />

                <div className="rounded-lg border border-line bg-surface-subtle/60 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-ink">
                            {assetTitle(request)}
                        </span>
                        <span className="font-mono text-ink-soft">
                            {request.po_number
                                ? `${request.reference} · ${request.po_number}`
                                : request.reference}
                        </span>
                    </div>
                    <p className="mt-1 text-ink tabular-nums">
                        {formatLitres(request.quantity_litres)} {fuelTypeLabel}{' '}
                        requested · {request.requester.name}
                    </p>
                </div>

                <ProxyLogReasonQuantityFields state={form} />

                <ProxyLogMeterCostFields state={form} />

                <ProxyLogStationTimeFields state={form} />

                <ProxyLogEvidenceFieldset state={form} />

                <div className="space-y-1.5">
                    <label
                        htmlFor={remarksId}
                        className="block text-xs font-medium text-ink"
                    >
                        Remarks
                    </label>
                    <p id={remarksHintId} className="text-xs text-ink-soft">
                        Optional operational notes for this refuel record.
                    </p>
                    <textarea
                        ref={remarksRef}
                        id={remarksId}
                        name="remarks"
                        rows={2}
                        maxLength={2000}
                        value={remarks}
                        onChange={(event) => {
                            setRemarks(event.target.value);
                            dismissServerError('remarks');
                        }}
                        aria-invalid={effectiveRemarksError ? 'true' : 'false'}
                        aria-describedby={
                            effectiveRemarksError
                                ? `${remarksHintId} ${remarksErrorId}`
                                : remarksHintId
                        }
                        className={cn(
                            'w-full rounded-md border bg-surface px-3 py-2 text-sm text-ink focus-visible:ring-2 focus-visible:outline-hidden',
                            effectiveRemarksError
                                ? 'border-danger focus-visible:ring-danger/30'
                                : 'border-border-control focus-visible:border-brand focus-visible:ring-focus-ring/20',
                        )}
                    />
                    {effectiveRemarksError && (
                        <FieldErrorAlert
                            id={remarksErrorId}
                            message={effectiveRemarksError}
                        />
                    )}
                </div>
            </form>
        </StandardDialog>
    );
}
