import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { DataPair, Panel } from '@/components/ui';
import { formatDateTime } from '@/lib/formatters';
import type { DispatchDetailPageProps } from '@/types/workspace';
import { RentalCommercialControlBox } from './field-execution-workspace.parts-2';

export function HandoffEvidencePanel({
    evidence,
    rentalControl,
}: {
    evidence: NonNullable<
        NonNullable<DispatchDetailPageProps['execution']>['handoff_evidence']
    >;
    rentalControl:
        | NonNullable<DispatchDetailPageProps['execution']>['rental_control']
        | null;
}) {
    const resolvedControl = rentalControl ?? {
        reservation_id: evidence.source_id,
        reference: evidence.source_reference,
        fulfillment_mode: 'delivery',
        status: evidence.managerial_status,
        status_label: evidence.managerial_status_label,
        has_checkout_evidence: evidence.handover_type === 'checkout',
        has_return_evidence: evidence.handover_type === 'return',
        can_checkout: Boolean(evidence.can_checkout),
        can_return: Boolean(evidence.can_return),
        can_cancel: Boolean(evidence.can_cancel),
        asset: evidence.asset
            ? { id: 0, code: evidence.asset.code, name: evidence.asset.name }
            : null,
    };

    return (
        <Panel
            id="handoff-evidence"
            className="scroll-mt-24 overflow-hidden border-line"
        >
            <div className="border-b border-line bg-surface-subtle/50 px-4 py-4 sm:px-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-success-strong">
                                <CheckCircle2
                                    className="size-3.5"
                                    aria-hidden="true"
                                />
                                {`Rental Handover Evidence (${evidence.handover_type === 'return' ? 'Return' : 'Checkout'})`}
                            </span>
                            <span className="inline-flex items-center rounded-md border border-line bg-surface px-2 py-0.5 font-mono text-xs font-medium text-ink-soft">
                                {evidence.source_reference}
                            </span>
                        </div>
                        <h2 className="mt-1 text-lg font-semibold text-ink">
                            Field evidence &amp; customer sign-off
                        </h2>
                        <p className="mt-0.5 text-xs text-ink-soft">
                            Submitted by{' '}
                            <span className="font-medium text-ink">
                                {evidence.submitted_by?.name ||
                                    'Assigned operator'}
                            </span>
                            {evidence.submitted_at
                                ? ` · Captured: ${formatDateTime(evidence.submitted_at)}`
                                : ''}
                            {evidence.received_at
                                ? ` · Received: ${formatDateTime(evidence.received_at)}`
                                : ''}
                        </p>
                        {evidence.asset && (
                            <p className="mt-0.5 text-xs text-ink-soft">
                                Assigned Equipment:{' '}
                                <span className="font-medium text-ink">
                                    {evidence.asset.name} ({evidence.asset.code}
                                    )
                                </span>
                            </p>
                        )}
                    </div>
                    <div className="text-right">
                        <span className="inline-flex items-center rounded-full bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink-soft">
                            Commercial Status:{' '}
                            {evidence.managerial_status_label}
                        </span>
                    </div>
                </div>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
                {/* Signee Information */}
                <div className="rounded-lg border border-line bg-surface p-3 sm:p-4">
                    <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                        Customer Acceptance &amp; Sign-off
                    </h3>
                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                        <DataPair
                            label="Received & Signed By"
                            value={`${evidence.signee_name} (${evidence.signee_role})`}
                        />
                        <DataPair
                            label="Digital Signature"
                            value={
                                evidence.signature_url ? (
                                    <div className="mt-1">
                                        <img
                                            src={evidence.signature_url}
                                            alt={`Customer signature by ${evidence.signee_name}`}
                                            className="h-16 max-w-xs rounded border border-line bg-white object-contain p-1 dark:bg-zinc-900"
                                        />
                                    </div>
                                ) : evidence.signature_path ? (
                                    <span className="font-mono text-xs text-ink-soft">
                                        Stored at {evidence.signature_path}
                                    </span>
                                ) : (
                                    <span className="text-xs text-ink-soft">
                                        Captured electronically
                                    </span>
                                )
                            }
                        />
                    </div>
                </div>

                {/* Rental Metrics */}
                <div className="rounded-lg border border-line bg-surface p-3 sm:p-4">
                    <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                        Asset Condition &amp; Telemetry at Handover
                    </h3>
                    <dl className="mt-2 grid gap-3 sm:grid-cols-3">
                        <DataPair
                            label="Hour Meter"
                            value={
                                evidence.hour_meter !== undefined
                                    ? `${evidence.hour_meter} hrs`
                                    : 'Not recorded'
                            }
                        />
                        <DataPair
                            label="Fuel Level"
                            value={
                                evidence.fuel_percent !== undefined
                                    ? `${evidence.fuel_percent}%`
                                    : 'Not recorded'
                            }
                        />
                        <DataPair
                            label="Condition Assessment"
                            value={
                                evidence.condition_assessment ? (
                                    <span className="font-medium text-ink capitalize">
                                        {evidence.condition_assessment}
                                    </span>
                                ) : (
                                    'Standard'
                                )
                            }
                        />
                    </dl>
                    {evidence.condition_notes && (
                        <div className="mt-3 text-xs">
                            <span className="font-semibold text-ink-soft">
                                Condition Notes:{' '}
                            </span>
                            <span className="text-ink">
                                {evidence.condition_notes}
                            </span>
                        </div>
                    )}

                    {evidence.damage_noted && (
                        <div className="mt-3 flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft p-3 text-xs text-warning-strong">
                            <AlertTriangle
                                className="mt-0.5 size-4 shrink-0"
                                aria-hidden="true"
                            />
                            <div>
                                <p className="font-semibold">
                                    Damage Noted During Handover
                                </p>
                                <p className="mt-0.5">
                                    {evidence.damage_notes ||
                                        'No specific damage description provided.'}
                                </p>
                            </div>
                        </div>
                    )}
                </div>

                {/* Photos */}
                {evidence.photos && evidence.photos.length > 0 && (
                    <div className="rounded-lg border border-line bg-surface p-3 sm:p-4">
                        <h3 className="text-xs font-semibold tracking-wider text-ink-soft uppercase">
                            Inspection &amp; Handover Photos (
                            {evidence.photos.length})
                        </h3>
                        <div className="mt-2 flex flex-wrap gap-2">
                            {evidence.photos.map((photo, index) => (
                                <div
                                    key={index}
                                    className="overflow-hidden rounded-md border border-line"
                                >
                                    {photo.url ? (
                                        <img
                                            src={photo.url}
                                            alt={
                                                photo.label ||
                                                `Photo ${index + 1}`
                                            }
                                            className="h-20 w-24 object-cover"
                                            onError={(e) => {
                                                const img = e.currentTarget;

                                                img.style.display = 'none';
                                                const fallback =
                                                    img.parentElement?.querySelector(
                                                        '.photo-fallback',
                                                    ) as HTMLElement | null;

                                                if (fallback) {
                                                    fallback.style.display =
                                                        'flex';
                                                }
                                            }}
                                        />
                                    ) : null}
                                    <div
                                        className="photo-fallback flex h-20 w-24 items-center justify-center bg-surface-subtle p-1 text-center text-[10px] text-ink-soft"
                                        style={{
                                            display: photo.url
                                                ? 'none'
                                                : 'flex',
                                        }}
                                    >
                                        {photo.label || `Photo ${index + 1}`}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Managerial Authoritative Action Box */}
                <RentalCommercialControlBox
                    control={resolvedControl}
                    evidence={evidence}
                />
            </div>
        </Panel>
    );
}
